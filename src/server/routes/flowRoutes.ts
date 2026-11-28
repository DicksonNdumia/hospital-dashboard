import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.ts';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { writeAuditLog } from '../audit.ts';

const router = Router();

const transitionSchema = z.object({
  targetStatus: z.enum(['WAITING', 'IN_CONSULTATION', 'SEEN']),
  chiefComplaint: z.string().optional(),
  clinicalNotes: z.string().optional(),
  diagnosis: z.string().optional(),
  followUpPlan: z.string().optional(),
});

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  EXPECTED: ['WAITING'],
  WAITING: ['IN_CONSULTATION'],
  IN_CONSULTATION: ['SEEN'],
  SEEN: [],
};

// POST /api/flow/:appointmentId/transition
router.post(
  '/:appointmentId/transition',
  requireAuth,
  requireRole('ADMIN', 'RECEPTIONIST', 'DOCTOR'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const appointmentId = String(req.params.appointmentId);
      const parsed = transitionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid transition request' });
        return;
      }

      const { targetStatus } = parsed.data;
      const role = req.authUser?.role;

      // Enforce server-side role permissions per workflow stage
      if (targetStatus === 'WAITING' && role !== 'RECEPTIONIST' && role !== 'ADMIN') {
        res.status(403).json({
          error: 'Only receptionists or administrators can check patients into the waiting room',
        });
        return;
      }
      if (
        (targetStatus === 'IN_CONSULTATION' || targetStatus === 'SEEN') &&
        role !== 'DOCTOR' &&
        role !== 'ADMIN'
      ) {
        res.status(403).json({
          error: 'Only doctors or administrators can start or complete consultations',
        });
        return;
      }

      const appointment = await prisma.appointment.findUnique({
        where: { id: appointmentId },
        include: { visit: true, consultation: true, patient: true },
      });

      if (!appointment) {
        res.status(404).json({ error: 'Appointment not found' });
        return;
      }

      if (appointment.status === 'CANCELLED' || appointment.status === 'NO_SHOW') {
        res.status(400).json({
          error: `Cannot advance patient flow for ${appointment.status} appointment`,
        });
        return;
      }

      if (
        role === 'DOCTOR' &&
        req.authUser?.doctorId &&
        appointment.doctorId !== req.authUser.doctorId
      ) {
        res.status(403).json({
          error: 'Doctors can only manage consultations for their own assigned appointments',
        });
        return;
      }

      const currentStatus = appointment.visit?.flowStatus ?? 'EXPECTED';
      const allowedNext = ALLOWED_TRANSITIONS[currentStatus] ?? [];
      if (!allowedNext.includes(targetStatus)) {
        res.status(400).json({
          error: `Invalid status transition: ${currentStatus} → ${targetStatus}`,
        });
        return;
      }

      const now = new Date();

      const updated = await prisma.$transaction(async (tx) => {
        let visit = appointment.visit;
        if (!visit) {
          visit = await tx.patientVisit.create({
            data: {
              appointmentId: appointment.id,
              patientId: appointment.patientId,
              doctorId: appointment.doctorId,
              flowStatus: 'EXPECTED',
            },
          });
        }

        let waitingMinutes = visit.waitingMinutes;
        if (targetStatus === 'IN_CONSULTATION' && visit.checkedInAt) {
          waitingMinutes = Math.max(
            0,
            Math.round((now.getTime() - visit.checkedInAt.getTime()) / 60000)
          );
        }

        const updatedVisit = await tx.patientVisit.update({
          where: { id: visit.id },
          data: {
            flowStatus: targetStatus,
            ...(targetStatus === 'WAITING' ? { checkedInAt: now } : {}),
            ...(targetStatus === 'IN_CONSULTATION'
              ? { consultationStartAt: now, waitingMinutes }
              : {}),
            ...(targetStatus === 'SEEN' ? { completedAt: now } : {}),
          },
        });

        const nextAptStatus =
          targetStatus === 'SEEN'
            ? 'COMPLETED'
            : appointment.status === 'SCHEDULED'
            ? 'CONFIRMED'
            : appointment.status;

        const updatedAppointment = await tx.appointment.update({
          where: { id: appointment.id },
          data: {
            status: nextAptStatus,
            updatedById: req.authUser?.id,
          },
        });

        let consultation = appointment.consultation;
        if (targetStatus === 'IN_CONSULTATION' || targetStatus === 'SEEN') {
          consultation = await tx.consultation.upsert({
            where: { visitId: updatedVisit.id },
            update: {
              ...(parsed.data.chiefComplaint !== undefined
                ? { chiefComplaint: parsed.data.chiefComplaint }
                : {}),
              ...(parsed.data.clinicalNotes !== undefined
                ? { clinicalNotes: parsed.data.clinicalNotes }
                : {}),
              ...(parsed.data.diagnosis !== undefined
                ? { diagnosis: parsed.data.diagnosis }
                : {}),
              ...(parsed.data.followUpPlan !== undefined
                ? { followUpPlan: parsed.data.followUpPlan }
                : {}),
              ...(targetStatus === 'SEEN' ? { completedAt: now } : {}),
            },
            create: {
              visitId: updatedVisit.id,
              appointmentId: appointment.id,
              doctorId: appointment.doctorId,
              patientId: appointment.patientId,
              chiefComplaint:
                parsed.data.chiefComplaint ?? appointment.notes ?? 'Clinical evaluation',
              clinicalNotes: parsed.data.clinicalNotes ?? '',
              diagnosis: parsed.data.diagnosis ?? '',
              followUpPlan: parsed.data.followUpPlan ?? '',
              startedAt: now,
              completedAt: targetStatus === 'SEEN' ? now : null,
            },
          });
        }

        // Keep linked QueueEntry in sync when flow advances via Appointments/Dashboard
        const linkedQueue = await tx.queueEntry.findUnique({
          where: { visitId: updatedVisit.id },
        });
        if (linkedQueue) {
          const nextQueueStatus =
            targetStatus === 'WAITING'
              ? 'WAITING'
              : targetStatus === 'IN_CONSULTATION'
              ? 'IN_CONSULTATION'
              : 'COMPLETED';
          if (linkedQueue.status !== nextQueueStatus) {
            await tx.queueEntry.update({
              where: { id: linkedQueue.id },
              data: {
                status: nextQueueStatus,
                ...(targetStatus === 'IN_CONSULTATION'
                  ? { consultationStartAt: now, waitingMinutes }
                  : {}),
                ...(targetStatus === 'SEEN' ? { completedAt: now } : {}),
              },
            });
            await tx.queueHistory.create({
              data: {
                queueEntryId: linkedQueue.id,
                fromStatus: linkedQueue.status,
                toStatus: nextQueueStatus,
                action:
                  targetStatus === 'IN_CONSULTATION'
                    ? 'STARTED_CONSULTATION'
                    : targetStatus === 'SEEN'
                    ? 'COMPLETED'
                    : 'CHECKED_IN',
                actorId: req.authUser?.id,
                actorName: req.authUser?.name ?? 'Clinic Staff',
                notes: 'Synced from patient visit workflow',
              },
            });
          }
        }

        await writeAuditLog(
          {
            actor: req.authUser,
            action: `FLOW_${targetStatus}`,
            entityType: 'PatientVisit',
            entityId: updatedVisit.id,
            details: `${appointment.patient.name}: ${currentStatus} -> ${targetStatus}${
              waitingMinutes !== null && waitingMinutes !== undefined
                ? ` (wait ${waitingMinutes}m)`
                : ''
            }`,
          },
          tx
        );

        return {
          appointment: updatedAppointment,
          visit: updatedVisit,
          consultation,
        };
      });

      res.json(updated);
    } catch (error) {
      console.error('Patient flow transition error:', error);
      res.status(500).json({ error: 'Failed to update patient flow status' });
    }
  }
);

// GET /api/flow/consultations — Active & recent clinical visits/consultations (DOCTOR | ADMIN)
router.get(
  '/consultations',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const isDoctor = req.authUser?.role === 'DOCTOR';
      const doctorId = isDoctor
        ? req.authUser?.doctorId ?? undefined
        : typeof req.query.doctorId === 'string' && req.query.doctorId !== 'all'
        ? req.query.doctorId
        : undefined;

      const visits = await prisma.patientVisit.findMany({
        where: {
          ...(doctorId ? { doctorId } : {}),
          flowStatus: { in: ['WAITING', 'IN_CONSULTATION', 'SEEN'] },
        },
        orderBy: [{ updatedAt: 'desc' }],
        take: 120,
        include: {
          patient: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              dateOfBirth: true,
            },
          },
          doctor: {
            select: { id: true, name: true, specialty: true, room: true },
          },
          appointment: {
            select: { id: true, date: true, time: true, category: true, status: true, notes: true },
          },
          queueEntry: {
            select: { id: true, queueNumber: true, priority: true, status: true, reason: true },
          },
          consultation: true,
          prescriptions: {
            orderBy: { createdAt: 'desc' },
            include: { items: true },
          },
          medicalCertificates: {
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      res.json({ visits });
    } catch (error) {
      console.error('List consultations error:', error);
      res.status(500).json({ error: 'Failed to load consultations' });
    }
  }
);

// PATCH /api/flow/visits/:visitId/consultation — Save clinical notes/diagnosis or complete visit (DOCTOR | ADMIN)
router.patch(
  '/visits/:visitId/consultation',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const visitId = String(req.params.visitId);
      const schema = z.object({
        chiefComplaint: z.string().max(600).optional(),
        clinicalNotes: z.string().max(4000).optional(),
        diagnosis: z.string().max(600).optional(),
        followUpPlan: z.string().max(1000).optional(),
        completeVisit: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid consultation data' });
        return;
      }

      const visit = await prisma.patientVisit.findUnique({
        where: { id: visitId },
        include: { patient: true, consultation: true, queueEntry: true, appointment: true },
      });
      if (!visit) {
        res.status(404).json({ error: 'Visit record not found' });
        return;
      }

      if (
        req.authUser?.role === 'DOCTOR' &&
        req.authUser.doctorId &&
        visit.doctorId !== req.authUser.doctorId
      ) {
        res.status(403).json({
          error: 'Doctors can only update consultations assigned to them',
        });
        return;
      }

      const now = new Date();
      const result = await prisma.$transaction(async (tx) => {
        const nextFlow = parsed.data.completeVisit
          ? 'SEEN'
          : visit.flowStatus === 'WAITING'
          ? 'IN_CONSULTATION'
          : visit.flowStatus;

        const waitingMinutes =
          visit.waitingMinutes ??
          (visit.checkedInAt
            ? Math.max(0, Math.round((now.getTime() - visit.checkedInAt.getTime()) / 60000))
            : null);

        const updatedVisit = await tx.patientVisit.update({
          where: { id: visit.id },
          data: {
            flowStatus: nextFlow,
            ...(visit.flowStatus === 'WAITING'
              ? { consultationStartAt: visit.consultationStartAt ?? now, waitingMinutes }
              : {}),
            ...(parsed.data.completeVisit ? { completedAt: now } : {}),
          },
        });

        const consultation = await tx.consultation.upsert({
          where: { visitId: visit.id },
          update: {
            ...(parsed.data.chiefComplaint !== undefined
              ? { chiefComplaint: parsed.data.chiefComplaint }
              : {}),
            ...(parsed.data.clinicalNotes !== undefined
              ? { clinicalNotes: parsed.data.clinicalNotes }
              : {}),
            ...(parsed.data.diagnosis !== undefined
              ? { diagnosis: parsed.data.diagnosis }
              : {}),
            ...(parsed.data.followUpPlan !== undefined
              ? { followUpPlan: parsed.data.followUpPlan }
              : {}),
            ...(parsed.data.completeVisit ? { completedAt: now } : {}),
          },
          create: {
            visitId: visit.id,
            appointmentId: visit.appointmentId ?? null,
            doctorId: visit.doctorId,
            patientId: visit.patientId,
            chiefComplaint:
              parsed.data.chiefComplaint ??
              visit.queueEntry?.reason ??
              visit.appointment?.notes ??
              'Clinical evaluation',
            clinicalNotes: parsed.data.clinicalNotes ?? '',
            diagnosis: parsed.data.diagnosis ?? '',
            followUpPlan: parsed.data.followUpPlan ?? '',
            startedAt: now,
            completedAt: parsed.data.completeVisit ? now : null,
          },
        });

        if (visit.appointmentId && parsed.data.completeVisit) {
          await tx.appointment.update({
            where: { id: visit.appointmentId },
            data: { status: 'COMPLETED', updatedById: req.authUser?.id },
          });
        }

        if (visit.queueEntry) {
          const nextQueueStatus =
            nextFlow === 'SEEN'
              ? 'COMPLETED'
              : nextFlow === 'IN_CONSULTATION'
              ? 'IN_CONSULTATION'
              : visit.queueEntry.status;
          if (visit.queueEntry.status !== nextQueueStatus) {
            await tx.queueEntry.update({
              where: { id: visit.queueEntry.id },
              data: {
                status: nextQueueStatus,
                ...(nextQueueStatus === 'IN_CONSULTATION'
                  ? { consultationStartAt: now, waitingMinutes }
                  : {}),
                ...(nextQueueStatus === 'COMPLETED' ? { completedAt: now } : {}),
              },
            });
            await tx.queueHistory.create({
              data: {
                queueEntryId: visit.queueEntry.id,
                fromStatus: visit.queueEntry.status,
                toStatus: nextQueueStatus,
                action:
                  nextQueueStatus === 'COMPLETED' ? 'COMPLETED' : 'STARTED_CONSULTATION',
                actorId: req.authUser?.id,
                actorName: req.authUser?.name ?? 'Doctor',
                notes: 'Updated from consultation workspace',
              },
            });
          }
        }

        await writeAuditLog(
          {
            actor: req.authUser,
            action: parsed.data.completeVisit
              ? 'CONSULTATION_COMPLETED'
              : 'CONSULTATION_UPDATED',
            entityType: 'Consultation',
            entityId: consultation.id,
            details: `Consultation for ${visit.patient.name}`,
          },
          tx
        );

        return { visit: updatedVisit, consultation };
      });

      res.json(result);
    } catch (error) {
      console.error('Update consultation error:', error);
      res.status(500).json({ error: 'Failed to save consultation notes' });
    }
  }
);

// GET /api/flow/patient/:patientId — Patient visit & consultation history
router.get(
  '/patient/:patientId',
  requireAuth,
  requireRole('ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PATIENT'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      if (
        req.authUser?.role === 'PATIENT' &&
        req.authUser.patientId !== patientId
      ) {
        res.status(403).json({ error: 'You may only view your own visit history' });
        return;
      }

      const visits = await prisma.patientVisit.findMany({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
        include: {
          appointment: true,
          doctor: true,
          consultation: true,
        },
      });
      res.json({ visits });
    } catch (error) {
      console.error('Patient visit history error:', error);
      res.status(500).json({ error: 'Failed to load patient visit history' });
    }
  }
);

export default router;

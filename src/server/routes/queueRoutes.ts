import { Router } from 'express';
import { format } from 'date-fns';
import { z } from 'zod';
import { prisma } from '../db.ts';
import { type AuthenticatedRequest, type StaffRole, requireAuth, requireRole } from '../auth.ts';
import { writeAuditLog } from '../audit.ts';

const router = Router();

const QUEUE_PRIORITIES = ['NORMAL', 'PRIORITY', 'URGENT'] as const;
const QUEUE_STATUSES = [
  'WAITING',
  'CALLED',
  'IN_CONSULTATION',
  'COMPLETED',
  'SKIPPED',
  'CANCELLED',
] as const;

type QueueStatus = (typeof QUEUE_STATUSES)[number];

const PRIORITY_WEIGHT: Record<string, number> = {
  URGENT: 0,
  PRIORITY: 1,
  NORMAL: 2,
};

const ALLOWED_QUEUE_TRANSITIONS: Record<
  QueueStatus,
  Array<{ target: QueueStatus; roles: StaffRole[]; action: string }>
> = {
  WAITING: [
    { target: 'CALLED', roles: ['RECEPTIONIST', 'ADMIN', 'DOCTOR'], action: 'CALLED' },
    { target: 'IN_CONSULTATION', roles: ['DOCTOR', 'ADMIN'], action: 'STARTED_CONSULTATION' },
    { target: 'SKIPPED', roles: ['RECEPTIONIST', 'ADMIN', 'DOCTOR'], action: 'SKIPPED' },
    { target: 'CANCELLED', roles: ['RECEPTIONIST', 'ADMIN'], action: 'CANCELLED' },
  ],
  CALLED: [
    { target: 'IN_CONSULTATION', roles: ['DOCTOR', 'ADMIN'], action: 'STARTED_CONSULTATION' },
    { target: 'SKIPPED', roles: ['RECEPTIONIST', 'ADMIN', 'DOCTOR'], action: 'SKIPPED' },
    { target: 'WAITING', roles: ['RECEPTIONIST', 'ADMIN', 'DOCTOR'], action: 'RECALLED' },
    { target: 'CANCELLED', roles: ['RECEPTIONIST', 'ADMIN'], action: 'CANCELLED' },
  ],
  SKIPPED: [
    { target: 'WAITING', roles: ['RECEPTIONIST', 'ADMIN', 'DOCTOR'], action: 'RECALLED' },
    { target: 'CALLED', roles: ['RECEPTIONIST', 'ADMIN', 'DOCTOR'], action: 'CALLED' },
    { target: 'CANCELLED', roles: ['RECEPTIONIST', 'ADMIN'], action: 'CANCELLED' },
  ],
  IN_CONSULTATION: [
    { target: 'COMPLETED', roles: ['DOCTOR', 'ADMIN'], action: 'COMPLETED' },
  ],
  COMPLETED: [],
  CANCELLED: [],
};

const checkInSchema = z.object({
  appointmentId: z.string().optional().nullable(),
  patientId: z.string().optional().nullable(),
  doctorId: z.string().optional().nullable(),
  priority: z.enum(QUEUE_PRIORITIES).default('NORMAL'),
  reason: z.string().max(300).default(''),
});

const callNextSchema = z.object({
  doctorId: z.string().optional().nullable(),
  queueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const transitionQueueSchema = z.object({
  targetStatus: z.enum(QUEUE_STATUSES),
  notes: z.string().max(400).optional(),
  chiefComplaint: z.string().max(500).optional(),
  clinicalNotes: z.string().max(2000).optional(),
  diagnosis: z.string().max(500).optional(),
  followUpPlan: z.string().max(500).optional(),
});

const reorderQueueSchema = z.object({
  entryId: z.string().min(1),
  priority: z.enum(QUEUE_PRIORITIES).optional(),
  direction: z.enum(['UP', 'DOWN']).optional(),
});

function sortQueueEntries<
  T extends {
    status: string;
    priority: string;
    position: number;
    checkedInAt: Date | string;
  },
>(entries: T[]): T[] {
  const statusRank: Record<string, number> = {
    IN_CONSULTATION: 0,
    CALLED: 1,
    WAITING: 2,
    SKIPPED: 3,
    COMPLETED: 4,
    CANCELLED: 5,
  };
  return [...entries].sort((a, b) => {
    const sr = (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9);
    if (sr !== 0) return sr;
    if (a.status === 'WAITING' || a.status === 'CALLED') {
      const pr = (PRIORITY_WEIGHT[a.priority] ?? 2) - (PRIORITY_WEIGHT[b.priority] ?? 2);
      if (pr !== 0) return pr;
    }
    if (a.position !== b.position) return a.position - b.position;
    return new Date(a.checkedInAt).getTime() - new Date(b.checkedInAt).getTime();
  });
}

// GET /api/queue — Live clinic queue board
router.get(
  '/',
  requireAuth,
  requireRole('ADMIN', 'RECEPTIONIST', 'DOCTOR'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const dateStr =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : format(new Date(), 'yyyy-MM-dd');
      const doctorFilter =
        typeof req.query.doctorId === 'string' && req.query.doctorId !== 'all'
          ? req.query.doctorId
          : req.authUser?.role === 'DOCTOR' && req.query.scope === 'mine' && req.authUser.doctorId
          ? req.authUser.doctorId
          : undefined;
      const statusFilter =
        typeof req.query.status === 'string' && req.query.status !== 'all'
          ? req.query.status
          : undefined;

      const [entries, history] = await Promise.all([
        prisma.queueEntry.findMany({
          where: {
            queueDate: dateStr,
            ...(doctorFilter ? { doctorId: doctorFilter } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
          include: {
            patient: {
              select: {
                id: true,
                name: true,
                phone: true,
                email: true,
                dateOfBirth: true,
              },
            },
            doctor: {
              select: { id: true, name: true, specialty: true, room: true },
            },
            visit: {
              include: {
                consultation: true,
              },
            },
            appointment: {
              select: { id: true, time: true, category: true, status: true },
            },
          },
        }),
        prisma.queueHistory.findMany({
          where: {
            queueEntry: { queueDate: dateStr },
          },
          orderBy: { createdAt: 'desc' },
          take: 40,
          include: {
            queueEntry: {
              select: {
                queueNumber: true,
                patient: { select: { name: true } },
              },
            },
          },
        }),
      ]);

      const sorted = sortQueueEntries(entries);

      const waits = entries
        .map((e) => e.waitingMinutes)
        .filter((w): w is number => typeof w === 'number');
      const averageWaitMinutes =
        waits.length > 0
          ? Math.round(waits.reduce((sum, w) => sum + w, 0) / waits.length)
          : 0;

      res.json({
        date: dateStr,
        entries: sorted,
        summary: {
          waiting: entries.filter((e) => e.status === 'WAITING').length,
          called: entries.filter((e) => e.status === 'CALLED').length,
          inConsultation: entries.filter((e) => e.status === 'IN_CONSULTATION').length,
          completed: entries.filter((e) => e.status === 'COMPLETED').length,
          skipped: entries.filter((e) => e.status === 'SKIPPED').length,
          cancelled: entries.filter((e) => e.status === 'CANCELLED').length,
          averageWaitMinutes,
        },
        history,
      });
    } catch (error) {
      console.error('Get queue error:', error);
      res.status(500).json({ error: 'Failed to load clinic queue' });
    }
  }
);

// GET /api/queue/my-status — Patient-scoped own queue position ONLY
router.get(
  '/my-status',
  requireAuth,
  requireRole('PATIENT'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = req.authUser?.patientId;
      if (!patientId) {
        res.status(403).json({ error: 'Patient profile is not linked' });
        return;
      }

      const todayStr = format(new Date(), 'yyyy-MM-dd');
      const myEntries = await prisma.queueEntry.findMany({
        where: { patientId, queueDate: todayStr },
        orderBy: { checkedInAt: 'desc' },
        include: {
          doctor: {
            select: { id: true, name: true, specialty: true, room: true },
          },
          appointment: {
            select: { id: true, date: true, time: true, category: true },
          },
        },
      });

      const activeEntry =
        myEntries.find((e) =>
          ['WAITING', 'CALLED', 'IN_CONSULTATION', 'SKIPPED'].includes(e.status)
        ) ??
        myEntries[0] ??
        null;

      if (!activeEntry) {
        res.json({ entry: null, patientsAhead: 0 });
        return;
      }

      let patientsAhead = 0;
      if (activeEntry.status === 'WAITING') {
        const waitingSameScope = await prisma.queueEntry.findMany({
          where: {
            queueDate: todayStr,
            status: { in: ['WAITING', 'CALLED'] },
            ...(activeEntry.doctorId ? { doctorId: activeEntry.doctorId } : {}),
          },
          select: {
            id: true,
            status: true,
            priority: true,
            position: true,
            checkedInAt: true,
          },
        });
        const ordered = sortQueueEntries(waitingSameScope);
        const idx = ordered.findIndex((e) => e.id === activeEntry.id);
        patientsAhead = idx > 0 ? idx : 0;
      }

      res.json({
        entry: {
          id: activeEntry.id,
          queueNumber: activeEntry.queueNumber,
          queueDate: activeEntry.queueDate,
          priority: activeEntry.priority,
          position: activeEntry.position,
          status: activeEntry.status,
          isWalkIn: activeEntry.isWalkIn,
          reason: activeEntry.reason,
          checkedInAt: activeEntry.checkedInAt,
          calledAt: activeEntry.calledAt,
          consultationStartAt: activeEntry.consultationStartAt,
          completedAt: activeEntry.completedAt,
          waitingMinutes: activeEntry.waitingMinutes,
          doctor: activeEntry.doctor,
          appointment: activeEntry.appointment,
        },
        patientsAhead,
      });
    } catch (error) {
      console.error('Patient queue status error:', error);
      res.status(500).json({ error: 'Failed to load queue status' });
    }
  }
);

// POST /api/queue/check-in — Check in scheduled appointment OR walk-in patient
router.post(
  '/check-in',
  requireAuth,
  requireRole('RECEPTIONIST', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = checkInSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid check-in request' });
        return;
      }

      const todayStr = format(new Date(), 'yyyy-MM-dd');
      const now = new Date();

      const createdEntry = await prisma.$transaction(async (tx) => {
        let patientId: string;
        let doctorId: string;
        let appointmentId: string | null = null;
        let visitId: string;
        let queueDate = todayStr;
        let isWalkIn = false;
        let reason = parsed.data.reason.trim();

        if (parsed.data.appointmentId) {
          const apt = await tx.appointment.findUnique({
            where: { id: parsed.data.appointmentId },
            include: { patient: true, doctor: true, visit: true },
          });
          if (!apt) {
            throw Object.assign(new Error('Appointment not found'), { statusCode: 404 });
          }
          if (apt.status === 'CANCELLED' || apt.status === 'NO_SHOW' || apt.status === 'COMPLETED') {
            throw Object.assign(
              new Error(`Cannot check in a ${apt.status} appointment`),
              { statusCode: 400 }
            );
          }

          if (apt.visit) {
            const existingQueue = await tx.queueEntry.findUnique({
              where: { visitId: apt.visit.id },
            });
            if (existingQueue) {
              throw Object.assign(
                new Error(
                  `This appointment already has queue number ${existingQueue.queueNumber} (${existingQueue.status})`
                ),
                { statusCode: 409 }
              );
            }
          }

          patientId = apt.patientId;
          doctorId = parsed.data.doctorId || apt.doctorId;
          appointmentId = apt.id;
          queueDate = apt.date;
          reason = reason || apt.category;

          const visit = apt.visit
            ? await tx.patientVisit.update({
                where: { id: apt.visit.id },
                data: {
                  flowStatus: 'WAITING',
                  checkedInAt: apt.visit.checkedInAt ?? now,
                  doctorId,
                },
              })
            : await tx.patientVisit.create({
                data: {
                  appointmentId: apt.id,
                  patientId,
                  doctorId,
                  visitType: 'APPOINTMENT',
                  isWalkIn: false,
                  flowStatus: 'WAITING',
                  checkedInAt: now,
                },
              });

          if (apt.status === 'SCHEDULED') {
            await tx.appointment.update({
              where: { id: apt.id },
              data: { status: 'CONFIRMED', updatedById: req.authUser?.id },
            });
          }

          visitId = visit.id;
        } else {
          // Walk-in check-in
          if (!parsed.data.patientId) {
            throw Object.assign(
              new Error('Select a patient or appointment to check into the queue'),
              { statusCode: 400 }
            );
          }
          const patient = await tx.patient.findUnique({
            where: { id: parsed.data.patientId },
          });
          if (!patient || patient.status === 'Archived') {
            throw Object.assign(new Error('Active patient not found'), { statusCode: 404 });
          }

          const resolvedDoctorId = parsed.data.doctorId || patient.assignedDoctorId;
          if (!resolvedDoctorId) {
            throw Object.assign(
              new Error('Select an attending doctor for the walk-in patient'),
              { statusCode: 400 }
            );
          }
          const doctor = await tx.doctor.findUnique({ where: { id: resolvedDoctorId } });
          if (!doctor) {
            throw Object.assign(new Error('Selected doctor not found'), { statusCode: 404 });
          }

          // Prevent duplicate active queue entry for same patient on same date
          const activeDuplicate = await tx.queueEntry.findFirst({
            where: {
              patientId: patient.id,
              queueDate,
              status: { in: ['WAITING', 'CALLED', 'IN_CONSULTATION', 'SKIPPED'] },
            },
          });
          if (activeDuplicate) {
            throw Object.assign(
              new Error(
                `${patient.name} is already active in today's queue (${activeDuplicate.queueNumber})`
              ),
              { statusCode: 409 }
            );
          }

          patientId = patient.id;
          doctorId = doctor.id;
          isWalkIn = true;
          reason = reason || 'Walk-in consultation';

          const visit = await tx.patientVisit.create({
            data: {
              patientId,
              doctorId,
              visitType: 'WALK_IN',
              isWalkIn: true,
              flowStatus: 'WAITING',
              expectedAt: now,
              checkedInAt: now,
            },
          });
          visitId = visit.id;
        }

        // Prevent duplicate active queue entry for same patient on queueDate
        const sameDayActive = await tx.queueEntry.findFirst({
          where: {
            patientId,
            queueDate,
            status: { in: ['WAITING', 'CALLED', 'IN_CONSULTATION', 'SKIPPED'] },
          },
        });
        if (sameDayActive) {
          throw Object.assign(
            new Error(`Patient already has active queue ticket ${sameDayActive.queueNumber}`),
            { statusCode: 409 }
          );
        }

        const existingForDate = await tx.queueEntry.findMany({
          where: { queueDate },
          select: { position: true, queueNumber: true },
        });
        const nextSeq = existingForDate.length + 1;
        const maxPos = existingForDate.reduce((m, e) => Math.max(m, e.position), 0);
        const queueNumber = `Q-${String(nextSeq).padStart(3, '0')}`;

        const entry = await tx.queueEntry.create({
          data: {
            queueNumber,
            queueDate,
            patientId,
            doctorId,
            visitId,
            appointmentId,
            priority: parsed.data.priority,
            position: maxPos + 1,
            status: 'WAITING',
            isWalkIn,
            reason,
            checkedInAt: now,
            createdById: req.authUser?.id,
          },
          include: {
            patient: { select: { id: true, name: true, phone: true, email: true } },
            doctor: { select: { id: true, name: true, specialty: true, room: true } },
          },
        });

        await tx.queueHistory.create({
          data: {
            queueEntryId: entry.id,
            fromStatus: null,
            toStatus: 'WAITING',
            action: 'CHECKED_IN',
            actorId: req.authUser?.id,
            actorName: req.authUser?.name ?? 'Reception',
            notes: isWalkIn ? `Walk-in check-in (${reason})` : `Appointment check-in (${reason})`,
          },
        });

        await tx.patientNotification.create({
          data: {
            patientId,
            type: 'QUEUE',
            title: `Checked into clinic queue (${entry.queueNumber})`,
            message: `Your queue number is ${entry.queueNumber} for ${entry.doctor?.name ?? 'your consultation'}.`,
            queueEntryId: entry.id,
            actionRoute: 'queue',
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'QUEUE_CHECK_IN',
            entityType: 'QueueEntry',
            entityId: entry.id,
            details: `${entry.queueNumber} — ${entry.patient.name} (${entry.priority}, ${
              isWalkIn ? 'Walk-in' : 'Appointment'
            })`,
          },
          tx
        );

        return entry;
      });

      res.status(201).json({ entry: createdEntry });
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status) {
        res.status(status).json({ error: (error as Error).message });
        return;
      }
      console.error('Queue check-in error:', error);
      res.status(500).json({ error: 'Failed to check patient into queue' });
    }
  }
);

// POST /api/queue/call-next — Call next waiting patient
router.post(
  '/call-next',
  requireAuth,
  requireRole('RECEPTIONIST', 'ADMIN', 'DOCTOR'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = callNextSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid call-next payload' });
        return;
      }

      const queueDate = parsed.data.queueDate ?? format(new Date(), 'yyyy-MM-dd');
      const doctorId =
        parsed.data.doctorId ??
        (req.authUser?.role === 'DOCTOR' ? req.authUser.doctorId : undefined) ??
        undefined;

      const waiting = await prisma.queueEntry.findMany({
        where: {
          queueDate,
          status: 'WAITING',
          ...(doctorId ? { doctorId } : {}),
        },
        include: {
          patient: { select: { id: true, name: true } },
          doctor: { select: { id: true, name: true, room: true } },
        },
      });

      const nextEntry = sortQueueEntries(waiting)[0];
      if (!nextEntry) {
        res.status(404).json({ error: 'No waiting patients available in this queue' });
        return;
      }

      const now = new Date();
      const updated = await prisma.$transaction(async (tx) => {
        const entry = await tx.queueEntry.update({
          where: { id: nextEntry.id },
          data: { status: 'CALLED', calledAt: now },
          include: {
            patient: { select: { id: true, name: true, phone: true } },
            doctor: { select: { id: true, name: true, specialty: true, room: true } },
          },
        });

        await tx.queueHistory.create({
          data: {
            queueEntryId: entry.id,
            fromStatus: 'WAITING',
            toStatus: 'CALLED',
            action: 'CALLED',
            actorId: req.authUser?.id,
            actorName: req.authUser?.name ?? 'Clinic Staff',
            notes: `Called to ${entry.doctor?.room ?? 'consultation room'}`,
          },
        });

        await tx.patientNotification.create({
          data: {
            patientId: entry.patientId,
            type: 'QUEUE',
            title: `Queue number ${entry.queueNumber} called`,
            message: `Please proceed to ${entry.doctor?.room ?? 'your consultation room'} to see ${entry.doctor?.name ?? 'your doctor'}.`,
            queueEntryId: entry.id,
            actionRoute: 'queue',
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'QUEUE_CALLED_NEXT',
            entityType: 'QueueEntry',
            entityId: entry.id,
            details: `${entry.queueNumber} — ${entry.patient.name}`,
          },
          tx
        );

        return entry;
      });

      res.json({ entry: updated });
    } catch (error) {
      console.error('Call next queue error:', error);
      res.status(500).json({ error: 'Failed to call next patient' });
    }
  }
);

// POST /api/queue/:id/transition — Update queue entry status & sync PatientVisit/Consultation
router.post(
  '/:id/transition',
  requireAuth,
  requireRole('RECEPTIONIST', 'ADMIN', 'DOCTOR'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const parsed = transitionQueueSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid transition payload' });
        return;
      }

      const existing = await prisma.queueEntry.findUnique({
        where: { id },
        include: {
          patient: true,
          doctor: true,
          visit: { include: { consultation: true } },
          appointment: true,
        },
      });
      if (!existing) {
        res.status(404).json({ error: 'Queue entry not found' });
        return;
      }

      const currentStatus = existing.status as QueueStatus;
      const targetStatus = parsed.data.targetStatus as QueueStatus;
      const rule = ALLOWED_QUEUE_TRANSITIONS[currentStatus]?.find(
        (r) => r.target === targetStatus
      );
      if (!rule) {
        res.status(400).json({
          error: `Invalid queue transition: ${currentStatus} -> ${targetStatus}`,
        });
        return;
      }

      if (!req.authUser || !rule.roles.includes(req.authUser.role)) {
        res.status(403).json({
          error: `Only ${rule.roles.join(' or ')} may move queue from ${currentStatus} to ${targetStatus}`,
        });
        return;
      }

      if (
        req.authUser.role === 'DOCTOR' &&
        req.authUser.doctorId &&
        existing.doctorId &&
        existing.doctorId !== req.authUser.doctorId
      ) {
        res.status(403).json({
          error: 'Doctors can only manage queue entries assigned to them',
        });
        return;
      }

      const now = new Date();
      const updated = await prisma.$transaction(async (tx) => {
        let waitingMinutes = existing.waitingMinutes;
        if (targetStatus === 'IN_CONSULTATION') {
          waitingMinutes = Math.max(
            0,
            Math.round((now.getTime() - existing.checkedInAt.getTime()) / 60000)
          );
        }

        const entry = await tx.queueEntry.update({
          where: { id },
          data: {
            status: targetStatus,
            ...(targetStatus === 'CALLED' ? { calledAt: now } : {}),
            ...(targetStatus === 'IN_CONSULTATION'
              ? { consultationStartAt: now, waitingMinutes }
              : {}),
            ...(targetStatus === 'COMPLETED' ? { completedAt: now } : {}),
          },
          include: {
            patient: { select: { id: true, name: true, phone: true, email: true } },
            doctor: { select: { id: true, name: true, specialty: true, room: true } },
          },
        });

        // Sync PatientVisit & Consultation
        if (targetStatus === 'IN_CONSULTATION' || targetStatus === 'COMPLETED') {
          const nextFlow = targetStatus === 'COMPLETED' ? 'SEEN' : 'IN_CONSULTATION';
          await tx.patientVisit.update({
            where: { id: existing.visitId },
            data: {
              flowStatus: nextFlow,
              ...(targetStatus === 'IN_CONSULTATION'
                ? { consultationStartAt: now, waitingMinutes }
                : {}),
              ...(targetStatus === 'COMPLETED' ? { completedAt: now } : {}),
            },
          });

          if (existing.doctorId) {
            await tx.consultation.upsert({
              where: { visitId: existing.visitId },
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
                ...(targetStatus === 'COMPLETED' ? { completedAt: now } : {}),
              },
              create: {
                visitId: existing.visitId,
                appointmentId: existing.appointmentId ?? null,
                doctorId: existing.doctorId,
                patientId: existing.patientId,
                chiefComplaint:
                  parsed.data.chiefComplaint || existing.reason || 'Clinical evaluation',
                clinicalNotes: parsed.data.clinicalNotes ?? '',
                diagnosis: parsed.data.diagnosis ?? '',
                followUpPlan: parsed.data.followUpPlan ?? '',
                startedAt: now,
                completedAt: targetStatus === 'COMPLETED' ? now : null,
              },
            });
          }

          if (existing.appointmentId && targetStatus === 'COMPLETED') {
            await tx.appointment.update({
              where: { id: existing.appointmentId },
              data: { status: 'COMPLETED', updatedById: req.authUser?.id },
            });
          }
        }

        await tx.queueHistory.create({
          data: {
            queueEntryId: entry.id,
            fromStatus: currentStatus,
            toStatus: targetStatus,
            action: rule.action,
            actorId: req.authUser?.id,
            actorName: req.authUser?.name ?? 'Clinic Staff',
            notes: parsed.data.notes?.trim() ?? '',
          },
        });

        if (targetStatus === 'CALLED' || targetStatus === 'IN_CONSULTATION' || targetStatus === 'COMPLETED') {
          const titleMap: Record<string, string> = {
            CALLED: `Queue ${entry.queueNumber} called`,
            IN_CONSULTATION: `Consultation started (${entry.queueNumber})`,
            COMPLETED: `Visit completed (${entry.queueNumber})`,
          };
          const msgMap: Record<string, string> = {
            CALLED: `Please proceed to ${entry.doctor?.room ?? 'the consultation room'} to see ${entry.doctor?.name ?? 'your doctor'}.`,
            IN_CONSULTATION: `Your consultation with ${entry.doctor?.name ?? 'your doctor'} is now underway.`,
            COMPLETED: `Your clinic visit has been completed. You can now submit visit feedback from your portal.`,
          };
          await tx.patientNotification.create({
            data: {
              patientId: entry.patientId,
              type: 'QUEUE',
              title: titleMap[targetStatus],
              message: msgMap[targetStatus],
              queueEntryId: entry.id,
              actionRoute: targetStatus === 'COMPLETED' ? 'feedback' : 'queue',
            },
          });
        }

        await writeAuditLog(
          {
            actor: req.authUser,
            action: `QUEUE_${rule.action}`,
            entityType: 'QueueEntry',
            entityId: entry.id,
            details: `${entry.queueNumber} (${entry.patient.name}): ${currentStatus} -> ${targetStatus}`,
          },
          tx
        );

        return entry;
      });

      res.json({ entry: updated });
    } catch (error) {
      console.error('Queue transition error:', error);
      res.status(500).json({ error: 'Failed to update queue status' });
    }
  }
);

// POST /api/queue/reorder — Change priority or swap waiting queue position
router.post(
  '/reorder',
  requireAuth,
  requireRole('RECEPTIONIST', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = reorderQueueSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid queue reorder payload' });
        return;
      }

      const target = await prisma.queueEntry.findUnique({
        where: { id: parsed.data.entryId },
        include: { patient: { select: { name: true } } },
      });
      if (!target) {
        res.status(404).json({ error: 'Queue entry not found' });
        return;
      }
      if (!['WAITING', 'CALLED', 'SKIPPED'].includes(target.status)) {
        res.status(400).json({ error: 'Only active waiting entries can be reprioritized' });
        return;
      }

      await prisma.$transaction(async (tx) => {
        const changes: string[] = [];

        if (parsed.data.priority && parsed.data.priority !== target.priority) {
          await tx.queueEntry.update({
            where: { id: target.id },
            data: { priority: parsed.data.priority },
          });
          changes.push(`priority ${target.priority} -> ${parsed.data.priority}`);
        }

        if (parsed.data.direction) {
          const sameGroup = await tx.queueEntry.findMany({
            where: {
              queueDate: target.queueDate,
              status: target.status,
              priority: parsed.data.priority ?? target.priority,
            },
            orderBy: { position: 'asc' },
          });
          const idx = sameGroup.findIndex((e) => e.id === target.id);
          const swapIdx = parsed.data.direction === 'UP' ? idx - 1 : idx + 1;
          if (idx >= 0 && swapIdx >= 0 && swapIdx < sameGroup.length) {
            const other = sameGroup[swapIdx];
            await tx.queueEntry.update({
              where: { id: target.id },
              data: { position: other.position },
            });
            await tx.queueEntry.update({
              where: { id: other.id },
              data: { position: target.position },
            });
            changes.push(`moved ${parsed.data.direction.toLowerCase()}`);
          }
        }

        await tx.queueHistory.create({
          data: {
            queueEntryId: target.id,
            fromStatus: target.status,
            toStatus: target.status,
            action: 'REORDERED',
            actorId: req.authUser?.id,
            actorName: req.authUser?.name ?? 'Reception',
            notes: changes.join(', ') || 'Queue order updated',
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'QUEUE_REORDERED',
            entityType: 'QueueEntry',
            entityId: target.id,
            details: `${target.queueNumber} (${target.patient.name}): ${changes.join(', ')}`,
          },
          tx
        );
      });

      res.json({ success: true });
    } catch (error) {
      console.error('Queue reorder error:', error);
      res.status(500).json({ error: 'Failed to reorder queue entry' });
    }
  }
);

export default router;

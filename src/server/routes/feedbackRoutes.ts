import { Router } from 'express';
import { format } from 'date-fns';
import { z } from 'zod';
import { prisma } from '../db.ts';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { writeAuditLog } from '../audit.ts';

const router = Router();

const FEEDBACK_EDIT_WINDOW_HOURS = 48;

const createFeedbackSchema = z.object({
  visitId: z.string().min(1),
  overallRating: z.coerce.number().int().min(1).max(5),
  doctorRating: z.coerce.number().int().min(1).max(5).optional().nullable(),
  receptionRating: z.coerce.number().int().min(1).max(5),
  waitingTimeRating: z.coerce.number().int().min(1).max(5),
  comments: z.string().max(1500).default(''),
  isAnonymousToDoctors: z.boolean().default(false),
});

const patientUpdateFeedbackSchema = z.object({
  overallRating: z.coerce.number().int().min(1).max(5).optional(),
  doctorRating: z.coerce.number().int().min(1).max(5).optional().nullable(),
  receptionRating: z.coerce.number().int().min(1).max(5).optional(),
  waitingTimeRating: z.coerce.number().int().min(1).max(5).optional(),
  comments: z.string().max(1500).optional(),
  isAnonymousToDoctors: z.boolean().optional(),
});

const adminUpdateFeedbackSchema = z.object({
  adminNotes: z.string().max(1500),
});

// GET /api/feedback — Admin full analytics + feedback list; Doctor scoped own consultations (respecting anonymity)
router.get(
  '/',
  requireAuth,
  requireRole('ADMIN', 'DOCTOR'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const isDoctor = req.authUser?.role === 'DOCTOR';
      if (isDoctor && !req.authUser?.doctorId) {
        res.status(403).json({ error: 'Doctor profile is not linked' });
        return;
      }

      const doctorFilter = isDoctor
        ? req.authUser!.doctorId!
        : typeof req.query.doctorId === 'string' && req.query.doctorId !== 'all'
        ? req.query.doctorId
        : undefined;
      const fromDate =
        typeof req.query.fromDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.fromDate)
          ? req.query.fromDate
          : undefined;
      const toDate =
        typeof req.query.toDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.toDate)
          ? req.query.toDate
          : undefined;
      const ratingFilter =
        typeof req.query.rating === 'string' && /^[1-5]$/.test(req.query.rating)
          ? Number(req.query.rating)
          : undefined;
      const search =
        typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

      const allFeedbacks = await prisma.patientFeedback.findMany({
        where: {
          ...(doctorFilter ? { doctorId: doctorFilter } : {}),
          ...(ratingFilter ? { overallRating: ratingFilter } : {}),
          ...(fromDate || toDate
            ? {
                submittedAt: {
                  ...(fromDate ? { gte: new Date(`${fromDate}T00:00:00.000Z`) } : {}),
                  ...(toDate ? { lte: new Date(`${toDate}T23:59:59.999Z`) } : {}),
                },
              }
            : {}),
        },
        orderBy: { submittedAt: 'desc' },
        include: {
          patient: { select: { id: true, name: true, email: true } },
          doctor: { select: { id: true, name: true, specialty: true } },
          appointment: { select: { id: true, date: true, time: true, category: true } },
          visit: { select: { id: true, visitType: true, completedAt: true } },
          reviewedBy: { select: { id: true, name: true } },
        },
      });

      const filtered = search
        ? allFeedbacks.filter(
            (f) =>
              f.comments.toLowerCase().includes(search) ||
              (f.doctor?.name.toLowerCase().includes(search) ?? false) ||
              (!isDoctor || !f.isAnonymousToDoctors
                ? f.patient.name.toLowerCase().includes(search)
                : false)
          )
        : allFeedbacks;

      const sanitized = filtered.map((f) => {
        if (isDoctor) {
          return {
            id: f.id,
            visitId: f.visitId,
            doctorId: f.doctorId,
            doctor: f.doctor,
            appointment: f.appointment,
            visit: f.visit,
            overallRating: f.overallRating,
            doctorRating: f.doctorRating,
            receptionRating: f.receptionRating,
            waitingTimeRating: f.waitingTimeRating,
            comments: f.comments,
            isAnonymousToDoctors: f.isAnonymousToDoctors,
            submittedAt: f.submittedAt,
            patientName: f.isAnonymousToDoctors ? 'Anonymous Patient' : f.patient.name,
            adminNotes: '',
          };
        }
        return {
          ...f,
          patientName: f.patient.name,
        };
      });

      const total = filtered.length;
      const avg = (nums: number[]) =>
        nums.length > 0
          ? Number((nums.reduce((s, n) => s + n, 0) / nums.length).toFixed(2))
          : 0;

      const doctorRatings = filtered
        .map((f) => f.doctorRating)
        .filter((r): r is number => typeof r === 'number');

      const ratingDistribution = [5, 4, 3, 2, 1].map((stars) => {
        const count = filtered.filter((f) => f.overallRating === stars).length;
        return {
          stars,
          label: `${stars} Star${stars === 1 ? '' : 's'}`,
          count,
          percentage: total > 0 ? Math.round((count / total) * 100) : 0,
        };
      });

      const trendMap = new Map<string, { total: number; sum: number }>();
      for (const f of [...filtered].reverse()) {
        const dayKey = format(f.submittedAt, 'yyyy-MM-dd');
        const cur = trendMap.get(dayKey) ?? { total: 0, sum: 0 };
        cur.total += 1;
        cur.sum += f.overallRating;
        trendMap.set(dayKey, cur);
      }
      const trendSeries = Array.from(trendMap.entries()).map(([date, stats]) => ({
        date,
        averageRating: Number((stats.sum / stats.total).toFixed(2)),
        submissions: stats.total,
      }));

      const doctorMap = new Map<
        string,
        { doctorId: string; doctorName: string; specialty: string; ratings: number[]; overall: number[] }
      >();
      if (!isDoctor) {
        for (const f of filtered) {
          if (!f.doctor) continue;
          const entry = doctorMap.get(f.doctor.id) ?? {
            doctorId: f.doctor.id,
            doctorName: f.doctor.name,
            specialty: f.doctor.specialty,
            ratings: [],
            overall: [],
          };
          if (typeof f.doctorRating === 'number') entry.ratings.push(f.doctorRating);
          entry.overall.push(f.overallRating);
          doctorMap.set(f.doctor.id, entry);
        }
      }

      const doctorBreakdown = Array.from(doctorMap.values()).map((d) => ({
        doctorId: d.doctorId,
        doctorName: d.doctorName,
        specialty: d.specialty,
        count: d.overall.length,
        averageDoctorRating: avg(d.ratings),
        averageOverallRating: avg(d.overall),
      }));

      res.json({
        feedbacks: sanitized,
        analytics: {
          totalSubmissions: total,
          averageOverall: avg(filtered.map((f) => f.overallRating)),
          averageDoctor: avg(doctorRatings),
          averageReception: avg(filtered.map((f) => f.receptionRating)),
          averageWaitingTime: avg(filtered.map((f) => f.waitingTimeRating)),
          ratingDistribution,
          trendSeries,
          doctorBreakdown,
        },
      });
    } catch (error) {
      console.error('List feedback error:', error);
      res.status(500).json({ error: 'Failed to load patient feedback' });
    }
  }
);

// GET /api/feedback/my — Patient's submitted feedback + completed visits eligible for rating
router.get(
  '/my',
  requireAuth,
  requireRole('PATIENT'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = req.authUser?.patientId;
      if (!patientId) {
        res.status(403).json({ error: 'Patient profile is not linked' });
        return;
      }

      const [feedbacks, completedVisits] = await Promise.all([
        prisma.patientFeedback.findMany({
          where: { patientId },
          orderBy: { submittedAt: 'desc' },
          include: {
            doctor: { select: { id: true, name: true, specialty: true } },
            appointment: { select: { id: true, date: true, time: true, category: true } },
            visit: { select: { id: true, visitType: true, completedAt: true } },
          },
        }),
        prisma.patientVisit.findMany({
          where: {
            patientId,
            feedback: null,
            OR: [{ flowStatus: 'SEEN' }, { appointment: { status: 'COMPLETED' } }],
          },
          orderBy: { completedAt: 'desc' },
          include: {
            doctor: { select: { id: true, name: true, specialty: true } },
            appointment: { select: { id: true, date: true, time: true, category: true } },
          },
        }),
      ]);

      res.json({ feedbacks, eligibleVisits: completedVisits });
    } catch (error) {
      console.error('My feedback error:', error);
      res.status(500).json({ error: 'Failed to load your feedback history' });
    }
  }
);

// POST /api/feedback — Patient submits feedback for a completed visit (single per visit)
router.post(
  '/',
  requireAuth,
  requireRole('PATIENT'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = req.authUser?.patientId;
      if (!patientId) {
        res.status(403).json({ error: 'Patient profile is not linked' });
        return;
      }

      const parsed = createFeedbackSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid feedback submission' });
        return;
      }

      const visit = await prisma.patientVisit.findUnique({
        where: { id: parsed.data.visitId },
        include: { appointment: true, feedback: true, doctor: true },
      });

      if (!visit) {
        res.status(404).json({ error: 'Visit record not found' });
        return;
      }
      if (visit.patientId !== patientId) {
        res.status(403).json({ error: 'You may only submit feedback for your own clinic visits' });
        return;
      }
      const isCompleted =
        visit.flowStatus === 'SEEN' || visit.appointment?.status === 'COMPLETED';
      if (!isCompleted) {
        res.status(400).json({
          error: 'Feedback can only be submitted after your visit has been completed',
        });
        return;
      }
      if (visit.feedback) {
        res.status(409).json({
          error: 'Feedback has already been submitted for this completed visit',
        });
        return;
      }

      const feedback = await prisma.$transaction(async (tx) => {
        const created = await tx.patientFeedback.create({
          data: {
            patientId,
            visitId: visit.id,
            appointmentId: visit.appointmentId ?? null,
            doctorId: visit.doctorId,
            overallRating: parsed.data.overallRating,
            doctorRating: parsed.data.doctorRating ?? null,
            receptionRating: parsed.data.receptionRating,
            waitingTimeRating: parsed.data.waitingTimeRating,
            comments: parsed.data.comments.trim(),
            isAnonymousToDoctors: parsed.data.isAnonymousToDoctors,
          },
          include: {
            doctor: { select: { id: true, name: true, specialty: true } },
            appointment: { select: { id: true, date: true, time: true, category: true } },
          },
        });

        await tx.patientNotification.create({
          data: {
            patientId,
            type: 'FEEDBACK',
            title: 'Thank you for your visit feedback',
            message: `We received your ${created.overallRating}-star review for your consultation with ${visit.doctor.name}.`,
            actionRoute: 'feedback',
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'PATIENT_FEEDBACK_SUBMITTED',
            entityType: 'PatientFeedback',
            entityId: created.id,
            details: `Visit ${visit.id} rated ${created.overallRating}/5`,
          },
          tx
        );

        return created;
      });

      res.status(201).json({ feedback });
    } catch (error) {
      console.error('Submit feedback error:', error);
      res.status(500).json({ error: 'Failed to submit feedback' });
    }
  }
);

// PATCH /api/feedback/:id — Patient edit within 48h OR Admin review note
router.patch(
  '/:id',
  requireAuth,
  requireRole('PATIENT', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.patientFeedback.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ error: 'Feedback entry not found' });
        return;
      }

      if (req.authUser?.role === 'PATIENT') {
        if (!req.authUser.patientId || existing.patientId !== req.authUser.patientId) {
          res.status(403).json({ error: 'Access denied to another patient feedback' });
          return;
        }
        const hoursElapsed =
          (Date.now() - existing.submittedAt.getTime()) / (1000 * 60 * 60);
        if (hoursElapsed > FEEDBACK_EDIT_WINDOW_HOURS) {
          res.status(400).json({
            error: `Feedback can only be edited within ${FEEDBACK_EDIT_WINDOW_HOURS} hours of submission`,
          });
          return;
        }
        const parsed = patientUpdateFeedbackSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid feedback update' });
          return;
        }

        const updated = await prisma.$transaction(async (tx) => {
          const fb = await tx.patientFeedback.update({
            where: { id },
            data: {
              ...(parsed.data.overallRating !== undefined
                ? { overallRating: parsed.data.overallRating }
                : {}),
              ...(parsed.data.doctorRating !== undefined
                ? { doctorRating: parsed.data.doctorRating }
                : {}),
              ...(parsed.data.receptionRating !== undefined
                ? { receptionRating: parsed.data.receptionRating }
                : {}),
              ...(parsed.data.waitingTimeRating !== undefined
                ? { waitingTimeRating: parsed.data.waitingTimeRating }
                : {}),
              ...(parsed.data.comments !== undefined
                ? { comments: parsed.data.comments.trim() }
                : {}),
              ...(parsed.data.isAnonymousToDoctors !== undefined
                ? { isAnonymousToDoctors: parsed.data.isAnonymousToDoctors }
                : {}),
            },
          });
          await writeAuditLog(
            {
              actor: req.authUser,
              action: 'PATIENT_FEEDBACK_UPDATED',
              entityType: 'PatientFeedback',
              entityId: id,
              details: `Updated rating to ${fb.overallRating}/5`,
            },
            tx
          );
          return fb;
        });
        res.json({ feedback: updated });
        return;
      }

      // ADMIN review notes
      const parsed = adminUpdateFeedbackSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid admin review note' });
        return;
      }

      const updated = await prisma.$transaction(async (tx) => {
        const fb = await tx.patientFeedback.update({
          where: { id },
          data: {
            adminNotes: parsed.data.adminNotes.trim(),
            reviewedById: req.authUser?.id,
            reviewedAt: new Date(),
          },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'ADMIN_FEEDBACK_REVIEWED',
            entityType: 'PatientFeedback',
            entityId: id,
            details: 'Recorded internal quality review note',
          },
          tx
        );
        return fb;
      });

      res.json({ feedback: updated });
    } catch (error) {
      console.error('Update feedback error:', error);
      res.status(500).json({ error: 'Failed to update feedback' });
    }
  }
);

export default router;

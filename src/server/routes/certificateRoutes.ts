import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { format } from 'date-fns';
import { z } from 'zod';
import { prisma } from '../db.ts';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { writeAuditLog } from '../audit.ts';
import { generateClinicalPdf } from '../pdfGenerator.ts';

const router = Router();

const PRIVATE_CERT_STORAGE_DIR = path.resolve(
  process.cwd(),
  'storage/medical-certificates'
);
fs.mkdirSync(PRIVATE_CERT_STORAGE_DIR, { recursive: true });

export const CERTIFICATE_TEMPLATES = [
  {
    type: 'SICK_LEAVE',
    label: 'Sick Leave Certificate',
    defaultTitle: 'Medical Certificate for Sick Leave',
    defaultStatement:
      'Following clinical examination at the clinic, the above-named patient is medically advised to rest and refrain from work or regular duties for the specified recovery period.',
  },
  {
    type: 'FITNESS_FOR_WORK',
    label: 'Fitness for Work Certificate',
    defaultTitle: 'Certificate of Medical Fitness for Work',
    defaultStatement:
      'Based on today’s medical assessment, the above-named patient is clinically fit to resume normal occupational duties without medical restrictions.',
  },
  {
    type: 'SCHOOL_EXCUSE',
    label: 'School Medical Excuse',
    defaultTitle: 'Student Medical Excuse Certificate',
    defaultStatement:
      'This certifies that the student named above was evaluated medically at the clinic and is excused from classes/physical activities for the period stated.',
  },
  {
    type: 'MEDICAL_ATTENDANCE',
    label: 'Medical Attendance Certificate',
    defaultTitle: 'Certificate of Medical Attendance',
    defaultStatement:
      'This confirms that the patient named above attended the clinic for a scheduled medical consultation and clinical evaluation on the date listed.',
  },
  {
    type: 'CUSTOM',
    label: 'Custom Medical Certificate',
    defaultTitle: 'Official Medical Certificate',
    defaultStatement: '',
  },
] as const;

const createCertificateSchema = z.object({
  patientId: z.string().min(1),
  visitId: z.string().optional().nullable(),
  consultationId: z.string().optional().nullable(),
  appointmentId: z.string().optional().nullable(),
  templateType: z
    .enum([
      'SICK_LEAVE',
      'FITNESS_FOR_WORK',
      'SCHOOL_EXCUSE',
      'MEDICAL_ATTENDANCE',
      'CUSTOM',
    ])
    .default('SICK_LEAVE'),
  title: z.string().min(3).max(160),
  consultationDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Consultation date must be YYYY-MM-DD'),
  issueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Issue date must be YYYY-MM-DD')
    .optional(),
  restDays: z.coerce.number().int().min(0).max(365).optional().nullable(),
  absenceFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable()
    .or(z.literal('')),
  absenceTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable()
    .or(z.literal('')),
  medicalStatement: z.string().min(10).max(2000),
  doctorProfessionalDetails: z.string().max(300).optional(),
  signatureText: z.string().min(2).max(160).optional(),
});

function sanitizePdfFilename(raw: string): string {
  const base = path.basename(raw).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.toLowerCase().endsWith('.pdf') ? base : `${base || 'certificate'}.pdf`;
}

// GET /api/certificates/templates
router.get(
  '/templates',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  (_req, res) => {
    res.json({ templates: CERTIFICATE_TEMPLATES });
  }
);

// GET /api/certificates — Role-scoped listing
router.get(
  '/',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN', 'PATIENT'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const isPatient = req.authUser?.role === 'PATIENT';
      if (isPatient && !req.authUser?.patientId) {
        res.status(403).json({ error: 'Patient profile is not linked' });
        return;
      }

      const doctorId =
        typeof req.query.doctorId === 'string' && req.query.doctorId !== 'all'
          ? req.query.doctorId
          : undefined;
      const patientId =
        typeof req.query.patientId === 'string' && req.query.patientId !== 'all'
          ? req.query.patientId
          : undefined;
      const fromDate =
        typeof req.query.fromDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.fromDate)
          ? req.query.fromDate
          : undefined;
      const toDate =
        typeof req.query.toDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.toDate)
          ? req.query.toDate
          : undefined;
      const search =
        typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

      const certificates = await prisma.medicalCertificate.findMany({
        where: {
          ...(isPatient ? { patientId: req.authUser!.patientId! } : {}),
          ...(!isPatient && patientId ? { patientId } : {}),
          ...(doctorId ? { doctorId } : {}),
          ...(fromDate || toDate
            ? {
                issueDate: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
        orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
        include: {
          patient: {
            select: { id: true, name: true, email: true, phone: true, dateOfBirth: true },
          },
          doctor: {
            select: { id: true, name: true, specialty: true, room: true },
          },
          visit: {
            select: { id: true, flowStatus: true, visitType: true },
          },
          consultation: {
            select: { id: true, diagnosis: true, chiefComplaint: true },
          },
        },
      });

      const filtered = search
        ? certificates.filter(
            (c) =>
              c.certificateNumber.toLowerCase().includes(search) ||
              c.title.toLowerCase().includes(search) ||
              c.patient.name.toLowerCase().includes(search) ||
              c.doctor.name.toLowerCase().includes(search)
          )
        : certificates;

      res.json({ certificates: filtered });
    } catch (error) {
      console.error('List medical certificates error:', error);
      res.status(500).json({ error: 'Failed to load medical certificates' });
    }
  }
);

// POST /api/certificates — Issue immutable medical certificate (DOCTOR ONLY, after consultation/visit)
router.post(
  '/',
  requireAuth,
  requireRole('DOCTOR'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const doctorId = req.authUser?.doctorId;
      if (!doctorId) {
        res.status(403).json({
          error: 'Only doctors with a linked provider profile can issue medical certificates',
        });
        return;
      }

      const parsed = createCertificateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid medical certificate payload',
        });
        return;
      }

      const [patient, doctor, settings] = await Promise.all([
        prisma.patient.findUnique({ where: { id: parsed.data.patientId } }),
        prisma.doctor.findUnique({ where: { id: doctorId } }),
        prisma.clinicSetting.findUnique({ where: { id: 'default' } }),
      ]);

      if (!patient || patient.status === 'Archived') {
        res.status(404).json({ error: 'Active patient not found' });
        return;
      }
      if (!doctor) {
        res.status(404).json({ error: 'Issuing doctor profile not found' });
        return;
      }

      // Require consultation or visit linkage for this patient
      let resolvedVisitId = parsed.data.visitId || null;
      let resolvedConsultationId = parsed.data.consultationId || null;
      let resolvedAppointmentId = parsed.data.appointmentId || null;

      if (resolvedConsultationId) {
        const consult = await prisma.consultation.findUnique({
          where: { id: resolvedConsultationId },
        });
        if (!consult || consult.patientId !== patient.id) {
          res.status(400).json({
            error: 'Selected consultation does not belong to this patient',
          });
          return;
        }
        resolvedVisitId = consult.visitId;
        resolvedAppointmentId = consult.appointmentId ?? resolvedAppointmentId;
      } else if (resolvedVisitId) {
        const visit = await prisma.patientVisit.findUnique({
          where: { id: resolvedVisitId },
          include: { consultation: true },
        });
        if (!visit || visit.patientId !== patient.id) {
          res.status(400).json({ error: 'Selected visit does not belong to this patient' });
          return;
        }
        if (visit.flowStatus === 'EXPECTED') {
          res.status(400).json({
            error: 'Medical certificates can only be issued after check-in or consultation',
          });
          return;
        }
        resolvedConsultationId = visit.consultation?.id ?? null;
        resolvedAppointmentId = visit.appointmentId ?? resolvedAppointmentId;
      } else {
        // Fallback: look up latest clinical consultation or checked-in/seen visit for this patient
        const latestConsult = await prisma.consultation.findFirst({
          where: { patientId: patient.id },
          orderBy: { startedAt: 'desc' },
        });
        const latestVisit = latestConsult
          ? null
          : await prisma.patientVisit.findFirst({
              where: {
                patientId: patient.id,
                flowStatus: { in: ['IN_CONSULTATION', 'SEEN'] },
              },
              orderBy: { createdAt: 'desc' },
            });
        if (!latestConsult && !latestVisit) {
          res.status(400).json({
            error:
              'A consultation or active clinical visit is required before issuing a medical certificate',
          });
          return;
        }
        resolvedConsultationId = latestConsult?.id ?? null;
        resolvedVisitId = latestConsult?.visitId ?? latestVisit?.id ?? null;
        resolvedAppointmentId =
          latestConsult?.appointmentId ?? latestVisit?.appointmentId ?? null;
      }

      const issueDate = parsed.data.issueDate ?? format(new Date(), 'yyyy-MM-dd');
      const certificateNumber = `MC-${format(new Date(), 'yyyyMMdd')}-${Math.floor(
        1000 + Math.random() * 9000
      )}`;
      const doctorDetails =
        parsed.data.doctorProfessionalDetails?.trim() ||
        `${doctor.specialty} · ${doctor.room}`;
      const signatureText = parsed.data.signatureText?.trim() || doctor.name;

      const periodSummary =
        parsed.data.absenceFrom && parsed.data.absenceTo
          ? `${parsed.data.absenceFrom} to ${parsed.data.absenceTo}${
              parsed.data.restDays ? ` (${parsed.data.restDays} day(s))` : ''
            }`
          : parsed.data.restDays
          ? `${parsed.data.restDays} day(s)`
          : 'Not applicable';

      const pdfBuffer = generateClinicalPdf({
        clinicName: settings?.clinicName ?? 'Northfield Family Clinic',
        clinicSubtitle: `${settings?.address ?? ''} | ${settings?.phone ?? ''}`,
        documentTitle: parsed.data.title.trim(),
        referenceNumber: certificateNumber,
        issuedDate: issueDate,
        sections: [
          {
            heading: 'Patient Details',
            lines: [
              { label: 'Patient Full Name', value: patient.name, bold: true },
              { label: 'Date of Birth', value: patient.dateOfBirth },
              { label: 'Consultation Date', value: parsed.data.consultationDate },
              { label: 'Certificate Type', value: parsed.data.templateType.replace(/_/g, ' ') },
            ],
          },
          {
            heading: 'Medical Certification',
            lines: [
              { label: 'Recommended Rest / Period', value: periodSummary },
              { value: parsed.data.medicalStatement.trim() },
            ],
          },
        ],
        signatureLine: {
          name: signatureText,
          credentials: doctorDetails,
          date: issueDate,
        },
        footerNote: `Verified Clinic Medical Certificate (${certificateNumber}) - Issued by ${doctor.name}`,
      });

      const storedFileName = `${crypto.randomUUID()}.pdf`;
      const resolvedPath = path.resolve(PRIVATE_CERT_STORAGE_DIR, storedFileName);
      if (!resolvedPath.startsWith(PRIVATE_CERT_STORAGE_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid certificate storage path' });
        return;
      }
      fs.writeFileSync(resolvedPath, pdfBuffer);

      const certificate = await prisma.$transaction(async (tx) => {
        const created = await tx.medicalCertificate.create({
          data: {
            certificateNumber,
            patientId: patient.id,
            doctorId: doctor.id,
            visitId: resolvedVisitId,
            consultationId: resolvedConsultationId,
            appointmentId: resolvedAppointmentId,
            templateType: parsed.data.templateType,
            title: parsed.data.title.trim(),
            consultationDate: parsed.data.consultationDate,
            issueDate,
            restDays: parsed.data.restDays ?? null,
            absenceFrom: parsed.data.absenceFrom || null,
            absenceTo: parsed.data.absenceTo || null,
            medicalStatement: parsed.data.medicalStatement.trim(),
            doctorProfessionalDetails: doctorDetails,
            signatureText,
            storedFileName,
            issuedById: req.authUser?.id,
          },
          include: {
            patient: {
              select: { id: true, name: true, email: true, phone: true, dateOfBirth: true },
            },
            doctor: {
              select: { id: true, name: true, specialty: true, room: true },
            },
          },
        });

        await tx.patientNotification.create({
          data: {
            patientId: patient.id,
            type: 'CERTIFICATE',
            title: `Medical certificate issued (${created.certificateNumber})`,
            message: `${doctor.name} issued "${created.title}". You can view and download your PDF certificate from the Patient Portal.`,
            certificateId: created.id,
            actionRoute: 'certificates',
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'MEDICAL_CERTIFICATE_ISSUED',
            entityType: 'MedicalCertificate',
            entityId: created.id,
            details: `${created.certificateNumber} (${created.templateType}) for ${patient.name} by ${doctor.name}`,
          },
          tx
        );

        return created;
      });

      res.status(201).json({ certificate });
    } catch (error) {
      console.error('Issue medical certificate error:', error);
      res.status(500).json({ error: 'Failed to issue medical certificate' });
    }
  }
);

// GET /api/certificates/:id/download — Private authenticated PDF download
router.get(
  '/:id/download',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN', 'PATIENT'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const cert = await prisma.medicalCertificate.findUnique({
        where: { id },
        include: { patient: true },
      });
      if (!cert) {
        res.status(404).json({ error: 'Medical certificate not found' });
        return;
      }

      if (req.authUser?.role === 'PATIENT') {
        if (!req.authUser.patientId || cert.patientId !== req.authUser.patientId) {
          res.status(403).json({
            error: 'Access denied: you may only download your own medical certificates',
          });
          return;
        }
      }

      const safeFile = path.basename(cert.storedFileName);
      const resolvedPath = path.resolve(PRIVATE_CERT_STORAGE_DIR, safeFile);
      if (!resolvedPath.startsWith(PRIVATE_CERT_STORAGE_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid certificate file path' });
        return;
      }

      if (!fs.existsSync(resolvedPath)) {
        res.status(404).json({ error: 'Certificate PDF file unavailable in storage' });
        return;
      }

      await writeAuditLog({
        actor: req.authUser,
        action: 'MEDICAL_CERTIFICATE_DOWNLOADED',
        entityType: 'MedicalCertificate',
        entityId: cert.id,
        details: `${cert.certificateNumber} (${cert.patient.name})`,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${sanitizePdfFilename(cert.certificateNumber)}"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.sendFile(resolvedPath);
    } catch (error) {
      console.error('Download medical certificate error:', error);
      res.status(500).json({ error: 'Failed to download medical certificate' });
    }
  }
);

export default router;

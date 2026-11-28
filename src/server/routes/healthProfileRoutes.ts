import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  BloodGroup,
  GenderIdentity,
  RecordSource,
  VerificationStatus,
} from '@prisma/client';
import { prisma } from '../db.ts';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { writeAuditLog } from '../audit.ts';

const router = Router();

const BLOOD_GROUPS = [
  'A_POS',
  'A_NEG',
  'B_POS',
  'B_NEG',
  'AB_POS',
  'AB_NEG',
  'O_POS',
  'O_NEG',
  'UNKNOWN',
] as const;

const GENDER_IDENTITIES = [
  'FEMALE',
  'MALE',
  'NON_BINARY',
  'OTHER',
  'PREFER_NOT_TO_SAY',
] as const;

const personalProfileSchema = z.object({
  name: z.string().min(2, 'Full name must be at least 2 characters').max(120).optional(),
  email: z.string().email('Valid email address is required').optional(),
  phone: z.string().min(7, 'Phone number must be at least 7 characters').max(40).optional(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be YYYY-MM-DD')
    .refine((d) => d <= new Date().toISOString().slice(0, 10), {
      message: 'Date of birth cannot be in the future',
    })
    .optional(),
  genderIdentity: z.enum(GENDER_IDENTITIES).nullable().optional(),
  sexAssignedAtBirth: z
    .enum(['', 'FEMALE', 'MALE', 'INTERSEX', 'PREFER_NOT_TO_SAY'])
    .optional(),
  residentialAddress: z.string().max(300).optional(),
  emergencyContactName: z.string().max(120).optional(),
  emergencyContactPhone: z.string().max(40).optional(),
  emergencyContactRelationship: z.string().max(80).optional(),
  insuranceProvider: z.string().min(1).max(100).optional(),
  memberId: z.string().min(1).max(60).optional(),
});

const healthProfileUpdateSchema = z.object({
  bloodGroup: z.enum(BLOOD_GROUPS).optional(),
  previousSurgeries: z.string().max(2000).optional(),
  familyMedicalHistory: z.string().max(2000).optional(),
  relevantMedicalHistory: z.string().max(2000).optional(),
  lifestyleNotes: z.string().max(1000).optional(),
  verifyBloodGroup: z.boolean().optional(),
  verifyHistory: z.boolean().optional(),
});

const createMeasurementSchema = z
  .object({
    weightKg: z.coerce.number().min(1).max(500).optional().nullable(),
    heightCm: z.coerce.number().min(30).max(280).optional().nullable(),
    bloodPressureSystolic: z.coerce.number().int().min(40).max(300).optional().nullable(),
    bloodPressureDiastolic: z.coerce.number().int().min(20).max(200).optional().nullable(),
    temperatureCelsius: z.coerce.number().min(30).max(45).optional().nullable(),
    notes: z.string().max(500).optional().default(''),
    measuredAt: z.string().optional(),
  })
  .refine(
    (d) =>
      d.weightKg != null ||
      d.heightCm != null ||
      d.bloodPressureSystolic != null ||
      d.bloodPressureDiastolic != null ||
      d.temperatureCelsius != null,
    { message: 'Provide at least one physical measurement value' }
  )
  .refine(
    (d) =>
      d.bloodPressureSystolic == null ||
      d.bloodPressureDiastolic == null ||
      d.bloodPressureSystolic > d.bloodPressureDiastolic,
    { message: 'Systolic blood pressure must be higher than diastolic blood pressure' }
  );

const allergySchema = z.object({
  allergen: z.string().min(1, 'Allergen name is required').max(120),
  reaction: z.string().max(200).optional().default(''),
  severity: z.enum(['MILD', 'MODERATE', 'SEVERE']).optional().default('MODERATE'),
  notes: z.string().max(500).optional().default(''),
});

const conditionSchema = z.object({
  conditionName: z.string().min(1, 'Condition name is required').max(160),
  diagnosedDate: z.string().max(40).optional().default(''),
  status: z.enum(['ACTIVE', 'MANAGED', 'RESOLVED']).optional().default('ACTIVE'),
  notes: z.string().max(500).optional().default(''),
});

const medicationSchema = z.object({
  medicationName: z.string().min(1, 'Medication name is required').max(160),
  dosage: z.string().max(80).optional().default(''),
  frequency: z.string().max(80).optional().default(''),
  prescribedBy: z.string().max(120).optional().default(''),
  startDate: z.string().max(40).optional().default(''),
  active: z.boolean().optional().default(true),
  notes: z.string().max(500).optional().default(''),
});

const clinicalNoteSchema = z.object({
  title: z.string().min(2, 'Note title is required').max(160),
  noteType: z
    .enum(['CLINICAL_VERIFICATION', 'DIAGNOSIS', 'FOLLOW_UP', 'GENERAL'])
    .optional()
    .default('CLINICAL_VERIFICATION'),
  diagnosisCode: z.string().max(60).optional().default(''),
  content: z.string().min(2, 'Clinical note content is required').max(4000),
});

function computeBmi(weightKg: number | null | undefined, heightCm: number | null | undefined): number | null {
  if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) return null;
  const heightM = heightCm / 100;
  const raw = weightKg / (heightM * heightM);
  return Math.round(raw * 10) / 10;
}

async function authorizeHealthProfileAccess(
  req: AuthenticatedRequest,
  res: Response,
  patientId: string
): Promise<{
  allowed: boolean;
  isClinician: boolean;
  patient?: {
    id: string;
    userId: string | null;
    name: string;
    email: string;
    phone: string;
    dateOfBirth: string;
    assignedDoctorId: string | null;
    status: string;
  };
}> {
  const user = req.authUser;
  if (!user) {
    res.status(401).json({ error: 'Authentication required' });
    return { allowed: false, isClinician: false };
  }

  if (user.role === 'LAB_TECHNICIAN' || user.role === 'RECEPTIONIST') {
    res.status(403).json({
      error: 'Access denied: clinical health profiles require Patient, Doctor, or Admin authorization',
    });
    return { allowed: false, isClinician: false };
  }

  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    select: {
      id: true,
      userId: true,
      name: true,
      email: true,
      phone: true,
      dateOfBirth: true,
      assignedDoctorId: true,
      status: true,
    },
  });

  if (!patient || patient.status === 'Archived') {
    res.status(404).json({ error: 'Active patient record not found' });
    return { allowed: false, isClinician: false };
  }

  if (user.role === 'PATIENT') {
    if (!user.patientId || user.patientId !== patientId) {
      res.status(403).json({ error: 'Access denied to another patient health profile' });
      return { allowed: false, isClinician: false };
    }
    return { allowed: true, isClinician: false, patient };
  }

  if (user.role === 'DOCTOR') {
    if (!user.doctorId) {
      res.status(403).json({ error: 'Doctor profile not linked to this account' });
      return { allowed: false, isClinician: false };
    }

    if (patient.assignedDoctorId !== user.doctorId) {
      const [appt, visit, labOrder, consultation] = await Promise.all([
        prisma.appointment.findFirst({
          where: { patientId, doctorId: user.doctorId },
          select: { id: true },
        }),
        prisma.patientVisit.findFirst({
          where: { patientId, doctorId: user.doctorId },
          select: { id: true },
        }),
        prisma.labOrder.findFirst({
          where: { patientId, doctorId: user.doctorId },
          select: { id: true },
        }),
        prisma.consultation.findFirst({
          where: { patientId, doctorId: user.doctorId },
          select: { id: true },
        }),
      ]);

      if (!appt && !visit && !labOrder && !consultation) {
        res.status(403).json({
          error:
            'Access restricted: no care relationship found with this patient (not assigned and no shared appointments or lab orders)',
        });
        return { allowed: false, isClinician: false };
      }
    }
    return { allowed: true, isClinician: true, patient };
  }

  if (user.role === 'ADMIN') {
    return { allowed: true, isClinician: true, patient };
  }

  res.status(403).json({ error: 'Access denied' });
  return { allowed: false, isClinician: false };
}

async function buildHealthProfileBundle(patientId: string) {
  const [
    patient,
    healthProfile,
    measurements,
    allergies,
    medicalConditions,
    medications,
    clinicalNotes,
  ] = await Promise.all([
    prisma.patient.findUnique({
      where: { id: patientId },
      include: {
        assignedDoctor: {
          select: { id: true, name: true, specialty: true, room: true },
        },
      },
    }),
    prisma.patientHealthProfile.findUnique({
      where: { patientId },
      include: {
        bloodGroupVerifiedBy: { select: { id: true, name: true } },
        historyVerifiedBy: { select: { id: true, name: true } },
        lastUpdatedBy: { select: { id: true, name: true } },
      },
    }),
    prisma.patientMeasurement.findMany({
      where: { patientId },
      orderBy: [{ measuredAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        recordedBy: { select: { id: true, name: true } },
        doctor: { select: { id: true, name: true, specialty: true } },
        verifiedBy: { select: { id: true, name: true } },
      },
    }),
    prisma.patientAllergy.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { id: true, name: true } },
        verifiedBy: { select: { id: true, name: true } },
        verifiedByDoctor: { select: { id: true, name: true } },
      },
    }),
    prisma.medicalCondition.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { id: true, name: true } },
        verifiedBy: { select: { id: true, name: true } },
        verifiedByDoctor: { select: { id: true, name: true } },
      },
    }),
    prisma.patientMedication.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { id: true, name: true } },
        verifiedBy: { select: { id: true, name: true } },
        verifiedByDoctor: { select: { id: true, name: true } },
      },
    }),
    prisma.clinicalNote.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      include: {
        doctor: { select: { id: true, name: true, specialty: true } },
        author: { select: { id: true, name: true } },
      },
    }),
  ]);

  if (!patient) return null;

  const missingFields: string[] = [];
  if (!patient.genderIdentity) missingFields.push('Gender identity');
  if (!patient.residentialAddress.trim()) missingFields.push('Residential address');
  if (!patient.emergencyContactName.trim() || !patient.emergencyContactPhone.trim()) {
    missingFields.push('Emergency contact');
  }
  if (!healthProfile || healthProfile.bloodGroup === 'UNKNOWN') {
    missingFields.push('Blood group');
  }
  if (measurements.length === 0) {
    missingFields.push('Baseline measurements');
  }
  if (
    !healthProfile?.relevantMedicalHistory.trim() &&
    !healthProfile?.previousSurgeries.trim() &&
    allergies.length === 0 &&
    medicalConditions.length === 0
  ) {
    missingFields.push('Medical history or allergies');
  }

  const totalChecks = 6;
  const completedChecks = totalChecks - missingFields.length;
  const percentage = Math.round((completedChecks / totalChecks) * 100);

  return {
    patient: {
      id: patient.id,
      userId: patient.userId,
      name: patient.name,
      email: patient.email,
      phone: patient.phone,
      dateOfBirth: patient.dateOfBirth,
      genderIdentity: patient.genderIdentity,
      sexAssignedAtBirth: patient.sexAssignedAtBirth,
      residentialAddress: patient.residentialAddress,
      emergencyContactName: patient.emergencyContactName,
      emergencyContactPhone: patient.emergencyContactPhone,
      emergencyContactRelationship: patient.emergencyContactRelationship,
      insuranceProvider: patient.insuranceProvider,
      memberId: patient.memberId,
      assignedDoctorId: patient.assignedDoctorId,
      assignedDoctor: patient.assignedDoctor,
      status: patient.status,
    },
    healthProfile: healthProfile ?? {
      id: '',
      patientId,
      bloodGroup: 'UNKNOWN' as BloodGroup,
      bloodGroupSource: 'PATIENT_REPORTED' as RecordSource,
      bloodGroupStatus: 'PATIENT_REPORTED' as VerificationStatus,
      bloodGroupVerifiedById: null,
      bloodGroupVerifiedBy: null,
      bloodGroupVerifiedAt: null,
      previousSurgeries: '',
      familyMedicalHistory: '',
      relevantMedicalHistory: '',
      lifestyleNotes: '',
      historySource: 'PATIENT_REPORTED' as RecordSource,
      historyStatus: 'PATIENT_REPORTED' as VerificationStatus,
      historyVerifiedById: null,
      historyVerifiedBy: null,
      historyVerifiedAt: null,
      lastUpdatedById: null,
      lastUpdatedBy: null,
      createdAt: patient.createdAt,
      updatedAt: patient.updatedAt,
    },
    measurements,
    allergies,
    medicalConditions,
    medications,
    clinicalNotes,
    completeness: {
      percentage,
      missingFields,
    },
  };
}

// GET /api/health-profiles/me — Shortcut for authenticated patient
router.get(
  '/me',
  requireAuth,
  requireRole('PATIENT'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = req.authUser?.patientId;
      if (!patientId) {
        res.status(403).json({ error: 'Patient account is not linked to a chart' });
        return;
      }
      const bundle = await buildHealthProfileBundle(patientId);
      if (!bundle) {
        res.status(404).json({ error: 'Patient health profile not found' });
        return;
      }
      res.json(bundle);
    } catch (error) {
      console.error('Get own health profile error:', error);
      res.status(500).json({ error: 'Failed to load health profile' });
    }
  }
);

// GET /api/health-profiles/:patientId — Scoped read for Patient (own), Doctor (care relationship), or Admin
router.get('/:patientId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const patientId = String(req.params.patientId);
    const access = await authorizeHealthProfileAccess(req, res, patientId);
    if (!access.allowed) return;

    const bundle = await buildHealthProfileBundle(patientId);
    if (!bundle) {
      res.status(404).json({ error: 'Patient health profile not found' });
      return;
    }

    res.json(bundle);
  } catch (error) {
    console.error('Get health profile error:', error);
    res.status(500).json({ error: 'Failed to load patient health profile' });
  }
});

// PATCH /api/health-profiles/:patientId/personal — Update personal & emergency contact fields
router.patch(
  '/:patientId/personal',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      if (
        req.authUser?.role !== 'PATIENT' &&
        req.authUser?.role !== 'ADMIN'
      ) {
        res.status(403).json({
          error: 'Only the patient or a clinic administrator can update personal registration details',
        });
        return;
      }

      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed || !access.patient) return;

      const parsed = personalProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid personal details' });
        return;
      }

      const d = parsed.data;
      const normalizedEmail = d.email?.trim().toLowerCase();

      if (normalizedEmail && normalizedEmail !== access.patient.email) {
        const [dupPatient, dupUser] = await Promise.all([
          prisma.patient.findUnique({ where: { email: normalizedEmail } }),
          prisma.user.findUnique({ where: { email: normalizedEmail } }),
        ]);
        if (dupPatient && dupPatient.id !== patientId) {
          res.status(409).json({ error: 'Email address is already used by another patient' });
          return;
        }
        if (dupUser && dupUser.id !== access.patient.userId) {
          res.status(409).json({ error: 'Email address is already used by another account' });
          return;
        }
      }

      await prisma.$transaction(async (tx) => {
        await tx.patient.update({
          where: { id: patientId },
          data: {
            ...(d.name !== undefined ? { name: d.name.trim() } : {}),
            ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
            ...(d.phone !== undefined ? { phone: d.phone.trim() } : {}),
            ...(d.dateOfBirth !== undefined ? { dateOfBirth: d.dateOfBirth } : {}),
            ...(d.genderIdentity !== undefined
              ? { genderIdentity: d.genderIdentity as GenderIdentity | null }
              : {}),
            ...(d.sexAssignedAtBirth !== undefined
              ? { sexAssignedAtBirth: d.sexAssignedAtBirth }
              : {}),
            ...(d.residentialAddress !== undefined
              ? { residentialAddress: d.residentialAddress.trim() }
              : {}),
            ...(d.emergencyContactName !== undefined
              ? { emergencyContactName: d.emergencyContactName.trim() }
              : {}),
            ...(d.emergencyContactPhone !== undefined
              ? { emergencyContactPhone: d.emergencyContactPhone.trim() }
              : {}),
            ...(d.emergencyContactRelationship !== undefined
              ? { emergencyContactRelationship: d.emergencyContactRelationship.trim() }
              : {}),
            ...(d.insuranceProvider !== undefined
              ? { insuranceProvider: d.insuranceProvider.trim() }
              : {}),
            ...(d.memberId !== undefined ? { memberId: d.memberId.trim() } : {}),
          },
        });

        if (access.patient?.userId && (d.name !== undefined || normalizedEmail !== undefined)) {
          await tx.user.update({
            where: { id: access.patient.userId },
            data: {
              ...(d.name !== undefined ? { name: d.name.trim() } : {}),
              ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
            },
          });
        }

        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'HEALTH_PROFILE_PERSONAL_UPDATED',
            entityType: 'Patient',
            entityId: patientId,
            details: `Updated personal & emergency contact profile`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.json(bundle);
    } catch (error) {
      console.error('Personal profile update error:', error);
      res.status(500).json({ error: 'Failed to update personal profile' });
    }
  }
);

// PATCH /api/health-profiles/:patientId/health — Blood group, surgeries, medical history & clinician verification
router.patch(
  '/:patientId/health',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const parsed = healthProfileUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid health profile input' });
        return;
      }

      const d = parsed.data;
      const existing = await prisma.patientHealthProfile.findUnique({
        where: { patientId },
      });

      if (!access.isClinician) {
        if (d.verifyBloodGroup || d.verifyHistory) {
          res.status(403).json({
            error: 'Only authorized healthcare professionals can verify clinical health information',
          });
          return;
        }
        if (
          existing?.bloodGroupStatus === 'VERIFIED' &&
          d.bloodGroup !== undefined &&
          d.bloodGroup !== existing.bloodGroup
        ) {
          res.status(403).json({
            error: 'Verified blood group records cannot be modified by patients',
          });
          return;
        }
        if (
          existing?.historyStatus === 'VERIFIED' &&
          ((d.previousSurgeries !== undefined &&
            d.previousSurgeries.trim() !== existing.previousSurgeries) ||
            (d.familyMedicalHistory !== undefined &&
              d.familyMedicalHistory.trim() !== existing.familyMedicalHistory) ||
            (d.relevantMedicalHistory !== undefined &&
              d.relevantMedicalHistory.trim() !== existing.relevantMedicalHistory) ||
            (d.lifestyleNotes !== undefined &&
              d.lifestyleNotes.trim() !== existing.lifestyleNotes))
        ) {
          res.status(403).json({
            error: 'Verified medical history cannot be modified by patients',
          });
          return;
        }
      }

      const now = new Date();
      const historyTouched =
        d.previousSurgeries !== undefined ||
        d.familyMedicalHistory !== undefined ||
        d.relevantMedicalHistory !== undefined ||
        d.lifestyleNotes !== undefined;

      await prisma.$transaction(async (tx) => {
        const updateData: Record<string, unknown> = {
          lastUpdatedById: req.authUser?.id ?? null,
        };

        if (d.bloodGroup !== undefined) {
          updateData.bloodGroup = d.bloodGroup as BloodGroup;
          if (access.isClinician) {
            if (!existing || d.bloodGroup !== existing.bloodGroup) {
              updateData.bloodGroupSource = 'CLINICIAN_RECORDED';
            }
          } else {
            updateData.bloodGroupSource = 'PATIENT_REPORTED';
            updateData.bloodGroupStatus = 'PATIENT_REPORTED';
          }
        }

        if (access.isClinician && d.verifyBloodGroup) {
          updateData.bloodGroupStatus = 'VERIFIED';
          updateData.bloodGroupVerifiedById = req.authUser?.id ?? null;
          updateData.bloodGroupVerifiedAt = now;
        }

        if (d.previousSurgeries !== undefined) {
          updateData.previousSurgeries = d.previousSurgeries.trim();
        }
        if (d.familyMedicalHistory !== undefined) {
          updateData.familyMedicalHistory = d.familyMedicalHistory.trim();
        }
        if (d.relevantMedicalHistory !== undefined) {
          updateData.relevantMedicalHistory = d.relevantMedicalHistory.trim();
        }
        if (d.lifestyleNotes !== undefined) {
          updateData.lifestyleNotes = d.lifestyleNotes.trim();
        }

        if (historyTouched) {
          if (access.isClinician) {
            updateData.historySource = 'CLINICIAN_RECORDED';
            updateData.historyStatus = 'VERIFIED';
            updateData.historyVerifiedById = req.authUser?.id ?? null;
            updateData.historyVerifiedAt = now;
          } else {
            updateData.historySource = 'PATIENT_REPORTED';
            updateData.historyStatus = 'PATIENT_REPORTED';
          }
        } else if (access.isClinician && d.verifyHistory) {
          updateData.historyStatus = 'VERIFIED';
          updateData.historyVerifiedById = req.authUser?.id ?? null;
          updateData.historyVerifiedAt = now;
        }

        await tx.patientHealthProfile.upsert({
          where: { patientId },
          update: updateData,
          create: {
            patientId,
            bloodGroup: (d.bloodGroup ?? 'UNKNOWN') as BloodGroup,
            bloodGroupSource: access.isClinician ? 'CLINICIAN_RECORDED' : 'PATIENT_REPORTED',
            bloodGroupStatus:
              access.isClinician && (d.verifyBloodGroup || d.bloodGroup !== undefined)
                ? 'VERIFIED'
                : 'PATIENT_REPORTED',
            bloodGroupVerifiedById:
              access.isClinician && d.verifyBloodGroup ? req.authUser?.id ?? null : null,
            bloodGroupVerifiedAt: access.isClinician && d.verifyBloodGroup ? now : null,
            previousSurgeries: d.previousSurgeries?.trim() ?? '',
            familyMedicalHistory: d.familyMedicalHistory?.trim() ?? '',
            relevantMedicalHistory: d.relevantMedicalHistory?.trim() ?? '',
            lifestyleNotes: d.lifestyleNotes?.trim() ?? '',
            historySource: access.isClinician ? 'CLINICIAN_RECORDED' : 'PATIENT_REPORTED',
            historyStatus:
              access.isClinician && (d.verifyHistory || historyTouched)
                ? 'VERIFIED'
                : 'PATIENT_REPORTED',
            historyVerifiedById:
              access.isClinician && (d.verifyHistory || historyTouched)
                ? req.authUser?.id ?? null
                : null,
            historyVerifiedAt:
              access.isClinician && (d.verifyHistory || historyTouched) ? now : null,
            lastUpdatedById: req.authUser?.id ?? null,
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action:
              d.verifyBloodGroup || d.verifyHistory
                ? 'HEALTH_PROFILE_VERIFIED'
                : 'HEALTH_PROFILE_UPDATED',
            entityType: 'PatientHealthProfile',
            entityId: patientId,
            details: `${access.isClinician ? 'Clinician' : 'Patient'} updated health profile`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.json(bundle);
    } catch (error) {
      console.error('Update health profile error:', error);
      res.status(500).json({ error: 'Failed to save health profile' });
    }
  }
);

// POST /api/health-profiles/:patientId/measurements — Append new historical measurement (auto-calculates BMI)
router.post(
  '/:patientId/measurements',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const parsed = createMeasurementSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid measurement data' });
        return;
      }

      const d = parsed.data;
      const measuredAt = d.measuredAt ? new Date(d.measuredAt) : new Date();
      if (Number.isNaN(measuredAt.getTime())) {
        res.status(400).json({ error: 'Invalid measurement timestamp' });
        return;
      }

      const bmi = computeBmi(d.weightKg, d.heightCm);
      const now = new Date();

      await prisma.$transaction(async (tx) => {
        const created = await tx.patientMeasurement.create({
          data: {
            patientId,
            recordedById: req.authUser?.id ?? null,
            doctorId: access.isClinician ? req.authUser?.doctorId ?? null : null,
            weightKg: d.weightKg ?? null,
            heightCm: d.heightCm ?? null,
            bmi,
            bloodPressureSystolic: d.bloodPressureSystolic ?? null,
            bloodPressureDiastolic: d.bloodPressureDiastolic ?? null,
            temperatureCelsius: d.temperatureCelsius ?? null,
            notes: d.notes.trim(),
            source: access.isClinician ? 'CLINICIAN_RECORDED' : 'PATIENT_REPORTED',
            verificationStatus: access.isClinician ? 'VERIFIED' : 'PATIENT_REPORTED',
            verifiedById: access.isClinician ? req.authUser?.id ?? null : null,
            verifiedAt: access.isClinician ? now : null,
            measuredAt,
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'MEASUREMENT_RECORDED',
            entityType: 'PatientMeasurement',
            entityId: created.id,
            details: `${access.isClinician ? 'Clinician' : 'Patient'} recorded measurement for patient ${patientId}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.status(201).json(bundle);
    } catch (error) {
      console.error('Create measurement error:', error);
      res.status(500).json({ error: 'Failed to record measurement' });
    }
  }
);

// POST /api/health-profiles/:patientId/measurements/:measurementId/verify — Clinician verification
router.post(
  '/:patientId/measurements/:measurementId/verify',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const measurementId = String(req.params.measurementId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const existing = await prisma.patientMeasurement.findUnique({
        where: { id: measurementId },
      });
      if (!existing || existing.patientId !== patientId) {
        res.status(404).json({ error: 'Measurement record not found' });
        return;
      }

      await prisma.$transaction(async (tx) => {
        await tx.patientMeasurement.update({
          where: { id: measurementId },
          data: {
            verificationStatus: 'VERIFIED',
            verifiedById: req.authUser?.id ?? null,
            verifiedAt: new Date(),
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'MEASUREMENT_VERIFIED',
            entityType: 'PatientMeasurement',
            entityId: measurementId,
            details: `Verified measurement for patient ${patientId}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.json(bundle);
    } catch (error) {
      console.error('Verify measurement error:', error);
      res.status(500).json({ error: 'Failed to verify measurement' });
    }
  }
);

// ALLERGIES: POST, PATCH, VERIFY, DELETE
router.post(
  '/:patientId/allergies',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const parsed = allergySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid allergy input' });
        return;
      }

      const d = parsed.data;
      const now = new Date();

      await prisma.$transaction(async (tx) => {
        const created = await tx.patientAllergy.create({
          data: {
            patientId,
            allergen: d.allergen.trim(),
            reaction: d.reaction.trim(),
            severity: d.severity,
            notes: d.notes.trim(),
            source: access.isClinician ? 'CLINICIAN_RECORDED' : 'PATIENT_REPORTED',
            verificationStatus: access.isClinician ? 'VERIFIED' : 'PATIENT_REPORTED',
            createdById: req.authUser?.id ?? null,
            verifiedById: access.isClinician ? req.authUser?.id ?? null : null,
            verifiedByDoctorId: access.isClinician ? req.authUser?.doctorId ?? null : null,
            verifiedAt: access.isClinician ? now : null,
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'ALLERGY_ADDED',
            entityType: 'PatientAllergy',
            entityId: created.id,
            details: `Added allergy ${created.allergen} (${created.severity})`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.status(201).json(bundle);
    } catch (error) {
      console.error('Create allergy error:', error);
      res.status(500).json({ error: 'Failed to record allergy' });
    }
  }
);

router.patch(
  '/:patientId/allergies/:itemId',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const itemId = String(req.params.itemId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const existing = await prisma.patientAllergy.findUnique({ where: { id: itemId } });
      if (!existing || existing.patientId !== patientId) {
        res.status(404).json({ error: 'Allergy record not found' });
        return;
      }
      if (
        !access.isClinician &&
        (existing.verificationStatus === 'VERIFIED' ||
          existing.source === 'CLINICIAN_RECORDED')
      ) {
        res.status(403).json({
          error: 'Clinician-verified allergy records cannot be modified by patients',
        });
        return;
      }

      const parsed = allergySchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid allergy update' });
        return;
      }

      const d = parsed.data;
      await prisma.$transaction(async (tx) => {
        await tx.patientAllergy.update({
          where: { id: itemId },
          data: {
            ...(d.allergen !== undefined ? { allergen: d.allergen.trim() } : {}),
            ...(d.reaction !== undefined ? { reaction: d.reaction.trim() } : {}),
            ...(d.severity !== undefined ? { severity: d.severity } : {}),
            ...(d.notes !== undefined ? { notes: d.notes.trim() } : {}),
          },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'ALLERGY_UPDATED',
            entityType: 'PatientAllergy',
            entityId: itemId,
            details: `Updated allergy record`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.json(bundle);
    } catch (error) {
      console.error('Update allergy error:', error);
      res.status(500).json({ error: 'Failed to update allergy' });
    }
  }
);

router.post(
  '/:patientId/allergies/:itemId/verify',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const itemId = String(req.params.itemId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const existing = await prisma.patientAllergy.findUnique({ where: { id: itemId } });
      if (!existing || existing.patientId !== patientId) {
        res.status(404).json({ error: 'Allergy record not found' });
        return;
      }

      await prisma.$transaction(async (tx) => {
        await tx.patientAllergy.update({
          where: { id: itemId },
          data: {
            verificationStatus: 'VERIFIED',
            verifiedById: req.authUser?.id ?? null,
            verifiedByDoctorId: req.authUser?.doctorId ?? null,
            verifiedAt: new Date(),
          },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'ALLERGY_VERIFIED',
            entityType: 'PatientAllergy',
            entityId: itemId,
            details: `Verified allergy ${existing.allergen}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.json(bundle);
    } catch (error) {
      console.error('Verify allergy error:', error);
      res.status(500).json({ error: 'Failed to verify allergy' });
    }
  }
);

router.delete(
  '/:patientId/allergies/:itemId',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const itemId = String(req.params.itemId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const existing = await prisma.patientAllergy.findUnique({ where: { id: itemId } });
      if (!existing || existing.patientId !== patientId) {
        res.status(404).json({ error: 'Allergy record not found' });
        return;
      }
      if (
        !access.isClinician &&
        (existing.verificationStatus === 'VERIFIED' ||
          existing.source === 'CLINICIAN_RECORDED')
      ) {
        res.status(403).json({
          error: 'Clinician-verified allergy records cannot be deleted by patients',
        });
        return;
      }

      await prisma.$transaction(async (tx) => {
        await tx.patientAllergy.delete({ where: { id: itemId } });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'ALLERGY_DELETED',
            entityType: 'PatientAllergy',
            entityId: itemId,
            details: `Removed allergy ${existing.allergen}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.json(bundle);
    } catch (error) {
      console.error('Delete allergy error:', error);
      res.status(500).json({ error: 'Failed to delete allergy' });
    }
  }
);

// MEDICAL CONDITIONS: POST, PATCH, VERIFY, DELETE
router.post(
  '/:patientId/conditions',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const parsed = conditionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid medical condition' });
        return;
      }

      const d = parsed.data;
      const now = new Date();
      await prisma.$transaction(async (tx) => {
        const created = await tx.medicalCondition.create({
          data: {
            patientId,
            conditionName: d.conditionName.trim(),
            diagnosedDate: d.diagnosedDate.trim(),
            status: d.status,
            notes: d.notes.trim(),
            source: access.isClinician ? 'CLINICIAN_RECORDED' : 'PATIENT_REPORTED',
            verificationStatus: access.isClinician ? 'VERIFIED' : 'PATIENT_REPORTED',
            createdById: req.authUser?.id ?? null,
            verifiedById: access.isClinician ? req.authUser?.id ?? null : null,
            verifiedByDoctorId: access.isClinician ? req.authUser?.doctorId ?? null : null,
            verifiedAt: access.isClinician ? now : null,
          },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'CONDITION_ADDED',
            entityType: 'MedicalCondition',
            entityId: created.id,
            details: `Added condition ${created.conditionName}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.status(201).json(bundle);
    } catch (error) {
      console.error('Create condition error:', error);
      res.status(500).json({ error: 'Failed to record medical condition' });
    }
  }
);

router.patch(
  '/:patientId/conditions/:itemId',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const itemId = String(req.params.itemId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const existing = await prisma.medicalCondition.findUnique({ where: { id: itemId } });
      if (!existing || existing.patientId !== patientId) {
        res.status(404).json({ error: 'Medical condition not found' });
        return;
      }
      if (
        !access.isClinician &&
        (existing.verificationStatus === 'VERIFIED' ||
          existing.source === 'CLINICIAN_RECORDED')
      ) {
        res.status(403).json({
          error: 'Clinician-verified medical conditions cannot be modified by patients',
        });
        return;
      }

      const parsed = conditionSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid condition update' });
        return;
      }

      const d = parsed.data;
      await prisma.$transaction(async (tx) => {
        await tx.medicalCondition.update({
          where: { id: itemId },
          data: {
            ...(d.conditionName !== undefined ? { conditionName: d.conditionName.trim() } : {}),
            ...(d.diagnosedDate !== undefined ? { diagnosedDate: d.diagnosedDate.trim() } : {}),
            ...(d.status !== undefined ? { status: d.status } : {}),
            ...(d.notes !== undefined ? { notes: d.notes.trim() } : {}),
          },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'CONDITION_UPDATED',
            entityType: 'MedicalCondition',
            entityId: itemId,
            details: `Updated condition ${existing.conditionName}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.json(bundle);
    } catch (error) {
      console.error('Update condition error:', error);
      res.status(500).json({ error: 'Failed to update medical condition' });
    }
  }
);

router.post(
  '/:patientId/conditions/:itemId/verify',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const itemId = String(req.params.itemId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const existing = await prisma.medicalCondition.findUnique({ where: { id: itemId } });
      if (!existing || existing.patientId !== patientId) {
        res.status(404).json({ error: 'Medical condition not found' });
        return;
      }

      await prisma.$transaction(async (tx) => {
        await tx.medicalCondition.update({
          where: { id: itemId },
          data: {
            verificationStatus: 'VERIFIED',
            verifiedById: req.authUser?.id ?? null,
            verifiedByDoctorId: req.authUser?.doctorId ?? null,
            verifiedAt: new Date(),
          },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'CONDITION_VERIFIED',
            entityType: 'MedicalCondition',
            entityId: itemId,
            details: `Verified condition ${existing.conditionName}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.json(bundle);
    } catch (error) {
      console.error('Verify condition error:', error);
      res.status(500).json({ error: 'Failed to verify medical condition' });
    }
  }
);

router.delete(
  '/:patientId/conditions/:itemId',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const itemId = String(req.params.itemId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const existing = await prisma.medicalCondition.findUnique({ where: { id: itemId } });
      if (!existing || existing.patientId !== patientId) {
        res.status(404).json({ error: 'Medical condition not found' });
        return;
      }
      if (
        !access.isClinician &&
        (existing.verificationStatus === 'VERIFIED' ||
          existing.source === 'CLINICIAN_RECORDED')
      ) {
        res.status(403).json({
          error: 'Clinician-verified medical conditions cannot be deleted by patients',
        });
        return;
      }

      await prisma.$transaction(async (tx) => {
        await tx.medicalCondition.delete({ where: { id: itemId } });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'CONDITION_DELETED',
            entityType: 'MedicalCondition',
            entityId: itemId,
            details: `Removed condition ${existing.conditionName}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.json(bundle);
    } catch (error) {
      console.error('Delete condition error:', error);
      res.status(500).json({ error: 'Failed to delete medical condition' });
    }
  }
);

// MEDICATIONS: POST, PATCH, VERIFY, DELETE
router.post(
  '/:patientId/medications',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const parsed = medicationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid medication' });
        return;
      }

      const d = parsed.data;
      const now = new Date();
      await prisma.$transaction(async (tx) => {
        const created = await tx.patientMedication.create({
          data: {
            patientId,
            medicationName: d.medicationName.trim(),
            dosage: d.dosage.trim(),
            frequency: d.frequency.trim(),
            prescribedBy: d.prescribedBy.trim(),
            startDate: d.startDate.trim(),
            active: d.active,
            notes: d.notes.trim(),
            source: access.isClinician ? 'CLINICIAN_RECORDED' : 'PATIENT_REPORTED',
            verificationStatus: access.isClinician ? 'VERIFIED' : 'PATIENT_REPORTED',
            createdById: req.authUser?.id ?? null,
            verifiedById: access.isClinician ? req.authUser?.id ?? null : null,
            verifiedByDoctorId: access.isClinician ? req.authUser?.doctorId ?? null : null,
            verifiedAt: access.isClinician ? now : null,
          },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'MEDICATION_ADDED',
            entityType: 'PatientMedication',
            entityId: created.id,
            details: `Added medication ${created.medicationName}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.status(201).json(bundle);
    } catch (error) {
      console.error('Create medication error:', error);
      res.status(500).json({ error: 'Failed to record medication' });
    }
  }
);

router.patch(
  '/:patientId/medications/:itemId',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const itemId = String(req.params.itemId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const existing = await prisma.patientMedication.findUnique({ where: { id: itemId } });
      if (!existing || existing.patientId !== patientId) {
        res.status(404).json({ error: 'Medication record not found' });
        return;
      }
      if (
        !access.isClinician &&
        (existing.verificationStatus === 'VERIFIED' ||
          existing.source === 'CLINICIAN_RECORDED')
      ) {
        res.status(403).json({
          error: 'Clinician-verified medications cannot be modified by patients',
        });
        return;
      }

      const parsed = medicationSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid medication update' });
        return;
      }

      const d = parsed.data;
      await prisma.$transaction(async (tx) => {
        await tx.patientMedication.update({
          where: { id: itemId },
          data: {
            ...(d.medicationName !== undefined ? { medicationName: d.medicationName.trim() } : {}),
            ...(d.dosage !== undefined ? { dosage: d.dosage.trim() } : {}),
            ...(d.frequency !== undefined ? { frequency: d.frequency.trim() } : {}),
            ...(d.prescribedBy !== undefined ? { prescribedBy: d.prescribedBy.trim() } : {}),
            ...(d.startDate !== undefined ? { startDate: d.startDate.trim() } : {}),
            ...(d.active !== undefined ? { active: d.active } : {}),
            ...(d.notes !== undefined ? { notes: d.notes.trim() } : {}),
          },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'MEDICATION_UPDATED',
            entityType: 'PatientMedication',
            entityId: itemId,
            details: `Updated medication ${existing.medicationName}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.json(bundle);
    } catch (error) {
      console.error('Update medication error:', error);
      res.status(500).json({ error: 'Failed to update medication' });
    }
  }
);

router.post(
  '/:patientId/medications/:itemId/verify',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const itemId = String(req.params.itemId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const existing = await prisma.patientMedication.findUnique({ where: { id: itemId } });
      if (!existing || existing.patientId !== patientId) {
        res.status(404).json({ error: 'Medication record not found' });
        return;
      }

      await prisma.$transaction(async (tx) => {
        await tx.patientMedication.update({
          where: { id: itemId },
          data: {
            verificationStatus: 'VERIFIED',
            verifiedById: req.authUser?.id ?? null,
            verifiedByDoctorId: req.authUser?.doctorId ?? null,
            verifiedAt: new Date(),
          },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'MEDICATION_VERIFIED',
            entityType: 'PatientMedication',
            entityId: itemId,
            details: `Verified medication ${existing.medicationName}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.json(bundle);
    } catch (error) {
      console.error('Verify medication error:', error);
      res.status(500).json({ error: 'Failed to verify medication' });
    }
  }
);

router.delete(
  '/:patientId/medications/:itemId',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const itemId = String(req.params.itemId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const existing = await prisma.patientMedication.findUnique({ where: { id: itemId } });
      if (!existing || existing.patientId !== patientId) {
        res.status(404).json({ error: 'Medication record not found' });
        return;
      }
      if (
        !access.isClinician &&
        (existing.verificationStatus === 'VERIFIED' ||
          existing.source === 'CLINICIAN_RECORDED')
      ) {
        res.status(403).json({
          error: 'Clinician-verified medications cannot be deleted by patients',
        });
        return;
      }

      await prisma.$transaction(async (tx) => {
        await tx.patientMedication.delete({ where: { id: itemId } });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'MEDICATION_DELETED',
            entityType: 'PatientMedication',
            entityId: itemId,
            details: `Removed medication ${existing.medicationName}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.json(bundle);
    } catch (error) {
      console.error('Delete medication error:', error);
      res.status(500).json({ error: 'Failed to delete medication' });
    }
  }
);

// CLINICAL NOTES: POST (DOCTOR | ADMIN only)
router.post(
  '/:patientId/clinical-notes',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const access = await authorizeHealthProfileAccess(req, res, patientId);
      if (!access.allowed) return;

      const parsed = clinicalNoteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid clinical note' });
        return;
      }

      const d = parsed.data;
      await prisma.$transaction(async (tx) => {
        const note = await tx.clinicalNote.create({
          data: {
            patientId,
            doctorId: req.authUser?.doctorId ?? null,
            authorId: req.authUser?.id ?? null,
            authorName: req.authUser?.name ?? 'Clinic Physician',
            title: d.title.trim(),
            noteType: d.noteType,
            diagnosisCode: d.diagnosisCode.trim(),
            content: d.content.trim(),
            verificationStatus: 'VERIFIED',
          },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'CLINICAL_NOTE_ADDED',
            entityType: 'ClinicalNote',
            entityId: note.id,
            details: `Added ${d.noteType} note (${d.title}) for patient ${patientId}`,
          },
          tx
        );
      });

      const bundle = await buildHealthProfileBundle(patientId);
      res.status(201).json(bundle);
    } catch (error) {
      console.error('Create clinical note error:', error);
      res.status(500).json({ error: 'Failed to add clinical note' });
    }
  }
);

export default router;

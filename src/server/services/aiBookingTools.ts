import { format } from 'date-fns';
import { z } from 'zod';
import { prisma } from '../db.ts';
import type { AuthUser } from '../auth.ts';
import { writeAuditLog } from '../audit.ts';
import {
  getAvailableDoctorSlots,
  timeToMinutes,
  validateSchedulingRules,
} from '../scheduling.ts';

export interface PublicClinicService {
  serviceId: string;
  serviceName: string;
  publicDescription: string;
  availabilityStatus: 'AVAILABLE' | 'UNAVAILABLE';
  defaultDurationMinutes: number;
  matchingSpecialties: string[];
}

export interface PublicDoctorSummary {
  doctorId: string;
  displayName: string;
  specialty: string;
  relevantServices: string[];
  availabilityStatus: 'AVAILABLE_TODAY' | 'SCHEDULED' | 'LIMITED';
}

export interface SlotDoctorOffer {
  doctorId: string;
  doctorName: string;
  specialty: string;
  date: string;
  durationMinutes: number;
  slots: string[];
  reason?: string;
}

export interface PublicBookingRules {
  clinicName: string;
  publicOperatingHours: string;
  defaultAppointmentDurationMinutes: number;
  bookingPolicies: string[];
  cancellationPolicies: string[];
  reschedulingRules: string[];
}

const BASE_SERVICE_CATALOG: Array<{
  serviceId: string;
  serviceName: string;
  publicDescription: string;
  matchingSpecialties: string[];
}> = [
  {
    serviceId: 'general-consultation',
    serviceName: 'General Consultation',
    publicDescription:
      'Primary care visit for routine medical evaluations, new non-emergency health questions, or care coordination.',
    matchingSpecialties: ['family medicine', 'general practice', 'internal medicine', 'primary care'],
  },
  {
    serviceId: 'annual-checkup',
    serviceName: 'Annual Check-up',
    publicDescription:
      'Comprehensive preventive physical examination, wellness screening, and routine health review.',
    matchingSpecialties: ['family medicine', 'general practice', 'internal medicine', 'preventive'],
  },
  {
    serviceId: 'follow-up',
    serviceName: 'Follow-up',
    publicDescription:
      'Scheduled follow-up appointment to review progress, test updates, or ongoing care plans with a clinic physician.',
    matchingSpecialties: [],
  },
  {
    serviceId: 'pediatric-care',
    serviceName: 'Pediatric Care',
    publicDescription:
      'Preventive wellness visits, growth checks, and acute clinic consultations for infants, children, and adolescents.',
    matchingSpecialties: ['pediatric', 'paediatric', 'family medicine'],
  },
  {
    serviceId: 'vaccination',
    serviceName: 'Vaccination',
    publicDescription:
      'Routine adult and childhood immunizations as well as seasonal vaccine appointments.',
    matchingSpecialties: ['family medicine', 'general practice', 'pediatric', 'immunology'],
  },
  {
    serviceId: 'urgent-visit',
    serviceName: 'Urgent Visit',
    publicDescription:
      'Prompt same-day or priority clinic evaluation for acute non-life-threatening concerns.',
    matchingSpecialties: ['family medicine', 'urgent care', 'general practice', 'internal medicine'],
  },
];

function slugifySpecialty(specialty: string): string {
  return specialty
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidFutureOrTodayDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (
    parsed.getFullYear() !== y ||
    parsed.getMonth() + 1 !== m ||
    parsed.getDate() !== d
  ) {
    return false;
  }
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  return dateStr >= todayStr;
}

export function isSlotInFutureForDate(dateStr: string, timeStr: string): boolean {
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  if (dateStr > todayStr) return true;
  if (dateStr < todayStr) return false;
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  return timeToMinutes(timeStr) > currentMinutes;
}

async function resolveServiceCatalog(): Promise<PublicClinicService[]> {
  const [doctors, settings] = await Promise.all([
    prisma.doctor.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, specialty: true, availableToday: true },
    }),
    prisma.clinicSetting.findUnique({ where: { id: 'default' } }),
  ]);

  const defaultDuration = settings?.defaultAppointmentDuration ?? 30;
  const hasAnyDoctor = doctors.length > 0;

  const baseServices: PublicClinicService[] = BASE_SERVICE_CATALOG.map((svc) => ({
    serviceId: svc.serviceId,
    serviceName: svc.serviceName,
    publicDescription: svc.publicDescription,
    availabilityStatus: hasAnyDoctor ? 'AVAILABLE' : 'UNAVAILABLE',
    defaultDurationMinutes: defaultDuration,
    matchingSpecialties: svc.matchingSpecialties,
  }));

  // Expose specialty-specific consultations grounded strictly in real registered doctor specialties
  const existingNames = new Set(baseServices.map((s) => normalizeText(s.serviceName)));
  const seenSpecialtyIds = new Set<string>();

  for (const doc of doctors) {
    const spec = doc.specialty.trim();
    if (!spec) continue;
    const specNorm = normalizeText(spec);
    const alreadyCovered =
      existingNames.has(specNorm) ||
      existingNames.has(`${specNorm} consultation`) ||
      specNorm.includes('general practice') ||
      specNorm.includes('family medicine');
    if (alreadyCovered) continue;

    const serviceId = `specialty-${slugifySpecialty(spec)}`;
    if (seenSpecialtyIds.has(serviceId)) continue;
    seenSpecialtyIds.add(serviceId);

    baseServices.push({
      serviceId,
      serviceName: `${spec} Consultation`,
      publicDescription: `Specialist clinic consultation in ${spec} with a Northfield Family Clinic physician.`,
      availabilityStatus: 'AVAILABLE',
      defaultDurationMinutes: defaultDuration,
      matchingSpecialties: [specNorm],
    });
  }

  return baseServices;
}

export async function findServiceByIdOrName(
  input: string
): Promise<PublicClinicService | null> {
  const needle = normalizeText(input);
  if (!needle) return null;
  const services = await resolveServiceCatalog();
  return (
    services.find(
      (s) =>
        normalizeText(s.serviceId) === needle ||
        normalizeText(s.serviceName) === needle
    ) ?? null
  );
}

// ============================================================================
// TOOL 1: get_clinic_services
// ============================================================================
export async function getClinicServices(): Promise<{
  services: Array<{
    serviceId: string;
    serviceName: string;
    publicDescription: string;
    availabilityStatus: 'AVAILABLE' | 'UNAVAILABLE';
  }>;
}> {
  const catalog = await resolveServiceCatalog();
  return {
    services: catalog.map((s) => ({
      serviceId: s.serviceId,
      serviceName: s.serviceName,
      publicDescription: s.publicDescription,
      availabilityStatus: s.availabilityStatus,
    })),
  };
}

// ============================================================================
// TOOL 2: get_available_doctors
// ============================================================================
const getDoctorsInputSchema = z
  .object({
    serviceId: z.string().max(100).optional(),
    specialty: z.string().max(100).optional(),
  })
  .strict();

export async function getAvailableDoctors(rawInput: unknown): Promise<{
  doctors: PublicDoctorSummary[];
  note?: string;
}> {
  const parsed = getDoctorsInputSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    throw new Error('Invalid doctor query parameters.');
  }

  const { serviceId, specialty } = parsed.data;
  const [doctors, catalog] = await Promise.all([
    prisma.doctor.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        specialty: true,
        availableToday: true,
        schedules: {
          select: { isActive: true },
        },
      },
    }),
    resolveServiceCatalog(),
  ]);

  let resolvedService: PublicClinicService | null = null;
  if (serviceId) {
    resolvedService =
      catalog.find(
        (s) =>
          normalizeText(s.serviceId) === normalizeText(serviceId) ||
          normalizeText(s.serviceName) === normalizeText(serviceId)
      ) ?? null;
    if (!resolvedService) {
      return {
        doctors: [],
        note: `No clinic service matched "${serviceId}". Call get_clinic_services to view valid service IDs.`,
      };
    }
  }

  const specialtyFilter = specialty ? normalizeText(specialty) : '';

  const filtered = doctors.filter((doc) => {
    const docSpec = normalizeText(doc.specialty);
    if (specialtyFilter && !docSpec.includes(specialtyFilter) && !specialtyFilter.includes(docSpec)) {
      return false;
    }
    if (resolvedService && resolvedService.serviceId.startsWith('specialty-')) {
      return resolvedService.matchingSpecialties.some(
        (m) => docSpec.includes(m) || m.includes(docSpec)
      );
    }
    return true;
  });

  // Sort specialty matches first if a non-specialty service has preferred specialties
  if (resolvedService && resolvedService.matchingSpecialties.length > 0) {
    filtered.sort((a, b) => {
      const aMatch = resolvedService!.matchingSpecialties.some((m) =>
        normalizeText(a.specialty).includes(m)
      );
      const bMatch = resolvedService!.matchingSpecialties.some((m) =>
        normalizeText(b.specialty).includes(m)
      );
      if (aMatch === bMatch) return a.name.localeCompare(b.name);
      return aMatch ? -1 : 1;
    });
  }

  const mapped: PublicDoctorSummary[] = filtered.map((doc) => {
    const hasActiveDays =
      doc.schedules.length === 0 || doc.schedules.some((s) => s.isActive);
    const relevantServices = catalog
      .filter(
        (svc) =>
          svc.matchingSpecialties.length === 0 ||
          svc.matchingSpecialties.some(
            (m) =>
              normalizeText(doc.specialty).includes(m) ||
              m.includes(normalizeText(doc.specialty))
          ) ||
          !svc.serviceId.startsWith('specialty-')
      )
      .map((svc) => svc.serviceName);

    return {
      doctorId: doc.id,
      displayName: doc.name,
      specialty: doc.specialty,
      relevantServices: Array.from(new Set(relevantServices)),
      availabilityStatus: doc.availableToday
        ? 'AVAILABLE_TODAY'
        : hasActiveDays
        ? 'SCHEDULED'
        : 'LIMITED',
    };
  });

  return {
    doctors: mapped,
    ...(mapped.length === 0
      ? {
          note: specialty
            ? `No doctors with specialty "${specialty}" are currently listed at the clinic.`
            : 'No clinic doctors are currently listed.',
        }
      : {}),
  };
}

// ============================================================================
// TOOL 3: get_available_slots
// ============================================================================
const getSlotsInputSchema = z
  .object({
    serviceId: z.string().min(1).max(100),
    doctorId: z.string().max(100).optional(),
    preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'preferredDate must be YYYY-MM-DD'),
    preferredTimeRange: z.string().max(60).optional(),
  })
  .strict();

function filterSlotsByTimeRange(slots: string[], range?: string): string[] {
  if (!range) return slots;
  const r = normalizeText(range);
  if (!r || r === 'any' || r === 'all') return slots;
  if (r.includes('morning')) {
    return slots.filter((s) => timeToMinutes(s) < 12 * 60);
  }
  if (r.includes('afternoon')) {
    return slots.filter((s) => {
      const m = timeToMinutes(s);
      return m >= 12 * 60 && m < 17 * 60;
    });
  }
  if (r.includes('evening')) {
    return slots.filter((s) => timeToMinutes(s) >= 17 * 60);
  }
  const hhmmRange = r.match(/^(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})$/);
  if (hhmmRange) {
    const start = timeToMinutes(hhmmRange[1]);
    const end = timeToMinutes(hhmmRange[2]);
    return slots.filter((s) => {
      const m = timeToMinutes(s);
      return m >= start && m <= end;
    });
  }
  return slots;
}

export async function getAvailableSlots(
  rawInput: unknown,
  authenticatedPatientId: string
): Promise<{
  serviceId: string;
  serviceName: string;
  date: string;
  durationMinutes: number;
  preferredTimeRange: string;
  doctorsWithSlots: SlotDoctorOffer[];
  message?: string;
}> {
  const parsed = getSlotsInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid slot lookup parameters.');
  }

  const { serviceId, doctorId, preferredDate, preferredTimeRange } = parsed.data;
  const service = await findServiceByIdOrName(serviceId);
  if (!service) {
    throw new Error(`Invalid serviceId "${serviceId}".`);
  }

  if (!isValidFutureOrTodayDate(preferredDate)) {
    return {
      serviceId: service.serviceId,
      serviceName: service.serviceName,
      date: preferredDate,
      durationMinutes: service.defaultDurationMinutes,
      preferredTimeRange: preferredTimeRange || 'ANY',
      doctorsWithSlots: [],
      message: 'Appointments cannot be scheduled in the past. Please choose today or a future date.',
    };
  }

  let targetDoctors = await prisma.doctor.findMany({
    where: doctorId ? { id: doctorId } : undefined,
    orderBy: { name: 'asc' },
    select: { id: true, name: true, specialty: true },
  });

  if (doctorId && targetDoctors.length === 0) {
    throw new Error(`Doctor "${doctorId}" was not found.`);
  }

  if (!doctorId && service.serviceId.startsWith('specialty-')) {
    targetDoctors = targetDoctors.filter((d) =>
      service.matchingSpecialties.some(
        (m) =>
          normalizeText(d.specialty).includes(m) ||
          m.includes(normalizeText(d.specialty))
      )
    );
  }

  if (targetDoctors.length === 0) {
    return {
      serviceId: service.serviceId,
      serviceName: service.serviceName,
      date: preferredDate,
      durationMinutes: service.defaultDurationMinutes,
      preferredTimeRange: preferredTimeRange || 'ANY',
      doctorsWithSlots: [],
      message: 'No matching doctors are available for this service.',
    };
  }

  const offers: SlotDoctorOffer[] = [];
  for (const doc of targetDoctors) {
    const rawResult = await getAvailableDoctorSlots({
      doctorId: doc.id,
      patientId: authenticatedPatientId,
      date: preferredDate,
      durationMinutes: service.defaultDurationMinutes,
    });

    const futureOnly = rawResult.availableSlots.filter((t) =>
      isSlotInFutureForDate(preferredDate, t)
    );
    const filtered = filterSlotsByTimeRange(futureOnly, preferredTimeRange);

    offers.push({
      doctorId: doc.id,
      doctorName: doc.name,
      specialty: doc.specialty,
      date: preferredDate,
      durationMinutes: service.defaultDurationMinutes,
      slots: filtered,
      ...(filtered.length === 0
        ? {
            reason:
              rawResult.reason ??
              (futureOnly.length > 0 && preferredTimeRange
                ? `No ${preferredTimeRange.toLowerCase()} slots available; other times exist on ${preferredDate}.`
                : `No open slots on ${preferredDate}.`),
          }
        : {}),
    });
  }

  const anySlots = offers.some((o) => o.slots.length > 0);
  return {
    serviceId: service.serviceId,
    serviceName: service.serviceName,
    date: preferredDate,
    durationMinutes: service.defaultDurationMinutes,
    preferredTimeRange: preferredTimeRange || 'ANY',
    doctorsWithSlots: offers,
    ...(!anySlots
      ? {
          message: `No open slots matched ${preferredDate}${preferredTimeRange ? ` (${preferredTimeRange})` : ''}.`,
        }
      : {}),
  };
}

// ============================================================================
// TOOL 4: get_booking_rules
// ============================================================================
export async function getBookingRules(): Promise<PublicBookingRules> {
  const settings = await prisma.clinicSetting.findUnique({
    where: { id: 'default' },
  });

  const clinicName = settings?.clinicName ?? 'Northfield Family Clinic';
  const openingHours = settings?.openingHours ?? 'Mon-Sun 8:00 AM - 6:00 PM';
  const duration = settings?.defaultAppointmentDuration ?? 30;
  const requireApproval = settings?.requirePatientBookingApproval ?? true;

  return {
    clinicName,
    publicOperatingHours: openingHours,
    defaultAppointmentDurationMinutes: duration,
    bookingPolicies: [
      'Appointments can be booked for today (remaining open slots) or future dates.',
      `Standard clinic appointment duration is ${duration} minutes.`,
      requireApproval
        ? 'Online patient bookings are submitted as SCHEDULED requests and confirmed by clinic reception.'
        : 'Online patient bookings are confirmed automatically once slot availability is verified.',
      'Patients cannot hold two overlapping appointments at the same time.',
      'Explicit confirmation of the appointment summary is required before any booking is created.',
    ],
    cancellationPolicies: [
      'Upcoming SCHEDULED or CONFIRMED appointments can be cancelled in the Patient Portal before the visit begins.',
      'Appointments that are already in consultation or completed cannot be cancelled online.',
    ],
    reschedulingRules: [
      'Upcoming appointments can be rescheduled to any open doctor slot before check-in or consultation starts.',
      requireApproval
        ? 'Rescheduled appointments return to SCHEDULED status until confirmed by clinic staff.'
        : 'Rescheduled appointments are confirmed immediately when the new slot is open.',
    ],
  };
}

// ============================================================================
// TOOL 5 VALIDATION & ATOMIC BOOKING
// ============================================================================
export const bookAppointmentInputSchema = z
  .object({
    serviceId: z.string().min(1).max(100),
    doctorId: z.string().min(1).max(100),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
    time: z.string().regex(/^\d{2}:\d{2}$/, 'Time must be HH:mm'),
    preferencesNote: z.string().max(200).optional(),
    confirmedByPatient: z.boolean().optional(),
  })
  .strict();

export interface ValidatedBookingProposal {
  serviceId: string;
  serviceName: string;
  doctorId: string;
  doctorName: string;
  specialty: string;
  date: string;
  time: string;
  durationMinutes: number;
  requiresClinicApproval: boolean;
  preferencesNote?: string;
}

export async function validateBookingProposal(
  rawInput: unknown,
  authenticatedPatientId: string
): Promise<ValidatedBookingProposal> {
  // Reject any attempt to supply patientId / userId
  if (
    rawInput &&
    typeof rawInput === 'object' &&
    ('patientId' in rawInput || 'userId' in rawInput || 'patient_id' in rawInput)
  ) {
    throw new Error('Unauthorized parameter: patient identity is strictly managed by the authenticated session.');
  }

  const parsed = bookAppointmentInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid appointment booking details.');
  }

  const { serviceId, doctorId, date, time, preferencesNote } = parsed.data;
  const service = await findServiceByIdOrName(serviceId);
  if (!service || service.availabilityStatus !== 'AVAILABLE') {
    throw new Error(`Service "${serviceId}" is invalid or currently unavailable.`);
  }

  if (!isValidFutureOrTodayDate(date) || !isSlotInFutureForDate(date, time)) {
    throw new Error('Selected appointment date or time is in the past. Please choose an upcoming slot.');
  }

  const [patient, doctor, settings] = await Promise.all([
    prisma.patient.findUnique({
      where: { id: authenticatedPatientId },
      select: { id: true, status: true },
    }),
    prisma.doctor.findUnique({
      where: { id: doctorId },
      select: { id: true, name: true, specialty: true },
    }),
    prisma.clinicSetting.findUnique({ where: { id: 'default' } }),
  ]);

  if (!patient || patient.status === 'Archived') {
    throw new Error('Authenticated patient account is inactive.');
  }
  if (!doctor) {
    throw new Error('Selected doctor does not exist.');
  }

  if (service.serviceId.startsWith('specialty-')) {
    const matches = service.matchingSpecialties.some(
      (m) =>
        normalizeText(doctor.specialty).includes(m) ||
        m.includes(normalizeText(doctor.specialty))
    );
    if (!matches) {
      throw new Error(`${doctor.name} (${doctor.specialty}) does not provide ${service.serviceName}.`);
    }
  }

  const durationMinutes = service.defaultDurationMinutes;
  const requireApproval = settings?.requirePatientBookingApproval ?? true;
  const targetStatus = requireApproval ? 'SCHEDULED' : 'CONFIRMED';

  const slotCheck = await getAvailableDoctorSlots({
    doctorId: doctor.id,
    patientId: authenticatedPatientId,
    date,
    durationMinutes,
  });

  if (!slotCheck.availableSlots.includes(time)) {
    throw new Error(
      slotCheck.reason ??
        `${doctor.name} does not have an open slot at ${time} on ${date}.`
    );
  }

  const conflict = await validateSchedulingRules({
    doctorId: doctor.id,
    patientId: authenticatedPatientId,
    date,
    time,
    durationMinutes,
    status: targetStatus,
  });

  if (conflict) {
    throw new Error(conflict);
  }

  return {
    serviceId: service.serviceId,
    serviceName: service.serviceName,
    doctorId: doctor.id,
    doctorName: doctor.name,
    specialty: doctor.specialty,
    date,
    time,
    durationMinutes,
    requiresClinicApproval: requireApproval,
    preferencesNote: preferencesNote?.trim() || undefined,
  };
}

export class BookingConflictError extends Error {
  statusCode = 409;
}

export class BookingValidationError extends Error {
  statusCode = 400;
}

export async function bookAppointmentAtomically(params: {
  authenticatedPatientId: string;
  actor: AuthUser;
  serviceId: string;
  doctorId: string;
  date: string;
  time: string;
  preferencesNote?: string;
  bookingSource?: 'PATIENT_PORTAL' | 'AI_ASSISTED';
}) {
  const service = await findServiceByIdOrName(params.serviceId);
  if (!service || service.availabilityStatus !== 'AVAILABLE') {
    throw new BookingValidationError(`Selected service "${params.serviceId}" is unavailable.`);
  }

  if (!isValidFutureOrTodayDate(params.date) || !isSlotInFutureForDate(params.date, params.time)) {
    throw new BookingValidationError('Selected appointment date or time is in the past.');
  }

  const durationMinutes = service.defaultDurationMinutes;
  const bookingSource = params.bookingSource ?? 'AI_ASSISTED';

  return prisma.$transaction(async (tx) => {
    // Serialize concurrent bookings on the same doctor+date and patient+date in PostgreSQL
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${params.doctorId}:${params.date}`}))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`patient:${params.authenticatedPatientId}:${params.date}`}))`;

    const [patient, doctor, settings] = await Promise.all([
      tx.patient.findUnique({
        where: { id: params.authenticatedPatientId },
        include: { notificationPreference: true },
      }),
      tx.doctor.findUnique({ where: { id: params.doctorId } }),
      tx.clinicSetting.findUnique({ where: { id: 'default' } }),
    ]);

    if (!patient || patient.status === 'Archived') {
      throw new BookingValidationError('Patient account is inactive.');
    }
    if (!doctor) {
      throw new BookingValidationError('Selected doctor not found.');
    }

    if (service.serviceId.startsWith('specialty-')) {
      const matches = service.matchingSpecialties.some(
        (m) =>
          normalizeText(doctor.specialty).includes(m) ||
          m.includes(normalizeText(doctor.specialty))
      );
      if (!matches) {
        throw new BookingValidationError(
          `${doctor.name} (${doctor.specialty}) does not provide ${service.serviceName}.`
        );
      }
    }

    const requireApproval = settings?.requirePatientBookingApproval ?? true;
    const targetStatus = requireApproval ? 'SCHEDULED' : 'CONFIRMED';

    // Exact duplicate check
    const exactDuplicate = await tx.appointment.findFirst({
      where: {
        patientId: params.authenticatedPatientId,
        doctorId: params.doctorId,
        date: params.date,
        time: params.time,
        status: { not: 'CANCELLED' },
      },
    });
    if (exactDuplicate) {
      throw new BookingConflictError(
        `You already have an appointment with ${doctor.name} on ${params.date} at ${params.time}.`
      );
    }

    const slotCheck = await getAvailableDoctorSlots(
      {
        doctorId: params.doctorId,
        patientId: params.authenticatedPatientId,
        date: params.date,
        durationMinutes,
      },
      tx
    );

    if (!slotCheck.availableSlots.includes(params.time)) {
      throw new BookingConflictError(
        slotCheck.reason ??
          `${doctor.name} does not have an open slot at ${params.time} on ${params.date}.`
      );
    }

    // Revalidate all scheduling & conflict rules at the exact moment of booking
    const conflict = await validateSchedulingRules(
      {
        doctorId: params.doctorId,
        patientId: params.authenticatedPatientId,
        date: params.date,
        time: params.time,
        durationMinutes,
        status: targetStatus,
      },
      tx
    );

    if (conflict) {
      throw new BookingConflictError(conflict);
    }

    const cleanNote = params.preferencesNote?.trim();
    const defaultSourceNote =
      bookingSource === 'AI_ASSISTED'
        ? 'Booked via AI Booking Assistant'
        : 'Booked via Patient Portal';

    const created = await tx.appointment.create({
      data: {
        patientId: params.authenticatedPatientId,
        doctorId: params.doctorId,
        date: params.date,
        time: params.time,
        durationMinutes,
        category: service.serviceName,
        status: targetStatus,
        bookingSource,
        notes: cleanNote ? `${defaultSourceNote} · ${cleanNote}` : defaultSourceNote,
        createdById: params.actor.id,
        updatedById: params.actor.id,
        visit: {
          create: {
            patientId: params.authenticatedPatientId,
            doctorId: params.doctorId,
            flowStatus: 'EXPECTED',
          },
        },
      },
      include: {
        doctor: { select: { id: true, name: true, specialty: true, room: true } },
        visit: true,
      },
    });

    const allowAlert = patient.notificationPreference?.appointmentUpdates ?? true;
    if (allowAlert) {
      await tx.patientNotification.create({
        data: {
          patientId: params.authenticatedPatientId,
          type: 'APPOINTMENT',
          title: requireApproval ? 'Appointment request received' : 'Appointment confirmed',
          message: requireApproval
            ? `Your ${service.serviceName} request with ${doctor.name} on ${params.date} at ${params.time} is awaiting clinic confirmation.`
            : `Your ${service.serviceName} with ${doctor.name} on ${params.date} at ${params.time} is confirmed.`,
          appointmentId: created.id,
          actionRoute: 'appointments',
        },
      });
    }

    await writeAuditLog(
      {
        actor: params.actor,
        action:
          bookingSource === 'AI_ASSISTED'
            ? 'AI_APPOINTMENT_BOOKED'
            : 'PORTAL_APPOINTMENT_BOOKED',
        entityType: 'Appointment',
        entityId: created.id,
        details: `${bookingSource} booking for ${created.date} ${created.time} with ${doctor.name} (${targetStatus})`,
      },
      tx
    );

    return {
      appointment: created,
      requiresClinicApproval: requireApproval,
    };
  });
}

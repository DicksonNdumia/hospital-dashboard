export type NavRoute =
  | 'dashboard'
  | 'inbox'
  | 'patients'
  | 'appointments'
  | 'schedule'
  | 'queue'
  | 'consultations'
  | 'prescriptions'
  | 'laboratory'
  | 'certificates'
  | 'feedback'
  | 'campaigns'
  | 'reports'
  | 'settings'
  | 'pharmacy_dashboard'
  | 'pharmacy_inventory'
  | 'pharmacy_prescriptions'
  | 'pharmacy_dispensing'
  | 'pharmacy_stock'
  | 'pharmacy_suppliers'
  | 'pharmacy_reports'
  | 'portal_dashboard'
  | 'portal_health'
  | 'portal_appointments'
  | 'portal_book'
  | 'portal_assistant'
  | 'portal_queue'
  | 'portal_labs'
  | 'portal_prescriptions'
  | 'portal_certificates'
  | 'portal_feedback'
  | 'portal_notifications'
  | 'portal_profile';

export type StaffRole =
  | 'ADMIN'
  | 'RECEPTIONIST'
  | 'DOCTOR'
  | 'LAB_TECHNICIAN'
  | 'PHARMACIST'
  | 'PATIENT';

export type AppointmentStatus =
  | 'SCHEDULED'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'COMPLETED'
  | 'NO_SHOW';

export type FlowStatus = 'EXPECTED' | 'WAITING' | 'IN_CONSULTATION' | 'SEEN';

export type AppointmentCategory =
  | 'General Consultation'
  | 'Annual Check-up'
  | 'Follow-up'
  | 'Pediatric Care'
  | 'Vaccination'
  | 'Urgent Visit';

export type PatientStatus = 'Active' | 'New' | 'Follow-up' | 'Archived';

export type CampaignStatus = 'DRAFT' | 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';

export type LabOrderStatus =
  | 'REQUESTED'
  | 'SAMPLE_COLLECTED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'RELEASED';

export type LabPriority = 'ROUTINE' | 'URGENT' | 'STAT';

export type LabResultFlag = 'NORMAL' | 'LOW' | 'HIGH' | 'CRITICAL';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  doctorId: string | null;
  patientId: string | null;
}

export interface StaffAccount {
  id: string;
  email: string;
  name: string;
  active: boolean;
  role: StaffRole;
  doctorId: string | null;
  doctorName: string | null;
  patientId: string | null;
  patientName: string | null;
  createdAt: string;
}

export interface DoctorSchedule {
  id: string;
  doctorId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isActive: boolean;
}

export interface Doctor {
  id: string;
  userId?: string | null;
  name: string;
  specialty: string;
  room: string;
  avatarUrl?: string | null;
  initials: string;
  color: string;
  availableToday: boolean;
  dailyCapacity: number;
  schedules?: DoctorSchedule[];
}

export interface Patient {
  id: string;
  userId?: string | null;
  name: string;
  phone: string;
  email: string;
  dateOfBirth: string;
  insuranceProvider: string;
  memberId: string;
  assignedDoctorId: string | null;
  status: PatientStatus;
  lastAppointment: string;
  tags: string[];
  notes: string;
  avatarColor: string;
  archivedAt?: string | null;
}

export interface PatientVisit {
  id: string;
  appointmentId: string;
  patientId: string;
  doctorId: string;
  flowStatus: FlowStatus;
  expectedAt: string;
  checkedInAt?: string | null;
  consultationStartAt?: string | null;
  completedAt?: string | null;
  waitingMinutes?: number | null;
}

export interface Consultation {
  id: string;
  visitId: string;
  appointmentId: string;
  doctorId: string;
  patientId: string;
  chiefComplaint: string;
  clinicalNotes: string;
  diagnosis: string;
  followUpPlan: string;
  startedAt: string;
  completedAt?: string | null;
}

export interface Appointment {
  id: string;
  patientId: string;
  doctorId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  durationMinutes: number;
  category: AppointmentCategory | string;
  status: AppointmentStatus;
  bookingSource?: string;
  notes?: string | null;
  remindedAt?: string | null;
  createdById?: string | null;
  updatedById?: string | null;
  visit?: PatientVisit | null;
  consultation?: Consultation | null;
  doctor?: { id: string; name: string; specialty: string; room: string } | null;
}

export interface InternalMessage {
  id: string;
  senderId?: string | null;
  senderName: string;
  senderRole: string;
  text: string;
  attachmentName?: string | null;
  attachmentType?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  patientId: string | null;
  waitingReply: boolean;
  unreadCount: number;
  lastUpdated: string;
  messages: InternalMessage[];
}

export interface Campaign {
  id: string;
  name: string;
  audience: string;
  recipientCount: number;
  status: CampaignStatus;
  scheduledDate: string;
  messageTemplate: string;
  sentCount: number;
  readCount: number;
  replyCount: number;
  bookingsCount: number;
}

export interface ClinicAnalytics {
  totalAppointmentsToday: number;
  completedAppointmentsToday: number;
  waitingCount: number;
  inConsultationCount: number;
  noShowCountToday: number;
  noShowRate: number;
  totalRegisteredPatients: number;
  averageWaitMinutes: number;
  unreadMessagesCount: number;
  campaignBookings: number;
  pendingLabOrders?: number;
  underReviewLabOrders?: number;
  releasedLabOrders?: number;
  waitingQueueCount?: number;
  pendingPrescriptionsCount?: number;
  lowStockMedicinesCount?: number;
  appointmentTrends: Array<{
    day: string;
    date: string;
    Scheduled: number;
    Completed: number;
    NoShow: number;
  }>;
  doctorWorkload: Array<{
    id: string;
    name: string;
    specialty: string;
    totalVisits: number;
    todayVisits: number;
    completedVisits: number;
    dailyCapacity: number;
    utilization: number;
  }>;
}

export interface ClinicSettings {
  clinicName: string;
  address: string;
  phone: string;
  email: string;
  openingHours: string;
  autoReminder24h: boolean;
  autoReminder2h: boolean;
  includeParkingNote: boolean;
  defaultAppointmentDuration: number;
  requirePatientBookingApproval?: boolean;
}

export interface AuditLogEntry {
  id: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface LabTest {
  id: string;
  code: string;
  name: string;
  category: string;
  sampleType: string;
  unit: string;
  referenceRange: string;
  turnaroundHours: number;
  priceCents: number;
  active: boolean;
}

export interface LabResult {
  id: string;
  labOrderId: string;
  parameterName: string;
  value: string;
  unit: string;
  referenceRange: string;
  flag: LabResultFlag;
  notes: string;
  enteredById?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LabReport {
  id: string;
  labOrderId: string;
  patientId: string;
  title: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
}

export interface LabOrder {
  id: string;
  orderNumber: string;
  patientId: string;
  doctorId: string;
  appointmentId?: string | null;
  labTestId: string;
  technicianId?: string | null;
  status: LabOrderStatus;
  priority: LabPriority;
  clinicalIndication: string;
  sampleId?: string | null;
  sampleCollectedAt?: string | null;
  processingStartedAt?: string | null;
  completedAt?: string | null;
  reviewStartedAt?: string | null;
  approvedAt?: string | null;
  approvedById?: string | null;
  releasedAt?: string | null;
  doctorReviewNotes: string;
  createdAt: string;
  updatedAt: string;
  labTest: LabTest;
  patient?: {
    id: string;
    name: string;
    email: string;
    phone: string;
    dateOfBirth: string;
  };
  doctor: {
    id: string;
    name: string;
    specialty: string;
    room?: string;
  };
  technician?: {
    id: string;
    name: string;
    email: string;
  } | null;
  approvedBy?: {
    id: string;
    name: string;
    email?: string;
  } | null;
  results: LabResult[];
  reports: LabReport[];
}

export interface LabTechnicianOption {
  id: string;
  name: string;
  email: string;
}

export interface NotificationPreference {
  appointmentUpdates: boolean;
  labReportAlerts: boolean;
  campaignAnnouncements: boolean;
}

export interface PatientNotification {
  id: string;
  patientId: string;
  campaignId?: string | null;
  type: 'CAMPAIGN' | 'LAB_REPORT' | 'APPOINTMENT' | 'SYSTEM';
  title: string;
  message: string;
  actionRoute?: string | null;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
  campaign?: {
    id: string;
    name: string;
    audience: string;
    scheduledDate: string;
    messageTemplate: string;
  } | null;
}

export interface ReleasedLabReportItem extends LabReport {
  orderNumber: string;
  testName: string;
  testCode: string;
  doctorName: string;
  releasedAt?: string | null;
  status: LabOrderStatus;
}

export type BloodGroup =
  | 'A_POS'
  | 'A_NEG'
  | 'B_POS'
  | 'B_NEG'
  | 'AB_POS'
  | 'AB_NEG'
  | 'O_POS'
  | 'O_NEG'
  | 'UNKNOWN';

export type GenderIdentity =
  | 'FEMALE'
  | 'MALE'
  | 'NON_BINARY'
  | 'OTHER'
  | 'PREFER_NOT_TO_SAY';

export type RecordSource = 'PATIENT_REPORTED' | 'CLINICIAN_RECORDED';

export type VerificationStatus = 'PATIENT_REPORTED' | 'PENDING_REVIEW' | 'VERIFIED';

export interface PatientHealthProfileData {
  id: string;
  patientId: string;
  bloodGroup: BloodGroup;
  bloodGroupSource: RecordSource;
  bloodGroupStatus: VerificationStatus;
  bloodGroupVerifiedById?: string | null;
  bloodGroupVerifiedBy?: { id: string; name: string } | null;
  bloodGroupVerifiedAt?: string | null;
  previousSurgeries: string;
  familyMedicalHistory: string;
  relevantMedicalHistory: string;
  lifestyleNotes: string;
  historySource: RecordSource;
  historyStatus: VerificationStatus;
  historyVerifiedById?: string | null;
  historyVerifiedBy?: { id: string; name: string } | null;
  historyVerifiedAt?: string | null;
  lastUpdatedById?: string | null;
  lastUpdatedBy?: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface PatientMeasurement {
  id: string;
  patientId: string;
  recordedById?: string | null;
  recordedBy?: { id: string; name: string } | null;
  doctorId?: string | null;
  doctor?: { id: string; name: string; specialty: string } | null;
  weightKg?: number | null;
  heightCm?: number | null;
  bmi?: number | null;
  bloodPressureSystolic?: number | null;
  bloodPressureDiastolic?: number | null;
  temperatureCelsius?: number | null;
  notes: string;
  source: RecordSource;
  verificationStatus: VerificationStatus;
  verifiedById?: string | null;
  verifiedBy?: { id: string; name: string } | null;
  verifiedAt?: string | null;
  measuredAt: string;
  createdAt: string;
}

export interface PatientAllergy {
  id: string;
  patientId: string;
  allergen: string;
  reaction: string;
  severity: 'MILD' | 'MODERATE' | 'SEVERE';
  notes: string;
  source: RecordSource;
  verificationStatus: VerificationStatus;
  createdById?: string | null;
  createdBy?: { id: string; name: string } | null;
  verifiedById?: string | null;
  verifiedBy?: { id: string; name: string } | null;
  verifiedByDoctor?: { id: string; name: string } | null;
  verifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MedicalCondition {
  id: string;
  patientId: string;
  conditionName: string;
  diagnosedDate: string;
  status: 'ACTIVE' | 'MANAGED' | 'RESOLVED';
  notes: string;
  source: RecordSource;
  verificationStatus: VerificationStatus;
  createdById?: string | null;
  createdBy?: { id: string; name: string } | null;
  verifiedById?: string | null;
  verifiedBy?: { id: string; name: string } | null;
  verifiedByDoctor?: { id: string; name: string } | null;
  verifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PatientMedication {
  id: string;
  patientId: string;
  medicationName: string;
  dosage: string;
  frequency: string;
  prescribedBy: string;
  startDate: string;
  active: boolean;
  notes: string;
  source: RecordSource;
  verificationStatus: VerificationStatus;
  createdById?: string | null;
  createdBy?: { id: string; name: string } | null;
  verifiedById?: string | null;
  verifiedBy?: { id: string; name: string } | null;
  verifiedByDoctor?: { id: string; name: string } | null;
  verifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClinicalNoteItem {
  id: string;
  patientId: string;
  doctorId?: string | null;
  doctor?: { id: string; name: string; specialty: string } | null;
  authorId?: string | null;
  author?: { id: string; name: string } | null;
  authorName: string;
  title: string;
  noteType: 'CLINICAL_VERIFICATION' | 'DIAGNOSIS' | 'FOLLOW_UP' | 'GENERAL';
  content: string;
  diagnosisCode: string;
  verificationStatus: VerificationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface HealthProfileBundle {
  patient: {
    id: string;
    userId?: string | null;
    name: string;
    email: string;
    phone: string;
    dateOfBirth: string;
    genderIdentity?: GenderIdentity | null;
    sexAssignedAtBirth: string;
    residentialAddress: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    emergencyContactRelationship: string;
    insuranceProvider: string;
    memberId: string;
    assignedDoctorId?: string | null;
    assignedDoctor?: {
      id: string;
      name: string;
      specialty: string;
      room: string;
    } | null;
    status: string;
  };
  healthProfile: PatientHealthProfileData;
  measurements: PatientMeasurement[];
  allergies: PatientAllergy[];
  medicalConditions: MedicalCondition[];
  medications: PatientMedication[];
  clinicalNotes: ClinicalNoteItem[];
  completeness: {
    percentage: number;
    missingFields: string[];
  };
}

// ==========================================
// PHARMACY, QUEUE, CERTIFICATES & FEEDBACK
// ==========================================

export type DosageForm =
  | 'TABLET'
  | 'CAPSULE'
  | 'SYRUP'
  | 'INJECTION'
  | 'CREAM'
  | 'OINTMENT'
  | 'DROPS'
  | 'INHALER'
  | 'POWDER'
  | 'OTHER';

export type PrescriptionStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'PARTIALLY_DISPENSED'
  | 'DISPENSED'
  | 'CANCELLED';

export type StockTransactionType =
  | 'STOCK_RECEIVED'
  | 'STOCK_DISPENSED'
  | 'STOCK_ADJUSTED'
  | 'STOCK_EXPIRED'
  | 'STOCK_DAMAGED'
  | 'STOCK_RETURNED';

export interface MedicineCategory {
  id: string;
  name: string;
  description: string;
  active: boolean;
  _count?: { medicines: number };
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  active: boolean;
  batchCount?: number;
  totalUnitsReceived?: number;
  lastReceivedDate?: string | null;
}

export interface MedicineBatch {
  id: string;
  medicineId: string;
  supplierId?: string | null;
  batchNumber: string;
  quantityReceived: number;
  availableQuantity: number;
  purchasePriceCents: number;
  expiryDate: string;
  receivedDate: string;
  notes: string;
  expiryStatus?: 'ACTIVE' | 'NEAR_EXPIRY' | 'EXPIRED';
  medicine?: {
    id: string;
    name: string;
    genericName?: string;
    strength: string;
    unitOfMeasurement?: string;
    category?: MedicineCategory;
  };
  supplier?: { id: string; name: string; phone?: string } | null;
}

export interface Medicine {
  id: string;
  name: string;
  genericName: string;
  brandName: string;
  categoryId: string;
  category: MedicineCategory;
  description: string;
  strength: string;
  dosageForm: DosageForm;
  unitOfMeasurement: string;
  reorderLevel: number;
  storageInstructions: string;
  requiresPrescription: boolean;
  active: boolean;
  archivedAt?: string | null;
  batches: MedicineBatch[];
  availableStock: number;
  expiredStock: number;
  nearestExpiry: string | null;
  isLowStock: boolean;
}

export interface StockTransaction {
  id: string;
  medicineId: string;
  batchId?: string | null;
  type: StockTransactionType;
  quantity: number;
  balanceAfter: number;
  reason: string;
  referenceId?: string | null;
  createdAt: string;
  medicine?: { id: string; name: string; strength: string; unitOfMeasurement?: string };
  batch?: { id: string; batchNumber: string; expiryDate?: string } | null;
  user?: { id: string; name: string } | null;
}

export interface PrescriptionItem {
  id: string;
  prescriptionId: string;
  medicineId?: string | null;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantityPrescribed: number;
  quantityDispensed: number;
  instructions: string;
  availableStock?: number;
  availableBatches?: Array<{
    id: string;
    batchNumber: string;
    availableQuantity: number;
    expiryDate: string;
  }>;
}

export interface DispensingItem {
  id: string;
  dispensingId: string;
  prescriptionItemId: string;
  medicineId: string;
  batchId: string;
  quantityDispensed: number;
  unitPriceCents: number;
  medicine?: { id: string; name: string; strength: string; unitOfMeasurement?: string };
  batch?: { id: string; batchNumber: string; expiryDate: string };
}

export interface Dispensing {
  id: string;
  receiptNumber: string;
  prescriptionId: string;
  patientId: string;
  pharmacistId?: string | null;
  dispensedAt: string;
  notes: string;
  patient?: { id: string; name: string; email?: string; phone?: string };
  pharmacist?: { id: string; name: string } | null;
  prescription?: {
    id: string;
    prescriptionNumber: string;
    status?: string;
    doctor?: { id: string; name: string };
  };
  items: DispensingItem[];
}

export interface Prescription {
  id: string;
  prescriptionNumber: string;
  patientId: string;
  doctorId: string;
  consultationId?: string | null;
  visitId?: string | null;
  appointmentId?: string | null;
  prescriptionDate: string;
  status: PrescriptionStatus;
  notes: string;
  pharmacistConcern: string;
  concernFlaggedAt?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  patient?: { id: string; name: string; email: string; phone: string; dateOfBirth: string };
  doctor: { id: string; name: string; specialty: string; room?: string };
  reviewedBy?: { id: string; name: string } | null;
  concernFlaggedBy?: { id: string; name: string } | null;
  items: PrescriptionItem[];
  dispensings?: Dispensing[];
}

export interface PharmacyOverview {
  totalMedicines: number;
  totalUnitsInStock: number;
  pendingPrescriptions: number;
  dispensedToday: number;
  lowStockCount: number;
  nearExpiryCount: number;
  expiredWithStockCount: number;
  lowStockMedicines: Array<{
    id: string;
    name: string;
    genericName: string;
    strength: string;
    category: string;
    availableQuantity: number;
    reorderLevel: number;
    unitOfMeasurement: string;
  }>;
  nearExpiryBatches: MedicineBatch[];
  expiredBatchesWithStock: MedicineBatch[];
  recentDispensings: Dispensing[];
  recentTransactions: StockTransaction[];
}

export interface PharmacyReportBundle {
  inventoryReport: Array<{
    id: string;
    name: string;
    genericName: string;
    category: string;
    strength: string;
    dosageForm: string;
    availableQuantity: number;
    expiredQuantity: number;
    reorderLevel: number;
    status: 'ADEQUATE' | 'LOW_STOCK' | 'ARCHIVED';
  }>;
  expiryReport: MedicineBatch[];
  stockMovements: StockTransaction[];
  dispensingHistory: Dispensing[];
  prescriptionStatusBreakdown: Record<string, number>;
  totalPrescriptions: number;
}

export type QueuePriority = 'NORMAL' | 'PRIORITY' | 'URGENT';
export type QueueStatus =
  | 'WAITING'
  | 'CALLED'
  | 'IN_CONSULTATION'
  | 'COMPLETED'
  | 'SKIPPED'
  | 'CANCELLED';

export interface QueueEntry {
  id: string;
  queueNumber: string;
  queueDate: string;
  patientId: string;
  doctorId?: string | null;
  visitId: string;
  appointmentId?: string | null;
  priority: QueuePriority;
  position: number;
  status: QueueStatus;
  isWalkIn: boolean;
  reason: string;
  checkedInAt: string;
  calledAt?: string | null;
  consultationStartAt?: string | null;
  completedAt?: string | null;
  waitingMinutes?: number | null;
  patient?: { id: string; name: string; phone: string; email?: string; dateOfBirth?: string };
  doctor?: { id: string; name: string; specialty: string; room: string } | null;
  appointment?: { id: string; date?: string; time: string; category: string; status?: string } | null;
  visit?: {
    id: string;
    flowStatus: FlowStatus;
    consultation?: Consultation | null;
  } | null;
}

export interface QueueHistoryItem {
  id: string;
  queueEntryId: string;
  fromStatus?: string | null;
  toStatus: string;
  action: string;
  actorName: string;
  notes: string;
  createdAt: string;
  queueEntry?: {
    queueNumber: string;
    patient: { name: string };
  };
}

export interface QueueBoardBundle {
  date: string;
  entries: QueueEntry[];
  summary: {
    waiting: number;
    called: number;
    inConsultation: number;
    completed: number;
    skipped: number;
    cancelled: number;
    averageWaitMinutes: number;
  };
  history: QueueHistoryItem[];
}

export type CertificateTemplateType =
  | 'SICK_LEAVE'
  | 'FITNESS_FOR_WORK'
  | 'SCHOOL_EXCUSE'
  | 'MEDICAL_ATTENDANCE'
  | 'CUSTOM';

export interface CertificateTemplate {
  type: CertificateTemplateType;
  label: string;
  defaultTitle: string;
  defaultStatement: string;
}

export interface MedicalCertificate {
  id: string;
  certificateNumber: string;
  patientId: string;
  doctorId: string;
  visitId?: string | null;
  consultationId?: string | null;
  appointmentId?: string | null;
  templateType: CertificateTemplateType;
  title: string;
  consultationDate: string;
  issueDate: string;
  restDays?: number | null;
  absenceFrom?: string | null;
  absenceTo?: string | null;
  medicalStatement: string;
  doctorProfessionalDetails: string;
  signatureText: string;
  createdAt: string;
  patient?: { id: string; name: string; email: string; phone: string; dateOfBirth: string };
  doctor: { id: string; name: string; specialty: string; room: string };
  consultation?: { id: string; diagnosis: string; chiefComplaint: string } | null;
}

export interface ClinicalVisitBundle {
  id: string;
  appointmentId?: string | null;
  patientId: string;
  doctorId: string;
  visitType: 'APPOINTMENT' | 'WALK_IN' | string;
  isWalkIn: boolean;
  flowStatus: FlowStatus;
  checkedInAt?: string | null;
  consultationStartAt?: string | null;
  completedAt?: string | null;
  waitingMinutes?: number | null;
  patient: { id: string; name: string; email: string; phone: string; dateOfBirth: string };
  doctor: { id: string; name: string; specialty: string; room: string };
  appointment?: {
    id: string;
    date: string;
    time: string;
    category: string;
    status: string;
    notes?: string | null;
  } | null;
  queueEntry?: {
    id: string;
    queueNumber: string;
    priority: QueuePriority;
    status: QueueStatus;
    reason: string;
  } | null;
  consultation?: Consultation | null;
  prescriptions: Prescription[];
  medicalCertificates: MedicalCertificate[];
}

export interface PatientFeedbackItem {
  id: string;
  visitId: string;
  appointmentId?: string | null;
  doctorId?: string | null;
  overallRating: number;
  doctorRating?: number | null;
  receptionRating: number;
  waitingTimeRating: number;
  comments: string;
  isAnonymousToDoctors: boolean;
  adminNotes: string;
  reviewedAt?: string | null;
  submittedAt: string;
  patientName?: string;
  doctor?: { id: string; name: string; specialty: string } | null;
  appointment?: { id: string; date: string; time: string; category: string } | null;
  visit?: { id: string; visitType: string; completedAt?: string | null } | null;
  reviewedBy?: { id: string; name: string } | null;
}

export interface FeedbackDashboardBundle {
  feedbacks: PatientFeedbackItem[];
  analytics: {
    totalSubmissions: number;
    averageOverall: number;
    averageDoctor: number;
    averageReception: number;
    averageWaitingTime: number;
    ratingDistribution: Array<{
      stars: number;
      label: string;
      count: number;
      percentage: number;
    }>;
    trendSeries: Array<{
      date: string;
      averageRating: number;
      submissions: number;
    }>;
    doctorBreakdown: Array<{
      doctorId: string;
      doctorName: string;
      specialty: string;
      count: number;
      averageDoctorRating: number;
      averageOverallRating: number;
    }>;
  };
}

export interface EligibleFeedbackVisit {
  id: string;
  visitType: string;
  completedAt?: string | null;
  doctor: { id: string; name: string; specialty: string };
  appointment?: { id: string; date: string; time: string; category: string } | null;
}

export interface PortalOverview {
  patient: {
    id: string;
    name: string;
    email: string;
    phone: string;
    dateOfBirth: string;
    genderIdentity?: GenderIdentity | null;
    sexAssignedAtBirth?: string;
    residentialAddress?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    emergencyContactRelationship?: string;
    insuranceProvider: string;
    memberId: string;
    status: string;
    assignedDoctor?: {
      id: string;
      name: string;
      specialty: string;
      room: string;
    } | null;
  };
  healthProfileCompleteness?: {
    percentage: number;
    missingFields: string[];
  };
  notificationPreference: NotificationPreference;
  appointments: Appointment[];
  labOrders: LabOrder[];
  releasedReports: ReleasedLabReportItem[];
  notifications: PatientNotification[];
  prescriptions?: Prescription[];
  medicalCertificates?: MedicalCertificate[];
  feedbacks?: PatientFeedbackItem[];
  eligibleFeedbackVisits?: EligibleFeedbackVisit[];
  activeQueueEntry?: QueueEntry | null;
  patientsAhead?: number;
  requirePatientBookingApproval: boolean;
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant?: 'success' | 'info' | 'warning' | 'error';
}

export interface AssistantSlotOffer {
  doctorId: string;
  doctorName: string;
  specialty: string;
  date: string;
  durationMinutes: number;
  slots: string[];
  reason?: string;
}

export interface AssistantPendingBooking {
  confirmationToken: string;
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

export interface AssistantBookedAppointment {
  id: string;
  service: string;
  doctorName: string;
  doctorSpecialty: string;
  date: string;
  time: string;
  durationMinutes: number;
  status: string;
  bookingSource: string;
  requiresClinicApproval: boolean;
}

export interface AssistantChatResponse {
  conversationId: string;
  reply: string;
  offeredSlots: AssistantSlotOffer[];
  pendingBooking: AssistantPendingBooking | null;
  bookedAppointment: AssistantBookedAppointment | null;
}

export interface AssistantConfirmResponse {
  conversationId: string;
  appointment: AssistantBookedAppointment;
  confirmationMessage: string;
}




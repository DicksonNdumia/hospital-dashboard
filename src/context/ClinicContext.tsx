import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  Appointment,
  AppointmentStatus,
  AssistantChatResponse,
  AssistantConfirmResponse,
  AuditLogEntry,
  AuthUser,
  BloodGroup,
  Campaign,
  CampaignStatus,
  CertificateTemplate,
  CertificateTemplateType,
  ClinicAnalytics,
  ClinicSettings,
  ClinicalVisitBundle,
  Conversation,
  Dispensing,
  Doctor,
  DoctorSchedule,
  DosageForm,
  FeedbackDashboardBundle,
  FlowStatus,
  GenderIdentity,
  HealthProfileBundle,
  LabOrder,
  LabOrderStatus,
  LabPriority,
  LabResultFlag,
  LabTechnicianOption,
  LabTest,
  MedicalCertificate,
  Medicine,
  MedicineBatch,
  MedicineCategory,
  NavRoute,
  NotificationPreference,
  Patient,
  PharmacyOverview,
  PharmacyReportBundle,
  PortalOverview,
  Prescription,
  QueueBoardBundle,
  QueueEntry,
  QueuePriority,
  QueueStatus,
  StaffAccount,
  StaffRole,
  StockTransaction,
  StockTransactionType,
  Supplier,
  ToastItem,
} from '../types/clinic';
import {
  apiDownloadBlob,
  apiRequest,
  getAuthToken,
  setAuthToken,
  setOnUnauthorized,
} from '../lib/api';

function defaultRouteForRole(role: StaffRole): NavRoute {
  if (role === 'PATIENT') return 'portal_dashboard';
  if (role === 'LAB_TECHNICIAN') return 'laboratory';
  if (role === 'PHARMACIST') return 'pharmacy_dashboard';
  return 'dashboard';
}

export interface AppointmentModalDraft {
  mode: 'create' | 'edit';
  appointment?: Appointment;
  defaultDate?: string;
  defaultTime?: string;
  defaultDoctorId?: string;
  defaultPatientId?: string;
}

export interface PatientModalDraft {
  mode: 'create' | 'edit';
  patient?: Patient;
}

export type AuthStateStatus =
  | 'loading'
  | 'setup_required'
  | 'unauthenticated'
  | 'authenticated';

const DEFAULT_SETTINGS: ClinicSettings = {
  clinicName: 'Northfield Family Clinic',
  address: '410 Northfield Avenue, Suite 200',
  phone: '+1 (555) 200-4800',
  email: 'reception@northfieldclinic.org',
  openingHours: 'Mon-Sun 8:00 AM - 6:00 PM',
  autoReminder24h: true,
  autoReminder2h: true,
  includeParkingNote: true,
  defaultAppointmentDuration: 30,
};

interface ClinicContextValue {
  authStatus: AuthStateStatus;
  authUser: AuthUser | null;
  defaultAdmin: { name: string; email: string };
  setupInitialAdmin: (input: {
    name: string;
    email: string;
    password: string;
  }) => Promise<void>;
  patientRegister: (input: {
    name: string;
    email: string;
    password: string;
    phone: string;
    dateOfBirth: string;
    insuranceProvider?: string;
    memberId?: string;
  }) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;

  activeRoute: NavRoute;
  setActiveRoute: (route: NavRoute) => void;
  isLoadingData: boolean;
  refreshAllData: () => Promise<void>;

  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  conversations: Conversation[];
  campaigns: Campaign[];
  analytics: ClinicAnalytics | null;
  settings: ClinicSettings;
  staffAccounts: StaffAccount[];
  auditLogs: AuditLogEntry[];
  labTests: LabTest[];
  labOrders: LabOrder[];
  labTechnicians: LabTechnicianOption[];
  portalOverview: PortalOverview | null;
  portalBookingOptions: {
    services: string[];
    doctors: Doctor[];
    requirePatientBookingApproval: boolean;
  } | null;
  toasts: ToastItem[];

  activeConversationId: string;
  setActiveConversationId: (id: string) => void;
  selectConversation: (id: string) => Promise<void>;
  openConversationForPatient: (patientId: string) => Promise<void>;
  createConversation: (title: string, patientId?: string) => Promise<void>;
  sendMessage: (
    conversationId: string,
    text: string,
    attachment?: { name: string; type: 'pdf' | 'form' | 'location' }
  ) => Promise<void>;

  appointmentModal: AppointmentModalDraft | null;
  openAppointmentModal: (draft: AppointmentModalDraft) => void;
  closeAppointmentModal: () => void;

  patientModal: PatientModalDraft | null;
  openPatientModal: (draft: PatientModalDraft) => void;
  closePatientModal: () => void;

  profilePatientId: string | null;
  setProfilePatientId: (id: string | null) => void;

  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;

  // Backend-connected operations
  saveAppointment: (
    data: Omit<Appointment, 'id' | 'status'> & {
      id?: string;
      status?: AppointmentStatus;
    }
  ) => Promise<void>;
  updateAppointmentStatus: (id: string, status: AppointmentStatus) => Promise<void>;
  transitionVisitFlow: (
    appointmentId: string,
    targetStatus: Exclude<FlowStatus, 'EXPECTED'>,
    consultationDetails?: {
      chiefComplaint?: string;
      clinicalNotes?: string;
      diagnosis?: string;
      followUpPlan?: string;
    }
  ) => Promise<void>;
  cancelAppointment: (id: string) => Promise<void>;
  remindAllExpectedToday: () => Promise<void>;
  remindSingleAppointment: (id: string) => Promise<void>;

  savePatient: (
    data: Omit<Patient, 'id' | 'avatarColor'> & { id?: string }
  ) => Promise<Patient>;
  updatePatientNotes: (patientId: string, notes: string) => Promise<void>;
  archivePatient: (patientId: string) => Promise<void>;
  provisionPatientPortalAccount: (
    patientId: string,
    password: string
  ) => Promise<void>;

  saveCampaign: (data: {
    id?: string;
    name: string;
    audience: string;
    recipientCount: number;
    status: CampaignStatus;
    scheduledDate: string;
    messageTemplate: string;
  }) => Promise<void>;
  executeCampaignNow: (campaignId: string) => Promise<void>;
  scheduleCampaign: (campaignId: string, scheduledDate: string) => Promise<void>;
  cancelCampaign: (campaignId: string) => Promise<void>;

  registerDoctor: (data: {
    name: string;
    specialty: string;
    room: string;
    dailyCapacity: number;
  }) => Promise<void>;
  toggleDoctorAvailability: (doctorId: string) => Promise<void>;
  updateDoctorSchedule: (
    doctorId: string,
    schedules: Array<Omit<DoctorSchedule, 'id' | 'doctorId'>>
  ) => Promise<void>;

  updateSettings: (next: ClinicSettings) => Promise<void>;
  registerStaffUser: (data: {
    name: string;
    email: string;
    password: string;
    role: StaffRole;
    specialty?: string;
    room?: string;
    patientId?: string;
    phone?: string;
    dateOfBirth?: string;
    insuranceProvider?: string;
    memberId?: string;
    assignedDoctorId?: string | null;
  }) => Promise<void>;
  toggleStaffActive: (userId: string, active: boolean) => Promise<void>;

  // Laboratory Management operations
  createLabTest: (data: {
    code: string;
    name: string;
    category: string;
    sampleType: string;
    unit: string;
    referenceRange: string;
    turnaroundHours: number;
    priceCents: number;
  }) => Promise<void>;
  createLabOrder: (data: {
    patientId: string;
    doctorId?: string;
    appointmentId?: string | null;
    labTestId: string;
    technicianId?: string | null;
    priority: LabPriority;
    clinicalIndication: string;
  }) => Promise<LabOrder>;
  assignLabOrder: (orderId: string, technicianId: string | null) => Promise<void>;
  saveLabResults: (
    orderId: string,
    results: Array<{
      parameterName: string;
      value: string;
      unit: string;
      referenceRange: string;
      flag: LabResultFlag;
      notes: string;
    }>
  ) => Promise<void>;
  uploadLabReport: (orderId: string, file: File, title?: string) => Promise<void>;
  transitionLabOrder: (
    orderId: string,
    targetStatus: Exclude<LabOrderStatus, 'REQUESTED'>,
    extra?: { sampleId?: string; doctorReviewNotes?: string }
  ) => Promise<void>;
  downloadLabReport: (reportId: string, fallbackFilename?: string) => Promise<void>;

  // Patient Portal operations
  fetchAvailableSlots: (params: {
    doctorId: string;
    date: string;
    durationMinutes?: number;
  }) => Promise<{ availableSlots: string[]; reason?: string }>;
  bookPortalAppointment: (data: {
    doctorId: string;
    date: string;
    time: string;
    durationMinutes?: number;
    category: string;
    notes?: string;
  }) => Promise<void>;
  updatePortalAppointment: (
    appointmentId: string,
    data: {
      action: 'CANCEL' | 'RESCHEDULE';
      date?: string;
      time?: string;
      notes?: string;
    }
  ) => Promise<void>;
  updatePortalProfile: (data: {
    phone?: string;
    insuranceProvider?: string;
    memberId?: string;
    notificationPreference?: NotificationPreference;
  }) => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  sendAssistantMessage: (params: {
    message: string;
    conversationId?: string;
  }) => Promise<AssistantChatResponse>;
  confirmAssistantBooking: (params: {
    conversationId: string;
    confirmationToken: string;
    preferencesNote?: string;
  }) => Promise<AssistantConfirmResponse>;
  resetAssistantConversation: (conversationId?: string) => Promise<void>;

  // Patient Health Profile operations
  fetchHealthProfile: (patientId: string) => Promise<HealthProfileBundle>;
  updatePersonalHealthProfile: (
    patientId: string,
    data: {
      name?: string;
      email?: string;
      phone?: string;
      dateOfBirth?: string;
      genderIdentity?: GenderIdentity | null;
      sexAssignedAtBirth?: string;
      residentialAddress?: string;
      emergencyContactName?: string;
      emergencyContactPhone?: string;
      emergencyContactRelationship?: string;
      insuranceProvider?: string;
      memberId?: string;
    }
  ) => Promise<HealthProfileBundle>;
  updateClinicalHealthInfo: (
    patientId: string,
    data: {
      bloodGroup?: BloodGroup;
      previousSurgeries?: string;
      familyMedicalHistory?: string;
      relevantMedicalHistory?: string;
      lifestyleNotes?: string;
      verifyBloodGroup?: boolean;
      verifyHistory?: boolean;
    }
  ) => Promise<HealthProfileBundle>;
  recordMeasurement: (
    patientId: string,
    data: {
      weightKg?: number | null;
      heightCm?: number | null;
      bloodPressureSystolic?: number | null;
      bloodPressureDiastolic?: number | null;
      temperatureCelsius?: number | null;
      notes?: string;
      measuredAt?: string;
    }
  ) => Promise<HealthProfileBundle>;
  verifyMeasurement: (
    patientId: string,
    measurementId: string
  ) => Promise<HealthProfileBundle>;
  addAllergy: (
    patientId: string,
    data: {
      allergen: string;
      reaction?: string;
      severity?: 'MILD' | 'MODERATE' | 'SEVERE';
      notes?: string;
    }
  ) => Promise<HealthProfileBundle>;
  updateAllergy: (
    patientId: string,
    itemId: string,
    data: {
      allergen?: string;
      reaction?: string;
      severity?: 'MILD' | 'MODERATE' | 'SEVERE';
      notes?: string;
    }
  ) => Promise<HealthProfileBundle>;
  verifyAllergy: (patientId: string, itemId: string) => Promise<HealthProfileBundle>;
  deleteAllergy: (patientId: string, itemId: string) => Promise<HealthProfileBundle>;
  addMedicalCondition: (
    patientId: string,
    data: {
      conditionName: string;
      diagnosedDate?: string;
      status?: 'ACTIVE' | 'MANAGED' | 'RESOLVED';
      notes?: string;
    }
  ) => Promise<HealthProfileBundle>;
  updateMedicalCondition: (
    patientId: string,
    itemId: string,
    data: {
      conditionName?: string;
      diagnosedDate?: string;
      status?: 'ACTIVE' | 'MANAGED' | 'RESOLVED';
      notes?: string;
    }
  ) => Promise<HealthProfileBundle>;
  verifyMedicalCondition: (
    patientId: string,
    itemId: string
  ) => Promise<HealthProfileBundle>;
  deleteMedicalCondition: (
    patientId: string,
    itemId: string
  ) => Promise<HealthProfileBundle>;
  addMedication: (
    patientId: string,
    data: {
      medicationName: string;
      dosage?: string;
      frequency?: string;
      prescribedBy?: string;
      startDate?: string;
      active?: boolean;
      notes?: string;
    }
  ) => Promise<HealthProfileBundle>;
  updateMedication: (
    patientId: string,
    itemId: string,
    data: {
      medicationName?: string;
      dosage?: string;
      frequency?: string;
      prescribedBy?: string;
      startDate?: string;
      active?: boolean;
      notes?: string;
    }
  ) => Promise<HealthProfileBundle>;
  verifyMedication: (
    patientId: string,
    itemId: string
  ) => Promise<HealthProfileBundle>;
  deleteMedication: (
    patientId: string,
    itemId: string
  ) => Promise<HealthProfileBundle>;
  addClinicalNote: (
    patientId: string,
    data: {
      title: string;
      noteType?: 'CLINICAL_VERIFICATION' | 'DIAGNOSIS' | 'FOLLOW_UP' | 'GENERAL';
      diagnosisCode?: string;
      content: string;
    }
  ) => Promise<HealthProfileBundle>;

  // Pharmacy Management
  pharmacyOverview: PharmacyOverview | null;
  medicineCategories: MedicineCategory[];
  medicines: Medicine[];
  medicineBatches: MedicineBatch[];
  suppliers: Supplier[];
  prescriptions: Prescription[];
  dispensings: Dispensing[];
  stockTransactions: StockTransaction[];
  createMedicineCategory: (data: { name: string; description?: string }) => Promise<void>;
  saveMedicine: (data: {
    id?: string;
    name: string;
    genericName: string;
    brandName?: string;
    categoryId: string;
    description?: string;
    strength: string;
    dosageForm: DosageForm;
    unitOfMeasurement: string;
    reorderLevel: number;
    storageInstructions?: string;
    requiresPrescription: boolean;
  }) => Promise<void>;
  toggleArchiveMedicine: (id: string) => Promise<void>;
  saveSupplier: (data: {
    id?: string;
    name: string;
    contactPerson?: string;
    phone: string;
    email?: string;
    address?: string;
    notes?: string;
    active?: boolean;
  }) => Promise<void>;
  receiveMedicineBatch: (data: {
    medicineId: string;
    supplierId?: string | null;
    batchNumber: string;
    quantityReceived: number;
    purchasePriceCents?: number;
    expiryDate: string;
    receivedDate?: string;
    notes?: string;
  }) => Promise<void>;
  adjustBatchStock: (data: {
    batchId: string;
    type: Exclude<StockTransactionType, 'STOCK_RECEIVED' | 'STOCK_DISPENSED'>;
    quantity: number;
    reason: string;
  }) => Promise<void>;
  createPrescription: (data: {
    patientId: string;
    consultationId?: string | null;
    visitId?: string | null;
    appointmentId?: string | null;
    notes?: string;
    items: Array<{
      medicineId?: string | null;
      medicineName: string;
      dosage: string;
      frequency: string;
      duration: string;
      quantityPrescribed: number;
      instructions?: string;
    }>;
  }) => Promise<Prescription>;
  updateDoctorPrescription: (
    prescriptionId: string,
    data: { notes?: string; resolveConcern?: boolean; status?: 'CANCELLED' }
  ) => Promise<void>;
  reviewPrescription: (
    prescriptionId: string,
    action: 'MARK_UNDER_REVIEW' | 'FLAG_CONCERN' | 'CLEAR_CONCERN',
    pharmacistConcern?: string
  ) => Promise<void>;
  dispensePrescription: (
    prescriptionId: string,
    data: {
      notes?: string;
      items: Array<{ prescriptionItemId: string; quantity: number; batchId?: string | null }>;
    }
  ) => Promise<Dispensing>;
  downloadPrescriptionPdf: (prescriptionId: string, fallbackName?: string) => Promise<void>;
  downloadDispensingReceiptPdf: (dispensingId: string, fallbackName?: string) => Promise<void>;
  fetchPharmacyReports: (params?: {
    fromDate?: string;
    toDate?: string;
  }) => Promise<PharmacyReportBundle>;

  // Queue Management & Consultations
  queueBoard: QueueBoardBundle | null;
  consultationsList: ClinicalVisitBundle[];
  refreshQueueBoard: (params?: { date?: string; doctorId?: string }) => Promise<void>;
  checkInToQueue: (data: {
    appointmentId?: string | null;
    patientId?: string | null;
    doctorId?: string | null;
    priority?: QueuePriority;
    reason?: string;
  }) => Promise<void>;
  callNextInQueue: (doctorId?: string | null) => Promise<void>;
  transitionQueueEntry: (
    entryId: string,
    targetStatus: QueueStatus,
    extra?: { notes?: string; chiefComplaint?: string; clinicalNotes?: string; diagnosis?: string; followUpPlan?: string }
  ) => Promise<void>;
  reorderQueueEntry: (data: {
    entryId: string;
    priority?: QueuePriority;
    direction?: 'UP' | 'DOWN';
  }) => Promise<void>;
  saveVisitConsultation: (
    visitId: string,
    data: {
      chiefComplaint?: string;
      clinicalNotes?: string;
      diagnosis?: string;
      followUpPlan?: string;
      completeVisit?: boolean;
    }
  ) => Promise<void>;

  // Medical Certificates
  certificates: MedicalCertificate[];
  certificateTemplates: CertificateTemplate[];
  issueMedicalCertificate: (data: {
    patientId: string;
    visitId?: string | null;
    consultationId?: string | null;
    appointmentId?: string | null;
    templateType: CertificateTemplateType;
    title: string;
    consultationDate: string;
    restDays?: number | null;
    absenceFrom?: string | null;
    absenceTo?: string | null;
    medicalStatement: string;
    doctorProfessionalDetails?: string;
    signatureText?: string;
  }) => Promise<MedicalCertificate>;
  downloadMedicalCertificate: (certId: string, fallbackName?: string) => Promise<void>;

  // Patient Feedback
  feedbackDashboard: FeedbackDashboardBundle | null;
  submitPatientFeedback: (data: {
    visitId: string;
    overallRating: number;
    doctorRating?: number | null;
    receptionRating: number;
    waitingTimeRating: number;
    comments: string;
    isAnonymousToDoctors?: boolean;
  }) => Promise<void>;
  updatePatientFeedback: (
    feedbackId: string,
    data: {
      overallRating?: number;
      doctorRating?: number | null;
      receptionRating?: number;
      waitingTimeRating?: number;
      comments?: string;
      isAnonymousToDoctors?: boolean;
    }
  ) => Promise<void>;
  saveAdminFeedbackNotes: (feedbackId: string, adminNotes: string) => Promise<void>;

  totalUnreadMessages: number;
  unreadPortalNotificationsCount: number;
  getPatientById: (id: string) => Patient | undefined;
  getDoctorById: (id: string) => Doctor | undefined;
}

const ClinicContext = createContext<ClinicContextValue | undefined>(undefined);

export function ClinicProvider({ children }: { children: React.ReactNode }) {
  const [authStatus, setAuthStatus] = useState<AuthStateStatus>('loading');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [defaultAdmin, setDefaultAdmin] = useState<{ name: string; email: string }>({
    name: 'Dickson Ndumia',
    email: 'dicksonndumia19@gmail.com',
  });
  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');
  const [isLoadingData, setIsLoadingData] = useState(false);

  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [analytics, setAnalytics] = useState<ClinicAnalytics | null>(null);
  const [settings, setSettings] = useState<ClinicSettings>(DEFAULT_SETTINGS);
  const [staffAccounts, setStaffAccounts] = useState<StaffAccount[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [labTests, setLabTests] = useState<LabTest[]>([]);
  const [labOrders, setLabOrders] = useState<LabOrder[]>([]);
  const [labTechnicians, setLabTechnicians] = useState<LabTechnicianOption[]>([]);
  const [portalOverview, setPortalOverview] = useState<PortalOverview | null>(null);
  const [portalBookingOptions, setPortalBookingOptions] = useState<{
    services: string[];
    doctors: Doctor[];
    requirePatientBookingApproval: boolean;
  } | null>(null);
  const [pharmacyOverview, setPharmacyOverview] = useState<PharmacyOverview | null>(null);
  const [medicineCategories, setMedicineCategories] = useState<MedicineCategory[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [medicineBatches, setMedicineBatches] = useState<MedicineBatch[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [dispensings, setDispensings] = useState<Dispensing[]>([]);
  const [stockTransactions, setStockTransactions] = useState<StockTransaction[]>([]);
  const [queueBoard, setQueueBoard] = useState<QueueBoardBundle | null>(null);
  const [consultationsList, setConsultationsList] = useState<ClinicalVisitBundle[]>([]);
  const [certificates, setCertificates] = useState<MedicalCertificate[]>([]);
  const [certificateTemplates, setCertificateTemplates] = useState<CertificateTemplate[]>([]);
  const [feedbackDashboard, setFeedbackDashboard] =
    useState<FeedbackDashboardBundle | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [activeConversationId, setActiveConversationId] = useState<string>('');
  const [appointmentModal, setAppointmentModal] =
    useState<AppointmentModalDraft | null>(null);
  const [patientModal, setPatientModal] = useState<PatientModalDraft | null>(
    null
  );
  const [profilePatientId, setProfilePatientId] = useState<string | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      setTimeout(() => {
        dismissToast(id);
      }, 4000);
    },
    [dismissToast]
  );

  // Check initial bootstrap / auth state
  useEffect(() => {
    setOnUnauthorized(() => {
      setAuthUser(null);
      setAuthStatus('unauthenticated');
    });

    (async () => {
      try {
        const statusRes = await apiRequest<{
          initialized: boolean;
          defaultAdmin?: { name: string; email: string };
        }>('/api/auth/status');
        if (statusRes.defaultAdmin) {
          setDefaultAdmin(statusRes.defaultAdmin);
        }
        if (!statusRes.initialized) {
          setAuthStatus('setup_required');
          return;
        }
        if (getAuthToken()) {
          const me = await apiRequest<{ user: AuthUser }>('/api/auth/me');
          setAuthUser(me.user);
          setActiveRoute(defaultRouteForRole(me.user.role));
          setAuthStatus('authenticated');
        } else {
          setAuthStatus('unauthenticated');
        }
      } catch {
        setAuthStatus('unauthenticated');
      }
    })();
  }, []);

  const refreshAllData = useCallback(async () => {
    if (!getAuthToken() || !authUser) return;
    setIsLoadingData(true);
    try {
      const role = authUser.role;

      if (role === 'PATIENT') {
        const [overviewRes, optionsRes, settingsRes] = await Promise.all([
          apiRequest<PortalOverview>('/api/portal/overview'),
          apiRequest<{
            services: string[];
            doctors: Doctor[];
            requirePatientBookingApproval: boolean;
          }>('/api/portal/booking-options'),
          apiRequest<{ settings: ClinicSettings | null }>('/api/settings'),
        ]);
        setPortalOverview(overviewRes);
        setPortalBookingOptions(optionsRes);
        setDoctors(optionsRes.doctors);
        setLabOrders(overviewRes.labOrders);
        setAppointments(overviewRes.appointments);
        if (settingsRes.settings) setSettings(settingsRes.settings);
        return;
      }

      if (role === 'LAB_TECHNICIAN') {
        const [
          testsRes,
          ordersRes,
          techsRes,
          conversationsRes,
          analyticsRes,
          settingsRes,
        ] = await Promise.all([
          apiRequest<{ tests: LabTest[] }>('/api/lab/tests?includeInactive=true'),
          apiRequest<{ orders: LabOrder[] }>('/api/lab/orders'),
          apiRequest<{ technicians: LabTechnicianOption[] }>('/api/lab/technicians'),
          apiRequest<{ conversations: Conversation[] }>('/api/conversations'),
          apiRequest<ClinicAnalytics>('/api/analytics'),
          apiRequest<{ settings: ClinicSettings | null }>('/api/settings'),
        ]);
        setLabTests(testsRes.tests);
        setLabOrders(ordersRes.orders);
        setLabTechnicians(techsRes.technicians);
        setConversations(conversationsRes.conversations);
        setAnalytics(analyticsRes);
        if (settingsRes.settings) setSettings(settingsRes.settings);
        setActiveConversationId((prev) =>
          prev && conversationsRes.conversations.some((c) => c.id === prev)
            ? prev
            : conversationsRes.conversations[0]?.id ?? ''
        );
        return;
      }

      if (role === 'PHARMACIST') {
        const [
          overviewRes,
          catsRes,
          medsRes,
          batchesRes,
          suppliersRes,
          rxRes,
          dispRes,
          txRes,
          conversationsRes,
          settingsRes,
        ] = await Promise.all([
          apiRequest<PharmacyOverview>('/api/pharmacy/overview'),
          apiRequest<{ categories: MedicineCategory[] }>('/api/pharmacy/categories'),
          apiRequest<{ medicines: Medicine[] }>('/api/pharmacy/medicines?includeArchived=true'),
          apiRequest<{ batches: MedicineBatch[] }>('/api/pharmacy/batches'),
          apiRequest<{ suppliers: Supplier[] }>('/api/pharmacy/suppliers'),
          apiRequest<{ prescriptions: Prescription[] }>('/api/pharmacy/prescriptions'),
          apiRequest<{ dispensings: Dispensing[] }>('/api/pharmacy/dispensings'),
          apiRequest<{ transactions: StockTransaction[] }>('/api/pharmacy/transactions'),
          apiRequest<{ conversations: Conversation[] }>('/api/conversations'),
          apiRequest<{ settings: ClinicSettings | null }>('/api/settings'),
        ]);
        setPharmacyOverview(overviewRes);
        setMedicineCategories(catsRes.categories);
        setMedicines(medsRes.medicines);
        setMedicineBatches(batchesRes.batches);
        setSuppliers(suppliersRes.suppliers);
        setPrescriptions(rxRes.prescriptions);
        setDispensings(dispRes.dispensings);
        setStockTransactions(txRes.transactions);
        setConversations(conversationsRes.conversations);
        if (settingsRes.settings) setSettings(settingsRes.settings);
        setActiveConversationId((prev) =>
          prev && conversationsRes.conversations.some((c) => c.id === prev)
            ? prev
            : conversationsRes.conversations[0]?.id ?? ''
        );
        return;
      }

      // Clinical Staff: ADMIN, RECEPTIONIST, DOCTOR
      const [
        doctorsRes,
        patientsRes,
        appointmentsRes,
        conversationsRes,
        campaignsRes,
        analyticsRes,
        settingsRes,
        labTestsRes,
        labOrdersRes,
        queueRes,
      ] = await Promise.all([
        apiRequest<{ doctors: Doctor[] }>('/api/doctors'),
        apiRequest<{ items: Patient[] }>('/api/patients?limit=100'),
        apiRequest<{ appointments: Appointment[] }>('/api/appointments'),
        apiRequest<{ conversations: Conversation[] }>('/api/conversations'),
        apiRequest<{ campaigns: Campaign[] }>('/api/campaigns'),
        apiRequest<ClinicAnalytics>('/api/analytics'),
        apiRequest<{ settings: ClinicSettings | null }>('/api/settings'),
        apiRequest<{ tests: LabTest[] }>('/api/lab/tests'),
        apiRequest<{ orders: LabOrder[] }>('/api/lab/orders'),
        apiRequest<QueueBoardBundle>('/api/queue'),
      ]);

      setDoctors(doctorsRes.doctors);
      setPatients(patientsRes.items);
      setAppointments(appointmentsRes.appointments);
      setConversations(conversationsRes.conversations);
      setCampaigns(campaignsRes.campaigns);
      setAnalytics(analyticsRes);
      setLabTests(labTestsRes.tests);
      setLabOrders(labOrdersRes.orders);
      setQueueBoard(queueRes);
      if (settingsRes.settings) setSettings(settingsRes.settings);

      setActiveConversationId((prev) => {
        if (
          prev &&
          conversationsRes.conversations.some((c) => c.id === prev)
        ) {
          return prev;
        }
        return conversationsRes.conversations[0]?.id ?? '';
      });

      if (role === 'ADMIN' || role === 'DOCTOR') {
        const [
          techsRes,
          consultsRes,
          rxRes,
          medsRes,
          certsRes,
          templatesRes,
          fbRes,
        ] = await Promise.all([
          apiRequest<{ technicians: LabTechnicianOption[] }>('/api/lab/technicians'),
          apiRequest<{ visits: ClinicalVisitBundle[] }>('/api/flow/consultations'),
          apiRequest<{ prescriptions: Prescription[] }>('/api/pharmacy/prescriptions'),
          apiRequest<{ medicines: Medicine[] }>('/api/pharmacy/medicines'),
          apiRequest<{ certificates: MedicalCertificate[] }>('/api/certificates'),
          apiRequest<{ templates: CertificateTemplate[] }>('/api/certificates/templates'),
          apiRequest<FeedbackDashboardBundle>('/api/feedback'),
        ]);
        setLabTechnicians(techsRes.technicians);
        setConsultationsList(consultsRes.visits);
        setPrescriptions(rxRes.prescriptions);
        setMedicines(medsRes.medicines);
        setCertificates(certsRes.certificates);
        setCertificateTemplates(templatesRes.templates);
        setFeedbackDashboard(fbRes);
      }

      if (role === 'ADMIN') {
        const [
          usersRes,
          auditRes,
          pharmOverviewRes,
          catsRes,
          batchesRes,
          suppliersRes,
          dispRes,
          txRes,
        ] = await Promise.all([
          apiRequest<{ users: StaffAccount[] }>('/api/auth/users'),
          apiRequest<{ logs: AuditLogEntry[] }>('/api/audit-logs'),
          apiRequest<PharmacyOverview>('/api/pharmacy/overview'),
          apiRequest<{ categories: MedicineCategory[] }>('/api/pharmacy/categories'),
          apiRequest<{ batches: MedicineBatch[] }>('/api/pharmacy/batches'),
          apiRequest<{ suppliers: Supplier[] }>('/api/pharmacy/suppliers'),
          apiRequest<{ dispensings: Dispensing[] }>('/api/pharmacy/dispensings'),
          apiRequest<{ transactions: StockTransaction[] }>('/api/pharmacy/transactions'),
        ]);
        setStaffAccounts(usersRes.users);
        setAuditLogs(auditRes.logs);
        setPharmacyOverview(pharmOverviewRes);
        setMedicineCategories(catsRes.categories);
        setMedicineBatches(batchesRes.batches);
        setSuppliers(suppliersRes.suppliers);
        setDispensings(dispRes.dispensings);
        setStockTransactions(txRes.transactions);
      }
    } catch (err) {
      addToast({
        title: 'Sync error',
        description:
          err instanceof Error ? err.message : 'Unable to fetch clinic data',
        variant: 'error',
      });
    } finally {
      setIsLoadingData(false);
    }
  }, [authUser, addToast]);

  useEffect(() => {
    if (authStatus === 'authenticated') {
      refreshAllData();
    }
  }, [authStatus, refreshAllData]);

  // Periodic polling (10s) when viewing live Queue or Patient Queue Status
  useEffect(() => {
    if (authStatus !== 'authenticated' || !authUser) return;
    if (activeRoute !== 'queue' && activeRoute !== 'portal_queue') return;

    const interval = setInterval(() => {
      if (authUser.role === 'PATIENT') {
        apiRequest<PortalOverview>('/api/portal/overview')
          .then((res) => setPortalOverview(res))
          .catch(() => undefined);
      } else {
        apiRequest<QueueBoardBundle>('/api/queue')
          .then((res) => setQueueBoard(res))
          .catch(() => undefined);
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [authStatus, authUser, activeRoute]);

  const setupInitialAdmin = useCallback(
    async (input: { name: string; email: string; password: string }) => {
      const res = await apiRequest<{ token: string; user: AuthUser }>(
        '/api/auth/setup',
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      );
      setAuthToken(res.token);
      setAuthUser(res.user);
      setActiveRoute(defaultRouteForRole(res.user.role));
      setAuthStatus('authenticated');
      addToast({
        title: `Welcome, ${res.user.name}`,
        description: 'Clinic administrator account configured.',
        variant: 'success',
      });
    },
    [addToast]
  );

  const patientRegister = useCallback(
    async (input: {
      name: string;
      email: string;
      password: string;
      phone: string;
      dateOfBirth: string;
      insuranceProvider?: string;
      memberId?: string;
    }) => {
      const res = await apiRequest<{ token: string; user: AuthUser }>(
        '/api/auth/patient-register',
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      );
      setAuthToken(res.token);
      setAuthUser(res.user);
      setActiveRoute('portal_dashboard');
      setAuthStatus('authenticated');
      addToast({
        title: `Welcome, ${res.user.name}`,
        description: 'Your patient portal account is active.',
        variant: 'success',
      });
    },
    [addToast]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiRequest<{ token: string; user: AuthUser }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        }
      );
      setAuthToken(res.token);
      setAuthUser(res.user);
      setActiveRoute(defaultRouteForRole(res.user.role));
      setAuthStatus('authenticated');
      addToast({
        title: `Signed in as ${res.user.name}`,
        description: `Role: ${res.user.role}`,
        variant: 'success',
      });
    },
    [addToast]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setAuthUser(null);
    setAuthStatus('unauthenticated');
    setDoctors([]);
    setPatients([]);
    setAppointments([]);
    setConversations([]);
    setCampaigns([]);
    setAnalytics(null);
    setStaffAccounts([]);
    setAuditLogs([]);
    setLabTests([]);
    setLabOrders([]);
    setLabTechnicians([]);
    setPortalOverview(null);
    setPortalBookingOptions(null);
    setPharmacyOverview(null);
    setMedicineCategories([]);
    setMedicines([]);
    setMedicineBatches([]);
    setSuppliers([]);
    setPrescriptions([]);
    setDispensings([]);
    setStockTransactions([]);
    setQueueBoard(null);
    setConsultationsList([]);
    setCertificates([]);
    setCertificateTemplates([]);
    setFeedbackDashboard(null);
  }, []);

  const getPatientById = useCallback(
    (id: string) => patients.find((p) => p.id === id),
    [patients]
  );

  const getDoctorById = useCallback(
    (id: string) => doctors.find((d) => d.id === id),
    [doctors]
  );

  const openAppointmentModal = useCallback((draft: AppointmentModalDraft) => {
    setAppointmentModal(draft);
  }, []);

  const closeAppointmentModal = useCallback(() => {
    setAppointmentModal(null);
  }, []);

  const openPatientModal = useCallback((draft: PatientModalDraft) => {
    setPatientModal(draft);
  }, []);

  const closePatientModal = useCallback(() => {
    setPatientModal(null);
  }, []);

  const saveAppointment = useCallback(
    async (
      data: Omit<Appointment, 'id' | 'status'> & {
        id?: string;
        status?: AppointmentStatus;
      }
    ) => {
      try {
        if (data.id) {
          await apiRequest(`/api/appointments/${data.id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
          });
          addToast({
            title: 'Appointment updated',
            description: `${data.date} at ${data.time}`,
            variant: 'success',
          });
        } else {
          await apiRequest('/api/appointments', {
            method: 'POST',
            body: JSON.stringify(data),
          });
          addToast({
            title: 'Appointment scheduled',
            description: `Booked for ${data.date} at ${data.time}`,
            variant: 'success',
          });
        }
        setAppointmentModal(null);
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Scheduling error',
          description:
            err instanceof Error ? err.message : 'Unable to save appointment',
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const updateAppointmentStatus = useCallback(
    async (id: string, status: AppointmentStatus) => {
      try {
        await apiRequest(`/api/appointments/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
        addToast({
          title: 'Appointment updated',
          description: `Status set to ${status}`,
          variant: status === 'CANCELLED' || status === 'NO_SHOW' ? 'warning' : 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Action denied',
          description:
            err instanceof Error ? err.message : 'Could not update status',
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const transitionVisitFlow = useCallback(
    async (
      appointmentId: string,
      targetStatus: Exclude<FlowStatus, 'EXPECTED'>,
      consultationDetails?: {
        chiefComplaint?: string;
        clinicalNotes?: string;
        diagnosis?: string;
        followUpPlan?: string;
      }
    ) => {
      try {
        await apiRequest(`/api/flow/${appointmentId}/transition`, {
          method: 'POST',
          body: JSON.stringify({
            targetStatus,
            ...consultationDetails,
          }),
        });
        const label =
          targetStatus === 'WAITING'
            ? 'Checked into Waiting Room'
            : targetStatus === 'IN_CONSULTATION'
            ? 'Consultation started'
            : 'Consultation completed (Seen)';
        addToast({
          title: 'Patient flow updated',
          description: label,
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Flow transition rejected',
          description:
            err instanceof Error ? err.message : 'Invalid status transition',
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const cancelAppointment = useCallback(
    async (id: string) => {
      try {
        await apiRequest(`/api/appointments/${id}`, { method: 'DELETE' });
        addToast({
          title: 'Appointment cancelled',
          description: 'Time slot freed for scheduling.',
          variant: 'warning',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Cancel failed',
          description:
            err instanceof Error ? err.message : 'Unable to cancel appointment',
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const remindSingleAppointment = useCallback(
    async (id: string) => {
      try {
        const res = await apiRequest<{ remindedAt: string }>(
          '/api/appointments/remind-expected',
          {
            method: 'POST',
            body: JSON.stringify({ appointmentId: id }),
          }
        );
        addToast({
          title: 'Reminder logged',
          description: `Recorded at ${res.remindedAt}`,
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Reminder failed',
          description:
            err instanceof Error ? err.message : 'Could not log reminder',
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const remindAllExpectedToday = useCallback(async () => {
    try {
      const res = await apiRequest<{ count: number; remindedAt: string }>(
        '/api/appointments/remind-expected',
        {
          method: 'POST',
          body: JSON.stringify({}),
        }
      );
      addToast({
        title:
          res.count > 0
            ? `Check-in reminders logged for ${res.count} patients`
            : 'No pending expected visits today',
        variant: res.count > 0 ? 'success' : 'info',
      });
      await refreshAllData();
    } catch (err) {
      addToast({
        title: 'Action failed',
        description:
          err instanceof Error ? err.message : 'Could not record reminders',
        variant: 'error',
      });
    }
  }, [addToast, refreshAllData]);

  const savePatient = useCallback(
    async (data: Omit<Patient, 'id' | 'avatarColor'> & { id?: string }) => {
      try {
        let saved: Patient;
        if (data.id) {
          const res = await apiRequest<{ patient: Patient }>(
            `/api/patients/${data.id}`,
            {
              method: 'PATCH',
              body: JSON.stringify(data),
            }
          );
          saved = res.patient;
          addToast({
            title: 'Patient updated',
            description: saved.name,
            variant: 'success',
          });
        } else {
          const res = await apiRequest<{ patient: Patient }>('/api/patients', {
            method: 'POST',
            body: JSON.stringify(data),
          });
          saved = res.patient;
          addToast({
            title: 'Patient registered',
            description: saved.name,
            variant: 'success',
          });
        }
        setPatientModal(null);
        await refreshAllData();
        return saved;
      } catch (err) {
        addToast({
          title: 'Patient save failed',
          description:
            err instanceof Error ? err.message : 'Unable to save patient',
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const updatePatientNotes = useCallback(
    async (patientId: string, notes: string) => {
      try {
        await apiRequest(`/api/patients/${patientId}`, {
          method: 'PATCH',
          body: JSON.stringify({ notes }),
        });
        addToast({ title: 'Patient notes saved', variant: 'success' });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Notes update failed',
          description:
            err instanceof Error ? err.message : 'Could not update notes',
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const archivePatient = useCallback(
    async (patientId: string) => {
      try {
        const res = await apiRequest<{ patient: Patient }>(
          `/api/patients/${patientId}`,
          { method: 'DELETE' }
        );
        if (profilePatientId === patientId) setProfilePatientId(null);
        addToast({
          title: 'Patient archived',
          description: res.patient.name,
          variant: 'info',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Archive failed',
          description:
            err instanceof Error ? err.message : 'Could not archive patient',
          variant: 'error',
        });
      }
    },
    [profilePatientId, addToast, refreshAllData]
  );

  const provisionPatientPortalAccount = useCallback(
    async (patientId: string, password: string) => {
      try {
        await apiRequest(`/api/patients/${patientId}/portal-account`, {
          method: 'POST',
          body: JSON.stringify({ password }),
        });
        addToast({
          title: 'Patient portal account enabled',
          description: 'Patient can now sign in using their email.',
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Portal activation failed',
          description:
            err instanceof Error ? err.message : 'Could not enable portal login',
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const selectConversation = useCallback(
    async (id: string) => {
      setActiveConversationId(id);
      try {
        await apiRequest(`/api/conversations/${id}/read`, { method: 'POST' });
        setConversations((prev) =>
          prev.map((c) =>
            c.id === id
              ? {
                  ...c,
                  unreadCount: 0,
                  messages: c.messages.map((m) => ({ ...m, isRead: true })),
                }
              : c
          )
        );
      } catch {
        // ignore read sync error
      }
    },
    []
  );

  const openConversationForPatient = useCallback(
    async (patientId: string) => {
      try {
        const res = await apiRequest<{ conversation: Conversation }>(
          '/api/conversations',
          {
            method: 'POST',
            body: JSON.stringify({ patientId }),
          }
        );
        await refreshAllData();
        await selectConversation(res.conversation.id);
        setActiveRoute('inbox');
      } catch (err) {
        addToast({
          title: 'Could not open thread',
          description:
            err instanceof Error ? err.message : 'Failed to create conversation',
          variant: 'error',
        });
      }
    },
    [refreshAllData, selectConversation, addToast]
  );

  const createConversation = useCallback(
    async (title: string, patientId?: string) => {
      try {
        const res = await apiRequest<{ conversation: Conversation }>(
          '/api/conversations',
          {
            method: 'POST',
            body: JSON.stringify({ title, patientId }),
          }
        );
        await refreshAllData();
        setActiveConversationId(res.conversation.id);
        addToast({ title: 'Internal thread created', variant: 'success' });
      } catch (err) {
        addToast({
          title: 'Failed to create thread',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [refreshAllData, addToast]
  );

  const sendMessage = useCallback(
    async (
      conversationId: string,
      text: string,
      attachment?: { name: string; type: 'pdf' | 'form' | 'location' }
    ) => {
      const trimmed = text.trim();
      if (!trimmed && !attachment) return;
      try {
        await apiRequest(`/api/conversations/${conversationId}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            text: trimmed || (attachment ? `Shared ${attachment.name}` : ''),
            attachmentName: attachment?.name,
            attachmentType: attachment?.type,
          }),
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Send failed',
          description:
            err instanceof Error ? err.message : 'Unable to send message',
          variant: 'error',
        });
      }
    },
    [refreshAllData, addToast]
  );

  const saveCampaign = useCallback(
    async (data: {
      id?: string;
      name: string;
      audience: string;
      recipientCount: number;
      status: CampaignStatus;
      scheduledDate: string;
      messageTemplate: string;
    }) => {
      try {
        if (data.id) {
          await apiRequest(`/api/campaigns/${data.id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
          });
          addToast({
            title: 'Campaign updated',
            description: data.name,
            variant: 'success',
          });
        } else {
          await apiRequest('/api/campaigns', {
            method: 'POST',
            body: JSON.stringify(data),
          });
          addToast({
            title: 'Campaign created',
            description: data.name,
            variant: 'success',
          });
        }
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Campaign save failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const executeCampaignNow = useCallback(
    async (campaignId: string) => {
      try {
        const res = await apiRequest<{ campaign: Campaign }>(
          `/api/campaigns/${campaignId}/execute`,
          { method: 'POST' }
        );
        addToast({
          title: 'Campaign marked completed',
          description: `${res.campaign.name} recorded in database`,
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Campaign action failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const scheduleCampaign = useCallback(
    async (campaignId: string, scheduledDate: string) => {
      try {
        await apiRequest(`/api/campaigns/${campaignId}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'SCHEDULED', scheduledDate }),
        });
        addToast({
          title: 'Campaign scheduled',
          description: `Scheduled for ${scheduledDate}`,
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Schedule failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const cancelCampaign = useCallback(
    async (campaignId: string) => {
      try {
        await apiRequest(`/api/campaigns/${campaignId}`, { method: 'DELETE' });
        addToast({ title: 'Campaign cancelled', variant: 'warning' });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Cancel failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const registerDoctor = useCallback(
    async (data: {
      name: string;
      specialty: string;
      room: string;
      dailyCapacity: number;
    }) => {
      try {
        await apiRequest('/api/doctors', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        addToast({
          title: 'Doctor registered',
          description: data.name,
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Registration failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const toggleDoctorAvailability = useCallback(
    async (doctorId: string) => {
      const doc = doctors.find((d) => d.id === doctorId);
      if (!doc) return;
      try {
        await apiRequest(`/api/doctors/${doctorId}`, {
          method: 'PATCH',
          body: JSON.stringify({ availableToday: !doc.availableToday }),
        });
        addToast({
          title: `${doc.name} marked ${!doc.availableToday ? 'On duty' : 'Off today'}`,
          variant: 'info',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Update failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [doctors, addToast, refreshAllData]
  );

  const updateDoctorSchedule = useCallback(
    async (
      doctorId: string,
      schedules: Array<Omit<DoctorSchedule, 'id' | 'doctorId'>>
    ) => {
      try {
        await apiRequest(`/api/doctors/${doctorId}`, {
          method: 'PATCH',
          body: JSON.stringify({ schedules }),
        });
        addToast({ title: 'Working hours saved', variant: 'success' });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Schedule update failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const updateSettings = useCallback(
    async (next: ClinicSettings) => {
      try {
        await apiRequest('/api/settings', {
          method: 'PATCH',
          body: JSON.stringify(next),
        });
        setSettings(next);
        addToast({
          title: 'Clinic settings saved',
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Settings update failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const registerStaffUser = useCallback(
    async (data: {
      name: string;
      email: string;
      password: string;
      role: StaffRole;
      specialty?: string;
      room?: string;
      patientId?: string;
      phone?: string;
      dateOfBirth?: string;
      insuranceProvider?: string;
      memberId?: string;
      assignedDoctorId?: string | null;
    }) => {
      try {
        await apiRequest('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        addToast({
          title: 'Account created',
          description: `${data.name} (${data.role})`,
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Registration failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const toggleStaffActive = useCallback(
    async (userId: string, active: boolean) => {
      try {
        await apiRequest(`/api/auth/users/${userId}`, {
          method: 'PATCH',
          body: JSON.stringify({ active }),
        });
        addToast({
          title: active ? 'Account enabled' : 'Account suspended',
          variant: 'info',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Update failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  // Laboratory Management operations
  const createLabTest = useCallback(
    async (data: {
      code: string;
      name: string;
      category: string;
      sampleType: string;
      unit: string;
      referenceRange: string;
      turnaroundHours: number;
      priceCents: number;
    }) => {
      try {
        await apiRequest('/api/lab/tests', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        addToast({
          title: 'Lab test added to catalog',
          description: `${data.code} — ${data.name}`,
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Failed to add lab test',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const createLabOrder = useCallback(
    async (data: {
      patientId: string;
      doctorId?: string;
      appointmentId?: string | null;
      labTestId: string;
      technicianId?: string | null;
      priority: LabPriority;
      clinicalIndication: string;
    }) => {
      try {
        const res = await apiRequest<{ order: LabOrder }>('/api/lab/orders', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        addToast({
          title: 'Lab request created',
          description: `${res.order.orderNumber} (${res.order.labTest.name})`,
          variant: 'success',
        });
        await refreshAllData();
        return res.order;
      } catch (err) {
        addToast({
          title: 'Lab order failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const assignLabOrder = useCallback(
    async (orderId: string, technicianId: string | null) => {
      try {
        await apiRequest(`/api/lab/orders/${orderId}/assign`, {
          method: 'PATCH',
          body: JSON.stringify({ technicianId }),
        });
        addToast({
          title: technicianId ? 'Lab technician assigned' : 'Technician unassigned',
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Assignment failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const saveLabResults = useCallback(
    async (
      orderId: string,
      results: Array<{
        parameterName: string;
        value: string;
        unit: string;
        referenceRange: string;
        flag: LabResultFlag;
        notes: string;
      }>
    ) => {
      try {
        await apiRequest(`/api/lab/orders/${orderId}/results`, {
          method: 'POST',
          body: JSON.stringify({ results }),
        });
        addToast({
          title: 'Lab results saved',
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Failed to save results',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const uploadLabReport = useCallback(
    async (orderId: string, file: File, title?: string) => {
      try {
        await apiRequest(`/api/lab/orders/${orderId}/report`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/pdf',
            'X-File-Name': encodeURIComponent(file.name),
            ...(title ? { 'X-Report-Title': encodeURIComponent(title) } : {}),
          },
          body: file,
        });
        addToast({
          title: 'PDF report uploaded',
          description: file.name,
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'PDF upload failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const transitionLabOrder = useCallback(
    async (
      orderId: string,
      targetStatus: Exclude<LabOrderStatus, 'REQUESTED'>,
      extra?: { sampleId?: string; doctorReviewNotes?: string }
    ) => {
      try {
        await apiRequest(`/api/lab/orders/${orderId}/transition`, {
          method: 'POST',
          body: JSON.stringify({ targetStatus, ...extra }),
        });
        addToast({
          title: `Lab status updated: ${targetStatus.replace(/_/g, ' ')}`,
          variant: targetStatus === 'RELEASED' ? 'success' : 'info',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Status transition failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const downloadLabReport = useCallback(
    async (reportId: string, fallbackFilename?: string) => {
      try {
        await apiDownloadBlob(`/api/lab/reports/${reportId}/download`, fallbackFilename);
      } catch (err) {
        addToast({
          title: 'Download denied',
          description: err instanceof Error ? err.message : 'Unable to download report',
          variant: 'error',
        });
      }
    },
    [addToast]
  );

  // Patient Portal operations
  const fetchAvailableSlots = useCallback(
    async (params: { doctorId: string; date: string; durationMinutes?: number }) => {
      const qs = new URLSearchParams({
        doctorId: params.doctorId,
        date: params.date,
        ...(params.durationMinutes
          ? { durationMinutes: String(params.durationMinutes) }
          : {}),
      });
      return apiRequest<{ availableSlots: string[]; reason?: string }>(
        `/api/portal/slots?${qs.toString()}`
      );
    },
    []
  );

  const bookPortalAppointment = useCallback(
    async (data: {
      doctorId: string;
      date: string;
      time: string;
      durationMinutes?: number;
      category: string;
      notes?: string;
    }) => {
      try {
        const res = await apiRequest<{ appointment: Appointment }>(
          '/api/portal/appointments',
          {
            method: 'POST',
            body: JSON.stringify(data),
          }
        );
        addToast({
          title:
            res.appointment.status === 'CONFIRMED'
              ? 'Appointment confirmed'
              : 'Appointment request submitted',
          description: `${data.date} at ${data.time}`,
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Booking failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const updatePortalAppointment = useCallback(
    async (
      appointmentId: string,
      data: {
        action: 'CANCEL' | 'RESCHEDULE';
        date?: string;
        time?: string;
        notes?: string;
      }
    ) => {
      try {
        await apiRequest(`/api/portal/appointments/${appointmentId}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
        addToast({
          title:
            data.action === 'CANCEL'
              ? 'Appointment cancelled'
              : 'Appointment rescheduled',
          variant: data.action === 'CANCEL' ? 'warning' : 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Update failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const updatePortalProfile = useCallback(
    async (data: {
      phone?: string;
      insuranceProvider?: string;
      memberId?: string;
      notificationPreference?: NotificationPreference;
    }) => {
      try {
        await apiRequest('/api/portal/profile', {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
        addToast({
          title: 'Profile & preferences updated',
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Profile update failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const markNotificationRead = useCallback(
    async (notificationId: string) => {
      try {
        await apiRequest(`/api/portal/notifications/${notificationId}/read`, {
          method: 'POST',
        });
        setPortalOverview((prev) =>
          prev
            ? {
                ...prev,
                notifications: prev.notifications.map((n) =>
                  n.id === notificationId
                    ? { ...n, isRead: true, readAt: new Date().toISOString() }
                    : n
                ),
              }
            : prev
        );
      } catch {
        // ignore read error
      }
    },
    []
  );

  const markAllNotificationsRead = useCallback(async () => {
    try {
      await apiRequest('/api/portal/notifications/read-all', {
        method: 'POST',
      });
      setPortalOverview((prev) =>
        prev
          ? {
              ...prev,
              notifications: prev.notifications.map((n) => ({
                ...n,
                isRead: true,
                readAt: n.readAt ?? new Date().toISOString(),
              })),
            }
          : prev
      );
      addToast({ title: 'All notifications marked read', variant: 'info' });
    } catch {
      // ignore
    }
  }, [addToast]);

  const fetchHealthProfile = useCallback(async (patientId: string) => {
    return apiRequest<HealthProfileBundle>(`/api/health-profiles/${patientId}`);
  }, []);

  const mutateHealthProfile = useCallback(
    async (
      url: string,
      method: 'PATCH' | 'POST' | 'DELETE',
      toastTitle: string,
      body?: unknown,
      refreshClinic = false
    ) => {
      try {
        const res = await apiRequest<HealthProfileBundle>(url, {
          method,
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
        addToast({ title: toastTitle, variant: 'success' });
        if (refreshClinic) {
          void refreshAllData();
        }
        return res;
      } catch (err) {
        addToast({
          title: 'Health profile update failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const updatePersonalHealthProfile = useCallback(
    async (
      patientId: string,
      data: Parameters<ClinicContextValue['updatePersonalHealthProfile']>[1]
    ) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/personal`,
        'PATCH',
        'Personal information saved',
        data,
        true
      ),
    [mutateHealthProfile]
  );

  const updateClinicalHealthInfo = useCallback(
    async (
      patientId: string,
      data: Parameters<ClinicContextValue['updateClinicalHealthInfo']>[1]
    ) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/health`,
        'PATCH',
        data.verifyBloodGroup || data.verifyHistory
          ? 'Health information verified'
          : 'Health information saved',
        data,
        true
      ),
    [mutateHealthProfile]
  );

  const recordMeasurement = useCallback(
    async (
      patientId: string,
      data: Parameters<ClinicContextValue['recordMeasurement']>[1]
    ) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/measurements`,
        'POST',
        'Physical measurement recorded',
        data,
        true
      ),
    [mutateHealthProfile]
  );

  const verifyMeasurement = useCallback(
    async (patientId: string, measurementId: string) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/measurements/${measurementId}/verify`,
        'POST',
        'Measurement verified'
      ),
    [mutateHealthProfile]
  );

  const addAllergy = useCallback(
    async (
      patientId: string,
      data: Parameters<ClinicContextValue['addAllergy']>[1]
    ) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/allergies`,
        'POST',
        'Allergy recorded',
        data,
        true
      ),
    [mutateHealthProfile]
  );

  const updateAllergy = useCallback(
    async (
      patientId: string,
      itemId: string,
      data: Parameters<ClinicContextValue['updateAllergy']>[2]
    ) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/allergies/${itemId}`,
        'PATCH',
        'Allergy updated',
        data
      ),
    [mutateHealthProfile]
  );

  const verifyAllergy = useCallback(
    async (patientId: string, itemId: string) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/allergies/${itemId}/verify`,
        'POST',
        'Allergy verified'
      ),
    [mutateHealthProfile]
  );

  const deleteAllergy = useCallback(
    async (patientId: string, itemId: string) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/allergies/${itemId}`,
        'DELETE',
        'Allergy removed',
        undefined,
        true
      ),
    [mutateHealthProfile]
  );

  const addMedicalCondition = useCallback(
    async (
      patientId: string,
      data: Parameters<ClinicContextValue['addMedicalCondition']>[1]
    ) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/conditions`,
        'POST',
        'Medical condition recorded',
        data,
        true
      ),
    [mutateHealthProfile]
  );

  const updateMedicalCondition = useCallback(
    async (
      patientId: string,
      itemId: string,
      data: Parameters<ClinicContextValue['updateMedicalCondition']>[2]
    ) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/conditions/${itemId}`,
        'PATCH',
        'Medical condition updated',
        data
      ),
    [mutateHealthProfile]
  );

  const verifyMedicalCondition = useCallback(
    async (patientId: string, itemId: string) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/conditions/${itemId}/verify`,
        'POST',
        'Medical condition verified'
      ),
    [mutateHealthProfile]
  );

  const deleteMedicalCondition = useCallback(
    async (patientId: string, itemId: string) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/conditions/${itemId}`,
        'DELETE',
        'Medical condition removed',
        undefined,
        true
      ),
    [mutateHealthProfile]
  );

  const addMedication = useCallback(
    async (
      patientId: string,
      data: Parameters<ClinicContextValue['addMedication']>[1]
    ) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/medications`,
        'POST',
        'Medication recorded',
        data
      ),
    [mutateHealthProfile]
  );

  const updateMedication = useCallback(
    async (
      patientId: string,
      itemId: string,
      data: Parameters<ClinicContextValue['updateMedication']>[2]
    ) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/medications/${itemId}`,
        'PATCH',
        'Medication updated',
        data
      ),
    [mutateHealthProfile]
  );

  const verifyMedication = useCallback(
    async (patientId: string, itemId: string) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/medications/${itemId}/verify`,
        'POST',
        'Medication verified'
      ),
    [mutateHealthProfile]
  );

  const deleteMedication = useCallback(
    async (patientId: string, itemId: string) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/medications/${itemId}`,
        'DELETE',
        'Medication removed'
      ),
    [mutateHealthProfile]
  );

  const addClinicalNote = useCallback(
    async (
      patientId: string,
      data: Parameters<ClinicContextValue['addClinicalNote']>[1]
    ) =>
      mutateHealthProfile(
        `/api/health-profiles/${patientId}/clinical-notes`,
        'POST',
        'Clinical note saved',
        data
      ),
    [mutateHealthProfile]
  );

  // ==========================================
  // PHARMACY OPERATIONS
  // ==========================================

  const createMedicineCategory = useCallback(
    async (data: { name: string; description?: string }) => {
      try {
        await apiRequest('/api/pharmacy/categories', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        addToast({ title: 'Medicine category added', description: data.name, variant: 'success' });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Category creation failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const saveMedicine = useCallback(
    async (data: Parameters<ClinicContextValue['saveMedicine']>[0]) => {
      try {
        if (data.id) {
          await apiRequest(`/api/pharmacy/medicines/${data.id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
          });
          addToast({ title: 'Medicine updated', description: data.name, variant: 'success' });
        } else {
          await apiRequest('/api/pharmacy/medicines', {
            method: 'POST',
            body: JSON.stringify(data),
          });
          addToast({ title: 'Medicine registered', description: data.name, variant: 'success' });
        }
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Medicine save failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const toggleArchiveMedicine = useCallback(
    async (id: string) => {
      try {
        const res = await apiRequest<{ medicine: Medicine }>(
          `/api/pharmacy/medicines/${id}/archive`,
          { method: 'POST' }
        );
        addToast({
          title: res.medicine.active ? 'Medicine restored' : 'Medicine archived',
          description: res.medicine.name,
          variant: 'info',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Archive failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const saveSupplier = useCallback(
    async (data: Parameters<ClinicContextValue['saveSupplier']>[0]) => {
      try {
        if (data.id) {
          await apiRequest(`/api/pharmacy/suppliers/${data.id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
          });
          addToast({ title: 'Supplier updated', description: data.name, variant: 'success' });
        } else {
          await apiRequest('/api/pharmacy/suppliers', {
            method: 'POST',
            body: JSON.stringify(data),
          });
          addToast({ title: 'Supplier registered', description: data.name, variant: 'success' });
        }
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Supplier save failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const receiveMedicineBatch = useCallback(
    async (data: Parameters<ClinicContextValue['receiveMedicineBatch']>[0]) => {
      try {
        await apiRequest('/api/pharmacy/batches', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        addToast({
          title: 'Stock batch received',
          description: `Batch ${data.batchNumber} (+${data.quantityReceived})`,
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Stock receipt failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const adjustBatchStock = useCallback(
    async (data: Parameters<ClinicContextValue['adjustBatchStock']>[0]) => {
      try {
        await apiRequest('/api/pharmacy/stock-adjust', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        addToast({ title: 'Stock adjustment recorded', variant: 'success' });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Stock adjustment rejected',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const createPrescription = useCallback(
    async (data: Parameters<ClinicContextValue['createPrescription']>[0]) => {
      try {
        const res = await apiRequest<{ prescription: Prescription }>(
          '/api/pharmacy/prescriptions',
          { method: 'POST', body: JSON.stringify(data) }
        );
        addToast({
          title: 'Prescription issued',
          description: res.prescription.prescriptionNumber,
          variant: 'success',
        });
        await refreshAllData();
        return res.prescription;
      } catch (err) {
        addToast({
          title: 'Prescription failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const updateDoctorPrescription = useCallback(
    async (
      prescriptionId: string,
      data: { notes?: string; resolveConcern?: boolean; status?: 'CANCELLED' }
    ) => {
      try {
        await apiRequest(`/api/pharmacy/prescriptions/${prescriptionId}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
        addToast({
          title:
            data.status === 'CANCELLED'
              ? 'Prescription cancelled'
              : 'Prescription updated',
          variant: data.status === 'CANCELLED' ? 'warning' : 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Prescription update failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const reviewPrescription = useCallback(
    async (
      prescriptionId: string,
      action: 'MARK_UNDER_REVIEW' | 'FLAG_CONCERN' | 'CLEAR_CONCERN',
      pharmacistConcern?: string
    ) => {
      try {
        await apiRequest(`/api/pharmacy/prescriptions/${prescriptionId}/review`, {
          method: 'POST',
          body: JSON.stringify({ action, pharmacistConcern }),
        });
        addToast({
          title:
            action === 'FLAG_CONCERN'
              ? 'Clinical concern flagged for doctor'
              : 'Prescription review updated',
          variant: action === 'FLAG_CONCERN' ? 'warning' : 'info',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Review update failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const dispensePrescription = useCallback(
    async (
      prescriptionId: string,
      data: {
        notes?: string;
        items: Array<{ prescriptionItemId: string; quantity: number; batchId?: string | null }>;
      }
    ) => {
      try {
        const res = await apiRequest<{ dispensing: Dispensing }>(
          `/api/pharmacy/prescriptions/${prescriptionId}/dispense`,
          { method: 'POST', body: JSON.stringify(data) }
        );
        addToast({
          title: 'Medication dispensed',
          description: `Receipt ${res.dispensing.receiptNumber}`,
          variant: 'success',
        });
        await refreshAllData();
        return res.dispensing;
      } catch (err) {
        addToast({
          title: 'Dispensing rejected',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const downloadPrescriptionPdf = useCallback(
    async (prescriptionId: string, fallbackName?: string) => {
      try {
        await apiDownloadBlob(
          `/api/pharmacy/prescriptions/${prescriptionId}/pdf`,
          fallbackName
        );
      } catch (err) {
        addToast({
          title: 'Download failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast]
  );

  const downloadDispensingReceiptPdf = useCallback(
    async (dispensingId: string, fallbackName?: string) => {
      try {
        await apiDownloadBlob(
          `/api/pharmacy/dispensings/${dispensingId}/receipt-pdf`,
          fallbackName
        );
      } catch (err) {
        addToast({
          title: 'Download failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast]
  );

  const fetchPharmacyReports = useCallback(
    async (params?: { fromDate?: string; toDate?: string }) => {
      const qs = new URLSearchParams();
      if (params?.fromDate) qs.set('fromDate', params.fromDate);
      if (params?.toDate) qs.set('toDate', params.toDate);
      const q = qs.toString();
      return apiRequest<PharmacyReportBundle>(
        `/api/pharmacy/reports${q ? `?${q}` : ''}`
      );
    },
    []
  );

  // ==========================================
  // QUEUE & CONSULTATION OPERATIONS
  // ==========================================

  const refreshQueueBoard = useCallback(
    async (params?: { date?: string; doctorId?: string }) => {
      const qs = new URLSearchParams();
      if (params?.date) qs.set('date', params.date);
      if (params?.doctorId) qs.set('doctorId', params.doctorId);
      const q = qs.toString();
      const res = await apiRequest<QueueBoardBundle>(`/api/queue${q ? `?${q}` : ''}`);
      setQueueBoard(res);
    },
    []
  );

  const checkInToQueue = useCallback(
    async (data: Parameters<ClinicContextValue['checkInToQueue']>[0]) => {
      try {
        const res = await apiRequest<{ entry: QueueEntry }>('/api/queue/check-in', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        addToast({
          title: `Checked in: ${res.entry.queueNumber}`,
          description: res.entry.patient?.name,
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Queue check-in failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const callNextInQueue = useCallback(
    async (doctorId?: string | null) => {
      try {
        const res = await apiRequest<{ entry: QueueEntry }>('/api/queue/call-next', {
          method: 'POST',
          body: JSON.stringify({ doctorId: doctorId || undefined }),
        });
        addToast({
          title: `Calling ${res.entry.queueNumber}`,
          description: res.entry.patient?.name,
          variant: 'info',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Call next failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'warning',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const transitionQueueEntry = useCallback(
    async (
      entryId: string,
      targetStatus: QueueStatus,
      extra?: {
        notes?: string;
        chiefComplaint?: string;
        clinicalNotes?: string;
        diagnosis?: string;
        followUpPlan?: string;
      }
    ) => {
      try {
        await apiRequest(`/api/queue/${entryId}/transition`, {
          method: 'POST',
          body: JSON.stringify({ targetStatus, ...extra }),
        });
        addToast({
          title: `Queue status: ${targetStatus.replace(/_/g, ' ')}`,
          variant: targetStatus === 'COMPLETED' ? 'success' : 'info',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Queue transition rejected',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const reorderQueueEntry = useCallback(
    async (data: {
      entryId: string;
      priority?: QueuePriority;
      direction?: 'UP' | 'DOWN';
    }) => {
      try {
        await apiRequest('/api/queue/reorder', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        addToast({ title: 'Queue updated', variant: 'info' });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Queue reorder failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const saveVisitConsultation = useCallback(
    async (
      visitId: string,
      data: Parameters<ClinicContextValue['saveVisitConsultation']>[1]
    ) => {
      try {
        await apiRequest(`/api/flow/visits/${visitId}/consultation`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
        addToast({
          title: data.completeVisit
            ? 'Consultation completed'
            : 'Consultation notes saved',
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Consultation save failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  // ==========================================
  // MEDICAL CERTIFICATES
  // ==========================================

  const issueMedicalCertificate = useCallback(
    async (data: Parameters<ClinicContextValue['issueMedicalCertificate']>[0]) => {
      try {
        const res = await apiRequest<{ certificate: MedicalCertificate }>(
          '/api/certificates',
          { method: 'POST', body: JSON.stringify(data) }
        );
        addToast({
          title: 'Medical certificate issued',
          description: res.certificate.certificateNumber,
          variant: 'success',
        });
        await refreshAllData();
        return res.certificate;
      } catch (err) {
        addToast({
          title: 'Certificate issuance failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const downloadMedicalCertificate = useCallback(
    async (certId: string, fallbackName?: string) => {
      try {
        await apiDownloadBlob(`/api/certificates/${certId}/download`, fallbackName);
      } catch (err) {
        addToast({
          title: 'Certificate download denied',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast]
  );

  // ==========================================
  // PATIENT FEEDBACK
  // ==========================================

  const submitPatientFeedback = useCallback(
    async (data: Parameters<ClinicContextValue['submitPatientFeedback']>[0]) => {
      try {
        await apiRequest('/api/feedback', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        addToast({
          title: 'Thank you for your feedback!',
          description: 'Your visit review has been recorded.',
          variant: 'success',
        });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Feedback submission failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const updatePatientFeedback = useCallback(
    async (
      feedbackId: string,
      data: Parameters<ClinicContextValue['updatePatientFeedback']>[1]
    ) => {
      try {
        await apiRequest(`/api/feedback/${feedbackId}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
        addToast({ title: 'Feedback updated', variant: 'success' });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Feedback update failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
        throw err;
      }
    },
    [addToast, refreshAllData]
  );

  const saveAdminFeedbackNotes = useCallback(
    async (feedbackId: string, adminNotes: string) => {
      try {
        await apiRequest(`/api/feedback/${feedbackId}`, {
          method: 'PATCH',
          body: JSON.stringify({ adminNotes }),
        });
        addToast({ title: 'Review notes saved', variant: 'success' });
        await refreshAllData();
      } catch (err) {
        addToast({
          title: 'Save failed',
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      }
    },
    [addToast, refreshAllData]
  );

  const sendAssistantMessage = useCallback(
    async (params: { message: string; conversationId?: string }) => {
      const res = await apiRequest<AssistantChatResponse>('/api/portal/assistant/chat', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      if (res.bookedAppointment) {
        await refreshAllData();
      }
      return res;
    },
    [refreshAllData]
  );

  const confirmAssistantBooking = useCallback(
    async (params: {
      conversationId: string;
      confirmationToken: string;
      preferencesNote?: string;
    }) => {
      const res = await apiRequest<AssistantConfirmResponse>('/api/portal/assistant/confirm', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      addToast({
        title: res.appointment.requiresClinicApproval
          ? 'Appointment request submitted'
          : 'Appointment confirmed',
        description: `${res.appointment.date} at ${res.appointment.time} with ${res.appointment.doctorName}`,
        variant: 'success',
      });
      await refreshAllData();
      return res;
    },
    [addToast, refreshAllData]
  );

  const resetAssistantConversation = useCallback(async (conversationId?: string) => {
    await apiRequest('/api/portal/assistant/reset', {
      method: 'POST',
      body: JSON.stringify(conversationId ? { conversationId } : {}),
    }).catch(() => undefined);
  }, []);

  const totalUnreadMessages = useMemo(
    () => conversations.reduce((acc, c) => acc + c.unreadCount, 0),
    [conversations]
  );

  const unreadPortalNotificationsCount = useMemo(
    () => (portalOverview?.notifications ?? []).filter((n) => !n.isRead).length,
    [portalOverview]
  );

  const value: ClinicContextValue = {
    authStatus,
    authUser,
    defaultAdmin,
    setupInitialAdmin,
    patientRegister,
    login,
    logout,
    activeRoute,
    setActiveRoute,
    isLoadingData,
    refreshAllData,
    doctors,
    patients,
    appointments,
    conversations,
    campaigns,
    analytics,
    settings,
    staffAccounts,
    auditLogs,
    labTests,
    labOrders,
    labTechnicians,
    portalOverview,
    portalBookingOptions,
    toasts,
    activeConversationId,
    setActiveConversationId,
    selectConversation,
    openConversationForPatient,
    createConversation,
    sendMessage,
    appointmentModal,
    openAppointmentModal,
    closeAppointmentModal,
    patientModal,
    openPatientModal,
    closePatientModal,
    profilePatientId,
    setProfilePatientId,
    addToast,
    dismissToast,
    saveAppointment,
    updateAppointmentStatus,
    transitionVisitFlow,
    cancelAppointment,
    remindAllExpectedToday,
    remindSingleAppointment,
    savePatient,
    updatePatientNotes,
    archivePatient,
    provisionPatientPortalAccount,
    saveCampaign,
    executeCampaignNow,
    scheduleCampaign,
    cancelCampaign,
    registerDoctor,
    toggleDoctorAvailability,
    updateDoctorSchedule,
    updateSettings,
    registerStaffUser,
    toggleStaffActive,
    createLabTest,
    createLabOrder,
    assignLabOrder,
    saveLabResults,
    uploadLabReport,
    transitionLabOrder,
    downloadLabReport,
    fetchAvailableSlots,
    bookPortalAppointment,
    updatePortalAppointment,
    updatePortalProfile,
    markNotificationRead,
    markAllNotificationsRead,
    sendAssistantMessage,
    confirmAssistantBooking,
    resetAssistantConversation,
    fetchHealthProfile,
    updatePersonalHealthProfile,
    updateClinicalHealthInfo,
    recordMeasurement,
    verifyMeasurement,
    addAllergy,
    updateAllergy,
    verifyAllergy,
    deleteAllergy,
    addMedicalCondition,
    updateMedicalCondition,
    verifyMedicalCondition,
    deleteMedicalCondition,
    addMedication,
    updateMedication,
    verifyMedication,
    deleteMedication,
    addClinicalNote,
    pharmacyOverview,
    medicineCategories,
    medicines,
    medicineBatches,
    suppliers,
    prescriptions,
    dispensings,
    stockTransactions,
    createMedicineCategory,
    saveMedicine,
    toggleArchiveMedicine,
    saveSupplier,
    receiveMedicineBatch,
    adjustBatchStock,
    createPrescription,
    updateDoctorPrescription,
    reviewPrescription,
    dispensePrescription,
    downloadPrescriptionPdf,
    downloadDispensingReceiptPdf,
    fetchPharmacyReports,
    queueBoard,
    consultationsList,
    refreshQueueBoard,
    checkInToQueue,
    callNextInQueue,
    transitionQueueEntry,
    reorderQueueEntry,
    saveVisitConsultation,
    certificates,
    certificateTemplates,
    issueMedicalCertificate,
    downloadMedicalCertificate,
    feedbackDashboard,
    submitPatientFeedback,
    updatePatientFeedback,
    saveAdminFeedbackNotes,
    totalUnreadMessages,
    unreadPortalNotificationsCount,
    getPatientById,
    getDoctorById,
  };

  return (
    <ClinicContext.Provider value={value}>{children}</ClinicContext.Provider>
  );
}

export function useClinic() {
  const ctx = useContext(ClinicContext);
  if (!ctx) throw new Error('useClinic must be used within a ClinicProvider');
  return ctx;
}

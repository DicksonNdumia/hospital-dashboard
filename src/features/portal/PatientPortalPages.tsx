import React, { useEffect, useMemo, useState } from 'react';
import { addDays, format } from 'date-fns';
import {
  CalendarDays,
  FileText,
  Bell,
  UserCircle,
  Download,
  Clock,
  FlaskConical,
  CheckCheck,
  CalendarPlus,
  XCircle,
  Save,
  Eye,
  Stethoscope,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  ShieldCheck,
  AlertCircle,
  Sparkles,
  Activity,
  HeartPulse,
} from 'lucide-react';
import { HealthProfileWorkspace } from '../health/HealthProfileWorkspace';
import { useClinic } from '../../context/ClinicContext';
import {
  Appointment,
  LabOrder,
  LabOrderStatus,
  PatientNotification,
} from '../../types/clinic';
import { Modal } from '../../components/ui/Modal';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import {
  StatusBadge,
  appointmentStatusTone,
  labFlagTone,
  labStatusTone,
} from '../../components/ui/StatusBadge';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';

const LAB_STATUS_LABELS: Record<LabOrderStatus, string> = {
  REQUESTED: 'Requested',
  SAMPLE_COLLECTED: 'Sample Collected',
  PROCESSING: 'Processing',
  COMPLETED: 'Analysis Complete',
  UNDER_REVIEW: 'Doctor Review',
  APPROVED: 'Approved',
  RELEASED: 'Released',
};

const LAB_STAGE_ORDER: LabOrderStatus[] = [
  'REQUESTED',
  'SAMPLE_COLLECTED',
  'PROCESSING',
  'COMPLETED',
  'UNDER_REVIEW',
  'APPROVED',
  'RELEASED',
];

const BOOKING_STEPS = [
  { step: 1, label: 'Service' },
  { step: 2, label: 'Doctor' },
  { step: 3, label: 'Date' },
  { step: 4, label: 'Time Slot' },
  { step: 5, label: 'Review' },
  { step: 6, label: 'Confirmed' },
];

export function PatientPortalPage() {
  const {
    activeRoute,
    setActiveRoute,
    portalOverview,
    portalBookingOptions,
    fetchAvailableSlots,
    bookPortalAppointment,
    updatePortalAppointment,
    updatePortalProfile,
    markNotificationRead,
    markAllNotificationsRead,
    downloadLabReport,
  } = useClinic();

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  // Booking wizard state (used on 'portal_book')
  const [bookingStep, setBookingStep] = useState<number>(1);
  const [service, setService] = useState('General Consultation');
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(todayStr);
  const [selectedTime, setSelectedTime] = useState('');
  const [notes, setNotes] = useState('');
  const [slots, setSlots] = useState<string[]>([]);
  const [slotReason, setSlotReason] = useState<string | undefined>();
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [confirmedBookingSummary, setConfirmedBookingSummary] = useState<{
    service: string;
    doctorName: string;
    date: string;
    time: string;
    approvalRequired: boolean;
  } | null>(null);

  // Reschedule modal state
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(
    null
  );
  const [reschedDate, setReschedDate] = useState(todayStr);
  const [reschedSlots, setReschedSlots] = useState<string[]>([]);
  const [reschedSlotReason, setReschedSlotReason] = useState<string | undefined>();
  const [reschedTime, setReschedTime] = useState('');

  // Lab detail modal state
  const [selectedLabOrder, setSelectedLabOrder] = useState<LabOrder | null>(null);

  // Notifications state
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');
  const [detailNotification, setDetailNotification] =
    useState<PatientNotification | null>(null);

  // Profile edit state
  const [phoneDraft, setPhoneDraft] = useState('');
  const [insuranceDraft, setInsuranceDraft] = useState('');
  const [memberIdDraft, setMemberIdDraft] = useState('');
  const [prefAppt, setPrefAppt] = useState(true);
  const [prefLab, setPrefLab] = useState(true);
  const [prefCampaign, setPrefCampaign] = useState(true);

  useEffect(() => {
    if (portalBookingOptions?.services.length) {
      setService((prev) =>
        portalBookingOptions.services.includes(prev)
          ? prev
          : portalBookingOptions.services[0]
      );
    }
    if (portalBookingOptions?.doctors.length) {
      setDoctorId((prev) =>
        prev && portalBookingOptions.doctors.some((d) => d.id === prev)
          ? prev
          : portalBookingOptions.doctors[0].id
      );
    }
  }, [portalBookingOptions]);

  useEffect(() => {
    if (portalOverview) {
      setPhoneDraft(portalOverview.patient.phone);
      setInsuranceDraft(portalOverview.patient.insuranceProvider);
      setMemberIdDraft(portalOverview.patient.memberId);
      setPrefAppt(portalOverview.notificationPreference.appointmentUpdates);
      setPrefLab(portalOverview.notificationPreference.labReportAlerts);
      setPrefCampaign(portalOverview.notificationPreference.campaignAnnouncements);
    }
  }, [portalOverview]);

  useEffect(() => {
    if (!doctorId || !date || activeRoute !== 'portal_book') return;
    let active = true;
    setLoadingSlots(true);
    setSelectedTime('');
    fetchAvailableSlots({ doctorId, date })
      .then((res) => {
        if (!active) return;
        setSlots(res.availableSlots);
        setSlotReason(res.reason);
      })
      .catch(() => {
        if (active) {
          setSlots([]);
          setSlotReason('Unable to load available time slots.');
        }
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [doctorId, date, activeRoute, fetchAvailableSlots]);

  useEffect(() => {
    if (!rescheduleTarget || !reschedDate) return;
    let active = true;
    setReschedTime('');
    fetchAvailableSlots({
      doctorId: rescheduleTarget.doctorId,
      date: reschedDate,
    })
      .then((res) => {
        if (!active) return;
        setReschedSlots(res.availableSlots);
        setReschedSlotReason(res.reason);
      })
      .catch(() => {
        if (active) setReschedSlots([]);
      });
    return () => {
      active = false;
    };
  }, [rescheduleTarget, reschedDate, fetchAvailableSlots]);

  const upcomingAppointments = useMemo(
    () =>
      (portalOverview?.appointments ?? [])
        .filter(
          (a) =>
            a.date >= todayStr &&
            a.status !== 'CANCELLED' &&
            a.status !== 'COMPLETED'
        )
        .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)),
    [portalOverview, todayStr]
  );

  const pastAppointments = useMemo(
    () =>
      (portalOverview?.appointments ?? [])
        .filter(
          (a) =>
            a.date < todayStr ||
            a.status === 'CANCELLED' ||
            a.status === 'COMPLETED'
        )
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)),
    [portalOverview, todayStr]
  );

  const pendingLabs = useMemo(
    () => (portalOverview?.labOrders ?? []).filter((o) => o.status !== 'RELEASED'),
    [portalOverview]
  );

  const unreadNotifications = useMemo(
    () => (portalOverview?.notifications ?? []).filter((n) => !n.isRead),
    [portalOverview]
  );

  if (!portalOverview) {
    return (
      <Card padding="lg" className="text-center text-xs text-[#82918A]">
        Loading your patient portal...
      </Card>
    );
  }

  const { patient, releasedReports, notifications, labOrders } = portalOverview;
  const selectedDoctor = (portalBookingOptions?.doctors ?? []).find(
    (d) => d.id === doctorId
  );

  const handleBookAppointment = async () => {
    if (!doctorId || !selectedTime) return;
    setSubmittingBooking(true);
    try {
      await bookPortalAppointment({
        doctorId,
        date,
        time: selectedTime,
        category: service,
        notes: notes.trim() || undefined,
      });
      setConfirmedBookingSummary({
        service,
        doctorName: selectedDoctor?.name ?? 'Clinic Doctor',
        date,
        time: selectedTime,
        approvalRequired: Boolean(portalOverview.requirePatientBookingApproval),
      });
      setBookingStep(6);
      setNotes('');
      setSelectedTime('');
    } finally {
      setSubmittingBooking(false);
    }
  };

  const resetBookingWizard = () => {
    setConfirmedBookingSummary(null);
    setSelectedTime('');
    setNotes('');
    setDate(todayStr);
    setBookingStep(1);
  };

  // 1. PORTAL DASHBOARD
  if (activeRoute === 'portal_dashboard') {
    return (
      <div className="space-y-5">
        <div className="bg-[#073C35] text-white rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(7,60,53,0.08)]">
          <div>
            <p className="text-[11px] font-medium text-[#9DBCB3] uppercase tracking-wider">
              Patient Self-Service Portal
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-semibold mt-1 tracking-tight">
              Welcome back, {patient.name}
            </h1>
            <p className="text-xs text-[#B5CFC7] mt-1">
              Primary provider:{' '}
              {patient.assignedDoctor
                ? `${patient.assignedDoctor.name} (${patient.assignedDoctor.specialty})`
                : 'Any available Northfield clinic doctor'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setActiveRoute('portal_health')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 text-white text-xs font-medium cursor-pointer transition-colors"
            >
              <HeartPulse className="w-3.5 h-3.5" />
              Health Profile
            </button>
            <button
              type="button"
              onClick={() => setActiveRoute('portal_labs')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 text-white text-xs font-medium cursor-pointer transition-colors"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              Lab Reports
            </button>
            <button
              type="button"
              onClick={() => {
                resetBookingWizard();
                setActiveRoute('portal_book');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#20B875] hover:bg-[#1aa768] text-[#073C35] text-xs font-semibold cursor-pointer transition-colors"
            >
              <CalendarPlus className="w-4 h-4" />
              Book appointment
            </button>
          </div>
        </div>

        {/* Health Profile Completion Encouragement */}
        {(() => {
          const completeness = portalOverview.healthProfileCompleteness;
          const pct = completeness?.percentage ?? 0;
          const missing = completeness?.missingFields ?? [];
          const isComplete = pct >= 100;
          return (
            <Card padding="md" className={isComplete ? '' : 'border-[#C5E8D4] bg-[#DDF3E6]/35'}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-[#073C35] text-[#20B875] flex items-center justify-center shrink-0">
                      <Activity className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-[#1C302B]">
                        {isComplete
                          ? 'Your Health Profile is up to date'
                          : 'Complete your Patient Health Profile'}
                      </h2>
                      <p className="text-xs text-[#82918A]">
                        {isComplete
                          ? 'Your demographics, blood group, measurements, and medical history are ready for your care team.'
                          : 'Help your doctor prepare before your visit by sharing your blood group, allergies, medications, and emergency contact.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <div className="flex-1 max-w-xs h-2 rounded-full bg-white border border-[#E3EBE5] overflow-hidden">
                      <div
                        className="h-full bg-[#20B875] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-xs font-semibold text-[#073C35] tabular-nums">
                      {pct}% complete
                    </span>
                  </div>

                  {!isComplete && missing.length > 0 && (
                    <p className="text-[11px] text-[#0B6657]">
                      Recommended next: {missing.join(' · ')}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveRoute('portal_health')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer shrink-0 self-start md:self-auto"
                >
                  <HeartPulse className="w-3.5 h-3.5" />
                  {isComplete ? 'View Health Profile' : 'Complete Health Profile'}
                </button>
              </div>
            </Card>
          );
        })()}

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <StatCard
            label="Upcoming Visits"
            value={upcomingAppointments.length}
            supporting="View or reschedule"
            icon={CalendarDays}
            tone="success"
            onClick={() => setActiveRoute('portal_appointments')}
          />
          <StatCard
            label="Pending Lab Tests"
            value={pendingLabs.length}
            supporting="In laboratory workflow"
            icon={FlaskConical}
            tone={pendingLabs.length > 0 ? 'warning' : 'default'}
            onClick={() => setActiveRoute('portal_labs')}
          />
          <StatCard
            label="Available Reports"
            value={releasedReports.length}
            supporting="Ready for PDF download"
            icon={FileText}
            tone="info"
            onClick={() => setActiveRoute('portal_labs')}
          />
          <StatCard
            label="Unread Alerts"
            value={unreadNotifications.length}
            supporting="Clinic & lab updates"
            icon={Bell}
            tone={unreadNotifications.length > 0 ? 'danger' : 'default'}
            onClick={() => setActiveRoute('portal_notifications')}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Upcoming Appointments */}
          <Card>
            <CardHeader
              title="Upcoming Appointments"
              subtitle="Confirmed and requested clinic visits"
              action={
                <button
                  type="button"
                  onClick={() => setActiveRoute('portal_appointments')}
                  className="text-xs font-medium text-[#0B6657] hover:underline cursor-pointer"
                >
                  View all
                </button>
              }
            />
            {upcomingAppointments.length === 0 ? (
              <EmptyState
                compact
                icon={CalendarDays}
                title="No upcoming appointments"
                description="Book an appointment online with your preferred clinic provider."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      resetBookingWizard();
                      setActiveRoute('portal_book');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    Book now
                  </button>
                }
              />
            ) : (
              <div className="divide-y divide-[#E3EBE5]">
                {upcomingAppointments.slice(0, 4).map((apt) => (
                  <div
                    key={apt.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 text-xs hover:bg-[#EFF6F1]/50 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1C302B] tabular-nums truncate">
                        {apt.date} at {apt.time} · {apt.category}
                      </p>
                      <p className="text-[#82918A] mt-0.5 truncate">
                        {apt.doctor?.name ?? 'Clinic Doctor'}
                        {apt.doctor?.room ? ` · ${apt.doctor.room}` : ''}
                      </p>
                    </div>
                    <StatusBadge
                      label={apt.status}
                      tone={appointmentStatusTone(apt.status)}
                    />
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Available Lab Reports */}
          <Card>
            <CardHeader
              title="Available Laboratory Reports"
              subtitle="Doctor-approved PDF diagnostics ready for download"
              action={
                <button
                  type="button"
                  onClick={() => setActiveRoute('portal_labs')}
                  className="text-xs font-medium text-[#0B6657] hover:underline cursor-pointer"
                >
                  All lab tests
                </button>
              }
            />
            {releasedReports.length === 0 ? (
              <EmptyState
                compact
                icon={FileText}
                title="No released lab reports yet"
                description="Reports appear here as soon as your doctor reviews and releases them."
              />
            ) : (
              <div className="divide-y divide-[#E3EBE5]">
                {releasedReports.slice(0, 4).map((rep) => (
                  <div
                    key={rep.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 text-xs hover:bg-[#EFF6F1]/50 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1C302B] truncate">
                        {rep.testName} ({rep.testCode})
                      </p>
                      <p className="text-[#82918A] tabular-nums mt-0.5 truncate">
                        {rep.orderNumber} · {rep.doctorName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadLabReport(rep.id, rep.originalFileName)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#DDF3E6] hover:bg-[#cae9d7] text-[#073C35] font-medium cursor-pointer shrink-0 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      PDF
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Recent Notifications Preview */}
        <Card>
          <CardHeader
            title="Recent Clinic Notifications"
            subtitle="Appointment reminders, lab releases, and wellness campaigns"
            action={
              <button
                type="button"
                onClick={() => setActiveRoute('portal_notifications')}
                className="text-xs font-medium text-[#0B6657] hover:underline cursor-pointer"
              >
                View inbox ({notifications.length})
              </button>
            }
          />
          {notifications.length === 0 ? (
            <EmptyState
              compact
              icon={Bell}
              title="No clinic notifications"
              description="You are caught up on all clinic alerts."
            />
          ) : (
            <div className="divide-y divide-[#E3EBE5]">
              {notifications.slice(0, 3).map((notif) => (
                <div
                  key={notif.id}
                  className={`px-5 py-3.5 flex items-start justify-between gap-3 text-xs ${
                    notif.isRead ? '' : 'bg-[#EFF6F1]/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {!notif.isRead && (
                        <span className="w-2 h-2 rounded-full bg-[#20B875] shrink-0" />
                      )}
                      <p className="font-semibold text-[#1C302B] truncate">
                        {notif.title}
                      </p>
                      <span className="text-[11px] text-[#82918A] tabular-nums shrink-0">
                        {format(new Date(notif.createdAt), 'MMM d')}
                      </span>
                    </div>
                    <p className="text-[#82918A] mt-0.5 line-clamp-1">{notif.message}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveRoute('portal_notifications')}
                    className="text-xs font-medium text-[#0B6657] hover:underline shrink-0 cursor-pointer"
                  >
                    Open
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    );
  }

  // 2. DEDICATED 6-STEP APPOINTMENT BOOKING WIZARD
  if (activeRoute === 'portal_book') {
    const servicesList = portalBookingOptions?.services ?? [service];
    const doctorsList = portalBookingOptions?.doctors ?? [];
    const quickDates = [0, 1, 2, 3].map((offset) => {
      const d = addDays(new Date(), offset);
      return {
        iso: format(d, 'yyyy-MM-dd'),
        label:
          offset === 0
            ? 'Today'
            : offset === 1
            ? 'Tomorrow'
            : format(d, 'EEE, MMM d'),
      };
    });

    return (
      <div className="space-y-5 max-w-4xl">
        <PageHeader
          title="Book Appointment"
          subtitle="Follow the 6-step scheduling flow with real-time doctor slot validation"
          actions={
            <button
              type="button"
              onClick={() => setActiveRoute('portal_appointments')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer"
            >
              <CalendarDays className="w-3.5 h-3.5 text-[#0B6657]" />
              My Appointments ({upcomingAppointments.length})
            </button>
          }
        />

        {/* Horizontal 6-Step Stepper */}
        <Card padding="sm">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {BOOKING_STEPS.map((item) => {
              const isCompleted = bookingStep > item.step;
              const isCurrent = bookingStep === item.step;
              const canJump = item.step < bookingStep && bookingStep < 6;
              return (
                <button
                  key={item.step}
                  type="button"
                  disabled={!canJump}
                  onClick={() => canJump && setBookingStep(item.step)}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors ${
                    isCurrent
                      ? 'bg-[#073C35] text-white border-[#073C35]'
                      : isCompleted
                      ? 'bg-[#DDF3E6]/70 text-[#073C35] border-[#C5E8D4] cursor-pointer'
                      : 'bg-[#EFF6F1]/60 text-[#82918A] border-[#E3EBE5]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0 tabular-nums ${
                      isCurrent
                        ? 'bg-[#20B875] text-[#073C35]'
                        : isCompleted
                        ? 'bg-[#0B6657] text-white'
                        : 'bg-white text-[#82918A]'
                    }`}
                  >
                    {isCompleted ? '✓' : item.step}
                  </span>
                  <span className="text-xs font-medium truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Wizard Step Content */}
        <Card padding="lg" className="space-y-5">
          {bookingStep === 1 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-[#1C302B]">
                  Step 1 · Select Clinic Service
                </h2>
                <p className="text-xs text-[#82918A] mt-0.5">
                  Choose the type of consultation or care visit you need
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {servicesList.map((srv) => {
                  const selected = service === srv;
                  return (
                    <button
                      key={srv}
                      type="button"
                      onClick={() => setService(srv)}
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-[#073C35] bg-[#DDF3E6]/45 ring-1 ring-[#073C35]'
                          : 'border-[#E3EBE5] bg-white hover:bg-[#EFF6F1]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#1C302B]">
                          {srv}
                        </span>
                        {selected && (
                          <CheckCircle2 className="w-4 h-4 text-[#0B6657] shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-[#82918A] mt-1">
                        30-minute standard clinic slot
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {bookingStep === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-[#1C302B]">
                  Step 2 · Choose Preferred Doctor
                </h2>
                <p className="text-xs text-[#82918A] mt-0.5">
                  Select an available Northfield Family Clinic physician
                </p>
              </div>
              {doctorsList.length === 0 ? (
                <EmptyState
                  compact
                  icon={Stethoscope}
                  title="No doctors configured yet"
                  description="Please contact clinic reception to schedule your visit."
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {doctorsList.map((doc) => {
                    const selected = doctorId === doc.id;
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => setDoctorId(doc.id)}
                        className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
                          selected
                            ? 'border-[#073C35] bg-[#DDF3E6]/45 ring-1 ring-[#073C35]'
                            : 'border-[#E3EBE5] bg-white hover:bg-[#EFF6F1]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#1C302B] truncate">
                            {doc.name}
                          </p>
                          <p className="text-[11px] text-[#82918A] mt-0.5 truncate">
                            {doc.specialty} · {doc.room}
                          </p>
                        </div>
                        <StatusBadge
                          label={doc.availableToday ? 'Active' : 'Limited'}
                          tone={doc.availableToday ? 'success' : 'neutral'}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {bookingStep === 3 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-[#1C302B]">
                  Step 3 · Pick Appointment Date
                </h2>
                <p className="text-xs text-[#82918A] mt-0.5">
                  Choose a quick date or select any upcoming day on the calendar
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {quickDates.map((qd) => (
                  <button
                    key={qd.iso}
                    type="button"
                    onClick={() => setDate(qd.iso)}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                      date === qd.iso
                        ? 'bg-[#073C35] text-white border-[#073C35]'
                        : 'bg-white text-[#1C302B] border-[#E3EBE5] hover:bg-[#EFF6F1]'
                    }`}
                  >
                    {qd.label}
                  </button>
                ))}
              </div>
              <div className="max-w-xs">
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Or pick custom date
                </label>
                <input
                  type="date"
                  min={todayStr}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] tabular-nums"
                />
              </div>
            </div>
          )}

          {bookingStep === 4 && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#1C302B]">
                    Step 4 · Select Open Time Slot
                  </h2>
                  <p className="text-xs text-[#82918A] mt-0.5">
                    {selectedDoctor?.name ?? 'Doctor'} · {date}
                  </p>
                </div>
                <StatusBadge
                  label={
                    portalOverview.requirePatientBookingApproval
                      ? 'Requires clinic confirmation'
                      : 'Instant confirmation'
                  }
                  tone={
                    portalOverview.requirePatientBookingApproval ? 'warning' : 'success'
                  }
                />
              </div>

              {loadingSlots ? (
                <div className="py-6 text-center text-xs text-[#82918A] bg-[#EFF6F1] rounded-xl">
                  Checking provider availability...
                </div>
              ) : slots.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#FFF2D7]/60 border border-[#F6DFB0] text-xs text-[#8C5A00] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    {slotReason ??
                      'No open slots are available on this date. Go back to pick another day or doctor.'}
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {slots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setSelectedTime(slot)}
                      className={`py-2 px-2.5 rounded-xl text-xs font-mono font-medium border transition-colors cursor-pointer tabular-nums ${
                        selectedTime === slot
                          ? 'bg-[#073C35] text-white border-[#073C35]'
                          : 'bg-white text-[#1C302B] border-[#E3EBE5] hover:bg-[#EFF6F1]'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Reason for visit / symptoms (optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Share brief notes to help your doctor prepare..."
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-xs text-[#1C302B]"
                />
              </div>
            </div>
          )}

          {bookingStep === 5 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-[#1C302B]">
                  Step 5 · Review & Confirm Details
                </h2>
                <p className="text-xs text-[#82918A] mt-0.5">
                  Verify your booking information before submitting
                </p>
              </div>
              <div className="rounded-xl border border-[#E3EBE5] bg-[#EFF6F1]/60 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-[#82918A]">Service</p>
                  <p className="font-semibold text-[#1C302B] mt-0.5">{service}</p>
                </div>
                <div>
                  <p className="text-[#82918A]">Physician</p>
                  <p className="font-semibold text-[#1C302B] mt-0.5">
                    {selectedDoctor?.name} ({selectedDoctor?.specialty})
                  </p>
                </div>
                <div>
                  <p className="text-[#82918A]">Date & Time</p>
                  <p className="font-semibold text-[#1C302B] mt-0.5 tabular-nums">
                    {date} at {selectedTime}
                  </p>
                </div>
                <div>
                  <p className="text-[#82918A]">Workflow</p>
                  <p className="font-semibold text-[#0B6657] mt-0.5">
                    {portalOverview.requirePatientBookingApproval
                      ? 'Pending clinic confirmation'
                      : 'Instant confirmation'}
                  </p>
                </div>
                {notes.trim() && (
                  <div className="sm:col-span-2">
                    <p className="text-[#82918A]">Notes</p>
                    <p className="text-[#1C302B] mt-0.5">{notes}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {bookingStep === 6 && confirmedBookingSummary && (
            <div className="py-4 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#DDF3E6] text-[#0B6657] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-[#1C302B]">
                  {confirmedBookingSummary.approvalRequired
                    ? 'Appointment Request Submitted'
                    : 'Appointment Confirmed'}
                </h2>
                <p className="text-xs text-[#82918A] mt-1 max-w-md mx-auto">
                  Your {confirmedBookingSummary.service} with{' '}
                  {confirmedBookingSummary.doctorName} on {confirmedBookingSummary.date} at{' '}
                  {confirmedBookingSummary.time} has been saved.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveRoute('portal_appointments')}
                  className="px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                >
                  View My Appointments
                </button>
                <button
                  type="button"
                  onClick={resetBookingWizard}
                  className="px-4 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer"
                >
                  Book Another Visit
                </button>
              </div>
            </div>
          )}

          {/* Footer Navigation Controls */}
          {bookingStep < 6 && (
            <div className="flex items-center justify-between gap-2 pt-4 border-t border-[#E3EBE5]">
              <button
                type="button"
                disabled={bookingStep === 1}
                onClick={() => setBookingStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] disabled:opacity-45 text-xs font-medium text-[#1C302B] cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Back
              </button>

              {bookingStep < 5 ? (
                <button
                  type="button"
                  disabled={
                    (bookingStep === 2 && !doctorId) ||
                    (bookingStep === 3 && !date) ||
                    (bookingStep === 4 && !selectedTime)
                  }
                  onClick={() => setBookingStep((s) => Math.min(5, s + 1))}
                  className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] disabled:opacity-45 text-white text-xs font-medium cursor-pointer"
                >
                  Continue
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!doctorId || !selectedTime || submittingBooking}
                  onClick={handleBookAppointment}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#20B875] hover:bg-[#19a466] disabled:opacity-50 text-[#073C35] text-xs font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {submittingBooking ? 'Submitting...' : 'Submit Booking'}
                </button>
              )}
            </div>
          )}
        </Card>
      </div>
    );
  }

  // 3. PATIENT APPOINTMENTS & HISTORY
  if (activeRoute === 'portal_appointments') {
    const completedCount = (portalOverview.appointments ?? []).filter(
      (a) => a.status === 'COMPLETED'
    ).length;
    const cancelledCount = (portalOverview.appointments ?? []).filter(
      (a) => a.status === 'CANCELLED'
    ).length;

    return (
      <div className="space-y-5">
        <PageHeader
          title="My Appointments"
          subtitle="Track upcoming clinic visits, reschedule open slots, or review visit history"
          actions={
            <button
              type="button"
              onClick={() => {
                resetBookingWizard();
                setActiveRoute('portal_book');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Book appointment
            </button>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <StatCard
            label="Total Bookings"
            value={portalOverview.appointments.length}
            icon={CalendarDays}
          />
          <StatCard
            label="Upcoming Visits"
            value={upcomingAppointments.length}
            icon={Clock}
            tone="success"
          />
          <StatCard
            label="Completed Visits"
            value={completedCount}
            icon={CheckCircle2}
            tone="info"
          />
          <StatCard
            label="Cancelled"
            value={cancelledCount}
            icon={XCircle}
            tone={cancelledCount > 0 ? 'danger' : 'default'}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader
              title={`Upcoming Appointments (${upcomingAppointments.length})`}
              subtitle="Reschedule or cancel prior to visit time"
            />
            {upcomingAppointments.length === 0 ? (
              <EmptyState
                compact
                icon={CalendarDays}
                title="No upcoming appointments"
                description="Use the online scheduler to pick a doctor and open time slot."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      resetBookingWizard();
                      setActiveRoute('portal_book');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    Book appointment
                  </button>
                }
              />
            ) : (
              <div className="divide-y divide-[#E3EBE5]">
                {upcomingAppointments.map((apt) => (
                  <div
                    key={apt.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#1C302B] tabular-nums">
                          {apt.date} · {apt.time}
                        </span>
                        <StatusBadge
                          label={apt.status}
                          tone={appointmentStatusTone(apt.status)}
                        />
                      </div>
                      <p className="text-[#82918A] truncate">
                        {apt.category} · {apt.doctor?.name ?? 'Doctor'}
                        {apt.doctor?.room ? ` (${apt.doctor.room})` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setRescheduleTarget(apt);
                          setReschedDate(apt.date);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E3EBE5] hover:bg-[#EFF6F1] text-[#1C302B] font-medium cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePortalAppointment(apt.id, { action: 'CANCEL' })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#F4C8C6] bg-[#FCE6E5]/50 hover:bg-[#FCE6E5] text-[#9F2D28] font-medium cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader
              title={`Appointment History (${pastAppointments.length})`}
              subtitle="Completed, past, and cancelled visits"
            />
            {pastAppointments.length === 0 ? (
              <EmptyState
                compact
                icon={Clock}
                title="No appointment history yet"
                description="Past visits will appear here automatically."
              />
            ) : (
              <div className="divide-y divide-[#E3EBE5]">
                {pastAppointments.map((apt) => (
                  <div
                    key={apt.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#1C302B] tabular-nums truncate">
                        {apt.date} · {apt.time} — {apt.category}
                      </p>
                      <p className="text-[#82918A] truncate">
                        {apt.doctor?.name ?? 'Clinic Doctor'}
                      </p>
                    </div>
                    <StatusBadge
                      label={apt.status}
                      tone={appointmentStatusTone(apt.status)}
                    />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Reschedule Modal */}
        <Modal
          open={Boolean(rescheduleTarget)}
          onClose={() => setRescheduleTarget(null)}
          title="Reschedule appointment"
          subtitle={
            rescheduleTarget
              ? `${rescheduleTarget.category} · ${rescheduleTarget.doctor?.name ?? ''}`
              : undefined
          }
          maxWidthClass="max-w-md"
        >
          {rescheduleTarget && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  New date
                </label>
                <input
                  type="date"
                  min={todayStr}
                  value={reschedDate}
                  onChange={(e) => setReschedDate(e.target.value)}
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Available time slots
                </label>
                {reschedSlots.length === 0 ? (
                  <p className="text-xs text-[#82918A] bg-[#EFF6F1] rounded-xl p-3">
                    {reschedSlotReason ?? 'No open slots on this date.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5 max-h-44 overflow-y-auto">
                    {reschedSlots.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setReschedTime(slot)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-mono border cursor-pointer tabular-nums ${
                          reschedTime === slot
                            ? 'bg-[#073C35] text-white border-[#073C35]'
                            : 'bg-white text-[#1C302B] border-[#E3EBE5] hover:bg-[#EFF6F1]'
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!reschedTime}
                  onClick={async () => {
                    await updatePortalAppointment(rescheduleTarget.id, {
                      action: 'RESCHEDULE',
                      date: reschedDate,
                      time: reschedTime,
                    });
                    setRescheduleTarget(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#073C35] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
                >
                  Confirm new slot
                </button>
              </div>
            </div>
          )}
        </Modal>
      </div>
    );
  }

  // 4. PATIENT LAB REPORTS & STATUS TRACKING
  if (activeRoute === 'portal_labs') {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Laboratory Tests & Released Reports"
          subtitle="Monitor active lab processing stages and download doctor-approved PDF reports"
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <StatCard
            label="Total Lab Tests"
            value={labOrders.length}
            icon={FlaskConical}
          />
          <StatCard
            label="Pending / Processing"
            value={pendingLabs.length}
            icon={Clock}
            tone={pendingLabs.length > 0 ? 'warning' : 'default'}
          />
          <StatCard
            label="Released Reports"
            value={releasedReports.length}
            icon={FileText}
            tone="success"
          />
          <StatCard
            label="Physician Reviewed"
            value={labOrders.filter((o) => o.status === 'RELEASED').length}
            icon={ShieldCheck}
            tone="info"
          />
        </div>

        {/* Released PDF Reports */}
        <Card>
          <CardHeader
            title={`Released PDF Reports (${releasedReports.length})`}
            subtitle="Authenticated private downloads verified for your patient chart"
          />
          {releasedReports.length === 0 ? (
            <EmptyState
              compact
              icon={FileText}
              title="No released reports yet"
              description="Reports become downloadable once your doctor approves and releases results."
            />
          ) : (
            <div className="divide-y divide-[#E3EBE5]">
              {releasedReports.map((rep) => {
                const matchingOrder = labOrders.find((o) => o.id === rep.labOrderId);
                return (
                  <div
                    key={rep.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1C302B] truncate">
                        {rep.title} — {rep.testName} ({rep.testCode})
                      </p>
                      <p className="text-[#82918A] mt-0.5 tabular-nums truncate">
                        Order {rep.orderNumber} · {rep.doctorName}
                        {rep.releasedAt
                          ? ` · Released ${format(
                              new Date(rep.releasedAt),
                              'MMM d, yyyy HH:mm'
                            )}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {matchingOrder && (
                        <button
                          type="button"
                          onClick={() => setSelectedLabOrder(matchingOrder)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-[#1C302B] font-medium cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View details
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => downloadLabReport(rep.id, rep.originalFileName)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white font-medium cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download PDF
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* All Lab Orders */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-[#1C302B]">
            Laboratory Test History ({labOrders.length})
          </h2>
          {labOrders.length === 0 ? (
            <Card>
              <EmptyState
                icon={FlaskConical}
                title="No laboratory tests ordered yet"
                description="Tests ordered by your clinic doctor will appear here with live status updates."
              />
            </Card>
          ) : (
            labOrders.map((order) => {
              const stageIdx = LAB_STAGE_ORDER.indexOf(order.status);
              return (
                <Card key={order.id} padding="md" className="space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-mono text-[#0B6657] font-semibold">
                        {order.orderNumber} ·{' '}
                        {format(new Date(order.createdAt), 'MMM d, yyyy')}
                      </p>
                      <h3 className="text-sm font-semibold text-[#1C302B] mt-0.5">
                        {order.labTest.name} ({order.labTest.code})
                      </h3>
                      <p className="text-xs text-[#82918A]">
                        Ordered by {order.doctor.name} ({order.doctor.specialty})
                      </p>
                    </div>
                    <div className="flex items-center gap-2 self-start sm:self-auto">
                      <StatusBadge
                        label={LAB_STATUS_LABELS[order.status]}
                        tone={labStatusTone(order.status)}
                      />
                      {order.status === 'RELEASED' && (
                        <button
                          type="button"
                          onClick={() => setSelectedLabOrder(order)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Details
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 7-stage progress bar */}
                  <div className="grid grid-cols-7 gap-1">
                    {LAB_STAGE_ORDER.map((stage, i) => (
                      <div
                        key={stage}
                        title={LAB_STATUS_LABELS[stage]}
                        className={`h-1.5 rounded-full ${
                          i <= stageIdx ? 'bg-[#20B875]' : 'bg-[#EFF6F1]'
                        }`}
                      />
                    ))}
                  </div>

                  {order.status === 'RELEASED' ? (
                    <div className="space-y-3 pt-2 border-t border-[#E3EBE5]">
                      {order.doctorReviewNotes && (
                        <div className="text-xs bg-[#DDF3E6]/60 border border-[#C5E8D4] text-[#073C35] rounded-xl p-3">
                          <span className="font-semibold">Doctor review note: </span>
                          {order.doctorReviewNotes}
                        </div>
                      )}

                      {order.results.length > 0 && (
                        <div className="overflow-x-auto border border-[#E3EBE5] rounded-xl">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-[#EFF6F1] border-b border-[#E3EBE5] text-[#82918A]">
                                <th className="py-2 px-3">Parameter</th>
                                <th className="py-2 px-3">Result</th>
                                <th className="py-2 px-3">Reference Range</th>
                                <th className="py-2 px-3">Flag</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E3EBE5]">
                              {order.results.map((r) => (
                                <tr key={r.id}>
                                  <td className="py-2 px-3 font-medium text-[#1C302B]">
                                    {r.parameterName}
                                  </td>
                                  <td className="py-2 px-3 tabular-nums font-semibold text-[#1C302B]">
                                    {r.value} {r.unit}
                                  </td>
                                  <td className="py-2 px-3 text-[#82918A] tabular-nums">
                                    {r.referenceRange || '—'}
                                  </td>
                                  <td className="py-2 px-3">
                                    <StatusBadge
                                      label={r.flag}
                                      tone={labFlagTone(r.flag)}
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {order.reports.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {order.reports.map((rep) => (
                            <button
                              key={rep.id}
                              type="button"
                              onClick={() =>
                                downloadLabReport(rep.id, rep.originalFileName)
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#073C35] cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              {rep.title} ({rep.originalFileName})
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-[#82918A]">
                      Results and PDF reports remain private until laboratory analysis and doctor approval are completed.
                    </p>
                  )}
                </Card>
              );
            })
          )}
        </div>

        {/* Report Detail Modal */}
        <Modal
          open={Boolean(selectedLabOrder)}
          onClose={() => setSelectedLabOrder(null)}
          title={
            selectedLabOrder
              ? `${selectedLabOrder.labTest.name} (${selectedLabOrder.labTest.code})`
              : ''
          }
          subtitle={
            selectedLabOrder
              ? `Order ${selectedLabOrder.orderNumber} · ${selectedLabOrder.doctor.name}`
              : undefined
          }
          maxWidthClass="max-w-xl"
        >
          {selectedLabOrder && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#EFF6F1]/70 border border-[#E3EBE5]">
                <div>
                  <p className="text-[#82918A]">Sample Type</p>
                  <p className="font-semibold text-[#1C302B] mt-0.5">
                    {selectedLabOrder.labTest.sampleType}
                  </p>
                </div>
                <div>
                  <p className="text-[#82918A]">Released Date</p>
                  <p className="font-semibold text-[#1C302B] mt-0.5 tabular-nums">
                    {selectedLabOrder.releasedAt
                      ? format(new Date(selectedLabOrder.releasedAt), 'MMM d, yyyy HH:mm')
                      : 'Released'}
                  </p>
                </div>
              </div>

              {selectedLabOrder.doctorReviewNotes && (
                <div className="p-3.5 rounded-xl bg-[#DDF3E6]/60 border border-[#C5E8D4] text-[#073C35]">
                  <p className="font-semibold mb-1">Physician Interpretation</p>
                  <p>{selectedLabOrder.doctorReviewNotes}</p>
                </div>
              )}

              {selectedLabOrder.results.length > 0 && (
                <div className="border border-[#E3EBE5] rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#EFF6F1] border-b border-[#E3EBE5] text-[#82918A]">
                        <th className="py-2 px-3">Parameter</th>
                        <th className="py-2 px-3">Value</th>
                        <th className="py-2 px-3">Reference</th>
                        <th className="py-2 px-3">Flag</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3EBE5]">
                      {selectedLabOrder.results.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 px-3 font-medium text-[#1C302B]">
                            {r.parameterName}
                          </td>
                          <td className="py-2 px-3 font-semibold tabular-nums">
                            {r.value} {r.unit}
                          </td>
                          <td className="py-2 px-3 text-[#82918A] tabular-nums">
                            {r.referenceRange || '—'}
                          </td>
                          <td className="py-2 px-3">
                            <StatusBadge label={r.flag} tone={labFlagTone(r.flag)} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                {selectedLabOrder.reports.map((rep) => (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => downloadLabReport(rep.id, rep.originalFileName)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white font-medium cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download {rep.originalFileName}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Modal>
      </div>
    );
  }

  // 5. PATIENT IN-APP NOTIFICATIONS
  if (activeRoute === 'portal_notifications') {
    const visible =
      notifFilter === 'unread' ? unreadNotifications : notifications;

    return (
      <div className="space-y-5 max-w-4xl">
        <PageHeader
          title="Clinic Notifications"
          subtitle="In-app appointment updates, lab report alerts, and clinic wellness campaigns"
          actions={
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl bg-white border border-[#E3EBE5] p-1">
                <button
                  type="button"
                  onClick={() => setNotifFilter('all')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                    notifFilter === 'all'
                      ? 'bg-[#DDF3E6] text-[#073C35]'
                      : 'text-[#82918A]'
                  }`}
                >
                  All ({notifications.length})
                </button>
                <button
                  type="button"
                  onClick={() => setNotifFilter('unread')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                    notifFilter === 'unread'
                      ? 'bg-[#DDF3E6] text-[#073C35]'
                      : 'text-[#82918A]'
                  }`}
                >
                  Unread ({unreadNotifications.length})
                </button>
              </div>
              {unreadNotifications.length > 0 && (
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5 text-[#0B6657]" />
                  Mark all read
                </button>
              )}
            </div>
          }
        />

        {visible.length === 0 ? (
          <Card>
            <EmptyState
              icon={Bell}
              title="No notifications to display"
              description={
                notifFilter === 'unread'
                  ? 'You have read all clinic alerts.'
                  : 'Notifications for bookings, released lab PDFs, and clinic programs will appear here.'
              }
            />
          </Card>
        ) : (
          <div className="space-y-3">
            {visible.map((notif) => (
              <div
                key={notif.id}
                className={`rounded-2xl border p-4 transition-colors shadow-[0_1px_2px_rgba(7,60,53,0.04)] ${
                  notif.isRead
                    ? 'bg-white border-[#E3EBE5]'
                    : 'bg-[#DDF3E6]/35 border-[#C5E8D4]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#82918A]">
                      <StatusBadge
                        label={notif.type.replace(/_/g, ' ')}
                        tone={
                          notif.type === 'LAB_REPORT'
                            ? 'info'
                            : notif.type === 'CAMPAIGN'
                            ? 'warning'
                            : 'success'
                        }
                      />
                      <span className="tabular-nums">
                        {format(new Date(notif.createdAt), 'MMM d, yyyy HH:mm')}
                      </span>
                      {!notif.isRead && (
                        <StatusBadge label="Unread" tone="success" />
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-[#1C302B]">
                      {notif.title}
                    </h3>
                    <p className="text-xs text-[#1C302B]/85 leading-relaxed">
                      {notif.message}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {notif.campaign && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!notif.isRead) await markNotificationRead(notif.id);
                          setDetailNotification(notif);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Campaign details
                      </button>
                    )}
                    {!notif.isRead && (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(notif.id)}
                        className="px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#0B6657] cursor-pointer"
                      >
                        Mark read
                      </button>
                    )}
                    {(notif.type === 'CAMPAIGN' ||
                      notif.actionRoute === 'portal_appointments') && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!notif.isRead) await markNotificationRead(notif.id);
                          resetBookingWizard();
                          setActiveRoute('portal_book');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        Book appointment
                      </button>
                    )}
                    {notif.actionRoute === 'portal_labs' && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!notif.isRead) await markNotificationRead(notif.id);
                          setActiveRoute('portal_labs');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                      >
                        View lab report
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Campaign Details Modal */}
        <Modal
          open={Boolean(detailNotification)}
          onClose={() => setDetailNotification(null)}
          title={detailNotification?.campaign?.name ?? detailNotification?.title ?? ''}
          subtitle={
            detailNotification?.campaign
              ? `Audience: ${detailNotification.campaign.audience} · ${detailNotification.campaign.scheduledDate}`
              : undefined
          }
          maxWidthClass="max-w-md"
        >
          {detailNotification && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#EFF6F1] border border-[#E3EBE5] p-4 text-sm text-[#1C302B] leading-relaxed">
                {detailNotification.message}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDetailNotification(null)}
                  className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDetailNotification(null);
                    resetBookingWizard();
                    setActiveRoute('portal_book');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  Book appointment
                </button>
              </div>
            </div>
          )}
        </Modal>
      </div>
    );
  }

  // 6. PATIENT HEALTH PROFILE & MEDICAL INFORMATION
  if (activeRoute === 'portal_health') {
    return (
      <div className="space-y-5 max-w-5xl">
        <PageHeader
          title="Health Profile & Medical Records"
          subtitle="Manage your personal demographics, blood group, allergies, medications, physical measurements, and medical history"
          actions={
            <button
              type="button"
              onClick={() => setActiveRoute('portal_dashboard')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer"
            >
              Back to Dashboard
            </button>
          }
        />
        <HealthProfileWorkspace patientId={patient.id} mode="patient" />
      </div>
    );
  }

  // 7. PATIENT PROFILE & ACCOUNT PREFERENCES
  return (
    <div className="space-y-5 max-w-4xl">
      <PageHeader
        title="My Profile & Notification Preferences"
        subtitle="Manage your contact details, insurance coverage, and in-app alert settings"
        actions={
          <button
            type="button"
            onClick={() => setActiveRoute('portal_health')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
          >
            <HeartPulse className="w-3.5 h-3.5" />
            Open Health Profile
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card padding="md" className="space-y-3.5 self-start">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1C302B]">
              <UserCircle className="w-5 h-5 text-[#0B6657]" />
              <span>Patient Chart</span>
            </div>
            <StatusBadge label={patient.status} tone="success" />
          </div>
          <div className="text-xs space-y-2.5 pt-3 border-t border-[#E3EBE5]">
            <div>
              <p className="text-[#82918A]">Full name</p>
              <p className="font-semibold text-[#1C302B]">{patient.name}</p>
            </div>
            <div>
              <p className="text-[#82918A]">Email</p>
              <p className="font-medium text-[#1C302B]">{patient.email}</p>
            </div>
            <div>
              <p className="text-[#82918A]">Date of birth</p>
              <p className="font-medium text-[#1C302B] tabular-nums">
                {patient.dateOfBirth}
              </p>
            </div>
            <div>
              <p className="text-[#82918A]">Primary doctor</p>
              <p className="font-medium text-[#1C302B]">
                {patient.assignedDoctor?.name ?? 'Clinic care team'}
              </p>
            </div>
          </div>
        </Card>

        <Card padding="lg" className="lg:col-span-2">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await updatePortalProfile({
                phone: phoneDraft,
                insuranceProvider: insuranceDraft,
                memberId: memberIdDraft,
                notificationPreference: {
                  appointmentUpdates: prefAppt,
                  labReportAlerts: prefLab,
                  campaignAnnouncements: prefCampaign,
                },
              });
            }}
            className="space-y-5"
          >
            <h2 className="text-sm font-semibold text-[#1C302B]">
              Contact & Coverage Details
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Phone number
                </label>
                <input
                  type="tel"
                  required
                  value={phoneDraft}
                  onChange={(e) => setPhoneDraft(e.target.value)}
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Insurance provider
                </label>
                <input
                  type="text"
                  required
                  value={insuranceDraft}
                  onChange={(e) => setInsuranceDraft(e.target.value)}
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Member ID
                </label>
                <input
                  type="text"
                  required
                  value={memberIdDraft}
                  onChange={(e) => setMemberIdDraft(e.target.value)}
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-[#E3EBE5] space-y-3">
              <h3 className="text-xs font-semibold text-[#82918A]">
                In-App Notification Preferences
              </h3>

              <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-[#1C302B]">
                    Appointment updates
                  </p>
                  <p className="text-[11px] text-[#82918A]">
                    Receive alerts when bookings are confirmed, rescheduled, or cancelled
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefAppt}
                  onChange={(e) => setPrefAppt(e.target.checked)}
                  className="w-4 h-4 accent-[#073C35]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-[#1C302B]">
                    Laboratory report releases
                  </p>
                  <p className="text-[11px] text-[#82918A]">
                    Notify me as soon as a doctor approves and releases my lab report
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefLab}
                  onChange={(e) => setPrefLab(e.target.checked)}
                  className="w-4 h-4 accent-[#073C35]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-[#1C302B]">
                    Clinic health campaigns
                  </p>
                  <p className="text-[11px] text-[#82918A]">
                    Seasonal check-ups, vaccination reminders, and clinic announcements
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefCampaign}
                  onChange={(e) => setPrefCampaign(e.target.checked)}
                  className="w-4 h-4 accent-[#073C35]"
                />
              </label>
            </div>

            <div className="flex justify-end pt-3 border-t border-[#E3EBE5]">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save profile & preferences
              </button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  BellRing,
  CalendarPlus,
  Clock,
  MessageSquare,
  Search,
  UserCheck,
  UserX,
  ArrowRight,
  CheckCircle2,
  Stethoscope,
  Users,
  CalendarCheck2,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { Appointment, FlowStatus } from '../../types/clinic';
import { Avatar } from '../../components/ui/Avatar';
import { Modal } from '../../components/ui/Modal';
import { StatCard } from '../../components/ui/StatCard';
import { StatusBadge, flowStatusTone } from '../../components/ui/StatusBadge';

const FLOW_COLUMNS: {
  key: FlowStatus;
  title: string;
  subtitle: string;
  emptyText: string;
  countClass: string;
}[] = [
  {
    key: 'EXPECTED',
    title: 'Expected',
    subtitle: 'Scheduled arrivals',
    emptyText: 'All scheduled patients have arrived.',
    countClass: 'bg-[#EFF6F1] text-[#073C35] border-[#E3EBE5]',
  },
  {
    key: 'WAITING',
    title: 'Waiting Room',
    subtitle: 'Checked in at desk',
    emptyText: 'No patients currently waiting.',
    countClass: 'bg-[#FFF2D7] text-[#8C5A00] border-[#F6DFB0]',
  },
  {
    key: 'IN_CONSULTATION',
    title: 'In Consultation',
    subtitle: 'With provider now',
    emptyText: 'No consultations active right now.',
    countClass: 'bg-[#E4EFFB] text-[#1B4F8A] border-[#C9DDF4]',
  },
  {
    key: 'SEEN',
    title: 'Seen',
    subtitle: 'Completed today',
    emptyText: 'Completed visits will appear here.',
    countClass: 'bg-[#DDF3E6] text-[#0B6657] border-[#C5E8D4]',
  },
];

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardPage() {
  const {
    authUser,
    appointments,
    doctors,
    analytics,
    totalUnreadMessages,
    getPatientById,
    getDoctorById,
    openAppointmentModal,
    remindAllExpectedToday,
    remindSingleAppointment,
    transitionVisitFlow,
    updateAppointmentStatus,
    setActiveRoute,
    openConversationForPatient,
    setProfilePatientId,
  } = useClinic();

  const [doctorFilter, setDoctorFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [completeModalApt, setCompleteModalApt] = useState<Appointment | null>(null);
  const [diagnosisDraft, setDiagnosisDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [followUpDraft, setFollowUpDraft] = useState('');

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const todayFormatted = format(new Date(), 'EEEE, d MMMM yyyy');

  const todayAppointments = useMemo(
    () =>
      appointments
        .filter(
          (a) =>
            a.date === todayStr &&
            a.status !== 'CANCELLED' &&
            a.status !== 'NO_SHOW'
        )
        .sort((a, b) => a.time.localeCompare(b.time)),
    [appointments, todayStr]
  );

  const totalToday = analytics?.totalAppointmentsToday ?? todayAppointments.length;
  const seenToday =
    analytics?.completedAppointmentsToday ??
    todayAppointments.filter((a) => a.visit?.flowStatus === 'SEEN').length;
  const completionPct =
    totalToday > 0 ? Math.round((seenToday / totalToday) * 100) : 0;
  const waitingCount = analytics?.waitingCount ?? 0;
  const inConsultationCount = analytics?.inConsultationCount ?? 0;
  const noShowRate = (analytics?.noShowRate ?? 0).toFixed(1);
  const noShowCount = analytics?.noShowCountToday ?? 0;
  const avgWaitMinutes = analytics?.averageWaitMinutes ?? 0;

  const expectedCount = todayAppointments.filter(
    (a) => (a.visit?.flowStatus ?? 'EXPECTED') === 'EXPECTED'
  ).length;

  const filteredToday = useMemo(() => {
    return todayAppointments.filter((apt) => {
      if (doctorFilter !== 'all' && apt.doctorId !== doctorFilter) return false;
      if (searchQuery.trim()) {
        const patient = getPatientById(apt.patientId);
        const doctor = getDoctorById(apt.doctorId);
        const q = searchQuery.toLowerCase();
        const match =
          patient?.name.toLowerCase().includes(q) ||
          doctor?.name.toLowerCase().includes(q) ||
          apt.category.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [todayAppointments, doctorFilter, searchQuery, getPatientById, getDoctorById]);

  const canCheckIn =
    authUser?.role === 'ADMIN' || authUser?.role === 'RECEPTIONIST';
  const canConsult = authUser?.role === 'ADMIN' || authUser?.role === 'DOCTOR';

  const openCompleteConsultation = (apt: Appointment) => {
    setDiagnosisDraft(apt.consultation?.diagnosis ?? '');
    setNotesDraft(apt.consultation?.clinicalNotes ?? '');
    setFollowUpDraft(apt.consultation?.followUpPlan ?? '');
    setCompleteModalApt(apt);
  };

  const renderFlowAction = (apt: Appointment, flowStatus: FlowStatus) => {
    switch (flowStatus) {
      case 'EXPECTED':
        return (
          <div className="flex items-center gap-1.5 pt-2.5 mt-2.5 border-t border-[#E3EBE5]">
            {canCheckIn ? (
              <>
                <button
                  type="button"
                  onClick={() => transitionVisitFlow(apt.id, 'WAITING')}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#073C35] hover:bg-[#0B6657] text-white text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserCheck className="w-3 h-3" />
                  Check in
                </button>
                <button
                  type="button"
                  onClick={() => remindSingleAppointment(apt.id)}
                  title="Send in-app visit reminder"
                  className="px-2 py-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#DDF3E6] text-[#0B6657] text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  Remind
                </button>
                <button
                  type="button"
                  onClick={() => updateAppointmentStatus(apt.id, 'NO_SHOW')}
                  title="Mark as no-show"
                  aria-label="Mark as no-show"
                  className="p-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#FCE6E5] hover:text-[#9F2D28] text-[#82918A] transition-colors cursor-pointer"
                >
                  <UserX className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <span className="text-[11px] text-[#82918A]">
                Awaiting desk check-in
              </span>
            )}
          </div>
        );

      case 'WAITING':
        return (
          <div className="flex items-center gap-1.5 pt-2.5 mt-2.5 border-t border-[#E3EBE5]">
            {canConsult ? (
              <button
                type="button"
                onClick={() => transitionVisitFlow(apt.id, 'IN_CONSULTATION')}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B6657] hover:bg-[#073C35] text-white text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <Stethoscope className="w-3 h-3" />
                Call patient
              </button>
            ) : (
              <span className="flex-1 text-[11px] text-[#0B6657] font-medium">
                Ready for provider
              </span>
            )}
            <button
              type="button"
              onClick={() => openConversationForPatient(apt.patientId)}
              title="Open care thread"
              aria-label="Open care thread"
              className="p-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#DDF3E6] text-[#0B6657] transition-colors cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </button>
          </div>
        );

      case 'IN_CONSULTATION':
        return (
          <div className="flex items-center gap-1.5 pt-2.5 mt-2.5 border-t border-[#E3EBE5]">
            {canConsult ? (
              <button
                type="button"
                onClick={() => openCompleteConsultation(apt)}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#20B875] hover:bg-[#199e63] text-[#073C35] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3 h-3" />
                Mark as seen
              </button>
            ) : (
              <span className="flex-1 text-[11px] text-[#1B4F8A] font-medium">
                Consultation active
              </span>
            )}
            <button
              type="button"
              onClick={() => openAppointmentModal({ mode: 'edit', appointment: apt })}
              className="px-2.5 py-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] text-[#1C302B] text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              Edit
            </button>
          </div>
        );

      case 'SEEN':
        return (
          <div className="flex items-center justify-between gap-2 pt-2.5 mt-2.5 border-t border-[#E3EBE5]">
            <button
              type="button"
              onClick={() => setProfilePatientId(apt.patientId)}
              className="text-[11px] font-medium text-[#0B6657] hover:underline cursor-pointer"
            >
              View summary
            </button>
            <button
              type="button"
              onClick={() =>
                openAppointmentModal({
                  mode: 'create',
                  defaultPatientId: apt.patientId,
                  defaultDoctorId: apt.doctorId,
                })
              }
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#82918A] hover:text-[#1C302B] cursor-pointer whitespace-nowrap"
            >
              Follow-up
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        );
    }
  };

  const firstName = (authUser?.name ?? 'Clinician').split(' ')[0];

  return (
    <div className="space-y-5">
      {/* Welcome Header */}
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#1C302B] tracking-tight">
            {getTimeGreeting()}, {firstName}
          </h1>
          <p className="text-xs text-[#82918A] mt-0.5">
            {todayFormatted} · Northfield Family Clinic
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canCheckIn && (
            <button
              type="button"
              onClick={remindAllExpectedToday}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-[#073C35] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5 text-[#0B6657]" />
              <span>Remind expected ({expectedCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveRoute('schedule')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-[#1C302B] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            <CalendarCheck2 className="w-3.5 h-3.5 text-[#0B6657]" />
            <span>View schedule</span>
          </button>
          <button
            type="button"
            onClick={() => openAppointmentModal({ mode: 'create' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            <span>New appointment</span>
          </button>
        </div>
      </section>

      {/* 4 Compact Metric Cards in One Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <StatCard
          label="Appointments today"
          value={totalToday}
          icon={Clock}
          tone="success"
          trend={{
            label: `${completionPct}% seen`,
            direction: completionPct >= 50 ? 'up' : 'neutral',
          }}
          supporting={`${seenToday} seen · ${inConsultationCount} in consultation`}
          onClick={() => setActiveRoute('appointments')}
        />

        <StatCard
          label="Waiting room"
          value={waitingCount}
          icon={Users}
          tone={waitingCount > 0 ? 'warning' : 'success'}
          trend={{
            label: `${avgWaitMinutes}m avg`,
            direction: 'neutral',
          }}
          supporting={
            waitingCount === 1
              ? '1 patient checked in and ready'
              : `${waitingCount} patients checked in and ready`
          }
        />

        <StatCard
          label="Unread messages"
          value={totalUnreadMessages}
          icon={MessageSquare}
          tone="info"
          trend={{
            label: totalUnreadMessages > 0 ? 'Open inbox' : 'Caught up',
            direction: 'neutral',
          }}
          supporting="Internal staff & patient coordination"
          onClick={() => setActiveRoute('inbox')}
        />

        <StatCard
          label="No-show rate"
          value={`${noShowRate}%`}
          icon={UserX}
          tone={noShowCount > 0 ? 'danger' : 'default'}
          trend={{
            label: `${noShowCount} missed`,
            direction: noShowCount > 0 ? 'down' : 'neutral',
          }}
          supporting={`${analytics?.totalRegisteredPatients ?? 0} active registered patients`}
          onClick={() => setActiveRoute('reports')}
        />
      </section>

      {/* Today's Patient Flow */}
      <section className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#1C302B]">
              Today’s patient flow
            </h2>
            <p className="text-xs text-[#82918A]">
              Real-time clinic throughput from scheduled arrival to visit completion
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#82918A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter patient or visit..."
                className="pl-8 pr-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white text-xs text-[#1C302B] placeholder:text-[#82918A] focus:outline-none focus:border-[#0B6657] w-48"
              />
            </div>

            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              aria-label="Filter patient flow by doctor"
              className="px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white text-xs text-[#1C302B] focus:outline-none focus:border-[#0B6657]"
            >
              <option value="all">All doctors</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 4 Flow Columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 items-start">
          {FLOW_COLUMNS.map((col) => {
            const colItems = filteredToday.filter(
              (a) => (a.visit?.flowStatus ?? 'EXPECTED') === col.key
            );

            return (
              <div
                key={col.key}
                className="bg-white rounded-2xl border border-[#E3EBE5] shadow-[0_1px_2px_rgba(7,60,53,0.04)] overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-[#E3EBE5] bg-[#EFF6F1]/55 flex items-center justify-between">
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-[#1C302B] truncate">
                      {col.title}
                    </h3>
                    <p className="text-[11px] text-[#82918A] truncate">
                      {col.subtitle}
                    </p>
                  </div>
                  <span
                    className={`w-6 h-6 rounded-lg border text-xs font-semibold flex items-center justify-center tabular-nums shrink-0 ${col.countClass}`}
                  >
                    {colItems.length}
                  </span>
                </div>

                <div className="p-3 space-y-2.5">
                  {colItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#E3EBE5] py-7 px-3 text-center">
                      <p className="text-[11px] text-[#82918A]">{col.emptyText}</p>
                    </div>
                  ) : (
                    colItems.map((apt) => {
                      const patient = getPatientById(apt.patientId);
                      const doctor = getDoctorById(apt.doctorId);
                      if (!patient) return null;

                      const checkedTime = apt.visit?.checkedInAt
                        ? format(new Date(apt.visit.checkedInAt), 'HH:mm')
                        : null;

                      const statusBadgeLabel =
                        col.key === 'EXPECTED'
                          ? apt.remindedAt
                            ? `Reminded ${apt.remindedAt}`
                            : apt.status
                          : col.key === 'WAITING'
                          ? checkedTime
                            ? `In at ${checkedTime}`
                            : 'Checked in'
                          : col.key === 'IN_CONSULTATION'
                          ? doctor?.room ?? 'In room'
                          : apt.visit?.waitingMinutes != null
                          ? `Wait ${apt.visit.waitingMinutes}m`
                          : 'Completed';

                      return (
                        <article
                          key={apt.id}
                          className="rounded-xl border border-[#E3EBE5] bg-[#EFF6F1]/30 hover:bg-[#EFF6F1]/65 p-3 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setProfilePatientId(patient.id)}
                              className="flex items-center gap-2 text-left min-w-0 group cursor-pointer"
                            >
                              <Avatar
                                name={patient.name}
                                bgColor={patient.avatarColor}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#1C302B] group-hover:text-[#0B6657] truncate transition-colors">
                                  {patient.name}
                                </p>
                                <p className="text-[11px] text-[#82918A] truncate">
                                  {apt.category}
                                </p>
                              </div>
                            </button>

                            <span className="font-mono text-[11px] font-semibold text-[#073C35] bg-[#DDF3E6] px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                              {apt.time}
                            </span>
                          </div>

                          <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-[#82918A] truncate">
                              {doctor?.name ?? 'Provider'}
                            </span>
                            <StatusBadge
                              label={statusBadgeLabel}
                              tone={flowStatusTone(col.key)}
                            />
                          </div>

                          {renderFlowAction(apt, col.key)}
                        </article>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Consultation Completion Modal */}
      <Modal
        open={Boolean(completeModalApt)}
        onClose={() => setCompleteModalApt(null)}
        title="Complete consultation"
        subtitle={
          completeModalApt
            ? `${getPatientById(completeModalApt.patientId)?.name ?? 'Patient'} · Record visit summary`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Diagnosis / assessment
            </label>
            <input
              type="text"
              value={diagnosisDraft}
              onChange={(e) => setDiagnosisDraft(e.target.value)}
              placeholder="e.g. Routine wellness evaluation, BP stable"
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] focus:outline-none focus:border-[#0B6657]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Clinical notes
            </label>
            <textarea
              rows={3}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Examination findings, prescriptions, or instructions..."
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] focus:outline-none focus:border-[#0B6657]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Follow-up plan
            </label>
            <input
              type="text"
              value={followUpDraft}
              onChange={(e) => setFollowUpDraft(e.target.value)}
              placeholder="e.g. Return in 3 months for lipid re-check"
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] focus:outline-none focus:border-[#0B6657]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E3EBE5]">
            <button
              type="button"
              onClick={() => setCompleteModalApt(null)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium text-[#1C302B] hover:bg-[#EFF6F1] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!completeModalApt) return;
                await transitionVisitFlow(completeModalApt.id, 'SEEN', {
                  diagnosis: diagnosisDraft,
                  clinicalNotes: notesDraft,
                  followUpPlan: followUpDraft,
                });
                setCompleteModalApt(null);
              }}
              className="px-4 py-2 rounded-xl bg-[#20B875] hover:bg-[#199e63] text-[#073C35] text-xs font-semibold cursor-pointer"
            >
              Mark as seen
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  Search,
  Plus,
  BellRing,
  CheckCircle2,
  UserCheck,
  Stethoscope,
  Edit3,
  MessageSquare,
  CalendarDays,
  Clock,
  ClipboardCheck,
  UserX,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { Avatar } from '../../components/ui/Avatar';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  StatusBadge,
  appointmentStatusTone,
  flowStatusTone,
} from '../../components/ui/StatusBadge';

type AppointmentTab = 'today' | 'upcoming' | 'completed' | 'closed';

export function AppointmentsPage() {
  const {
    appointments,
    doctors,
    authUser,
    getPatientById,
    getDoctorById,
    openAppointmentModal,
    transitionVisitFlow,
    remindAllExpectedToday,
    remindSingleAppointment,
    openConversationForPatient,
    setProfilePatientId,
  } = useClinic();

  const [tab, setTab] = useState<AppointmentTab>('today');
  const [search, setSearch] = useState('');
  const [doctorId, setDoctorId] = useState('all');

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const canCheckIn =
    authUser?.role === 'ADMIN' || authUser?.role === 'RECEPTIONIST';
  const canConsult = authUser?.role === 'ADMIN' || authUser?.role === 'DOCTOR';

  const summary = useMemo(() => {
    const todayActive = appointments.filter(
      (a) => a.date === todayStr && a.status !== 'CANCELLED' && a.status !== 'NO_SHOW'
    );
    const waitingOrActive = todayActive.filter(
      (a) =>
        a.visit?.flowStatus === 'WAITING' ||
        a.visit?.flowStatus === 'IN_CONSULTATION'
    ).length;
    const upcoming = appointments.filter(
      (a) => a.date > todayStr && a.status !== 'CANCELLED' && a.status !== 'NO_SHOW'
    ).length;
    const completedTotal = appointments.filter((a) => a.status === 'COMPLETED').length;
    const closedTotal = appointments.filter(
      (a) => a.status === 'CANCELLED' || a.status === 'NO_SHOW'
    ).length;
    return {
      todayCount: todayActive.length,
      waitingOrActive,
      upcoming,
      completedTotal,
      closedTotal,
    };
  }, [appointments, todayStr]);

  const filtered = useMemo(() => {
    return appointments
      .filter((apt) => {
        if (doctorId !== 'all' && apt.doctorId !== doctorId) return false;
        if (tab === 'today' && apt.date !== todayStr) return false;
        if (
          tab === 'upcoming' &&
          (apt.date <= todayStr ||
            apt.status === 'CANCELLED' ||
            apt.status === 'NO_SHOW')
        )
          return false;
        if (tab === 'completed' && apt.status !== 'COMPLETED') return false;
        if (
          tab === 'closed' &&
          apt.status !== 'CANCELLED' &&
          apt.status !== 'NO_SHOW'
        )
          return false;

        if (search.trim()) {
          const patient = getPatientById(apt.patientId);
          const doctor = getDoctorById(apt.doctorId);
          const q = search.toLowerCase();
          if (
            !patient?.name.toLowerCase().includes(q) &&
            !doctor?.name.toLowerCase().includes(q) &&
            !apt.category.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }, [appointments, tab, doctorId, search, todayStr, getPatientById, getDoctorById]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Appointments"
        subtitle="Centralized visit queue, desk check-ins, reminders, and workflow statuses"
        actions={
          <>
            {canCheckIn && (
              <button
                type="button"
                onClick={remindAllExpectedToday}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-[#073C35] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5 text-[#0B6657]" />
                Remind expected
              </button>
            )}
            <button
              type="button"
              onClick={() => openAppointmentModal({ mode: 'create' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New appointment
            </button>
          </>
        }
      />

      {/* 4 Compact Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <StatCard
          label="Today's visits"
          value={summary.todayCount}
          icon={CalendarDays}
          tone="success"
          supporting={`${summary.waitingOrActive} currently in clinic`}
          onClick={() => setTab('today')}
        />
        <StatCard
          label="Upcoming scheduled"
          value={summary.upcoming}
          icon={Clock}
          tone="info"
          supporting="Future confirmed & pending visits"
          onClick={() => setTab('upcoming')}
        />
        <StatCard
          label="Completed visits"
          value={summary.completedTotal}
          icon={ClipboardCheck}
          tone="success"
          supporting="Consultations finished & logged"
          onClick={() => setTab('completed')}
        />
        <StatCard
          label="Cancelled & no-show"
          value={summary.closedTotal}
          icon={UserX}
          tone={summary.closedTotal > 0 ? 'danger' : 'default'}
          supporting="Closed or missed bookings"
          onClick={() => setTab('closed')}
        />
      </div>

      {/* Filters & Tabs */}
      <Card padding="sm" className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EFF6F1] rounded-xl self-start">
          {([
            { id: 'today', label: 'Today' },
            { id: 'upcoming', label: 'Upcoming' },
            { id: 'completed', label: 'Completed' },
            { id: 'closed', label: 'Cancelled & No-show' },
          ] as { id: AppointmentTab; label: string }[]).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-white text-[#1C302B] shadow-2xs'
                  : 'text-[#82918A] hover:text-[#1C302B]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#82918A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient, doctor, type..."
              className="pl-8 pr-3 py-2 rounded-xl border border-[#E3EBE5] text-xs text-[#1C302B] placeholder:text-[#82918A] focus:outline-none focus:border-[#0B6657] w-56"
            />
          </div>
          <select
            value={doctorId}
            onChange={(e) => setDoctorId(e.target.value)}
            aria-label="Filter appointments by doctor"
            className="px-3 py-2 rounded-xl border border-[#E3EBE5] bg-white text-xs text-[#1C302B] focus:outline-none focus:border-[#0B6657]"
          >
            <option value="all">All doctors</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {/* Appointments Table */}
      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="No appointments in this view"
            description="Adjust your search filter or schedule a new patient visit."
            action={
              <button
                type="button"
                onClick={() => openAppointmentModal({ mode: 'create' })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Schedule appointment
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E3EBE5] bg-[#EFF6F1]/70 text-[11px] font-semibold text-[#82918A]">
                  <th className="py-3 px-4">Date & time</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Assigned doctor</th>
                  <th className="py-3 px-4">Visit type</th>
                  <th className="py-3 px-4">Status & flow</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3EBE5] text-xs">
                {filtered.map((apt) => {
                  const patient = getPatientById(apt.patientId);
                  const doctor = getDoctorById(apt.doctorId);
                  if (!patient) return null;
                  const flowStatus = apt.visit?.flowStatus ?? 'EXPECTED';

                  return (
                    <tr
                      key={apt.id}
                      className="hover:bg-[#EFF6F1]/45 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                        <span className="font-semibold text-[#1C302B]">
                          {apt.date === todayStr ? 'Today' : apt.date}
                        </span>
                        <span className="text-[#82918A]"> · {apt.time}</span>
                      </td>

                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setProfilePatientId(patient.id)}
                          className="flex items-center gap-2.5 text-left group cursor-pointer"
                        >
                          <Avatar
                            name={patient.name}
                            bgColor={patient.avatarColor}
                            size="xs"
                          />
                          <div>
                            <p className="font-semibold text-[#1C302B] group-hover:text-[#0B6657] transition-colors">
                              {patient.name}
                            </p>
                            <p className="text-[11px] text-[#82918A] tabular-nums">
                              {patient.phone}
                            </p>
                          </div>
                        </button>
                      </td>

                      <td className="py-3 px-4 text-[#1C302B] whitespace-nowrap">
                        {doctor?.name ?? 'Unassigned'}
                      </td>

                      <td className="py-3 px-4 text-[#82918A] whitespace-nowrap">
                        {apt.category} · <span className="tabular-nums">{apt.durationMinutes}m</span>
                        {apt.bookingSource === 'AI_ASSISTED' && (
                          <span className="ml-1.5 text-[10px] font-medium text-[#0B6657]">
                            · AI Assisted
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <StatusBadge
                            label={apt.status.replace('_', ' ')}
                            tone={appointmentStatusTone(apt.status)}
                          />
                          {apt.status !== 'CANCELLED' && apt.status !== 'NO_SHOW' && (
                            <StatusBadge
                              label={flowStatus.replace(/_/g, ' ')}
                              tone={flowStatusTone(flowStatus)}
                            />
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {apt.status !== 'CANCELLED' &&
                            apt.status !== 'NO_SHOW' &&
                            flowStatus === 'EXPECTED' &&
                            canCheckIn && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    transitionVisitFlow(apt.id, 'WAITING')
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#073C35] text-white font-medium hover:bg-[#0B6657] cursor-pointer"
                                >
                                  <UserCheck className="w-3 h-3" />
                                  Check in
                                </button>
                                <button
                                  type="button"
                                  onClick={() => remindSingleAppointment(apt.id)}
                                  className="px-2 py-1 rounded-lg border border-[#E3EBE5] text-[#0B6657] hover:bg-[#DDF3E6] cursor-pointer"
                                >
                                  Remind
                                </button>
                              </>
                            )}
                          {flowStatus === 'WAITING' && canConsult && (
                            <button
                              type="button"
                              onClick={() =>
                                transitionVisitFlow(apt.id, 'IN_CONSULTATION')
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0B6657] text-white font-medium hover:bg-[#073C35] cursor-pointer"
                            >
                              <Stethoscope className="w-3 h-3" />
                              Call
                            </button>
                          )}
                          {flowStatus === 'IN_CONSULTATION' && canConsult && (
                            <button
                              type="button"
                              onClick={() => transitionVisitFlow(apt.id, 'SEEN')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#20B875] text-[#073C35] font-semibold hover:bg-[#199e63] cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Seen
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openConversationForPatient(patient.id)}
                            aria-label="Open internal thread"
                            className="p-1.5 rounded-lg border border-[#E3EBE5] text-[#0B6657] hover:bg-[#DDF3E6] cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openAppointmentModal({
                                mode: 'edit',
                                appointment: apt,
                              })
                            }
                            aria-label="Edit appointment"
                            className="p-1.5 rounded-lg border border-[#E3EBE5] text-[#1C302B] hover:bg-[#EFF6F1] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

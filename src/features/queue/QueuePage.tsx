import React, { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  ArrowDown,
  ArrowUp,
  BellRing,
  CheckCircle2,
  Clock,
  ListOrdered,
  Play,
  RotateCcw,
  SkipForward,
  Stethoscope,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { QueuePriority } from '../../types/clinic';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import {
  StatusBadge,
  queuePriorityTone,
  queueStatusTone,
} from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';

export function QueuePage() {
  const {
    authUser,
    doctors,
    patients,
    appointments,
    queueBoard,
    refreshQueueBoard,
    checkInToQueue,
    callNextInQueue,
    transitionQueueEntry,
    reorderQueueEntry,
    setActiveRoute,
  } = useClinic();

  const role = authUser?.role ?? 'ADMIN';
  const isDoctor = role === 'DOCTOR';
  const isReceptionOrAdmin = role === 'RECEPTIONIST' || role === 'ADMIN';
  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [doctorFilter, setDoctorFilter] = useState(
    isDoctor && authUser?.doctorId ? authUser.doctorId : 'all'
  );
  const [statusFilter, setStatusFilter] = useState('all');

  // Check-in Modal
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [checkInMode, setCheckInMode] = useState<'appointment' | 'walkin'>('appointment');
  const [selectedAppointmentId, setSelectedAppointmentId] = useState('');
  const [walkInPatientId, setWalkInPatientId] = useState('');
  const [walkInDoctorId, setWalkInDoctorId] = useState('');
  const [priority, setPriority] = useState<QueuePriority>('NORMAL');
  const [reason, setReason] = useState('');

  useEffect(() => {
    refreshQueueBoard({
      date: selectedDate,
      doctorId: doctorFilter !== 'all' ? doctorFilter : undefined,
    }).catch(() => undefined);
  }, [selectedDate, doctorFilter, refreshQueueBoard]);

  const queuedAppointmentIds = useMemo(
    () =>
      new Set(
        (queueBoard?.entries ?? [])
          .filter((e) => e.appointmentId && e.status !== 'CANCELLED')
          .map((e) => e.appointmentId!)
      ),
    [queueBoard]
  );

  const eligibleAppointmentsToday = useMemo(
    () =>
      appointments.filter(
        (a) =>
          a.date === selectedDate &&
          a.status !== 'CANCELLED' &&
          a.status !== 'COMPLETED' &&
          a.status !== 'NO_SHOW' &&
          !queuedAppointmentIds.has(a.id)
      ),
    [appointments, selectedDate, queuedAppointmentIds]
  );

  const visibleEntries = useMemo(() => {
    const entries = queueBoard?.entries ?? [];
    return entries.filter((e) => {
      if (doctorFilter !== 'all' && e.doctorId !== doctorFilter) return false;
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      return true;
    });
  }, [queueBoard, doctorFilter, statusFilter]);

  const openCheckInModal = () => {
    const defaultApt = eligibleAppointmentsToday[0]?.id ?? '';
    setSelectedAppointmentId(defaultApt);
    setCheckInMode(defaultApt ? 'appointment' : 'walkin');
    setWalkInPatientId(patients[0]?.id ?? '');
    setWalkInDoctorId(doctors.find((d) => d.availableToday)?.id ?? doctors[0]?.id ?? '');
    setPriority('NORMAL');
    setReason('');
    setCheckInOpen(true);
  };

  const summary = queueBoard?.summary ?? {
    waiting: 0,
    called: 0,
    inConsultation: 0,
    completed: 0,
    skipped: 0,
    cancelled: 0,
    averageWaitMinutes: 0,
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Clinic Queue Management"
        subtitle="Live check-ins, walk-in triage, priority ordering, and doctor call-next workflow"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                callNextInQueue(doctorFilter !== 'all' ? doctorFilter : authUser?.doctorId)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#20B875] hover:bg-[#1aa768] text-[#073C35] text-xs font-semibold cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5" />
              Call Next Patient
            </button>
            {isReceptionOrAdmin && (
              <button
                type="button"
                onClick={openCheckInModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Check In / Walk-In
              </button>
            )}
          </div>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <StatCard label="Waiting" value={summary.waiting} icon={Users} tone="warning" />
        <StatCard label="Called" value={summary.called} icon={BellRing} tone="info" />
        <StatCard
          label="In Consultation"
          value={summary.inConsultation}
          icon={Stethoscope}
          tone="info"
        />
        <StatCard
          label="Completed"
          value={summary.completed}
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label="Avg Wait"
          value={`${summary.averageWaitMinutes}m`}
          supporting={`${summary.skipped} skipped`}
          icon={Clock}
          tone="default"
        />
      </div>

      {/* Filters */}
      <Card padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-xl border border-[#E3EBE5] px-3 py-1.5 text-xs bg-white"
            />
            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              className="rounded-xl border border-[#E3EBE5] px-3 py-1.5 text-xs bg-white"
            >
              <option value="all">All doctors</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.room})
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {['all', 'WAITING', 'CALLED', 'IN_CONSULTATION', 'SKIPPED', 'COMPLETED'].map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[#073C35] text-white'
                      : 'bg-[#EFF6F1] text-[#52655E]'
                  }`}
                >
                  {st === 'all' ? 'All' : st.replace(/_/g, ' ')}
                </button>
              )
            )}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Queue Board */}
        <Card className="lg:col-span-2">
          <CardHeader
            title={`Queue Board · ${selectedDate}`}
            subtitle="Auto-refreshes every 10 seconds while active"
          />
          {visibleEntries.length === 0 ? (
            <EmptyState
              icon={ListOrdered}
              title="No patients in queue"
              description={
                isReceptionOrAdmin
                  ? 'Check in a scheduled appointment or register a walk-in patient to start the queue.'
                  : 'Waiting and active queue entries for the selected date will appear here.'
              }
              action={
                isReceptionOrAdmin ? (
                  <button
                    type="button"
                    onClick={openCheckInModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Check In Patient
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="divide-y divide-[#E3EBE5]">
              {visibleEntries.map((entry) => {
                const waitMins =
                  entry.waitingMinutes ??
                  Math.max(
                    0,
                    Math.round((Date.now() - new Date(entry.checkedInAt).getTime()) / 60000)
                  );
                const canCall = entry.status === 'WAITING' || entry.status === 'SKIPPED';
                const canStartConsult =
                  (isDoctor || role === 'ADMIN') &&
                  (entry.status === 'WAITING' || entry.status === 'CALLED');
                const canComplete =
                  (isDoctor || role === 'ADMIN') && entry.status === 'IN_CONSULTATION';
                const canSkip = entry.status === 'WAITING' || entry.status === 'CALLED';
                const canRecall = entry.status === 'SKIPPED';
                const canCancel =
                  isReceptionOrAdmin &&
                  entry.status !== 'COMPLETED' &&
                  entry.status !== 'CANCELLED' &&
                  entry.status !== 'IN_CONSULTATION';

                return (
                  <div
                    key={entry.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-[#EFF6F1]/40"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-14 h-11 rounded-xl bg-[#073C35] text-white flex flex-col items-center justify-center shrink-0">
                        <span className="font-mono text-xs font-bold leading-tight">
                          {entry.queueNumber}
                        </span>
                        <span className="text-[9px] text-[#9DBCB3] uppercase">
                          {entry.isWalkIn ? 'Walk-in' : 'Appt'}
                        </span>
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#1C302B] truncate">
                            {entry.patient?.name ?? 'Patient'}
                          </span>
                          <StatusBadge
                            label={entry.status.replace(/_/g, ' ')}
                            tone={queueStatusTone(entry.status)}
                          />
                          <StatusBadge
                            label={entry.priority}
                            tone={queuePriorityTone(entry.priority)}
                          />
                        </div>
                        <p className="text-[#52655E] truncate">
                          {entry.doctor
                            ? `${entry.doctor.name} (${entry.doctor.room})`
                            : 'Unassigned doctor'}
                          {entry.appointment ? ` · Slot ${entry.appointment.time}` : ''} ·{' '}
                          <span className="tabular-nums">Wait: {waitMins}m</span>
                        </p>
                        {entry.reason && (
                          <p className="text-[11px] text-[#82918A] truncate">
                            Reason: {entry.reason}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {isReceptionOrAdmin && entry.status === 'WAITING' && (
                        <>
                          <select
                            aria-label="Queue priority"
                            value={entry.priority}
                            onChange={(e) =>
                              reorderQueueEntry({
                                entryId: entry.id,
                                priority: e.target.value as QueuePriority,
                              })
                            }
                            className="rounded-lg border border-[#E3EBE5] bg-white px-2 py-1 text-[11px]"
                          >
                            <option value="NORMAL">Normal</option>
                            <option value="PRIORITY">Priority</option>
                            <option value="URGENT">Urgent</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              reorderQueueEntry({ entryId: entry.id, direction: 'UP' })
                            }
                            title="Move up"
                            className="p-1 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              reorderQueueEntry({ entryId: entry.id, direction: 'DOWN' })
                            }
                            title="Move down"
                            className="p-1 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}

                      {canCall && (
                        <button
                          type="button"
                          onClick={() => transitionQueueEntry(entry.id, 'CALLED')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E4EFFB] text-[#1B4F8A] font-medium cursor-pointer"
                        >
                          <BellRing className="w-3 h-3" />
                          Call
                        </button>
                      )}
                      {canStartConsult && (
                        <button
                          type="button"
                          onClick={() => transitionQueueEntry(entry.id, 'IN_CONSULTATION')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#073C35] text-white font-medium cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Start
                        </button>
                      )}
                      {canComplete && (
                        <>
                          {(isDoctor || role === 'ADMIN') && (
                            <button
                              type="button"
                              onClick={() => setActiveRoute('consultations')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-[#073C35] font-medium cursor-pointer"
                            >
                              <Stethoscope className="w-3 h-3" />
                              Consult
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => transitionQueueEntry(entry.id, 'COMPLETED')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#DDF3E6] text-[#0B6657] font-medium cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Complete
                          </button>
                        </>
                      )}
                      {canSkip && (
                        <button
                          type="button"
                          onClick={() => transitionQueueEntry(entry.id, 'SKIPPED')}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#E3EBE5] text-[#8C5A00] hover:bg-[#FFF2D7] cursor-pointer"
                        >
                          <SkipForward className="w-3 h-3" />
                          Skip
                        </button>
                      )}
                      {canRecall && (
                        <button
                          type="button"
                          onClick={() => transitionQueueEntry(entry.id, 'WAITING')}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#E3EBE5] text-[#0B6657] hover:bg-[#EFF6F1] cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Recall
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => transitionQueueEntry(entry.id, 'CANCELLED')}
                          title="Cancel queue ticket"
                          className="p-1.5 rounded-lg border border-[#F4C8C6] text-[#9F2D28] hover:bg-[#FCE6E5] cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Queue Activity History */}
        <Card className="self-start">
          <CardHeader
            title="Queue Activity Log"
            subtitle="Recent calls, recalls, and transitions"
          />
          {(queueBoard?.history ?? []).length === 0 ? (
            <EmptyState
              compact
              icon={Clock}
              title="No activity yet"
              description="Queue transitions for the selected day are logged here."
            />
          ) : (
            <div className="divide-y divide-[#E3EBE5] max-h-[520px] overflow-y-auto">
              {queueBoard!.history.map((h) => (
                <div key={h.id} className="px-4 py-3 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#073C35]">
                      {h.queueEntry?.queueNumber ?? 'Q'} · {h.action.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[11px] text-[#82918A] tabular-nums">
                      {format(new Date(h.createdAt), 'HH:mm')}
                    </span>
                  </div>
                  <p className="text-[#1C302B]">{h.queueEntry?.patient.name}</p>
                  <p className="text-[11px] text-[#82918A]">
                    By {h.actorName}
                    {h.notes ? ` · ${h.notes}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Check-in / Walk-in Modal */}
      <Modal
        open={checkInOpen}
        onClose={() => setCheckInOpen(false)}
        title="Check In Patient to Queue"
        subtitle="Check in a scheduled appointment or register a same-day walk-in visit"
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (checkInMode === 'appointment') {
              await checkInToQueue({
                appointmentId: selectedAppointmentId,
                priority,
                reason,
              });
            } else {
              await checkInToQueue({
                patientId: walkInPatientId,
                doctorId: walkInDoctorId || null,
                priority,
                reason,
              });
            }
            setCheckInOpen(false);
          }}
          className="space-y-4 text-xs"
        >
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#EFF6F1]">
            <button
              type="button"
              onClick={() => setCheckInMode('appointment')}
              className={`py-1.5 rounded-lg font-medium cursor-pointer ${
                checkInMode === 'appointment'
                  ? 'bg-white text-[#073C35] shadow-xs'
                  : 'text-[#52655E]'
              }`}
            >
              Scheduled Appointment ({eligibleAppointmentsToday.length})
            </button>
            <button
              type="button"
              onClick={() => setCheckInMode('walkin')}
              className={`py-1.5 rounded-lg font-medium cursor-pointer ${
                checkInMode === 'walkin'
                  ? 'bg-white text-[#073C35] shadow-xs'
                  : 'text-[#52655E]'
              }`}
            >
              Walk-In Patient
            </button>
          </div>

          {checkInMode === 'appointment' ? (
            <div>
              <label className="block font-medium mb-1">Select Appointment *</label>
              <select
                required
                value={selectedAppointmentId}
                onChange={(e) => setSelectedAppointmentId(e.target.value)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
              >
                <option value="">Choose scheduled appointment...</option>
                {eligibleAppointmentsToday.map((a) => {
                  const p = patients.find((pt) => pt.id === a.patientId);
                  const d = doctors.find((doc) => doc.id === a.doctorId);
                  return (
                    <option key={a.id} value={a.id}>
                      {a.time} · {p?.name ?? 'Patient'} — {d?.name ?? 'Doctor'} ({a.category})
                    </option>
                  );
                })}
              </select>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block font-medium mb-1">Registered Patient *</label>
                <select
                  required
                  value={walkInPatientId}
                  onChange={(e) => setWalkInPatientId(e.target.value)}
                  className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
                >
                  <option value="">Select patient...</option>
                  {patients
                    .filter((p) => p.status !== 'Archived')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.phone})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Assign Doctor</label>
                <select
                  value={walkInDoctorId}
                  onChange={(e) => setWalkInDoctorId(e.target.value)}
                  className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
                >
                  <option value="">Any available doctor</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} · {d.specialty} ({d.room})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Priority Level</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as QueuePriority)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
              >
                <option value="NORMAL">Normal</option>
                <option value="PRIORITY">Priority</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Visit Reason</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Fever, follow-up, Rx refill"
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E3EBE5]">
            <button
              type="button"
              onClick={() => setCheckInOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
            >
              Issue Queue Number
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

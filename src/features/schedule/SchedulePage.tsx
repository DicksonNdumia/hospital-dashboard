import { useMemo, useState } from 'react';
import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Calendar as CalendarIcon,
  CalendarDays,
  Gauge,
  Clock,
  CalendarCheck2,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { Appointment, AppointmentCategory } from '../../types/clinic';
import { Avatar } from '../../components/ui/Avatar';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { Card } from '../../components/ui/Card';

type CalendarView = 'day' | 'week' | 'month';

const CATEGORY_STYLES: Record<AppointmentCategory, string> = {
  'General Consultation': 'bg-[#DDF3E6]/70 border-[#BEE4CE] text-[#073C35]',
  'Annual Check-up': 'bg-[#E3F5EF] border-[#B6DFD1] text-[#0B6657]',
  'Follow-up': 'bg-[#E4EFFB] border-[#C9DDF4] text-[#1B4F8A]',
  'Pediatric Care': 'bg-[#FFF2D7] border-[#F6DFB0] text-[#8C5A00]',
  Vaccination: 'bg-[#EFF6F1] border-[#D3E3D9] text-[#1C302B]',
  'Urgent Visit': 'bg-[#FCE6E5] border-[#F4C8C6] text-[#9F2D28]',
};

const HOURS = [
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
];

export function SchedulePage() {
  const {
    appointments,
    doctors,
    getPatientById,
    getDoctorById,
    openAppointmentModal,
  } = useClinic();

  const [view, setView] = useState<CalendarView>('week');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('all');

  const today = new Date();
  const todayStr = format(today, 'yyyy-MM-dd');
  const nextMondayStr = format(
    addDays(startOfWeek(today, { weekStartsOn: 1 }), 7),
    'yyyy-MM-dd'
  );

  const weekStart = startOfWeek(cursorDate, { weekStartsOn: 1 });
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  const currentWeekKeys = useMemo(
    () => new Set(weekDays.map((d) => format(d, 'yyyy-MM-dd'))),
    [weekDays]
  );

  const weekAppointments = useMemo(
    () =>
      appointments.filter(
        (a) =>
          currentWeekKeys.has(a.date) &&
          a.status !== 'CANCELLED' &&
          (selectedDoctorId === 'all' || a.doctorId === selectedDoctorId)
      ),
    [appointments, currentWeekKeys, selectedDoctorId]
  );

  const weeklyCapacity = useMemo(() => {
    const activeDocs =
      selectedDoctorId === 'all'
        ? doctors.filter((d) => d.availableToday)
        : doctors.filter((d) => d.id === selectedDoctorId);
    return activeDocs.reduce((sum, d) => sum + d.dailyCapacity * 7, 0) || 40;
  }, [doctors, selectedDoctorId]);

  const bookedPct = Math.min(
    100,
    Math.round((weekAppointments.length / weeklyCapacity) * 100)
  );
  const openSlots = Math.max(0, weeklyCapacity - weekAppointments.length);
  const confirmedMondayCount = appointments.filter(
    (a) =>
      a.date === nextMondayStr &&
      a.status !== 'CANCELLED' &&
      (selectedDoctorId === 'all' || a.doctorId === selectedDoctorId)
  ).length;

  const filteredAppointments = useMemo(
    () =>
      appointments.filter(
        (a) =>
          a.status !== 'CANCELLED' &&
          (selectedDoctorId === 'all' || a.doctorId === selectedDoctorId)
      ),
    [appointments, selectedDoctorId]
  );

  const handlePrev = () => {
    if (view === 'day') setCursorDate((d) => addDays(d, -1));
    else if (view === 'week') setCursorDate((d) => addWeeks(d, -1));
    else setCursorDate((d) => addMonths(d, -1));
  };

  const handleNext = () => {
    if (view === 'day') setCursorDate((d) => addDays(d, 1));
    else if (view === 'week') setCursorDate((d) => addWeeks(d, 1));
    else setCursorDate((d) => addMonths(d, 1));
  };

  const periodTitle =
    view === 'day'
      ? format(cursorDate, 'EEEE, d MMM yyyy')
      : view === 'week'
      ? `${format(weekDays[0], 'd MMM')} – ${format(weekDays[6], 'd MMM yyyy')}`
      : format(cursorDate, 'MMMM yyyy');

  const renderAptChip = (apt: Appointment, compact = false) => {
    const patient = getPatientById(apt.patientId);
    const doctor = getDoctorById(apt.doctorId);
    const tone =
      CATEGORY_STYLES[apt.category as AppointmentCategory] ??
      'bg-[#EFF6F1] border-[#E3EBE5] text-[#1C302B]';

    return (
      <button
        key={apt.id}
        type="button"
        onClick={() => openAppointmentModal({ mode: 'edit', appointment: apt })}
        className={`w-full text-left rounded-xl border p-2 transition-colors hover:brightness-[0.98] cursor-pointer ${tone}`}
      >
        <div className="flex items-center justify-between gap-1 text-[11px] font-semibold tabular-nums">
          <span>{apt.time}</span>
          <span className="opacity-80 text-[10px]">{apt.status}</span>
        </div>
        <p className="text-xs font-semibold truncate mt-0.5">
          {patient?.name ?? 'Patient'}
        </p>
        {!compact && (
          <p className="text-[11px] opacity-85 truncate">
            {apt.category} · {doctor?.name.replace('Dr. ', 'Dr ') ?? ''}
          </p>
        )}
      </button>
    );
  };

  const monthGridDays = useMemo(() => {
    const mStart = startOfMonth(cursorDate);
    const mEnd = endOfMonth(cursorDate);
    const gridStart = startOfWeek(mStart, { weekStartsOn: 1 });
    const gridEnd = endOfWeek(mEnd, { weekStartsOn: 1 });
    const days: Date[] = [];
    let curr = gridStart;
    while (curr <= gridEnd) {
      days.push(curr);
      curr = addDays(curr, 1);
    }
    return days;
  }, [cursorDate]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Schedule & Calendar"
        subtitle="Manage provider availability, consultation rooms, and conflict-free time slots"
        actions={
          <button
            type="button"
            onClick={() =>
              openAppointmentModal({
                mode: 'create',
                defaultDate: format(cursorDate, 'yyyy-MM-dd'),
                defaultDoctorId:
                  selectedDoctorId !== 'all' ? selectedDoctorId : undefined,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New appointment
          </button>
        }
      />

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <StatCard
          label="Appointments this week"
          value={weekAppointments.length}
          icon={CalendarDays}
          tone="success"
          supporting="Across active clinic suites"
        />
        <StatCard
          label="Booked capacity"
          value={`${bookedPct}%`}
          icon={Gauge}
          tone={bookedPct > 85 ? 'warning' : 'success'}
          supporting={`${weeklyCapacity} total weekly slots`}
        />
        <StatCard
          label="Open slots available"
          value={openSlots}
          icon={Clock}
          tone="info"
          supporting="Remaining availability this week"
        />
        <StatCard
          label="Confirmed for Monday"
          value={confirmedMondayCount}
          icon={CalendarCheck2}
          tone="default"
          supporting="Next Monday morning & PM"
        />
      </div>

      {/* Controls Bar */}
      <Card padding="sm" className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 xl:pb-0">
          <button
            type="button"
            onClick={() => setSelectedDoctorId('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedDoctorId === 'all'
                ? 'bg-[#073C35] border-[#073C35] text-white'
                : 'bg-white border-[#E3EBE5] text-[#1C302B] hover:bg-[#EFF6F1]'
            }`}
          >
            All doctors
          </button>
          {doctors.map((doc) => {
            const active = selectedDoctorId === doc.id;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => setSelectedDoctorId(doc.id)}
                className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#DDF3E6] border-[#0B6657] text-[#073C35]'
                    : 'bg-white border-[#E3EBE5] text-[#1C302B] hover:bg-[#EFF6F1]'
                }`}
              >
                <Avatar
                  name={doc.name}
                  src={doc.avatarUrl ?? undefined}
                  size="xs"
                />
                <span>{doc.name}</span>
                <span
                  title={doc.availableToday ? 'On duty today' : 'Off duty today'}
                  className={`w-1.5 h-1.5 rounded-full ${
                    doc.availableToday ? 'bg-[#20B875]' : 'bg-[#82918A]/40'
                  }`}
                />
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between xl:justify-end gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous period"
              className="p-2 rounded-xl border border-[#E3EBE5] hover:bg-[#EFF6F1] text-[#1C302B] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCursorDate(new Date())}
              className="px-3 py-1.5 rounded-xl border border-[#E3EBE5] hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next period"
              className="p-2 rounded-xl border border-[#E3EBE5] hover:bg-[#EFF6F1] text-[#1C302B] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="ml-2 text-xs sm:text-sm font-semibold text-[#1C302B] tabular-nums whitespace-nowrap">
              {periodTitle}
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#EFF6F1] rounded-xl">
            {(['day', 'week', 'month'] as CalendarView[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setView(mode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                  view === mode
                    ? 'bg-white text-[#1C302B] shadow-2xs'
                    : 'text-[#82918A] hover:text-[#1C302B]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Calendar Views */}
      {view === 'week' && (
        <Card className="overflow-x-auto">
          <div className="min-w-[960px] grid grid-cols-7 divide-x divide-[#E3EBE5]">
            {weekDays.map((day) => {
              const dayStr = format(day, 'yyyy-MM-dd');
              const isToday = dayStr === todayStr;
              const dayApts = filteredAppointments
                .filter((a) => a.date === dayStr)
                .sort((a, b) => a.time.localeCompare(b.time));

              return (
                <div key={dayStr} className="flex flex-col min-h-[460px]">
                  <div
                    className={`px-3 py-3 border-b border-[#E3EBE5] flex items-center justify-between ${
                      isToday ? 'bg-[#DDF3E6]/60' : 'bg-[#EFF6F1]/55'
                    }`}
                  >
                    <div>
                      <p className="text-[11px] font-medium text-[#82918A]">
                        {format(day, 'EEE')}
                      </p>
                      <p
                        className={`text-sm font-semibold tabular-nums ${
                          isToday ? 'text-[#0B6657]' : 'text-[#1C302B]'
                        }`}
                      >
                        {format(day, 'd MMM')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openAppointmentModal({
                          mode: 'create',
                          defaultDate: dayStr,
                          defaultDoctorId:
                            selectedDoctorId !== 'all' ? selectedDoctorId : undefined,
                        })
                      }
                      title={`Book on ${format(day, 'd MMM')}`}
                      className="p-1.5 rounded-lg text-[#82918A] hover:text-[#073C35] hover:bg-white transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-2.5 space-y-2 flex-1">
                    {dayApts.length === 0 ? (
                      <p className="text-[11px] text-[#82918A] text-center py-8">
                        Open schedule
                      </p>
                    ) : (
                      dayApts.map((apt) => renderAptChip(apt))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {view === 'day' && (
        <Card className="divide-y divide-[#E3EBE5] overflow-hidden">
          {HOURS.map((hour) => {
            const dayStr = format(cursorDate, 'yyyy-MM-dd');
            const hourPrefix = hour.slice(0, 2);
            const slotApts = filteredAppointments
              .filter((a) => a.date === dayStr && a.time.startsWith(hourPrefix))
              .sort((a, b) => a.time.localeCompare(b.time));

            return (
              <div
                key={hour}
                className="flex flex-col sm:flex-row sm:items-stretch min-h-[72px]"
              >
                <div className="w-24 shrink-0 px-4 py-3 bg-[#EFF6F1]/55 border-b sm:border-b-0 sm:border-r border-[#E3EBE5] flex items-center justify-between">
                  <span className="font-mono text-xs font-medium text-[#82918A] tabular-nums">
                    {hour}
                  </span>
                </div>
                <div className="flex-1 p-3 flex flex-wrap items-center gap-2.5">
                  {slotApts.map((apt) => (
                    <div key={apt.id} className="w-full sm:w-64">
                      {renderAptChip(apt)}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      openAppointmentModal({
                        mode: 'create',
                        defaultDate: dayStr,
                        defaultTime: hour,
                        defaultDoctorId:
                          selectedDoctorId !== 'all' ? selectedDoctorId : undefined,
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-dashed border-[#E3EBE5] hover:border-[#0B6657] hover:bg-[#DDF3E6]/35 text-xs text-[#82918A] hover:text-[#073C35] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add slot
                  </button>
                </div>
              </div>
            );
          })}
        </Card>
      )}

      {view === 'month' && (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[#E3EBE5] bg-[#EFF6F1]/70">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div
                key={d}
                className="px-3 py-2.5 text-xs font-semibold text-[#82918A] text-center"
              >
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-[#E3EBE5]">
            {monthGridDays.map((day) => {
              const dayStr = format(day, 'yyyy-MM-dd');
              const inMonth = isSameMonth(day, cursorDate);
              const isToday = dayStr === todayStr;
              const dayApts = filteredAppointments
                .filter((a) => a.date === dayStr)
                .sort((a, b) => a.time.localeCompare(b.time));

              return (
                <div
                  key={dayStr}
                  className={`min-h-[110px] p-2 flex flex-col gap-1.5 ${
                    inMonth ? 'bg-white' : 'bg-[#EFF6F1]/45 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setCursorDate(day);
                        setView('day');
                      }}
                      className={`w-6 h-6 rounded-lg text-xs font-semibold tabular-nums flex items-center justify-center cursor-pointer ${
                        isToday
                          ? 'bg-[#073C35] text-white'
                          : 'text-[#1C302B] hover:bg-[#DDF3E6]'
                      }`}
                    >
                      {format(day, 'd')}
                    </button>
                    {dayApts.length > 0 && (
                      <span className="text-[10px] text-[#82918A] tabular-nums">
                        {dayApts.length}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {dayApts.slice(0, 2).map((apt) => renderAptChip(apt, true))}
                    {dayApts.length > 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCursorDate(day);
                          setView('day');
                        }}
                        className="w-full text-left px-1.5 text-[11px] font-medium text-[#0B6657] hover:underline cursor-pointer"
                      >
                        +{dayApts.length - 2} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Category & Availability Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-[#82918A] pt-1">
        <span className="inline-flex items-center gap-1.5 font-medium text-[#1C302B]">
          <CalendarIcon className="w-3.5 h-3.5 text-[#0B6657]" />
          Visit types:
        </span>
        {(Object.keys(CATEGORY_STYLES) as AppointmentCategory[]).map((cat) => (
          <span key={cat} className="inline-flex items-center gap-1.5">
            <span className={`w-2.5 h-2.5 rounded-sm border ${CATEGORY_STYLES[cat]}`} />
            <span>{cat}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

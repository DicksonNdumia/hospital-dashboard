import { useMemo } from 'react';
import {
  Activity,
  CalendarCheck2,
  Clock,
  Download,
  FlaskConical,
  Users,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import { useClinic } from '../../context/ClinicContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatusBadge, labStatusTone } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';

const PATIENT_STATUS_COLORS: Record<string, string> = {
  Active: '#20B875',
  New: '#0B6657',
  'Follow-up': '#073C35',
  Archived: '#82918A',
};

export function ReportsPage() {
  const { analytics, patients, appointments, labOrders, addToast } = useClinic();

  const trends = analytics?.appointmentTrends ?? [];
  const workload = analytics?.doctorWorkload ?? [];

  const patientStatusData = useMemo(() => {
    const counts: Record<string, number> = {
      Active: 0,
      New: 0,
      'Follow-up': 0,
      Archived: 0,
    };
    for (const p of patients) {
      counts[p.status] = (counts[p.status] ?? 0) + 1;
    }
    return Object.entries(counts).map(([name, count]) => ({
      name,
      count,
      fill: PATIENT_STATUS_COLORS[name] ?? '#0B6657',
    }));
  }, [patients]);

  const appointmentOutcomeMetrics = useMemo(() => {
    const total = appointments.length;
    const completed = appointments.filter((a) => a.status === 'COMPLETED').length;
    const confirmed = appointments.filter((a) => a.status === 'CONFIRMED').length;
    const scheduled = appointments.filter((a) => a.status === 'SCHEDULED').length;
    const cancelled = appointments.filter((a) => a.status === 'CANCELLED').length;
    const noShow = appointments.filter((a) => a.status === 'NO_SHOW').length;
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, confirmed, scheduled, cancelled, noShow, completionRate };
  }, [appointments]);

  const labStats = useMemo(() => {
    const byStatus: Record<string, number> = {
      REQUESTED: 0,
      SAMPLE_COLLECTED: 0,
      PROCESSING: 0,
      COMPLETED: 0,
      UNDER_REVIEW: 0,
      APPROVED: 0,
      RELEASED: 0,
    };
    let totalResults = 0;
    let abnormalOrCritical = 0;
    const byTest: Record<string, number> = {};

    for (const order of labOrders) {
      byStatus[order.status] = (byStatus[order.status] ?? 0) + 1;
      const testLabel = order.labTest?.name ?? 'Lab Test';
      byTest[testLabel] = (byTest[testLabel] ?? 0) + 1;
      for (const res of order.results ?? []) {
        totalResults += 1;
        if (res.flag !== 'NORMAL') abnormalOrCritical += 1;
      }
    }

    const stageRows = Object.entries(byStatus).map(([status, count]) => ({
      status,
      label: status.replace(/_/g, ' '),
      count,
    }));

    const topTests = Object.entries(byTest)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count }));

    return {
      totalOrders: labOrders.length,
      releasedCount: byStatus.RELEASED ?? 0,
      awaitingReview: (byStatus.COMPLETED ?? 0) + (byStatus.UNDER_REVIEW ?? 0),
      totalResults,
      abnormalOrCritical,
      stageRows,
      topTests,
    };
  }, [labOrders]);

  const handleExportCsv = () => {
    const rows = [
      ['Doctor', 'Specialty', 'Total Visits', 'Today Visits', 'Completed Visits', 'Utilization %'],
      ...workload.map((d) => [
        d.name,
        d.specialty,
        String(d.totalVisits),
        String(d.todayVisits),
        String(d.completedVisits),
        `${d.utilization}%`,
      ]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'northfield_clinic_analytics.csv';
    link.click();
    URL.revokeObjectURL(url);
    addToast({
      title: 'Report exported',
      description: 'Downloaded northfield_clinic_analytics.csv',
      variant: 'success',
    });
  };

  const totalWeekScheduled = trends.reduce((s, d) => s + d.Scheduled, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Live clinical throughput, patient demographics, doctor utilization, and laboratory diagnostics"
        actions={
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#073C35] cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        }
      />

      {/* Top 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <StatCard
          label="This week's visits"
          value={totalWeekScheduled}
          supporting={`${analytics?.completedAppointmentsToday ?? 0} completed today`}
          icon={CalendarCheck2}
          tone="success"
        />
        <StatCard
          label="Registered patients"
          value={analytics?.totalRegisteredPatients ?? patients.length}
          supporting={`${appointmentOutcomeMetrics.completionRate}% overall completion`}
          icon={Users}
          tone="info"
        />
        <StatCard
          label="Average waiting time"
          value={`${analytics?.averageWaitMinutes ?? 0} min`}
          supporting="Measured from check-in timestamps"
          icon={Clock}
          tone="default"
        />
        <StatCard
          label="Lab orders & releases"
          value={labStats.totalOrders}
          supporting={`${labStats.releasedCount} released · ${labStats.awaitingReview} awaiting review`}
          icon={FlaskConical}
          tone={labStats.awaitingReview > 0 ? 'warning' : 'success'}
        />
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader
            title="Weekly appointment trends"
            subtitle="Scheduled vs completed visits across Monday–Saturday"
          />
          <div className="p-5 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E3EBE5" vertical={false} />
                <XAxis
                  dataKey="day"
                  tick={{ fontSize: 12, fill: '#82918A' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#82918A' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E3EBE5',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="Scheduled"
                  stroke="#0B6657"
                  fill="#EFF6F1"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="Completed"
                  stroke="#20B875"
                  fill="#DDF3E6"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Doctor workload & utilization"
            subtitle="Today's booked percentage of daily capacity"
          />
          <div className="p-5 h-64">
            {workload.length === 0 ? (
              <EmptyState
                compact
                icon={Activity}
                title="No provider workload data"
                description="Add doctors in Settings to track slot utilization."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={workload} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E3EBE5" horizontal={false} />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    tick={{ fontSize: 12, fill: '#82918A' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    dataKey="name"
                    type="category"
                    width={120}
                    tick={{ fontSize: 12, fill: '#1C302B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E3EBE5',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="utilization"
                    fill="#20B875"
                    radius={[0, 6, 6, 0]}
                    barSize={20}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      {/* Patient Metrics & Laboratory Diagnostics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader
            title="Patient status & appointment outcomes"
            subtitle="Live breakdown across patient charts and total appointment states"
          />
          <div className="p-5 space-y-4">
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={patientStatusData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E3EBE5" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 12, fill: '#82918A' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: '#82918A' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E3EBE5',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} barSize={32}>
                    {patientStatusData.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-[#E3EBE5] text-xs">
              <div className="rounded-xl bg-[#EFF6F1] p-2.5">
                <p className="text-[#82918A]">Confirmed / Scheduled</p>
                <p className="font-semibold text-[#1C302B] mt-0.5 tabular-nums">
                  {appointmentOutcomeMetrics.confirmed + appointmentOutcomeMetrics.scheduled}
                </p>
              </div>
              <div className="rounded-xl bg-[#DDF3E6]/70 p-2.5">
                <p className="text-[#0B6657]">Completed Visits</p>
                <p className="font-semibold text-[#073C35] mt-0.5 tabular-nums">
                  {appointmentOutcomeMetrics.completed}
                </p>
              </div>
              <div className="rounded-xl bg-[#FCE6E5]/60 p-2.5">
                <p className="text-[#9F2D28]">Cancelled / No-show</p>
                <p className="font-semibold text-[#9F2D28] mt-0.5 tabular-nums">
                  {appointmentOutcomeMetrics.cancelled + appointmentOutcomeMetrics.noShow} (
                  {analytics?.noShowRate ?? 0}% today)
                </p>
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Laboratory test statistics"
            subtitle="Workflow pipeline volume, flagged results, and most ordered panels"
          />
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap gap-2">
              {labStats.stageRows.map((row) => (
                <div
                  key={row.status}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-[#E3EBE5] bg-[#EFF6F1]/50 text-xs"
                >
                  <StatusBadge label={row.label} tone={labStatusTone(row.status)} />
                  <span className="font-semibold text-[#1C302B] tabular-nums">
                    {row.count}
                  </span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-[#E3EBE5] p-3">
                <p className="text-[#82918A]">Entered Result Parameters</p>
                <p className="font-display text-lg font-bold text-[#1C302B] mt-1 tabular-nums">
                  {labStats.totalResults}
                </p>
              </div>
              <div className="rounded-xl border border-[#E3EBE5] p-3">
                <p className="text-[#82918A]">Abnormal / Critical Flags</p>
                <p className="font-display text-lg font-bold text-[#9F2D28] mt-1 tabular-nums">
                  {labStats.abnormalOrCritical}
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#E3EBE5]">
              <p className="text-xs font-semibold text-[#1C302B]">
                Most Ordered Diagnostic Tests
              </p>
              {labStats.topTests.length === 0 ? (
                <p className="text-xs text-[#82918A]">
                  No laboratory requests recorded yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {labStats.topTests.map((t) => (
                    <div
                      key={t.name}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="text-[#1C302B] truncate">{t.name}</span>
                      <span className="font-semibold text-[#0B6657] tabular-nums">
                        {t.count} orders
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* Provider Breakdown Table */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Provider workload summary"
          subtitle="Daily capacity utilization and completed consultations by physician"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3EBE5] bg-[#EFF6F1]/70 text-[11px] font-semibold text-[#82918A]">
                <th className="py-3 px-5">Provider</th>
                <th className="py-3 px-5">Specialty</th>
                <th className="py-3 px-5 text-right">Today visits</th>
                <th className="py-3 px-5 text-right">Total visits</th>
                <th className="py-3 px-5 text-right">Completed</th>
                <th className="py-3 px-5 text-right">Today utilization</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3EBE5] text-xs">
              {workload.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#82918A]">
                    No providers available to summarize.
                  </td>
                </tr>
              ) : (
                workload.map((doc) => (
                  <tr key={doc.id} className="hover:bg-[#EFF6F1]/50 transition-colors">
                    <td className="py-3 px-5 font-semibold text-[#1C302B]">
                      {doc.name}
                    </td>
                    <td className="py-3 px-5 text-[#82918A]">{doc.specialty}</td>
                    <td className="py-3 px-5 text-right tabular-nums text-[#1C302B]">
                      {doc.todayVisits} / {doc.dailyCapacity}
                    </td>
                    <td className="py-3 px-5 text-right tabular-nums text-[#1C302B]">
                      {doc.totalVisits}
                    </td>
                    <td className="py-3 px-5 text-right tabular-nums text-[#1C302B]">
                      {doc.completedVisits}
                    </td>
                    <td className="py-3 px-5 text-right tabular-nums font-semibold text-[#0B6657]">
                      {doc.utilization}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

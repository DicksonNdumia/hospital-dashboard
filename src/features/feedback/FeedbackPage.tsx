import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Clock, MessageSquare, Save, Star, Stethoscope, Users } from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';

function StarDisplay({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 text-amber-500">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`w-3.5 h-3.5 ${n <= Math.round(rating) ? 'fill-amber-400' : 'text-[#E3EBE5]'}`}
        />
      ))}
    </span>
  );
}

export function FeedbackPage() {
  const { authUser, doctors, feedbackDashboard, saveAdminFeedbackNotes } = useClinic();
  const isAdmin = authUser?.role === 'ADMIN';

  const [doctorFilter, setDoctorFilter] = useState('all');
  const [ratingFilter, setRatingFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const analytics = feedbackDashboard?.analytics;
  const feedbacks = feedbackDashboard?.feedbacks ?? [];

  const filteredFeedbacks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return feedbacks.filter((fb) => {
      if (doctorFilter !== 'all' && fb.doctorId !== doctorFilter) return false;
      if (ratingFilter !== 'all' && fb.overallRating !== Number(ratingFilter)) return false;
      if (q) {
        return (
          (fb.patientName ?? '').toLowerCase().includes(q) ||
          (fb.doctor?.name ?? '').toLowerCase().includes(q) ||
          fb.comments.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [feedbacks, doctorFilter, ratingFilter, search]);

  return (
    <div className="space-y-5">
      <PageHeader
        title={isAdmin ? 'Patient Feedback & Satisfaction Analytics' : 'My Consultation Feedback'}
        subtitle={
          isAdmin
            ? 'Clinic-wide post-visit ratings, rating distribution, doctor scorecards, and review notes'
            : 'Patient satisfaction ratings for your completed consultations (anonymous responses masked)'
        }
      />

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <StatCard
          label="Total Feedback"
          value={analytics?.totalSubmissions ?? 0}
          icon={MessageSquare}
          tone="default"
        />
        <StatCard
          label="Overall Rating"
          value={`${(analytics?.averageOverall ?? 0).toFixed(1)} ★`}
          icon={Star}
          tone="success"
        />
        <StatCard
          label="Doctor Rating"
          value={`${(analytics?.averageDoctor ?? 0).toFixed(1)} ★`}
          icon={Stethoscope}
          tone="info"
        />
        <StatCard
          label="Reception"
          value={`${(analytics?.averageReception ?? 0).toFixed(1)} ★`}
          icon={Users}
          tone="default"
        />
        <StatCard
          label="Waiting Time"
          value={`${(analytics?.averageWaitingTime ?? 0).toFixed(1)} ★`}
          icon={Clock}
          tone="warning"
        />
      </div>

      {/* Charts for Admin */}
      {isAdmin && analytics && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card padding="md">
            <CardHeader
              title="Star Rating Distribution"
              subtitle="Breakdown across 1 to 5 star submissions"
              className="-mx-5 -mt-5 mb-4"
            />
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.ratingDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E3EBE5" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#52655E' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#52655E' }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#0B6657" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card padding="md">
            <CardHeader
              title="Satisfaction Trend"
              subtitle="Daily average overall rating"
              className="-mx-5 -mt-5 mb-4"
            />
            {analytics.trendSeries.length === 0 ? (
              <EmptyState
                compact
                icon={Star}
                title="No trend data yet"
                description="Trend points appear as patients submit post-visit feedback."
              />
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={analytics.trendSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E3EBE5" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#52655E' }} />
                    <YAxis domain={[0, 5]} tick={{ fontSize: 11, fill: '#52655E' }} />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="averageRating"
                      stroke="#20B875"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Doctor Breakdown Table (Admin) */}
      {isAdmin && (analytics?.doctorBreakdown ?? []).length > 0 && (
        <Card>
          <CardHeader
            title="Doctor Feedback Breakdown"
            subtitle="Average ratings per clinician"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#EFF6F1] text-[#52655E] border-b border-[#E3EBE5]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Doctor</th>
                  <th className="px-4 py-2.5 font-semibold">Specialty</th>
                  <th className="px-4 py-2.5 font-semibold">Reviews</th>
                  <th className="px-4 py-2.5 font-semibold">Avg Doctor ★</th>
                  <th className="px-4 py-2.5 font-semibold">Avg Overall ★</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3EBE5]">
                {analytics!.doctorBreakdown.map((row) => (
                  <tr key={row.doctorId}>
                    <td className="px-4 py-2.5 font-semibold text-[#1C302B]">
                      {row.doctorName}
                    </td>
                    <td className="px-4 py-2.5 text-[#52655E]">{row.specialty}</td>
                    <td className="px-4 py-2.5 tabular-nums">{row.count}</td>
                    <td className="px-4 py-2.5 tabular-nums font-semibold text-[#0B6657]">
                      {row.averageDoctorRating.toFixed(1)} ★
                    </td>
                    <td className="px-4 py-2.5 tabular-nums font-semibold">
                      {row.averageOverallRating.toFixed(1)} ★
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Filters + Submissions */}
      <Card padding="sm">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search comments, patient, or doctor..."
            className="flex-1 min-w-[200px] max-w-sm rounded-xl border border-[#E3EBE5] px-3 py-1.5 text-xs"
          />
          {isAdmin && (
            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              className="rounded-xl border border-[#E3EBE5] px-3 py-1.5 text-xs bg-white"
            >
              <option value="all">All doctors</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
          <select
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
            className="rounded-xl border border-[#E3EBE5] px-3 py-1.5 text-xs bg-white"
          >
            <option value="all">All star ratings</option>
            {[5, 4, 3, 2, 1].map((s) => (
              <option key={s} value={s}>
                {s} Stars
              </option>
            ))}
          </select>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Submitted Feedback"
          subtitle={`${filteredFeedbacks.length} review(s)`}
        />
        {filteredFeedbacks.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title="No feedback submissions yet"
            description="Patients can rate completed clinic visits from their self-service portal."
          />
        ) : (
          <div className="divide-y divide-[#E3EBE5]">
            {filteredFeedbacks.map((fb) => {
              const draft = noteDrafts[fb.id] ?? fb.adminNotes ?? '';
              return (
                <div key={fb.id} className="p-5 space-y-2.5 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-[#1C302B]">
                        {fb.patientName ?? 'Patient'}
                      </span>
                      <StarDisplay rating={fb.overallRating} />
                      {fb.isAnonymousToDoctors && (
                        <StatusBadge label="Anonymous to Doctor" tone="neutral" />
                      )}
                      {fb.doctor && (
                        <span className="text-[#52655E]">· {fb.doctor.name}</span>
                      )}
                    </div>
                    <span className="text-[#82918A] tabular-nums">
                      {format(new Date(fb.submittedAt), 'MMM d, yyyy HH:mm')}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 text-[11px] text-[#52655E]">
                    <span>Overall: {fb.overallRating}/5</span>
                    {fb.doctorRating ? <span>· Doctor: {fb.doctorRating}/5</span> : null}
                    <span>· Reception: {fb.receptionRating}/5</span>
                    <span>· Wait Time: {fb.waitingTimeRating}/5</span>
                  </div>

                  <p className="text-sm text-[#1C302B] leading-relaxed">{fb.comments}</p>

                  {isAdmin && (
                    <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        value={draft}
                        onChange={(e) =>
                          setNoteDrafts({ ...noteDrafts, [fb.id]: e.target.value })
                        }
                        placeholder="Add internal clinic review notes..."
                        className="flex-1 rounded-xl border border-[#E3EBE5] px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => saveAdminFeedbackNotes(fb.id, draft)}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save Note
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  Send,
  Plus,
  Eye,
  Edit3,
  CalendarClock,
  CheckCheck,
  MessageSquare,
  CalendarCheck2,
  Users,
  XCircle,
  Megaphone,
  FileText,
  Sparkles,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useClinic } from '../../context/ClinicContext';
import { Campaign, CampaignStatus } from '../../types/clinic';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { Card, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { StatusBadge, campaignStatusTone } from '../../components/ui/StatusBadge';

type CampaignsTab = 'campaigns' | 'templates';

interface CampaignTemplatePreset {
  id: string;
  title: string;
  category: string;
  audience: string;
  recommendedCount: number;
  message: string;
}

const CAMPAIGN_TEMPLATES: CampaignTemplatePreset[] = [
  {
    id: 'tpl-wellness',
    title: 'Annual Preventive Check-up Outreach',
    category: 'Preventive Care',
    audience: 'All Active Patients',
    recommendedCount: 50,
    message:
      'Hello {{first_name}}, Northfield Family Clinic invites you to schedule your annual preventive wellness check-up. Morning and afternoon slots are open in the patient portal.',
  },
  {
    id: 'tpl-labs-followup',
    title: 'Lab Panel & Follow-up Reminder',
    category: 'Diagnostics',
    audience: 'Follow-up Patients',
    recommendedCount: 25,
    message:
      'Hello {{first_name}}, please book a quick follow-up consultation with {{doctor}} to review your recent laboratory diagnostics and care plan.',
  },
  {
    id: 'tpl-vaccine',
    title: 'Seasonal Immunization Clinic',
    category: 'Immunization',
    audience: 'All Active Patients',
    recommendedCount: 80,
    message:
      'Hello {{first_name}}, seasonal immunization appointments are now available at Northfield Family Clinic. Select a convenient 15-minute slot directly from your portal.',
  },
  {
    id: 'tpl-welcome',
    title: 'New Patient Intake & Baseline Visit',
    category: 'Onboarding',
    audience: 'New Patients',
    recommendedCount: 20,
    message:
      'Welcome to Northfield Family Clinic, {{first_name}}! Book your initial baseline consultation online and complete your patient profile ahead of arrival.',
  },
];

function inferCategory(camp: Campaign): string {
  const txt = `${camp.name} ${camp.audience}`.toLowerCase();
  if (txt.includes('lab') || txt.includes('diagnostic')) return 'Diagnostics';
  if (txt.includes('vaccin') || txt.includes('flu') || txt.includes('immun'))
    return 'Immunization';
  if (txt.includes('follow')) return 'Follow-up';
  if (txt.includes('new')) return 'Onboarding';
  return 'Preventive Care';
}

export function CampaignsPage() {
  const {
    campaigns,
    authUser,
    saveCampaign,
    executeCampaignNow,
    scheduleCampaign,
    cancelCampaign,
  } = useClinic();

  const isAdmin = authUser?.role === 'ADMIN';
  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const [tab, setTab] = useState<CampaignsTab>('campaigns');
  const [editModal, setEditModal] = useState<{
    open: boolean;
    campaign?: Campaign;
  }>({ open: false });
  const [previewCampaign, setPreviewCampaign] = useState<Campaign | null>(null);
  const [confirmExecuteCampaign, setConfirmExecuteCampaign] =
    useState<Campaign | null>(null);
  const [scheduleTarget, setScheduleTarget] = useState<Campaign | null>(null);
  const [scheduleDateDraft, setScheduleDateDraft] = useState(todayStr);

  const [formName, setFormName] = useState('');
  const [formAudience, setFormAudience] = useState('');
  const [formRecipients, setFormRecipients] = useState(50);
  const [formDate, setFormDate] = useState(todayStr);
  const [formStatus, setFormStatus] = useState<CampaignStatus>('DRAFT');
  const [formTemplate, setFormTemplate] = useState('');

  const openCreateModal = (preset?: CampaignTemplatePreset) => {
    setFormName(preset ? preset.title : '');
    setFormAudience(preset ? preset.audience : 'All Active Patients');
    setFormRecipients(preset ? preset.recommendedCount : 25);
    setFormDate(todayStr);
    setFormStatus('DRAFT');
    setFormTemplate(
      preset
        ? preset.message
        : 'Hello {{first_name}}, Northfield Family Clinic has morning appointments available next week.'
    );
    setEditModal({ open: true });
  };

  const openEditModal = (camp: Campaign) => {
    setFormName(camp.name);
    setFormAudience(camp.audience);
    setFormRecipients(camp.recipientCount);
    setFormDate(camp.scheduledDate);
    setFormStatus(camp.status);
    setFormTemplate(camp.messageTemplate);
    setEditModal({ open: true, campaign: camp });
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    await saveCampaign({
      id: editModal.campaign?.id,
      name: formName.trim(),
      audience: formAudience.trim(),
      recipientCount: Number(formRecipients) || 50,
      status: formStatus,
      scheduledDate: formDate,
      messageTemplate: formTemplate.trim(),
    });
    setEditModal({ open: false });
  };

  const totals = useMemo(() => {
    const sent = campaigns.reduce((s, c) => s + c.sentCount, 0);
    const read = campaigns.reduce((s, c) => s + c.readCount, 0);
    const replies = campaigns.reduce((s, c) => s + c.replyCount, 0);
    const bookings = campaigns.reduce((s, c) => s + c.bookingsCount, 0);
    return {
      sent,
      readRate: sent > 0 ? Math.round((read / sent) * 100) : 0,
      replyRate: sent > 0 ? Math.round((replies / sent) * 100) : 0,
      bookings,
    };
  }, [campaigns]);

  const chartData = useMemo(
    () =>
      campaigns.map((c) => ({
        name: c.name.split(' ').slice(0, 2).join(' '),
        Sent: c.sentCount,
        Read: c.readCount,
        Bookings: c.bookingsCount,
      })),
    [campaigns]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Campaigns & Outreach"
        subtitle="Create targeted patient groups and dispatch in-app portal notifications with booking actions"
        actions={
          isAdmin ? (
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Create campaign
            </button>
          ) : undefined
        }
      />

      {/* Campaign Analytics KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <StatCard
          label="Dispatched notifications"
          value={totals.sent.toLocaleString()}
          icon={Send}
          tone="success"
          supporting="In-app patient notifications delivered"
        />
        <StatCard
          label="Read rate"
          value={`${totals.readRate}%`}
          icon={CheckCheck}
          tone="info"
          supporting="Patients opening campaign alerts"
        />
        <StatCard
          label="Reply rate"
          value={`${totals.replyRate}%`}
          icon={MessageSquare}
          tone="default"
          supporting="Patient engagement ratio"
        />
        <StatCard
          label="Bookings generated"
          value={totals.bookings}
          icon={CalendarCheck2}
          tone="success"
          supporting="Appointments booked via campaigns"
        />
      </div>

      {/* Campaign Delivery Chart */}
      {campaigns.length > 0 && (
        <Card>
          <CardHeader
            title="Campaign reach & booking conversion"
            subtitle="In-app notification delivery and portal bookings across campaigns"
          />
          <div className="p-5">
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} barGap={6}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#E3EBE5"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#82918A' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#82918A' }}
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
                  <Bar dataKey="Sent" fill="#073C35" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Read" fill="#20B875" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Bookings" fill="#9EDAC0" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>
      )}

      {/* Tabs: Campaigns & Templates */}
      <Card padding="sm" className="flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EFF6F1]">
          <button
            type="button"
            onClick={() => setTab('campaigns')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              tab === 'campaigns'
                ? 'bg-white text-[#1C302B] shadow-2xs'
                : 'text-[#82918A] hover:text-[#1C302B]'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            Campaigns ({campaigns.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('templates')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              tab === 'templates'
                ? 'bg-white text-[#1C302B] shadow-2xs'
                : 'text-[#82918A] hover:text-[#1C302B]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Templates ({CAMPAIGN_TEMPLATES.length})
          </button>
        </div>

        <span className="hidden sm:inline text-[11px] text-[#82918A]">
          Delivery channel: In-app patient portal notifications
        </span>
      </Card>

      {/* Tab Content */}
      {tab === 'campaigns' ? (
        campaigns.length === 0 ? (
          <Card>
            <EmptyState
              icon={Megaphone}
              title="No campaigns created yet"
              description="Launch an outreach announcement from scratch or start with a clinic template."
              action={
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('templates')}
                    className="px-3.5 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer"
                  >
                    Browse templates
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => openCreateModal()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Create campaign
                    </button>
                  )}
                </div>
              }
            />
          </Card>
        ) : (
          <div className="space-y-3">
            {campaigns.map((camp) => {
              const readPct =
                camp.sentCount > 0
                  ? Math.round((camp.readCount / camp.sentCount) * 100)
                  : 0;
              const replyPct =
                camp.sentCount > 0
                  ? Math.round((camp.replyCount / camp.sentCount) * 100)
                  : 0;

              return (
                <Card key={camp.id} padding="md">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    {/* Left: Title, Category, Audience, Message Preview */}
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-[#1C302B]">
                          {camp.name}
                        </h3>
                        <StatusBadge
                          label={camp.status}
                          tone={campaignStatusTone(camp.status)}
                        />
                        <span className="text-[11px] text-[#82918A]">
                          {inferCategory(camp)} · {camp.audience}
                        </span>
                      </div>

                      <p className="text-xs text-[#1C302B]/85 bg-[#EFF6F1]/75 rounded-xl px-3 py-2 border border-[#E3EBE5] line-clamp-2">
                        {camp.messageTemplate}
                      </p>

                      <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#82918A] tabular-nums">
                        <span className="inline-flex items-center gap-1 font-medium text-[#1C302B]">
                          <Users className="w-3.5 h-3.5 text-[#0B6657]" />
                          {camp.recipientCount} target recipients
                        </span>
                        <span>·</span>
                        <span>Scheduled {camp.scheduledDate}</span>
                      </div>
                    </div>

                    {/* Right: Metrics Strip + Action Buttons */}
                    <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 shrink-0 border-t lg:border-t-0 lg:border-l border-[#E3EBE5] pt-3 lg:pt-0 lg:pl-5">
                      <div className="grid grid-cols-4 gap-4 text-left lg:text-right">
                        <div>
                          <p className="text-[10px] text-[#82918A] uppercase tracking-wider">
                            Sent
                          </p>
                          <p className="text-sm font-semibold text-[#1C302B] tabular-nums">
                            {camp.sentCount}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-[#82918A] uppercase tracking-wider">
                            Read
                          </p>
                          <p className="text-sm font-semibold text-[#1C302B] tabular-nums">
                            {readPct}%
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-[#82918A] uppercase tracking-wider">
                            Replied
                          </p>
                          <p className="text-sm font-semibold text-[#1C302B] tabular-nums">
                            {replyPct}%
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-[#82918A] uppercase tracking-wider">
                            Bookings
                          </p>
                          <p className="text-sm font-semibold text-[#0B6657] tabular-nums">
                            {camp.bookingsCount}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewCampaign(camp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => openEditModal(camp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                        )}
                        {isAdmin && camp.status !== 'CANCELLED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setScheduleTarget(camp);
                                setScheduleDateDraft(camp.scheduledDate);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#DDF3E6] text-xs font-medium text-[#0B6657] cursor-pointer"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                              Schedule
                            </button>
                            {camp.status !== 'COMPLETED' && (
                              <button
                                type="button"
                                onClick={() => setConfirmExecuteCampaign(camp)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                                Run
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => cancelCampaign(camp.id)}
                              title="Cancel campaign"
                              aria-label={`Cancel ${camp.name}`}
                              className="p-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#FCE6E5] text-[#82918A] hover:text-[#9F2D28] cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : (
        /* Templates Tab */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CAMPAIGN_TEMPLATES.map((tpl) => (
            <Card key={tpl.id} padding="md" className="flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1C302B]">
                      {tpl.title}
                    </h3>
                    <p className="text-[11px] text-[#82918A] mt-0.5">
                      {tpl.category} · {tpl.audience}
                    </p>
                  </div>
                  <StatusBadge label="In-App Alert" tone="info" icon={Sparkles} />
                </div>
                <p className="text-xs text-[#1C302B]/85 bg-[#EFF6F1]/75 rounded-xl p-3 border border-[#E3EBE5] leading-relaxed">
                  {tpl.message}
                </p>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#E3EBE5]">
                <span className="text-[11px] text-[#82918A] tabular-nums">
                  Suggested audience: {tpl.recommendedCount} patients
                </span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => openCreateModal(tpl)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Use template
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit Campaign Modal */}
      <Modal
        open={editModal.open}
        onClose={() => setEditModal({ open: false })}
        title={editModal.campaign ? 'Edit campaign' : 'Create clinic campaign'}
        subtitle="Dispatches in-app patient portal notifications"
      >
        <form onSubmit={handleSaveForm} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Campaign name
            </label>
            <input
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g. Seasonal wellness outreach"
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] focus:outline-none focus:border-[#0B6657]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Target patient group
              </label>
              <select
                value={
                  [
                    'All Active Patients',
                    'New Patients',
                    'Follow-up Patients',
                    'Upcoming Visits',
                  ].includes(formAudience)
                    ? formAudience
                    : 'custom'
                }
                onChange={(e) => {
                  if (e.target.value !== 'custom') {
                    setFormAudience(e.target.value);
                  }
                }}
                className="w-full rounded-xl border border-[#E3EBE5] bg-white px-3 py-2 text-sm text-[#1C302B] mb-1.5 focus:outline-none focus:border-[#0B6657]"
              >
                <option value="All Active Patients">All Active Patients</option>
                <option value="New Patients">New Patients</option>
                <option value="Follow-up Patients">Follow-up Patients</option>
                <option value="Upcoming Visits">Upcoming Visits</option>
                <option value="custom">Custom group label</option>
              </select>
              <input
                type="text"
                required
                value={formAudience}
                onChange={(e) => setFormAudience(e.target.value)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-xs text-[#1C302B] focus:outline-none focus:border-[#0B6657]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Recipient count
              </label>
              <input
                type="number"
                min={1}
                value={formRecipients}
                onChange={(e) => setFormRecipients(Number(e.target.value))}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] tabular-nums focus:outline-none focus:border-[#0B6657]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Scheduled date
              </label>
              <input
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] tabular-nums focus:outline-none focus:border-[#0B6657]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Status
              </label>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as CampaignStatus)}
                className="w-full rounded-xl border border-[#E3EBE5] bg-white px-3 py-2 text-sm text-[#1C302B] focus:outline-none focus:border-[#0B6657]"
              >
                <option value="DRAFT">DRAFT</option>
                <option value="SCHEDULED">SCHEDULED</option>
                <option value="COMPLETED">COMPLETED</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Notification content
            </label>
            <textarea
              rows={4}
              required
              value={formTemplate}
              onChange={(e) => setFormTemplate(e.target.value)}
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] focus:outline-none focus:border-[#0B6657]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E3EBE5]">
            <button
              type="button"
              onClick={() => setEditModal({ open: false })}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium text-[#1C302B] hover:bg-[#EFF6F1] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
            >
              Save campaign
            </button>
          </div>
        </form>
      </Modal>

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewCampaign)}
        onClose={() => setPreviewCampaign(null)}
        title="Campaign notification preview"
        subtitle={previewCampaign?.name}
        maxWidthClass="max-w-md"
      >
        {previewCampaign && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#EFF6F1] border border-[#E3EBE5] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs text-[#82918A]">
                <span className="font-semibold text-[#073C35]">
                  Northfield Family Clinic
                </span>
                <StatusBadge
                  label={previewCampaign.status}
                  tone={campaignStatusTone(previewCampaign.status)}
                />
              </div>
              <div className="bg-white border border-[#E3EBE5] rounded-xl p-3.5 text-sm text-[#1C302B] leading-relaxed">
                {previewCampaign.messageTemplate
                  .replace('{{first_name}}', 'Clara')
                  .replace('{{time}}', '10:00 AM')
                  .replace('{{doctor}}', 'your physician')}
              </div>
              <p className="text-[11px] text-[#82918A] tabular-nums">
                Audience: {previewCampaign.audience} ({previewCampaign.recipientCount}{' '}
                recipients)
              </p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewCampaign(null)}
                className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
              >
                Close preview
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Schedule Campaign Modal */}
      <Modal
        open={Boolean(scheduleTarget)}
        onClose={() => setScheduleTarget(null)}
        title="Schedule campaign"
        subtitle={scheduleTarget?.name}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Scheduled date
            </label>
            <input
              type="date"
              value={scheduleDateDraft}
              onChange={(e) => setScheduleDateDraft(e.target.value)}
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] tabular-nums focus:outline-none focus:border-[#0B6657]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setScheduleTarget(null)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium text-[#1C302B] hover:bg-[#EFF6F1] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (scheduleTarget) {
                  await scheduleCampaign(scheduleTarget.id, scheduleDateDraft);
                }
                setScheduleTarget(null);
              }}
              className="px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
            >
              Confirm schedule
            </button>
          </div>
        </div>
      </Modal>

      {/* Confirm Campaign Execution Modal */}
      <Modal
        open={Boolean(confirmExecuteCampaign)}
        onClose={() => setConfirmExecuteCampaign(null)}
        title="Dispatch campaign notifications"
        subtitle={confirmExecuteCampaign?.name}
        maxWidthClass="max-w-md"
      >
        {confirmExecuteCampaign && (
          <div className="space-y-4">
            <p className="text-sm text-[#1C302B] leading-relaxed">
              Send{' '}
              <span className="font-semibold">{confirmExecuteCampaign.name}</span>{' '}
              to eligible patients in{' '}
              <span className="font-semibold">
                {confirmExecuteCampaign.audience}
              </span>
              ?
            </p>
            <div className="rounded-xl bg-[#EFF6F1] border border-[#E3EBE5] p-3 text-xs text-[#82918A]">
              Generates in-app notifications for matching active patients who opted into clinic announcements (no SMS, WhatsApp, or external email).
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmExecuteCampaign(null)}
                className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium text-[#1C302B] hover:bg-[#EFF6F1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await executeCampaignNow(confirmExecuteCampaign.id);
                  setConfirmExecuteCampaign(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Send in-app notifications
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

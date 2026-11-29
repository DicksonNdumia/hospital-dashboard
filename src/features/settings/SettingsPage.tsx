import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Save, UserPlus, Shield, Clock, Stethoscope } from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { Avatar } from '../../components/ui/Avatar';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { Doctor, StaffRole } from '../../types/clinic';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SettingsPage() {
  const {
    settings,
    updateSettings,
    doctors,
    authUser,
    staffAccounts,
    auditLogs,
    toggleDoctorAvailability,
    registerDoctor,
    updateDoctorSchedule,
    registerStaffUser,
    toggleStaffActive,
    patients,
  } = useClinic();

  const isAdmin = authUser?.role === 'ADMIN';
  const [form, setForm] = useState(settings);

  // Staff / User Registration Modal
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('RECEPTIONIST');
  const [staffSpecialty, setStaffSpecialty] = useState('Family Medicine');
  const [staffRoom, setStaffRoom] = useState('Suite 115');
  const [linkPatientId, setLinkPatientId] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientDob, setPatientDob] = useState('');

  // Doctor Registration Modal
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docName, setDocName] = useState('');
  const [docSpecialty, setDocSpecialty] = useState('Family Medicine');
  const [docRoom, setDocRoom] = useState('Suite 114');
  const [docCapacity, setDocCapacity] = useState(10);

  // Doctor Working Hours Modal
  const [scheduleDoc, setScheduleDoc] = useState<Doctor | null>(null);
  const [scheduleDraft, setScheduleDraft] = useState<
    Array<{ dayOfWeek: number; startTime: string; endTime: string; isActive: boolean }>
  >([]);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const openWorkingHours = (doc: Doctor) => {
    const base = [1, 2, 3, 4, 5, 6, 0].map((dayOfWeek) => {
      const found = doc.schedules?.find((s) => s.dayOfWeek === dayOfWeek);
      return {
        dayOfWeek,
        startTime: found?.startTime ?? '08:30',
        endTime: found?.endTime ?? '17:00',
        isActive: found?.isActive ?? true,
      };
    });
    setScheduleDraft(base);
    setScheduleDoc(doc);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings(form);
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    await registerStaffUser({
      name: staffName,
      email: staffEmail,
      password: staffPassword,
      role: staffRole,
      specialty: staffRole === 'DOCTOR' ? staffSpecialty : undefined,
      room: staffRole === 'DOCTOR' ? staffRoom : undefined,
      patientId: staffRole === 'PATIENT' && linkPatientId ? linkPatientId : undefined,
      phone: staffRole === 'PATIENT' && !linkPatientId ? patientPhone : undefined,
      dateOfBirth: staffRole === 'PATIENT' && !linkPatientId ? patientDob : undefined,
    });
    setStaffModalOpen(false);
    setStaffName('');
    setStaffEmail('');
    setStaffPassword('');
    setLinkPatientId('');
    setPatientPhone('');
    setPatientDob('');
  };

  const handleCreateDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    await registerDoctor({
      name: docName,
      specialty: docSpecialty,
      room: docRoom,
      dailyCapacity: docCapacity,
    });
    setDocModalOpen(false);
    setDocName('');
  };

  return (
    <div className="space-y-5 max-w-6xl">
      <PageHeader
        title="Clinic Settings & Access"
        subtitle="Manage Northfield Family Clinic profile, provider schedules, staff roles, and security audit logs"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Clinic Profile */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="Clinic profile & scheduling defaults"
            subtitle="Core clinic contact details and portal booking confirmation policy"
          />
          <form onSubmit={handleSaveSettings} className="p-5 sm:p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Clinic name
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.clinicName}
                  onChange={(e) => setForm({ ...form, clinicName: e.target.value })}
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] disabled:bg-[#EFF6F1]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Reception email
                </label>
                <input
                  type="email"
                  disabled={!isAdmin}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] disabled:bg-[#EFF6F1]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Main phone line
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] tabular-nums disabled:bg-[#EFF6F1]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Clinic address
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] disabled:bg-[#EFF6F1]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Opening hours
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.openingHours}
                onChange={(e) => setForm({ ...form, openingHours: e.target.value })}
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] disabled:bg-[#EFF6F1]"
              />
            </div>

            <div className="pt-4 border-t border-[#E3EBE5] space-y-3">
              <h3 className="text-xs font-semibold text-[#82918A]">
                Workflow preferences
              </h3>

              <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-[#1C302B]">
                    24-hour pre-visit check-in flag
                  </p>
                  <p className="text-[11px] text-[#82918A]">
                    Highlight unconfirmed appointments 24h prior to visit
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={form.autoReminder24h}
                  onChange={(e) =>
                    setForm({ ...form, autoReminder24h: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#073C35]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-[#1C302B]">
                    Same-day arrival prompt
                  </p>
                  <p className="text-[11px] text-[#82918A]">
                    Track reminder timestamps on today's expected queue
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={form.autoReminder2h}
                  onChange={(e) =>
                    setForm({ ...form, autoReminder2h: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#073C35]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-[#1C302B]">
                    Require clinic approval for patient portal bookings
                  </p>
                  <p className="text-[11px] text-[#82918A]">
                    When enabled, self-booked patient requests start as SCHEDULED until staff confirm; otherwise CONFIRMED immediately
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={form.requirePatientBookingApproval ?? true}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      requirePatientBookingApproval: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-[#073C35]"
                />
              </label>
            </div>

            {isAdmin && (
              <div className="flex justify-end pt-3 border-t border-[#E3EBE5]">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save settings
                </button>
              </div>
            )}
          </form>
        </Card>

        {/* Providers & Working Hours */}
        <Card className="self-start">
          <CardHeader
            title="Doctors & availability"
            subtitle="Duty status & working hours"
            action={
              isAdmin ? (
                <button
                  type="button"
                  onClick={() => setDocModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-xl bg-[#DDF3E6] hover:bg-[#cbead7] text-[#073C35] text-xs font-semibold cursor-pointer transition-colors"
                >
                  + Doctor
                </button>
              ) : undefined
            }
          />
          <div className="p-5">
            {doctors.length === 0 ? (
              <EmptyState
                compact
                icon={Stethoscope}
                title="No doctors registered"
                description="Add a clinic physician to enable scheduling and lab requests."
              />
            ) : (
              <div className="divide-y divide-[#E3EBE5]">
                {doctors.map((doc) => {
                  const canEditDoc =
                    isAdmin ||
                    (authUser?.role === 'DOCTOR' && authUser.doctorId === doc.id);
                  return (
                    <div key={doc.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            name={doc.name}
                            src={doc.avatarUrl ?? undefined}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#1C302B] truncate">
                              {doc.name}
                            </p>
                            <p className="text-[11px] text-[#82918A] truncate">
                              {doc.specialty} · {doc.room}
                            </p>
                          </div>
                        </div>
                        {canEditDoc && (
                          <button
                            type="button"
                            onClick={() => toggleDoctorAvailability(doc.id)}
                            className="cursor-pointer shrink-0"
                          >
                            <StatusBadge
                              label={doc.availableToday ? 'On duty' : 'Off today'}
                              tone={doc.availableToday ? 'success' : 'neutral'}
                            />
                          </button>
                        )}
                      </div>
                      {canEditDoc && (
                        <button
                          type="button"
                          onClick={() => openWorkingHours(doc)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B6657] hover:underline cursor-pointer"
                        >
                          <Clock className="w-3 h-3" />
                          Manage working hours
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Admin-only Staff & RBAC Directory + Audit Log */}
      {isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader
              title="Staff accounts & roles"
              subtitle="Admin-controlled RBAC accounts for Staff, Lab Techs, Doctors, and Patients"
              action={
                <button
                  type="button"
                  onClick={() => setStaffModalOpen(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Register user
                </button>
              }
            />
            <div className="p-5 divide-y divide-[#E3EBE5]">
              {staffAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-[#1C302B] truncate">
                        {acc.name}
                      </span>
                      <StatusBadge
                        label={acc.role.replace(/_/g, ' ')}
                        tone={
                          acc.role === 'ADMIN'
                            ? 'info'
                            : acc.role === 'PATIENT'
                            ? 'warning'
                            : 'success'
                        }
                      />
                    </div>
                    <p className="text-[#82918A] truncate mt-0.5">
                      {acc.email}
                      {acc.patientName ? ` · Chart: ${acc.patientName}` : ''}
                    </p>
                  </div>
                  {acc.id !== authUser?.id && (
                    <button
                      type="button"
                      onClick={() => toggleStaffActive(acc.id, !acc.active)}
                      className="cursor-pointer shrink-0"
                    >
                      <StatusBadge
                        label={acc.active ? 'Active' : 'Suspended'}
                        tone={acc.active ? 'success' : 'danger'}
                      />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Security & audit trail"
              subtitle="Recent authenticated clinic mutations & role actions"
              action={<Shield className="w-4 h-4 text-[#0B6657]" />}
            />
            <div className="p-5 max-h-80 overflow-y-auto divide-y divide-[#E3EBE5]">
              {auditLogs.length === 0 ? (
                <EmptyState
                  compact
                  icon={Shield}
                  title="No audit events yet"
                  description="Authenticated staff and portal actions are logged automatically."
                />
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="py-2.5 first:pt-0 last:pb-0 text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#1C302B]">
                        {log.action}
                      </span>
                      <span className="text-[11px] text-[#82918A] tabular-nums">
                        {format(new Date(log.createdAt), 'MMM d, HH:mm')}
                      </span>
                    </div>
                    <p className="text-[#82918A] truncate">
                      {log.actorEmail} ({log.actorRole}) · {log.details || log.entityType}
                    </p>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Register Staff Account Modal */}
      <Modal
        open={staffModalOpen}
        onClose={() => setStaffModalOpen(false)}
        title="Register user account"
        subtitle="Admin-controlled RBAC user creation"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Full name
            </label>
            <input
              type="text"
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="e.g. Jordan Reyes"
              className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Email address
            </label>
            <input
              type="email"
              required
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              placeholder="jordan@northfieldclinic.org"
              className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Role
              </label>
              <select
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                className="cf-input w-full rounded-xl border border-[#E3EBE5] bg-white px-3 py-2 text-sm text-[#1C302B]"
              >
                <option value="RECEPTIONIST">RECEPTIONIST</option>
                <option value="DOCTOR">DOCTOR</option>
                <option value="LAB_TECHNICIAN">LAB_TECHNICIAN</option>
                <option value="PHARMACIST">PHARMACIST</option>
                <option value="PATIENT">PATIENT</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B]"
              />
            </div>
          </div>
          {staffRole === 'DOCTOR' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Specialty
                </label>
                <input
                  type="text"
                  value={staffSpecialty}
                  onChange={(e) => setStaffSpecialty(e.target.value)}
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Room / Suite
                </label>
                <input
                  type="text"
                  value={staffRoom}
                  onChange={(e) => setStaffRoom(e.target.value)}
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B]"
                />
              </div>
            </div>
          )}
          {staffRole === 'PATIENT' && (
            <div className="space-y-3 bg-[#EFF6F1] border border-[#E3EBE5] rounded-xl p-3">
              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1">
                  Link to existing patient chart (optional)
                </label>
                <select
                  value={linkPatientId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setLinkPatientId(pid);
                    const found = patients.find((p) => p.id === pid);
                    if (found) {
                      setStaffName(found.name);
                      setStaffEmail(found.email);
                    }
                  }}
                  className="cf-input w-full rounded-lg border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">Create new patient record automatically</option>
                  {patients
                    .filter((p) => !p.userId && p.status !== 'Archived')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.email})
                      </option>
                    ))}
                </select>
              </div>
              {!linkPatientId && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[#1C302B] mb-1">
                      Phone number
                    </label>
                    <input
                      type="tel"
                      value={patientPhone}
                      onChange={(e) => setPatientPhone(e.target.value)}
                      placeholder="+1 (555) 000-0000"
                      className="cf-input w-full rounded-lg border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#1C302B] mb-1">
                      Date of birth
                    </label>
                    <input
                      type="date"
                      value={patientDob}
                      onChange={(e) => setPatientDob(e.target.value)}
                      className="cf-input w-full rounded-lg border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStaffModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
            >
              Create account
            </button>
          </div>
        </form>
      </Modal>

      {/* Register Doctor Profile Modal */}
      <Modal
        open={docModalOpen}
        onClose={() => setDocModalOpen(false)}
        title="Register provider"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreateDoctor} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Provider name
            </label>
            <input
              type="text"
              required
              value={docName}
              onChange={(e) => setDocName(e.target.value)}
              placeholder="e.g. Dr. Clara Gomez"
              className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Specialty
              </label>
              <input
                type="text"
                required
                value={docSpecialty}
                onChange={(e) => setDocSpecialty(e.target.value)}
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Room
              </label>
              <input
                type="text"
                required
                value={docRoom}
                onChange={(e) => setDocRoom(e.target.value)}
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Daily slot capacity
            </label>
            <input
              type="number"
              min={1}
              max={40}
              value={docCapacity}
              onChange={(e) => setDocCapacity(Number(e.target.value))}
              className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDocModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
            >
              Add provider
            </button>
          </div>
        </form>
      </Modal>

      {/* Doctor Working Hours Modal */}
      <Modal
        open={Boolean(scheduleDoc)}
        onClose={() => setScheduleDoc(null)}
        title="Working hours"
        subtitle={scheduleDoc?.name}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3">
          {scheduleDraft.map((row, idx) => (
            <div
              key={row.dayOfWeek}
              className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-[#E3EBE5] last:border-0"
            >
              <label className="flex items-center gap-2 w-20 font-medium text-[#1C302B]">
                <input
                  type="checkbox"
                  checked={row.isActive}
                  onChange={(e) => {
                    const next = [...scheduleDraft];
                    next[idx] = { ...row, isActive: e.target.checked };
                    setScheduleDraft(next);
                  }}
                  className="accent-[#073C35]"
                />
                {DAY_NAMES[row.dayOfWeek]}
              </label>

              <div className="flex items-center gap-1.5 tabular-nums">
                <input
                  type="time"
                  disabled={!row.isActive}
                  value={row.startTime}
                  onChange={(e) => {
                    const next = [...scheduleDraft];
                    next[idx] = { ...row, startTime: e.target.value };
                    setScheduleDraft(next);
                  }}
                  className="cf-input rounded-lg border border-[#E3EBE5] px-2 py-1 text-xs disabled:opacity-45"
                />
                <span className="text-[#82918A]">–</span>
                <input
                  type="time"
                  disabled={!row.isActive}
                  value={row.endTime}
                  onChange={(e) => {
                    const next = [...scheduleDraft];
                    next[idx] = { ...row, endTime: e.target.value };
                    setScheduleDraft(next);
                  }}
                  className="cf-input rounded-lg border border-[#E3EBE5] px-2 py-1 text-xs disabled:opacity-45"
                />
              </div>
            </div>
          ))}

          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={() => setScheduleDoc(null)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (scheduleDoc) {
                  await updateDoctorSchedule(scheduleDoc.id, scheduleDraft);
                }
                setScheduleDoc(null);
              }}
              className="px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
            >
              Save hours
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  X,
  Phone,
  Mail,
  Calendar,
  MessageSquare,
  Edit3,
  Archive,
  Plus,
  Save,
  FlaskConical,
  KeyRound,
  Download,
  HeartPulse,
  ShieldCheck,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { LabPriority } from '../../types/clinic';
import { Avatar } from '../ui/Avatar';
import { Modal } from '../ui/Modal';
import {
  HealthProfileTab,
  HealthProfileWorkspace,
} from '../../features/health/HealthProfileWorkspace';

export function PatientProfileDrawer() {
  const {
    profilePatientId,
    setProfilePatientId,
    getPatientById,
    getDoctorById,
    appointments,
    authUser,
    openPatientModal,
    openAppointmentModal,
    openConversationForPatient,
    updatePatientNotes,
    archivePatient,
    provisionPatientPortalAccount,
    labTests,
    labOrders,
    createLabOrder,
    downloadLabReport,
    setActiveRoute,
  } = useClinic();

  const patient = profilePatientId ? getPatientById(profilePatientId) : undefined;
  const [notesDraft, setNotesDraft] = useState('');
  const [confirmArchive, setConfirmArchive] = useState(false);

  // Quick Order Lab state
  const [showLabForm, setShowLabForm] = useState(false);
  const [labTestId, setLabTestId] = useState('');
  const [labPriority, setLabPriority] = useState<LabPriority>('ROUTINE');
  const [labIndication, setLabIndication] = useState('');

  // Quick Portal Activation state
  const [showPortalForm, setShowPortalForm] = useState(false);
  const [portalPassword, setPortalPassword] = useState('');

  // Clinical Health Profile & Verification modal
  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [healthModalTab, setHealthModalTab] = useState<HealthProfileTab>('health');

  useEffect(() => {
    if (patient) {
      setNotesDraft(patient.notes);
      setConfirmArchive(false);
      setShowLabForm(false);
      setShowPortalForm(false);
      setPortalPassword('');
      setLabIndication('');
      setLabTestId(labTests[0]?.id ?? '');
      setHealthModalOpen(false);
      setHealthModalTab('health');
    }
  }, [patient, labTests]);

  if (!patient) return null;

  const doctor = patient.assignedDoctorId
    ? getDoctorById(patient.assignedDoctorId)
    : undefined;
  const canManageAdminOrReception =
    authUser?.role === 'ADMIN' || authUser?.role === 'RECEPTIONIST';
  const canOrderLab =
    authUser?.role === 'DOCTOR' || authUser?.role === 'ADMIN';
  const canAccessHealthProfile =
    authUser?.role === 'DOCTOR' || authUser?.role === 'ADMIN';

  const patientAppointments = appointments
    .filter((a) => a.patientId === patient.id)
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));

  const patientLabOrders = labOrders.filter((o) => o.patientId === patient.id);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#073C35]/25 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Patient profile for ${patient.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) setProfilePatientId(null);
      }}
    >
      <div className="w-full max-w-md bg-white h-full border-l border-[#E3EBE5] shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E3EBE5] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar name={patient.name} bgColor={patient.avatarColor} size="lg" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#1C302B] truncate">
                {patient.name}
              </h2>
              <p className="text-xs text-[#82918A] truncate">
                {patient.status} · DOB {patient.dateOfBirth}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setProfilePatientId(null)}
            aria-label="Close profile drawer"
            className="p-2 rounded-xl text-[#82918A] hover:text-[#1C302B] hover:bg-[#EFF6F1] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() =>
                openAppointmentModal({
                  mode: 'create',
                  defaultPatientId: patient.id,
                  defaultDoctorId: patient.assignedDoctorId ?? undefined,
                })
              }
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Book visit
            </button>
            <button
              type="button"
              onClick={async () => {
                setProfilePatientId(null);
                await openConversationForPatient(patient.id);
              }}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#E3EBE5] hover:bg-[#DDF3E6] text-[#073C35] text-xs font-medium transition-colors cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Message
            </button>
            {canManageAdminOrReception && (
              <button
                type="button"
                onClick={() => openPatientModal({ mode: 'edit', patient })}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#E3EBE5] hover:bg-[#EFF6F1] text-[#1C302B] text-xs font-medium transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit
              </button>
            )}
          </div>

          <div className="space-y-2.5 text-sm border-t border-[#E3EBE5] pt-5">
            <h3 className="text-xs font-semibold text-[#82918A]">Contact & coverage</h3>
            <div className="flex items-center gap-2.5 text-xs text-[#1C302B]">
              <Phone className="w-3.5 h-3.5 text-[#82918A]" />
              <span className="tabular-nums">{patient.phone}</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-[#1C302B]">
              <Mail className="w-3.5 h-3.5 text-[#82918A]" />
              <span>{patient.email}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
              <div>
                <p className="text-[#82918A]">Primary doctor</p>
                <p className="font-medium text-[#1C302B] mt-0.5">
                  {doctor?.name ?? 'Unassigned'}
                </p>
              </div>
              <div>
                <p className="text-[#82918A]">Insurance</p>
                <p className="font-medium text-[#1C302B] mt-0.5">
                  {patient.insuranceProvider} · <span className="font-mono">{patient.memberId}</span>
                </p>
              </div>
            </div>
            {patient.tags.length > 0 && (
              <div className="pt-2 text-xs text-[#82918A]">
                Tags: <span className="text-[#1C302B]">{patient.tags.join(' · ')}</span>
              </div>
            )}
          </div>

          {/* Clinical Health Profile & Verification (Doctors & Admin) */}
          {canAccessHealthProfile && (
            <div className="space-y-2.5 border-t border-[#E3EBE5] pt-5">
              <div className="rounded-2xl border border-[#C5E8D4] bg-[#DDF3E6]/45 p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-[#073C35] text-[#20B875] flex items-center justify-center shrink-0">
                      <HeartPulse className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-[#1C302B]">
                        Clinical Health Profile
                      </h3>
                      <p className="text-[11px] text-[#0B6657]">
                        Verify blood group, allergies, vitals, & notes
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setHealthModalTab('health');
                      setHealthModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-[11px] font-medium cursor-pointer shrink-0"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Review & Verify
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'health', label: 'Allergies & Conditions' },
                      { id: 'measurements', label: 'Vitals & BMI' },
                      { id: 'history', label: 'History & Notes' },
                    ] as const
                  ).map((quick) => (
                    <button
                      key={quick.id}
                      type="button"
                      onClick={() => {
                        setHealthModalTab(quick.id);
                        setHealthModalOpen(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#E3EBE5] hover:bg-[#EFF6F1] text-[11px] font-medium text-[#1C302B] cursor-pointer"
                    >
                      {quick.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Editable Clinical Notes */}
          <div className="space-y-2 border-t border-[#E3EBE5] pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#82918A]">Patient notes</h3>
              <button
                type="button"
                onClick={() => updatePatientNotes(patient.id, notesDraft)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0B6657] hover:text-[#073C35] cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save notes
              </button>
            </div>
            <textarea
              rows={3}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              className="w-full rounded-xl border border-[#E3EBE5] bg-[#EFF6F1]/50 px-3 py-2 text-xs text-[#1C302B] focus:outline-none focus:border-[#0B6657]"
            />
          </div>

          {/* Patient Portal Access Linking */}
          {canManageAdminOrReception && (
            <div className="space-y-2.5 border-t border-[#E3EBE5] pt-5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#82918A] flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#0B6657]" />
                  Patient portal access
                </h3>
                {patient.userId ? (
                  <span className="text-xs font-semibold text-[#0B6657]">
                    Active
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowPortalForm((prev) => !prev)}
                    className="text-xs font-medium text-[#0B6657] hover:underline cursor-pointer"
                  >
                    {showPortalForm ? 'Cancel' : 'Enable portal login'}
                  </button>
                )}
              </div>
              {showPortalForm && !patient.userId && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await provisionPatientPortalAccount(patient.id, portalPassword);
                    setShowPortalForm(false);
                    setPortalPassword('');
                  }}
                  className="bg-[#EFF6F1] border border-[#E3EBE5] rounded-xl p-3 space-y-2"
                >
                  <p className="text-[11px] text-[#82918A]">
                    Creates a linked PATIENT login for <span className="font-medium text-[#1C302B]">{patient.email}</span>.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={portalPassword}
                      onChange={(e) => setPortalPassword(e.target.value)}
                      placeholder="Set initial password (min 8 chars)"
                      className="flex-1 rounded-lg border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-[#073C35] text-white text-xs font-medium cursor-pointer"
                    >
                      Enable
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Laboratory Orders & Quick Request */}
          <div className="space-y-3 border-t border-[#E3EBE5] pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#82918A] flex items-center gap-1.5">
                <FlaskConical className="w-3.5 h-3.5 text-[#0B6657]" />
                Laboratory orders ({patientLabOrders.length})
              </h3>
              {canOrderLab && (
                <button
                  type="button"
                  onClick={() => setShowLabForm((prev) => !prev)}
                  className="text-xs font-medium text-[#0B6657] hover:underline cursor-pointer"
                >
                  {showLabForm ? 'Close form' : '+ Order lab test'}
                </button>
              )}
            </div>

            {showLabForm && canOrderLab && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!labTestId) return;
                  await createLabOrder({
                    patientId: patient.id,
                    doctorId:
                      authUser?.doctorId ?? patient.assignedDoctorId ?? undefined,
                    labTestId,
                    priority: labPriority,
                    clinicalIndication: labIndication.trim(),
                  });
                  setShowLabForm(false);
                  setLabIndication('');
                }}
                className="bg-[#EFF6F1] border border-[#E3EBE5] rounded-xl p-3 space-y-2.5"
              >
                <div className="grid grid-cols-3 gap-2">
                  <select
                    required
                    value={labTestId}
                    onChange={(e) => setLabTestId(e.target.value)}
                    className="col-span-2 rounded-lg border border-[#E3EBE5] bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="">Select test...</option>
                    {labTests.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.code} — {t.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={labPriority}
                    onChange={(e) =>
                      setLabPriority(e.target.value as LabPriority)
                    }
                    className="rounded-lg border border-[#E3EBE5] bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="ROUTINE">ROUTINE</option>
                    <option value="URGENT">URGENT</option>
                    <option value="STAT">STAT</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={labIndication}
                  onChange={(e) => setLabIndication(e.target.value)}
                  placeholder="Clinical indication..."
                  className="w-full rounded-lg border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-[#073C35] text-white text-xs font-medium cursor-pointer"
                  >
                    Submit lab order
                  </button>
                </div>
              </form>
            )}

            {patientLabOrders.length > 0 && (
              <div className="divide-y divide-[#E3EBE5] border border-[#E3EBE5] rounded-xl overflow-hidden">
                {patientLabOrders.slice(0, 5).map((ord) => (
                  <div
                    key={ord.id}
                    className="p-2.5 bg-white flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#1C302B] truncate">
                        {ord.labTest.name}{' '}
                        <span className="font-mono text-[11px] text-[#82918A]">
                          ({ord.orderNumber})
                        </span>
                      </p>
                      <p className="text-[11px] text-[#0B6657] font-medium">
                        {ord.status.replace(/_/g, ' ')}
                      </p>
                    </div>
                    {ord.reports[0] ? (
                      <button
                        type="button"
                        onClick={() =>
                          downloadLabReport(
                            ord.reports[0].id,
                            ord.reports[0].originalFileName
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E3EBE5] hover:bg-[#DDF3E6] text-[11px] font-medium text-[#073C35] cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        PDF
                      </button>
                    ) : canOrderLab ? (
                      <button
                        type="button"
                        onClick={() => {
                          setProfilePatientId(null);
                          setActiveRoute('laboratory');
                        }}
                        className="text-[11px] font-medium text-[#0B6657] hover:underline cursor-pointer"
                      >
                        Open Lab
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Visit & Consultation History */}
          <div className="space-y-3 border-t border-[#E3EBE5] pt-5">
            <h3 className="text-xs font-semibold text-[#82918A]">
              Visit & consultation history ({patientAppointments.length})
            </h3>
            {patientAppointments.length === 0 ? (
              <p className="text-xs text-[#82918A] py-4 text-center border border-dashed border-[#E3EBE5] rounded-xl">
                No appointments recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[#E3EBE5] border border-[#E3EBE5] rounded-xl overflow-hidden">
                {patientAppointments.map((apt) => {
                  const doc = getDoctorById(apt.doctorId);
                  return (
                    <div
                      key={apt.id}
                      className="p-3 bg-white hover:bg-[#EFF6F1]/60 transition-colors space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-medium text-[#1C302B]">
                          <Calendar className="w-3.5 h-3.5 text-[#0B6657] shrink-0" />
                          <span className="tabular-nums">
                            {apt.date} · {apt.time}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            openAppointmentModal({ mode: 'edit', appointment: apt })
                          }
                          className="text-xs font-medium text-[#0B6657] hover:underline shrink-0 cursor-pointer"
                        >
                          {apt.visit?.flowStatus ?? apt.status}
                        </button>
                      </div>
                      <p className="text-xs text-[#82918A]">
                        {apt.category} · {doc?.name ?? 'Doctor'}
                        {apt.visit?.waitingMinutes != null
                          ? ` · Wait ${apt.visit.waitingMinutes}m`
                          : ''}
                      </p>
                      {apt.consultation?.diagnosis && (
                        <p className="text-[11px] text-[#1C302B] bg-[#DDF3E6]/60 rounded-lg px-2 py-1 mt-1">
                          Dx: {apt.consultation.diagnosis}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer Archive (Soft archive only) */}
        {canManageAdminOrReception && patient.status !== 'Archived' && (
          <div className="px-6 py-4 border-t border-[#E3EBE5] bg-[#EFF6F1]/60">
            {confirmArchive ? (
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#1C302B]">
                  Archive this patient record?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmArchive(false)}
                    className="px-3 py-1.5 rounded-lg border border-[#E3EBE5] bg-white text-xs font-medium text-[#1C302B] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await archivePatient(patient.id);
                      setConfirmArchive(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                  >
                    Confirm archive
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmArchive(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#82918A] hover:text-[#1C302B] cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                Archive patient record
              </button>
            )}
          </div>
        )}
      </div>

      {canAccessHealthProfile && (
        <Modal
          open={healthModalOpen}
          onClose={() => setHealthModalOpen(false)}
          title={`Clinical Health Profile · ${patient.name}`}
          subtitle={`DOB ${patient.dateOfBirth} · Verify patient-reported details, record vitals, and author clinical notes`}
          maxWidthClass="max-w-5xl"
        >
          <HealthProfileWorkspace
            patientId={patient.id}
            mode="clinician"
            initialTab={healthModalTab}
          />
        </Modal>
      )}
    </div>
  );
}

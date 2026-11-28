import React, { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  FlaskConical,
  HeartPulse,
  Pill,
  Plus,
  Save,
  Search,
  Stethoscope,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import {
  CertificateTemplateType,
  ClinicalVisitBundle,
  LabPriority,
  Prescription,
} from '../../types/clinic';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import {
  StatusBadge,
  flowStatusTone,
  prescriptionStatusTone,
} from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';

interface RxDraftItem {
  medicineId: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantityPrescribed: number;
  instructions: string;
}

export function ConsultationsPage() {
  const {
    authUser,
    consultationsList,
    medicines,
    labTests,
    certificateTemplates,
    setProfilePatientId,
    saveVisitConsultation,
    createPrescription,
    updateDoctorPrescription,
    downloadPrescriptionPdf,
    createLabOrder,
    issueMedicalCertificate,
    downloadMedicalCertificate,
  } = useClinic();

  const isDoctor = authUser?.role === 'DOCTOR';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'seen' | 'all'>('active');
  const [selectedVisitId, setSelectedVisitId] = useState<string>('');

  // Consultation form draft
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [followUpPlan, setFollowUpPlan] = useState('');

  // Issue Prescription Modal
  const [rxModalVisit, setRxModalVisit] = useState<ClinicalVisitBundle | null>(null);
  const [rxNotes, setRxNotes] = useState('');
  const [rxItems, setRxItems] = useState<RxDraftItem[]>([
    {
      medicineId: '',
      medicineName: '',
      dosage: '',
      frequency: 'Twice daily',
      duration: '5 days',
      quantityPrescribed: 10,
      instructions: 'Take after meals',
    },
  ]);

  // Quick Lab Order Modal
  const [labModalVisit, setLabModalVisit] = useState<ClinicalVisitBundle | null>(null);
  const [labTestId, setLabTestId] = useState('');
  const [labPriority, setLabPriority] = useState<LabPriority>('ROUTINE');
  const [labIndication, setLabIndication] = useState('');

  // Quick Medical Certificate Modal
  const [certModalVisit, setCertModalVisit] = useState<ClinicalVisitBundle | null>(null);
  const [certTemplate, setCertTemplate] = useState<CertificateTemplateType>('SICK_LEAVE');
  const [certTitle, setCertTitle] = useState('Medical Certificate for Sick Leave');
  const [certRestDays, setCertRestDays] = useState<number>(2);
  const [certFrom, setCertFrom] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [certTo, setCertTo] = useState(
    format(new Date(Date.now() + 86400000), 'yyyy-MM-dd')
  );
  const [certStatement, setCertStatement] = useState('');
  const [certSignature, setCertSignature] = useState(authUser?.name ?? '');

  const filteredVisits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return consultationsList.filter((v) => {
      if (statusFilter === 'active' && v.flowStatus === 'SEEN') return false;
      if (statusFilter === 'seen' && v.flowStatus !== 'SEEN') return false;
      if (q) {
        return (
          v.patient.name.toLowerCase().includes(q) ||
          v.doctor.name.toLowerCase().includes(q) ||
          (v.queueEntry?.queueNumber ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [consultationsList, search, statusFilter]);

  const selectedVisit = useMemo(
    () =>
      consultationsList.find((v) => v.id === selectedVisitId) ?? filteredVisits[0] ?? null,
    [consultationsList, selectedVisitId, filteredVisits]
  );

  useEffect(() => {
    if (!selectedVisit) return;
    setChiefComplaint(selectedVisit.consultation?.chiefComplaint ?? selectedVisit.queueEntry?.reason ?? '');
    setClinicalNotes(selectedVisit.consultation?.clinicalNotes ?? '');
    setDiagnosis(selectedVisit.consultation?.diagnosis ?? '');
    setFollowUpPlan(selectedVisit.consultation?.followUpPlan ?? '');
  }, [selectedVisit?.id]);

  const openCertModal = (visit: ClinicalVisitBundle) => {
    const tpl = certificateTemplates.find((t) => t.type === 'SICK_LEAVE');
    setCertTemplate('SICK_LEAVE');
    setCertTitle(tpl?.defaultTitle ?? 'Medical Certificate for Sick Leave');
    setCertStatement(
      tpl?.defaultStatement ??
        'Following clinical examination at the clinic, the patient is medically advised to rest.'
    );
    setCertRestDays(2);
    setCertFrom(format(new Date(), 'yyyy-MM-dd'));
    setCertTo(format(new Date(Date.now() + 86400000), 'yyyy-MM-dd'));
    setCertSignature(authUser?.name ?? '');
    setCertModalVisit(visit);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Clinical Consultations"
        subtitle="Manage active scheduled and walk-in consultations, issue prescriptions, order lab tests, and sign medical certificates"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Visit List */}
        <Card className="self-start">
          <div className="p-4 border-b border-[#E3EBE5] space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-[#82918A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search patient or queue #..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-[#E3EBE5] text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-1 bg-[#EFF6F1] p-1 rounded-xl">
              {(
                [
                  ['active', 'Active'],
                  ['seen', 'Completed'],
                  ['all', 'All'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStatusFilter(id)}
                  className={`py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                    statusFilter === id ? 'bg-white text-[#073C35] shadow-xs' : 'text-[#52655E]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredVisits.length === 0 ? (
            <EmptyState
              compact
              icon={Stethoscope}
              title="No matching consultations"
              description="Checked-in appointments and walk-in visits appear here."
            />
          ) : (
            <div className="divide-y divide-[#E3EBE5] max-h-[600px] overflow-y-auto">
              {filteredVisits.map((v) => {
                const isSelected = selectedVisit?.id === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVisitId(v.id)}
                    className={`w-full text-left px-4 py-3 text-xs transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#DDF3E6]/60' : 'hover:bg-[#EFF6F1]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#1C302B] truncate">
                        {v.patient.name}
                      </span>
                      <StatusBadge
                        label={v.flowStatus.replace(/_/g, ' ')}
                        tone={flowStatusTone(v.flowStatus)}
                      />
                    </div>
                    <p className="text-[#52655E] mt-1 truncate">
                      {v.queueEntry ? `${v.queueEntry.queueNumber} · ` : ''}
                      {v.isWalkIn ? 'Walk-in' : `Appt ${v.appointment?.time ?? ''}`} ·{' '}
                      {v.doctor.name}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* Consultation Workspace */}
        <div className="lg:col-span-2 space-y-4">
          {!selectedVisit ? (
            <Card>
              <EmptyState
                icon={Stethoscope}
                title="Select a patient visit"
                description="Choose an active or completed visit from the list to document clinical findings, prescribe medications, or issue medical certificates."
              />
            </Card>
          ) : (
            <>
              <Card padding="md" className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E3EBE5]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-[#1C302B]">
                        {selectedVisit.patient.name}
                      </h2>
                      <StatusBadge
                        label={selectedVisit.flowStatus.replace(/_/g, ' ')}
                        tone={flowStatusTone(selectedVisit.flowStatus)}
                      />
                      {selectedVisit.queueEntry && (
                        <span className="font-mono text-xs font-semibold text-[#073C35] bg-[#EFF6F1] px-2 py-0.5 rounded-lg">
                          {selectedVisit.queueEntry.queueNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#82918A] mt-0.5">
                      DOB: {selectedVisit.patient.dateOfBirth} · {selectedVisit.patient.phone} ·{' '}
                      {selectedVisit.doctor.name} ({selectedVisit.doctor.room})
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setProfilePatientId(selectedVisit.patientId)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium cursor-pointer"
                    >
                      <HeartPulse className="w-3.5 h-3.5 text-[#0B6657]" />
                      Health Profile
                    </button>
                    {isDoctor && (
                      <>
                        <button
                          type="button"
                          onClick={() => setRxModalVisit(selectedVisit)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                        >
                          <Pill className="w-3.5 h-3.5" />
                          Prescribe
                        </button>
                        <button
                          type="button"
                          onClick={() => openCertModal(selectedVisit)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium cursor-pointer"
                        >
                          <FileCheck2 className="w-3.5 h-3.5 text-[#0B6657]" />
                          Certificate
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLabTestId(labTests.find((t) => t.active)?.id ?? '');
                            setLabPriority('ROUTINE');
                            setLabIndication(chiefComplaint || '');
                            setLabModalVisit(selectedVisit);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium cursor-pointer"
                        >
                          <FlaskConical className="w-3.5 h-3.5 text-[#0B6657]" />
                          Order Lab
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await saveVisitConsultation(selectedVisit.id, {
                      chiefComplaint,
                      clinicalNotes,
                      diagnosis,
                      followUpPlan,
                    });
                  }}
                  className="space-y-3 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-[#1C302B] mb-1">
                        Chief Complaint
                      </label>
                      <input
                        type="text"
                        value={chiefComplaint}
                        onChange={(e) => setChiefComplaint(e.target.value)}
                        className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#1C302B] mb-1">
                        Assessment / Diagnosis
                      </label>
                      <input
                        type="text"
                        value={diagnosis}
                        onChange={(e) => setDiagnosis(e.target.value)}
                        className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-medium text-[#1C302B] mb-1">
                      Clinical Examination & Notes
                    </label>
                    <textarea
                      rows={3}
                      value={clinicalNotes}
                      onChange={(e) => setClinicalNotes(e.target.value)}
                      className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#1C302B] mb-1">
                      Follow-Up & Treatment Plan
                    </label>
                    <input
                      type="text"
                      value={followUpPlan}
                      onChange={(e) => setFollowUpPlan(e.target.value)}
                      className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save Notes
                    </button>
                    {selectedVisit.flowStatus !== 'SEEN' && (
                      <button
                        type="button"
                        onClick={() =>
                          saveVisitConsultation(selectedVisit.id, {
                            chiefComplaint,
                            clinicalNotes,
                            diagnosis,
                            followUpPlan,
                            completeVisit: true,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Complete Consultation
                      </button>
                    )}
                  </div>
                </form>
              </Card>

              {/* Visit Prescriptions & Certificates */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card>
                  <CardHeader
                    title="Visit Prescriptions"
                    subtitle={`${selectedVisit.prescriptions.length} prescription(s)`}
                  />
                  {selectedVisit.prescriptions.length === 0 ? (
                    <EmptyState
                      compact
                      icon={Pill}
                      title="No prescriptions issued"
                      description="Use Prescribe above to send medications to the pharmacy."
                    />
                  ) : (
                    <div className="divide-y divide-[#E3EBE5]">
                      {selectedVisit.prescriptions.map((rx) => (
                        <div key={rx.id} className="p-4 text-xs space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-[#073C35]">
                              {rx.prescriptionNumber}
                            </span>
                            <StatusBadge
                              label={rx.status.replace(/_/g, ' ')}
                              tone={prescriptionStatusTone(rx.status)}
                            />
                          </div>
                          {rx.pharmacistConcern && (
                            <div className="rounded-lg bg-[#FFF2D7] border border-[#F6DFB0] p-2 text-[#8C5A00]">
                              <p className="font-semibold">Pharmacist Concern:</p>
                              <p>{rx.pharmacistConcern}</p>
                              {isDoctor && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDoctorPrescription(rx.id, { resolveConcern: true })
                                  }
                                  className="mt-1 underline font-semibold cursor-pointer"
                                >
                                  Mark concern resolved
                                </button>
                              )}
                            </div>
                          )}
                          <ul className="space-y-1 text-[#52655E]">
                            {rx.items.map((it) => (
                              <li key={it.id}>
                                • <strong className="text-[#1C302B]">{it.medicineName}</strong>{' '}
                                ({it.dosage}, {it.frequency}, qty {it.quantityPrescribed})
                              </li>
                            ))}
                          </ul>
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                downloadPrescriptionPdf(rx.id, `${rx.prescriptionNumber}.pdf`)
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B6657] hover:underline cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              PDF
                            </button>
                            {isDoctor &&
                              (rx.status === 'PENDING' || rx.status === 'UNDER_REVIEW') && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDoctorPrescription(rx.id, { status: 'CANCELLED' })
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9F2D28] hover:underline cursor-pointer"
                                >
                                  <XCircle className="w-3 h-3" />
                                  Cancel Rx
                                </button>
                              )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card>
                  <CardHeader
                    title="Medical Certificates"
                    subtitle={`${selectedVisit.medicalCertificates.length} certificate(s)`}
                  />
                  {selectedVisit.medicalCertificates.length === 0 ? (
                    <EmptyState
                      compact
                      icon={FileCheck2}
                      title="No certificates issued"
                      description="Issued certificates are signed and archived as PDFs."
                    />
                  ) : (
                    <div className="divide-y divide-[#E3EBE5]">
                      {selectedVisit.medicalCertificates.map((cert) => (
                        <div
                          key={cert.id}
                          className="p-4 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-mono font-semibold text-[#073C35]">
                              {cert.certificateNumber}
                            </p>
                            <p className="font-medium text-[#1C302B] truncate">{cert.title}</p>
                            <p className="text-[#82918A] text-[11px]">
                              Issued {cert.issueDate}
                              {cert.restDays ? ` · ${cert.restDays} rest day(s)` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              downloadMedicalCertificate(
                                cert.id,
                                `${cert.certificateNumber}.pdf`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#DDF3E6] text-[#073C35] font-medium cursor-pointer shrink-0"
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
            </>
          )}
        </div>
      </div>

      {/* Issue Prescription Modal */}
      <Modal
        open={Boolean(rxModalVisit)}
        onClose={() => setRxModalVisit(null)}
        title={`Issue Prescription · ${rxModalVisit?.patient.name ?? ''}`}
        subtitle="Select medicines from pharmacy stock or specify custom regimen"
        maxWidthClass="max-w-2xl"
      >
        {rxModalVisit && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await createPrescription({
                patientId: rxModalVisit.patientId,
                visitId: rxModalVisit.id,
                consultationId: rxModalVisit.consultation?.id ?? null,
                appointmentId: rxModalVisit.appointmentId ?? null,
                notes: rxNotes,
                items: rxItems.map((it) => ({
                  ...it,
                  medicineId: it.medicineId || null,
                  quantityPrescribed: Number(it.quantityPrescribed) || 1,
                })),
              });
              setRxModalVisit(null);
            }}
            className="space-y-4 text-xs"
          >
            <div className="space-y-3">
              {rxItems.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl border border-[#E3EBE5] bg-[#EFF6F1]/40 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#073C35]">Medication #{idx + 1}</span>
                    {rxItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setRxItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-[#9F2D28] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium mb-1">
                        Pharmacy Inventory Item
                      </label>
                      <select
                        value={item.medicineId}
                        onChange={(e) => {
                          const med = medicines.find((m) => m.id === e.target.value);
                          setRxItems((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    medicineId: e.target.value,
                                    medicineName: med ? `${med.name}` : row.medicineName,
                                    dosage: med ? med.strength : row.dosage,
                                  }
                                : row
                            )
                          );
                        }}
                        className="w-full rounded-xl border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="">Custom / External medicine...</option>
                        {medicines
                          .filter((m) => m.active)
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({m.strength}) — {m.availableStock} avail
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium mb-1">
                        Medication Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={item.medicineName}
                        onChange={(e) =>
                          setRxItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, medicineName: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Medication name"
                        className="w-full rounded-xl border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium mb-1">Dosage *</label>
                      <input
                        type="text"
                        required
                        value={item.dosage}
                        onChange={(e) =>
                          setRxItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, dosage: e.target.value } : row
                            )
                          )
                        }
                        placeholder="e.g. 500mg"
                        className="w-full rounded-xl border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium mb-1">Frequency *</label>
                      <input
                        type="text"
                        required
                        value={item.frequency}
                        onChange={(e) =>
                          setRxItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, frequency: e.target.value } : row
                            )
                          )
                        }
                        className="w-full rounded-xl border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium mb-1">Duration *</label>
                      <input
                        type="text"
                        required
                        value={item.duration}
                        onChange={(e) =>
                          setRxItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, duration: e.target.value } : row
                            )
                          )
                        }
                        className="w-full rounded-xl border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium mb-1">Quantity *</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={item.quantityPrescribed}
                        onChange={(e) =>
                          setRxItems((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, quantityPrescribed: Number(e.target.value) }
                                : row
                            )
                          )
                        }
                        className="w-full rounded-xl border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium mb-1">
                        Instructions
                      </label>
                      <input
                        type="text"
                        value={item.instructions}
                        onChange={(e) =>
                          setRxItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, instructions: e.target.value } : row
                            )
                          )
                        }
                        className="w-full rounded-xl border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setRxItems((prev) => [
                  ...prev,
                  {
                    medicineId: '',
                    medicineName: '',
                    dosage: '',
                    frequency: 'Twice daily',
                    duration: '5 days',
                    quantityPrescribed: 10,
                    instructions: 'Take after meals',
                  },
                ])
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E3EBE5] hover:bg-[#EFF6F1] text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Another Medication
            </button>

            <div>
              <label className="block text-xs font-medium mb-1">
                Prescription Notes for Pharmacist & Patient
              </label>
              <input
                type="text"
                value={rxNotes}
                onChange={(e) => setRxNotes(e.target.value)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E3EBE5]">
              <button
                type="button"
                onClick={() => setRxModalVisit(null)}
                className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
              >
                Send to Pharmacy
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Quick Lab Order Modal */}
      <Modal
        open={Boolean(labModalVisit)}
        onClose={() => setLabModalVisit(null)}
        title={`Order Laboratory Test · ${labModalVisit?.patient.name ?? ''}`}
        maxWidthClass="max-w-md"
      >
        {labModalVisit && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await createLabOrder({
                patientId: labModalVisit.patientId,
                doctorId: labModalVisit.doctorId,
                appointmentId: labModalVisit.appointmentId ?? null,
                labTestId,
                priority: labPriority,
                clinicalIndication: labIndication,
              });
              setLabModalVisit(null);
            }}
            className="space-y-4 text-xs"
          >
            <div>
              <label className="block font-medium mb-1">Laboratory Test *</label>
              <select
                required
                value={labTestId}
                onChange={(e) => setLabTestId(e.target.value)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
              >
                <option value="">Select test...</option>
                {labTests
                  .filter((t) => t.active)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} · {t.name} ({t.sampleType})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Priority</label>
              <select
                value={labPriority}
                onChange={(e) => setLabPriority(e.target.value as LabPriority)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
              >
                <option value="ROUTINE">Routine</option>
                <option value="URGENT">Urgent</option>
                <option value="STAT">STAT</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Clinical Indication</label>
              <input
                type="text"
                value={labIndication}
                onChange={(e) => setLabIndication(e.target.value)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLabModalVisit(null)}
                className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
              >
                Create Lab Request
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Quick Medical Certificate Modal */}
      <Modal
        open={Boolean(certModalVisit)}
        onClose={() => setCertModalVisit(null)}
        title={`Issue Medical Certificate · ${certModalVisit?.patient.name ?? ''}`}
        subtitle="Signed certificates are immutable and stored securely as official PDFs"
        maxWidthClass="max-w-lg"
      >
        {certModalVisit && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await issueMedicalCertificate({
                patientId: certModalVisit.patientId,
                visitId: certModalVisit.id,
                consultationId: certModalVisit.consultation?.id ?? null,
                appointmentId: certModalVisit.appointmentId ?? null,
                templateType: certTemplate,
                title: certTitle,
                consultationDate: format(new Date(), 'yyyy-MM-dd'),
                restDays: certTemplate === 'SICK_LEAVE' || certTemplate === 'SCHOOL_EXCUSE' ? certRestDays : null,
                absenceFrom: certFrom || null,
                absenceTo: certTo || null,
                medicalStatement: certStatement,
                signatureText: certSignature,
              });
              setCertModalVisit(null);
            }}
            className="space-y-3.5 text-xs"
          >
            <div>
              <label className="block font-medium mb-1">Template</label>
              <select
                value={certTemplate}
                onChange={(e) => {
                  const next = e.target.value as CertificateTemplateType;
                  setCertTemplate(next);
                  const tpl = certificateTemplates.find((t) => t.type === next);
                  if (tpl) {
                    setCertTitle(tpl.defaultTitle);
                    if (tpl.defaultStatement) setCertStatement(tpl.defaultStatement);
                  }
                }}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
              >
                {certificateTemplates.map((t) => (
                  <option key={t.type} value={t.type}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Certificate Title *</label>
              <input
                type="text"
                required
                value={certTitle}
                onChange={(e) => setCertTitle(e.target.value)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-medium mb-1">Rest Days</label>
                <input
                  type="number"
                  min={0}
                  value={certRestDays}
                  onChange={(e) => setCertRestDays(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Absence From</label>
                <input
                  type="date"
                  value={certFrom}
                  onChange={(e) => setCertFrom(e.target.value)}
                  className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Absence To</label>
                <input
                  type="date"
                  value={certTo}
                  onChange={(e) => setCertTo(e.target.value)}
                  className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Medical Statement *</label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={certStatement}
                onChange={(e) => setCertStatement(e.target.value)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Doctor Signature Name *</label>
              <input
                type="text"
                required
                value={certSignature}
                onChange={(e) => setCertSignature(e.target.value)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E3EBE5]">
              <button
                type="button"
                onClick={() => setCertModalVisit(null)}
                className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
              >
                Issue Signed Certificate
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

/**
 * Dedicated Prescriptions View for Doctor (and Admin) sidebar link `prescriptions`.
 */
export function DoctorPrescriptionsView() {
  const {
    authUser,
    prescriptions,
    consultationsList,
    medicines,
    createPrescription,
    updateDoctorPrescription,
    downloadPrescriptionPdf,
  } = useClinic();

  const isDoctor = authUser?.role === 'DOCTOR';
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedVisitId, setSelectedVisitId] = useState('');
  const [rxNotes, setRxNotes] = useState('');
  const [rxItems, setRxItems] = useState<RxDraftItem[]>([
    {
      medicineId: '',
      medicineName: '',
      dosage: '',
      frequency: 'Twice daily',
      duration: '5 days',
      quantityPrescribed: 10,
      instructions: 'Take after meals',
    },
  ]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prescriptions.filter((rx) => {
      if (statusFilter !== 'all' && rx.status !== statusFilter) return false;
      if (q) {
        return (
          rx.prescriptionNumber.toLowerCase().includes(q) ||
          (rx.patient?.name ?? '').toLowerCase().includes(q) ||
          rx.items.some((i) => i.medicineName.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [prescriptions, statusFilter, search]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Doctor Prescriptions"
        subtitle="Create prescriptions linked to consultations, resolve pharmacist concerns, and download Rx PDFs"
        actions={
          isDoctor ? (
            <button
              type="button"
              onClick={() => {
                setSelectedVisitId(consultationsList[0]?.id ?? '');
                setRxNotes('');
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Prescription
            </button>
          ) : undefined
        }
      />

      <Card padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#82918A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Rx #, patient, or medication..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-[#E3EBE5] text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['all', 'PENDING', 'UNDER_REVIEW', 'PARTIALLY_DISPENSED', 'DISPENSED', 'CANCELLED'].map(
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

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={Pill}
            title="No prescriptions found"
            description="Prescriptions issued during patient consultations appear here."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((rx: Prescription) => (
            <Card key={rx.id} padding="md" className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#073C35]">
                      {rx.prescriptionNumber}
                    </span>
                    <StatusBadge
                      label={rx.status.replace(/_/g, ' ')}
                      tone={prescriptionStatusTone(rx.status)}
                    />
                    <span className="text-[11px] text-[#82918A]">{rx.prescriptionDate}</span>
                  </div>
                  <p className="text-sm font-semibold text-[#1C302B] mt-1">
                    {rx.patient?.name ?? 'Patient'} · Prescribed by {rx.doctor.name}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadPrescriptionPdf(rx.id, `${rx.prescriptionNumber}.pdf`)
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Rx PDF
                  </button>
                  {isDoctor &&
                    (rx.status === 'PENDING' || rx.status === 'UNDER_REVIEW') && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDoctorPrescription(rx.id, { status: 'CANCELLED' })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#F4C8C6] bg-[#FCE6E5] text-[#9F2D28] text-xs font-medium cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                    )}
                </div>
              </div>

              {rx.pharmacistConcern && (
                <div className="rounded-xl border border-[#F6DFB0] bg-[#FFF2D7]/70 p-3 text-xs text-[#8C5A00] flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Pharmacist Clinical Concern</p>
                      <p>{rx.pharmacistConcern}</p>
                    </div>
                  </div>
                  {isDoctor && (
                    <button
                      type="button"
                      onClick={() =>
                        updateDoctorPrescription(rx.id, { resolveConcern: true })
                      }
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#F6DFB0] font-semibold cursor-pointer shrink-0"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {rx.items.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl border border-[#E3EBE5] bg-[#EFF6F1]/40"
                  >
                    <p className="font-semibold text-[#1C302B]">{item.medicineName}</p>
                    <p className="text-[#52655E]">
                      {item.dosage} · {item.frequency} · {item.duration} (
                      {item.quantityDispensed}/{item.quantityPrescribed} dispensed)
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Issue New Prescription"
        maxWidthClass="max-w-2xl"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const visit = consultationsList.find((v) => v.id === selectedVisitId);
            if (!visit) return;
            await createPrescription({
              patientId: visit.patientId,
              visitId: visit.id,
              consultationId: visit.consultation?.id ?? null,
              appointmentId: visit.appointmentId ?? null,
              notes: rxNotes,
              items: rxItems.map((it) => ({
                ...it,
                medicineId: it.medicineId || null,
                quantityPrescribed: Number(it.quantityPrescribed) || 1,
              })),
            });
            setCreateOpen(false);
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium mb-1">Patient Consultation / Visit *</label>
            <select
              required
              value={selectedVisitId}
              onChange={(e) => setSelectedVisitId(e.target.value)}
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
            >
              <option value="">Select patient visit...</option>
              {consultationsList.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.patient.name} · {v.flowStatus} ·{' '}
                  {v.isWalkIn ? 'Walk-in' : `${v.appointment?.date} ${v.appointment?.time}`}
                </option>
              ))}
            </select>
          </div>
          {rxItems.map((item, idx) => (
            <div
              key={idx}
              className="p-3 rounded-xl border border-[#E3EBE5] bg-[#EFF6F1]/40 grid grid-cols-1 sm:grid-cols-2 gap-2.5"
            >
              <div>
                <label className="block text-[11px] font-medium mb-1">Inventory Item</label>
                <select
                  value={item.medicineId}
                  onChange={(e) => {
                    const med = medicines.find((m) => m.id === e.target.value);
                    setRxItems((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? {
                              ...row,
                              medicineId: e.target.value,
                              medicineName: med ? med.name : row.medicineName,
                              dosage: med ? med.strength : row.dosage,
                            }
                          : row
                      )
                    );
                  }}
                  className="w-full rounded-xl border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">Custom medicine...</option>
                  {medicines
                    .filter((m) => m.active)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.strength}) — {m.availableStock} avail
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Medication Name *</label>
                <input
                  type="text"
                  required
                  value={item.medicineName}
                  onChange={(e) =>
                    setRxItems((prev) =>
                      prev.map((r, i) =>
                        i === idx ? { ...r, medicineName: e.target.value } : r
                      )
                    )
                  }
                  className="w-full rounded-xl border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Dosage *</label>
                <input
                  type="text"
                  required
                  value={item.dosage}
                  onChange={(e) =>
                    setRxItems((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, dosage: e.target.value } : r))
                    )
                  }
                  className="w-full rounded-xl border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Quantity *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={item.quantityPrescribed}
                  onChange={(e) =>
                    setRxItems((prev) =>
                      prev.map((r, i) =>
                        i === idx ? { ...r, quantityPrescribed: Number(e.target.value) } : r
                      )
                    )
                  }
                  className="w-full rounded-xl border border-[#E3EBE5] bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          ))}
          <div>
            <label className="block font-medium mb-1">Notes</label>
            <input
              type="text"
              value={rxNotes}
              onChange={(e) => setRxNotes(e.target.value)}
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E3EBE5]">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
            >
              Issue Prescription
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

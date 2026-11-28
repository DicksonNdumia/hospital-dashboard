import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Download, FileCheck2, Plus, Search } from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { CertificateTemplateType } from '../../types/clinic';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';

export function CertificatesPage() {
  const {
    authUser,
    doctors,
    consultationsList,
    certificates,
    certificateTemplates,
    issueMedicalCertificate,
    downloadMedicalCertificate,
  } = useClinic();

  const isDoctor = authUser?.role === 'DOCTOR';
  const [search, setSearch] = useState('');
  const [doctorFilter, setDoctorFilter] = useState('all');
  const [templateFilter, setTemplateFilter] = useState('all');

  const [issueOpen, setIssueOpen] = useState(false);
  const [selectedVisitId, setSelectedVisitId] = useState('');
  const [templateType, setTemplateType] = useState<CertificateTemplateType>('SICK_LEAVE');
  const [title, setTitle] = useState('Medical Certificate for Sick Leave');
  const [consultationDate, setConsultationDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [restDays, setRestDays] = useState<number>(2);
  const [absenceFrom, setAbsenceFrom] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [absenceTo, setAbsenceTo] = useState(
    format(new Date(Date.now() + 86400000), 'yyyy-MM-dd')
  );
  const [medicalStatement, setMedicalStatement] = useState('');
  const [doctorDetails, setDoctorDetails] = useState('');
  const [signatureText, setSignatureText] = useState(authUser?.name ?? '');

  const filteredCertificates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return certificates.filter((c) => {
      if (doctorFilter !== 'all' && c.doctorId !== doctorFilter) return false;
      if (templateFilter !== 'all' && c.templateType !== templateFilter) return false;
      if (q) {
        return (
          c.certificateNumber.toLowerCase().includes(q) ||
          (c.patient?.name ?? '').toLowerCase().includes(q) ||
          c.title.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [certificates, search, doctorFilter, templateFilter]);

  const openIssueModal = () => {
    const defaultTpl = certificateTemplates[0];
    setSelectedVisitId(consultationsList[0]?.id ?? '');
    setTemplateType(defaultTpl?.type ?? 'SICK_LEAVE');
    setTitle(defaultTpl?.defaultTitle ?? 'Medical Certificate for Sick Leave');
    setMedicalStatement(
      defaultTpl?.defaultStatement ??
        'Following clinical examination at the clinic, the patient is medically advised to rest.'
    );
    setConsultationDate(format(new Date(), 'yyyy-MM-dd'));
    setRestDays(2);
    setAbsenceFrom(format(new Date(), 'yyyy-MM-dd'));
    setAbsenceTo(format(new Date(Date.now() + 86400000), 'yyyy-MM-dd'));
    setDoctorDetails('');
    setSignatureText(authUser?.name ?? '');
    setIssueOpen(true);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Medical Certificates"
        subtitle="Doctor-issued sick leave, fitness-for-work, school excuse, and medical attendance PDFs"
        actions={
          isDoctor ? (
            <button
              type="button"
              onClick={openIssueModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Issue Certificate
            </button>
          ) : undefined
        }
      />

      <Card padding="sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-[#82918A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search certificate #, patient, or title..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-[#E3EBE5] text-xs"
            />
          </div>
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
          <select
            value={templateFilter}
            onChange={(e) => setTemplateFilter(e.target.value)}
            className="rounded-xl border border-[#E3EBE5] px-3 py-1.5 text-xs bg-white"
          >
            <option value="all">All templates</option>
            {certificateTemplates.map((t) => (
              <option key={t.type} value={t.type}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <Card>
        {filteredCertificates.length === 0 ? (
          <EmptyState
            icon={FileCheck2}
            title="No medical certificates issued yet"
            description={
              isDoctor
                ? 'Issue an official signed medical certificate linked to a patient consultation.'
                : 'Doctor-issued medical certificates are listed here for clinic review and PDF download.'
            }
          />
        ) : (
          <div className="divide-y divide-[#E3EBE5]">
            {filteredCertificates.map((cert) => (
              <div
                key={cert.id}
                className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-[#073C35]">
                      {cert.certificateNumber}
                    </span>
                    <StatusBadge
                      label={cert.templateType.replace(/_/g, ' ')}
                      tone="info"
                    />
                    <span className="text-[#82918A] tabular-nums">
                      Issued {cert.issueDate} · Exam {cert.consultationDate}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[#1C302B]">
                    {cert.title} — {cert.patient?.name ?? 'Patient'}
                  </p>
                  <p className="text-[#52655E]">
                    Signed by {cert.signatureText} ({cert.doctor.name})
                    {cert.restDays ? ` · Rest: ${cert.restDays} day(s)` : ''}
                    {cert.absenceFrom && cert.absenceTo
                      ? ` (${cert.absenceFrom} to ${cert.absenceTo})`
                      : ''}
                  </p>
                  <p className="text-[#82918A] line-clamp-2">{cert.medicalStatement}</p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    downloadMedicalCertificate(cert.id, `${cert.certificateNumber}.pdf`)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#DDF3E6] hover:bg-[#cae9d7] text-[#073C35] text-xs font-medium cursor-pointer shrink-0 self-start md:self-auto"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={issueOpen}
        onClose={() => setIssueOpen(false)}
        title="Issue Signed Medical Certificate"
        subtitle="Certificates require a verified patient visit/consultation and cannot be edited after issuance"
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const visit = consultationsList.find((v) => v.id === selectedVisitId);
            if (!visit) return;
            await issueMedicalCertificate({
              patientId: visit.patientId,
              visitId: visit.id,
              consultationId: visit.consultation?.id ?? null,
              appointmentId: visit.appointmentId ?? null,
              templateType,
              title,
              consultationDate,
              restDays:
                templateType === 'SICK_LEAVE' || templateType === 'SCHOOL_EXCUSE'
                  ? Number(restDays)
                  : null,
              absenceFrom: absenceFrom || null,
              absenceTo: absenceTo || null,
              medicalStatement,
              doctorProfessionalDetails: doctorDetails,
              signatureText,
            });
            setIssueOpen(false);
          }}
          className="space-y-3.5 text-xs"
        >
          <div>
            <label className="block font-medium mb-1">Patient Visit / Consultation *</label>
            <select
              required
              value={selectedVisitId}
              onChange={(e) => setSelectedVisitId(e.target.value)}
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
            >
              <option value="">Select patient visit...</option>
              {consultationsList.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.patient.name} · {v.isWalkIn ? 'Walk-in' : `${v.appointment?.date ?? ''}`}{' '}
                  ({v.flowStatus})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Certificate Template *</label>
              <select
                value={templateType}
                onChange={(e) => {
                  const next = e.target.value as CertificateTemplateType;
                  setTemplateType(next);
                  const tpl = certificateTemplates.find((t) => t.type === next);
                  if (tpl) {
                    setTitle(tpl.defaultTitle);
                    if (tpl.defaultStatement) setMedicalStatement(tpl.defaultStatement);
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
              <label className="block font-medium mb-1">Consultation Date *</label>
              <input
                type="date"
                required
                value={consultationDate}
                onChange={(e) => setConsultationDate(e.target.value)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium mb-1">Document Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-medium mb-1">Rest Days</label>
              <input
                type="number"
                min={0}
                value={restDays}
                onChange={(e) => setRestDays(Number(e.target.value))}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Absence From</label>
              <input
                type="date"
                value={absenceFrom}
                onChange={(e) => setAbsenceFrom(e.target.value)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Absence To</label>
              <input
                type="date"
                value={absenceTo}
                onChange={(e) => setAbsenceTo(e.target.value)}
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
              value={medicalStatement}
              onChange={(e) => setMedicalStatement(e.target.value)}
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Doctor Credentials</label>
              <input
                type="text"
                value={doctorDetails}
                onChange={(e) => setDoctorDetails(e.target.value)}
                placeholder="License / Specialty"
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Signature Name *</label>
              <input
                type="text"
                required
                value={signatureText}
                onChange={(e) => setSignatureText(e.target.value)}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E3EBE5]">
            <button
              type="button"
              onClick={() => setIssueOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
            >
              Issue Signed PDF
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

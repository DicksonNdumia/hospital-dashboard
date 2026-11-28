import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FileCheck2,
  HeartPulse,
  Lock,
  Pill,
  Plus,
  Ruler,
  Save,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Trash2,
  User,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useClinic } from '../../context/ClinicContext';
import {
  BloodGroup,
  GenderIdentity,
  HealthProfileBundle,
  PatientAllergy,
  MedicalCondition,
  PatientMedication,
  RecordSource,
  VerificationStatus,
} from '../../types/clinic';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatusBadge, BadgeTone } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';

export type HealthProfileTab = 'personal' | 'health' | 'measurements' | 'history';

const BLOOD_GROUP_OPTIONS: Array<{ value: BloodGroup; label: string }> = [
  { value: 'UNKNOWN', label: 'Unknown / Not Specified' },
  { value: 'A_POS', label: 'A+' },
  { value: 'A_NEG', label: 'A-' },
  { value: 'B_POS', label: 'B+' },
  { value: 'B_NEG', label: 'B-' },
  { value: 'AB_POS', label: 'AB+' },
  { value: 'AB_NEG', label: 'AB-' },
  { value: 'O_POS', label: 'O+' },
  { value: 'O_NEG', label: 'O-' },
];

const GENDER_OPTIONS: Array<{ value: GenderIdentity; label: string }> = [
  { value: 'FEMALE', label: 'Female' },
  { value: 'MALE', label: 'Male' },
  { value: 'NON_BINARY', label: 'Non-binary' },
  { value: 'OTHER', label: 'Other' },
  { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say' },
];

export function formatBloodGroup(bg: BloodGroup | undefined): string {
  return BLOOD_GROUP_OPTIONS.find((o) => o.value === bg)?.label ?? 'Unknown';
}

function getVerificationBadge(
  status: VerificationStatus,
  source: RecordSource
): { label: string; tone: BadgeTone } {
  if (status === 'VERIFIED') {
    return {
      label: source === 'CLINICIAN_RECORDED' ? 'Verified · Clinician' : 'Verified',
      tone: 'success',
    };
  }
  if (source === 'CLINICIAN_RECORDED') {
    return { label: 'Clinician-Recorded', tone: 'info' };
  }
  return { label: 'Patient-Reported', tone: 'warning' };
}

function classifyBmi(bmi: number | null | undefined): string {
  if (bmi == null) return '—';
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Healthy range';
  if (bmi < 30) return 'Overweight';
  return 'Obesity';
}

interface HealthProfileWorkspaceProps {
  patientId: string;
  mode: 'patient' | 'clinician';
  initialTab?: HealthProfileTab;
  onUpdated?: (bundle: HealthProfileBundle) => void;
}

export function HealthProfileWorkspace({
  patientId,
  mode,
  initialTab = 'personal',
  onUpdated,
}: HealthProfileWorkspaceProps) {
  const {
    authUser,
    fetchHealthProfile,
    updatePersonalHealthProfile,
    updateClinicalHealthInfo,
    recordMeasurement,
    verifyMeasurement,
    addAllergy,
    updateAllergy,
    verifyAllergy,
    deleteAllergy,
    addMedicalCondition,
    updateMedicalCondition,
    verifyMedicalCondition,
    deleteMedicalCondition,
    addMedication,
    updateMedication,
    verifyMedication,
    deleteMedication,
    addClinicalNote,
  } = useClinic();

  const [tab, setTab] = useState<HealthProfileTab>(initialTab);
  const [bundle, setBundle] = useState<HealthProfileBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onUpdatedRef = useRef(onUpdated);
  onUpdatedRef.current = onUpdated;

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Personal Information draft
  const [personalForm, setPersonalForm] = useState({
    name: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    genderIdentity: '' as '' | GenderIdentity,
    sexAssignedAtBirth: '',
    residentialAddress: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    emergencyContactRelationship: '',
    insuranceProvider: '',
    memberId: '',
  });

  // Health & History draft
  const [bloodGroupDraft, setBloodGroupDraft] = useState<BloodGroup>('UNKNOWN');
  const [historyForm, setHistoryForm] = useState({
    previousSurgeries: '',
    relevantMedicalHistory: '',
    familyMedicalHistory: '',
    lifestyleNotes: '',
  });

  // Modals for Allergies, Conditions, Medications, Measurements, Clinical Notes
  const [allergyModal, setAllergyModal] = useState<{
    open: boolean;
    editing?: PatientAllergy;
  }>({ open: false });
  const [allergyDraft, setAllergyDraft] = useState({
    allergen: '',
    reaction: '',
    severity: 'MODERATE' as 'MILD' | 'MODERATE' | 'SEVERE',
    notes: '',
  });

  const [conditionModal, setConditionModal] = useState<{
    open: boolean;
    editing?: MedicalCondition;
  }>({ open: false });
  const [conditionDraft, setConditionDraft] = useState({
    conditionName: '',
    diagnosedDate: '',
    status: 'ACTIVE' as 'ACTIVE' | 'MANAGED' | 'RESOLVED',
    notes: '',
  });

  const [medicationModal, setMedicationModal] = useState<{
    open: boolean;
    editing?: PatientMedication;
  }>({ open: false });
  const [medicationDraft, setMedicationDraft] = useState({
    medicationName: '',
    dosage: '',
    frequency: '',
    prescribedBy: '',
    startDate: '',
    active: true,
    notes: '',
  });

  const [measurementModalOpen, setMeasurementModalOpen] = useState(false);
  const [measurementDraft, setMeasurementDraft] = useState({
    weightKg: '',
    heightCm: '',
    bloodPressureSystolic: '',
    bloodPressureDiastolic: '',
    temperatureCelsius: '',
    measuredAt: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
    notes: '',
  });

  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState({
    title: '',
    noteType: 'CLINICAL_VERIFICATION' as
      | 'CLINICAL_VERIFICATION'
      | 'DIAGNOSIS'
      | 'FOLLOW_UP'
      | 'GENERAL',
    diagnosisCode: '',
    content: '',
  });

  const isClinician = mode === 'clinician';
  const canEditPersonal = mode === 'patient' || authUser?.role === 'ADMIN';

  const applyBundle = useCallback(
    (next: HealthProfileBundle) => {
      setBundle(next);
      setPersonalForm({
        name: next.patient.name,
        email: next.patient.email,
        phone: next.patient.phone,
        dateOfBirth: next.patient.dateOfBirth,
        genderIdentity: next.patient.genderIdentity ?? '',
        sexAssignedAtBirth: next.patient.sexAssignedAtBirth ?? '',
        residentialAddress: next.patient.residentialAddress ?? '',
        emergencyContactName: next.patient.emergencyContactName ?? '',
        emergencyContactPhone: next.patient.emergencyContactPhone ?? '',
        emergencyContactRelationship: next.patient.emergencyContactRelationship ?? '',
        insuranceProvider: next.patient.insuranceProvider,
        memberId: next.patient.memberId,
      });
      setBloodGroupDraft(next.healthProfile.bloodGroup ?? 'UNKNOWN');
      setHistoryForm({
        previousSurgeries: next.healthProfile.previousSurgeries ?? '',
        relevantMedicalHistory: next.healthProfile.relevantMedicalHistory ?? '',
        familyMedicalHistory: next.healthProfile.familyMedicalHistory ?? '',
        lifestyleNotes: next.healthProfile.lifestyleNotes ?? '',
      });
      onUpdatedRef.current?.(next);
    },
    []
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchHealthProfile(patientId)
      .then((res) => {
        if (active) applyBundle(res);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Unable to load health profile'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [patientId, fetchHealthProfile, applyBundle]);

  const liveBmiPreview = useMemo(() => {
    const w = Number(measurementDraft.weightKg);
    const h = Number(measurementDraft.heightCm);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
    const m = h / 100;
    return Math.round((w / (m * m)) * 10) / 10;
  }, [measurementDraft.weightKg, measurementDraft.heightCm]);

  const measurementChartData = useMemo(() => {
    if (!bundle) return [];
    return [...bundle.measurements]
      .reverse()
      .map((m) => ({
        date: format(new Date(m.measuredAt), 'MMM d'),
        weightKg: m.weightKg ?? undefined,
        bmi: m.bmi ?? undefined,
        systolic: m.bloodPressureSystolic ?? undefined,
        diastolic: m.bloodPressureDiastolic ?? undefined,
      }));
  }, [bundle]);

  if (loading) {
    return (
      <Card padding="lg" className="text-center text-xs text-[#82918A]">
        Loading patient health profile...
      </Card>
    );
  }

  if (error || !bundle) {
    return (
      <Card padding="lg">
        <EmptyState
          icon={ShieldAlert}
          title="Health profile unavailable"
          description={error ?? 'Could not retrieve health profile records.'}
        />
      </Card>
    );
  }

  const {
    patient,
    healthProfile,
    measurements,
    allergies,
    medicalConditions,
    medications,
    clinicalNotes,
    completeness,
  } = bundle;

  const latestMeasurement = measurements[0] ?? null;
  const latestWithWeight = measurements.find((m) => m.weightKg != null);
  const latestWithHeight = measurements.find((m) => m.heightCm != null);
  const latestWithBmi = measurements.find((m) => m.bmi != null);
  const latestWithBp = measurements.find(
    (m) => m.bloodPressureSystolic != null && m.bloodPressureDiastolic != null
  );
  const latestWithTemp = measurements.find((m) => m.temperatureCelsius != null);

  const bloodGroupLockedForPatient =
    !isClinician && healthProfile.bloodGroupStatus === 'VERIFIED';
  const historyLockedForPatient =
    !isClinician && healthProfile.historyStatus === 'VERIFIED';

  const unverifiedCount =
    (healthProfile.bloodGroup !== 'UNKNOWN' &&
    healthProfile.bloodGroupStatus !== 'VERIFIED'
      ? 1
      : 0) +
    ((healthProfile.previousSurgeries || healthProfile.relevantMedicalHistory) &&
    healthProfile.historyStatus !== 'VERIFIED'
      ? 1
      : 0) +
    allergies.filter((a) => a.verificationStatus !== 'VERIFIED').length +
    medicalConditions.filter((c) => c.verificationStatus !== 'VERIFIED').length +
    medications.filter((m) => m.verificationStatus !== 'VERIFIED').length +
    measurements.filter((m) => m.verificationStatus !== 'VERIFIED').length;

  const handleSavePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updatePersonalHealthProfile(patient.id, {
        name: personalForm.name,
        email: personalForm.email,
        phone: personalForm.phone,
        dateOfBirth: personalForm.dateOfBirth,
        genderIdentity: personalForm.genderIdentity || null,
        sexAssignedAtBirth: personalForm.sexAssignedAtBirth,
        residentialAddress: personalForm.residentialAddress,
        emergencyContactName: personalForm.emergencyContactName,
        emergencyContactPhone: personalForm.emergencyContactPhone,
        emergencyContactRelationship: personalForm.emergencyContactRelationship,
        insuranceProvider: personalForm.insuranceProvider,
        memberId: personalForm.memberId,
      });
      applyBundle(updated);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBloodGroup = async (verify = false) => {
    setSaving(true);
    try {
      const updated = await updateClinicalHealthInfo(patient.id, {
        bloodGroup: bloodGroupDraft,
        verifyBloodGroup: verify,
      });
      applyBundle(updated);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveHistory = async (verify = false) => {
    setSaving(true);
    try {
      const updated = await updateClinicalHealthInfo(patient.id, {
        ...historyForm,
        verifyHistory: verify,
      });
      applyBundle(updated);
    } finally {
      setSaving(false);
    }
  };

  const handleAllergySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = allergyModal.editing
        ? await updateAllergy(patient.id, allergyModal.editing.id, allergyDraft)
        : await addAllergy(patient.id, allergyDraft);
      applyBundle(updated);
      setAllergyModal({ open: false });
    } finally {
      setSaving(false);
    }
  };

  const handleConditionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = conditionModal.editing
        ? await updateMedicalCondition(
            patient.id,
            conditionModal.editing.id,
            conditionDraft
          )
        : await addMedicalCondition(patient.id, conditionDraft);
      applyBundle(updated);
      setConditionModal({ open: false });
    } finally {
      setSaving(false);
    }
  };

  const handleMedicationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = medicationModal.editing
        ? await updateMedication(
            patient.id,
            medicationModal.editing.id,
            medicationDraft
          )
        : await addMedication(patient.id, medicationDraft);
      applyBundle(updated);
      setMedicationModal({ open: false });
    } finally {
      setSaving(false);
    }
  };

  const handleMeasurementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await recordMeasurement(patient.id, {
        weightKg: measurementDraft.weightKg ? Number(measurementDraft.weightKg) : null,
        heightCm: measurementDraft.heightCm ? Number(measurementDraft.heightCm) : null,
        bloodPressureSystolic: measurementDraft.bloodPressureSystolic
          ? Number(measurementDraft.bloodPressureSystolic)
          : null,
        bloodPressureDiastolic: measurementDraft.bloodPressureDiastolic
          ? Number(measurementDraft.bloodPressureDiastolic)
          : null,
        temperatureCelsius: measurementDraft.temperatureCelsius
          ? Number(measurementDraft.temperatureCelsius)
          : null,
        measuredAt: measurementDraft.measuredAt
          ? new Date(measurementDraft.measuredAt).toISOString()
          : undefined,
        notes: measurementDraft.notes,
      });
      applyBundle(updated);
      setMeasurementModalOpen(false);
      setMeasurementDraft({
        weightKg: '',
        heightCm: '',
        bloodPressureSystolic: '',
        bloodPressureDiastolic: '',
        temperatureCelsius: '',
        measuredAt: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        notes: '',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await addClinicalNote(patient.id, noteDraft);
      applyBundle(updated);
      setNoteModalOpen(false);
      setNoteDraft({
        title: '',
        noteType: 'CLINICAL_VERIFICATION',
        diagnosisCode: '',
        content: '',
      });
    } finally {
      setSaving(false);
    }
  };

  const bgBadge = getVerificationBadge(
    healthProfile.bloodGroupStatus,
    healthProfile.bloodGroupSource
  );
  const histBadge = getVerificationBadge(
    healthProfile.historyStatus,
    healthProfile.historySource
  );

  return (
    <div className="space-y-4">
      {/* Top Status Strip */}
      <Card padding="sm" className="bg-[#EFF6F1]/70">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#E3EBE5]">
              <HeartPulse className="w-3.5 h-3.5 text-[#0B6657]" />
              <span className="text-[#82918A]">Blood Group:</span>
              <span className="font-semibold text-[#1C302B]">
                {formatBloodGroup(healthProfile.bloodGroup)}
              </span>
            </div>
            <StatusBadge label={bgBadge.label} tone={bgBadge.tone} />
            <span className="text-[#82918A] tabular-nums">
              Profile completeness: <strong className="text-[#1C302B]">{completeness.percentage}%</strong>
            </span>
          </div>

          {isClinician && unverifiedCount > 0 && (
            <StatusBadge
              label={`${unverifiedCount} patient-reported item${
                unverifiedCount > 1 ? 's' : ''
              } awaiting review`}
              tone="warning"
            />
          )}
        </div>
      </Card>

      {/* 4 Section Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-2xl bg-white border border-[#E3EBE5] w-fit">
        {(
          [
            { id: 'personal', label: 'Personal Information', icon: User },
            { id: 'health', label: 'Health Information', icon: ShieldAlert },
            { id: 'measurements', label: 'Measurements', icon: Ruler },
            { id: 'history', label: 'Medical History', icon: ClipboardList },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#073C35] text-white'
                  : 'text-[#82918A] hover:text-[#1C302B] hover:bg-[#EFF6F1]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PERSONAL INFORMATION */}
      {tab === 'personal' && (
        <Card>
          <CardHeader
            title="Personal & Emergency Contact Details"
            subtitle={
              canEditPersonal
                ? 'Keep your demographics, residential address, and emergency contact current'
                : 'Verified demographic information on file (editable by patient or clinic administrator)'
            }
          />
          <form onSubmit={handleSavePersonal} className="p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Full name
                </label>
                <input
                  type="text"
                  required
                  disabled={!canEditPersonal}
                  value={personalForm.name}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, name: e.target.value }))
                  }
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] disabled:bg-[#EFF6F1]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Date of birth
                </label>
                <input
                  type="date"
                  required
                  disabled={!canEditPersonal}
                  value={personalForm.dateOfBirth}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, dateOfBirth: e.target.value }))
                  }
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] tabular-nums disabled:bg-[#EFF6F1]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Gender identity
                </label>
                <select
                  disabled={!canEditPersonal}
                  value={personalForm.genderIdentity}
                  onChange={(e) =>
                    setPersonalForm((p) => ({
                      ...p,
                      genderIdentity: e.target.value as GenderIdentity | '',
                    }))
                  }
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] bg-white px-3 py-2 text-sm text-[#1C302B] disabled:bg-[#EFF6F1]"
                >
                  <option value="">Select gender identity...</option>
                  {GENDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Sex assigned at birth (optional)
                </label>
                <select
                  disabled={!canEditPersonal}
                  value={personalForm.sexAssignedAtBirth}
                  onChange={(e) =>
                    setPersonalForm((p) => ({
                      ...p,
                      sexAssignedAtBirth: e.target.value,
                    }))
                  }
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] bg-white px-3 py-2 text-sm text-[#1C302B] disabled:bg-[#EFF6F1]"
                >
                  <option value="">Not specified</option>
                  <option value="FEMALE">Female</option>
                  <option value="MALE">Male</option>
                  <option value="INTERSEX">Intersex</option>
                  <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Phone number
                </label>
                <input
                  type="tel"
                  required
                  disabled={!canEditPersonal}
                  value={personalForm.phone}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, phone: e.target.value }))
                  }
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] tabular-nums disabled:bg-[#EFF6F1]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Email address
                </label>
                <input
                  type="email"
                  required
                  disabled={!canEditPersonal}
                  value={personalForm.email}
                  onChange={(e) =>
                    setPersonalForm((p) => ({ ...p, email: e.target.value }))
                  }
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] disabled:bg-[#EFF6F1]"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Residential address
                </label>
                <input
                  type="text"
                  disabled={!canEditPersonal}
                  value={personalForm.residentialAddress}
                  onChange={(e) =>
                    setPersonalForm((p) => ({
                      ...p,
                      residentialAddress: e.target.value,
                    }))
                  }
                  placeholder="Street address, apartment/unit, city, postal code"
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] disabled:bg-[#EFF6F1]"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-[#E3EBE5]">
              <h3 className="text-xs font-semibold text-[#82918A] mb-3">
                Emergency Contact & Insurance
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                    Emergency contact name
                  </label>
                  <input
                    type="text"
                    disabled={!canEditPersonal}
                    value={personalForm.emergencyContactName}
                    onChange={(e) =>
                      setPersonalForm((p) => ({
                        ...p,
                        emergencyContactName: e.target.value,
                      }))
                    }
                    placeholder="Full name"
                    className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] disabled:bg-[#EFF6F1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                    Emergency contact phone
                  </label>
                  <input
                    type="tel"
                    disabled={!canEditPersonal}
                    value={personalForm.emergencyContactPhone}
                    onChange={(e) =>
                      setPersonalForm((p) => ({
                        ...p,
                        emergencyContactPhone: e.target.value,
                      }))
                    }
                    placeholder="+1 (555) 000-0000"
                    className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] tabular-nums disabled:bg-[#EFF6F1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                    Relationship
                  </label>
                  <input
                    type="text"
                    disabled={!canEditPersonal}
                    value={personalForm.emergencyContactRelationship}
                    onChange={(e) =>
                      setPersonalForm((p) => ({
                        ...p,
                        emergencyContactRelationship: e.target.value,
                      }))
                    }
                    placeholder="e.g. Spouse, Parent, Sibling"
                    className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] disabled:bg-[#EFF6F1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                    Insurance provider
                  </label>
                  <input
                    type="text"
                    disabled={!canEditPersonal}
                    value={personalForm.insuranceProvider}
                    onChange={(e) =>
                      setPersonalForm((p) => ({
                        ...p,
                        insuranceProvider: e.target.value,
                      }))
                    }
                    className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm text-[#1C302B] disabled:bg-[#EFF6F1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                    Member ID
                  </label>
                  <input
                    type="text"
                    disabled={!canEditPersonal}
                    value={personalForm.memberId}
                    onChange={(e) =>
                      setPersonalForm((p) => ({ ...p, memberId: e.target.value }))
                    }
                    className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm font-mono text-[#1C302B] disabled:bg-[#EFF6F1]"
                  />
                </div>
              </div>
            </div>

            {canEditPersonal && (
              <div className="flex justify-end pt-3 border-t border-[#E3EBE5]">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Personal Information
                </button>
              </div>
            )}
          </form>
        </Card>
      )}

      {/* TAB 2: HEALTH INFORMATION (BLOOD GROUP, ALLERGIES, CONDITIONS, MEDICATIONS) */}
      {tab === 'health' && (
        <div className="space-y-4">
          {/* Blood Group Card */}
          <Card padding="md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#1C302B]">Blood Group</h3>
                  <StatusBadge label={bgBadge.label} tone={bgBadge.tone} />
                  {bloodGroupLockedForPatient && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#0B6657] font-medium">
                      <Lock className="w-3 h-3" /> Locked after verification
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#82918A]">
                  {healthProfile.bloodGroupVerifiedBy
                    ? `Verified by ${healthProfile.bloodGroupVerifiedBy.name} on ${format(
                        new Date(healthProfile.bloodGroupVerifiedAt ?? healthProfile.updatedAt),
                        'MMM d, yyyy'
                      )}`
                    : 'Patient-submitted blood group stays marked Patient-Reported until verified by a doctor.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  disabled={bloodGroupLockedForPatient || saving}
                  value={bloodGroupDraft}
                  onChange={(e) => setBloodGroupDraft(e.target.value as BloodGroup)}
                  className="cf-input rounded-xl border border-[#E3EBE5] bg-white px-3 py-2 text-xs font-semibold text-[#1C302B] disabled:bg-[#EFF6F1]"
                >
                  {BLOOD_GROUP_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {!bloodGroupLockedForPatient && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveBloodGroup(isClinician)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                  >
                    {isClinician ? (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Save & Verify
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        Save
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </Card>

          {/* Allergies */}
          <Card>
            <CardHeader
              title={`Known Allergies (${allergies.length})`}
              subtitle="Drug, food, and environmental sensitivities"
              action={
                <button
                  type="button"
                  onClick={() => {
                    setAllergyDraft({
                      allergen: '',
                      reaction: '',
                      severity: 'MODERATE',
                      notes: '',
                    });
                    setAllergyModal({ open: true });
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add allergy
                </button>
              }
            />
            {allergies.length === 0 ? (
              <EmptyState
                compact
                icon={AlertTriangle}
                title="No allergies recorded"
                description="Document any known medication, food, or environmental allergies."
              />
            ) : (
              <div className="divide-y divide-[#E3EBE5]">
                {allergies.map((item) => {
                  const badge = getVerificationBadge(
                    item.verificationStatus,
                    item.source
                  );
                  const canMutate =
                    isClinician ||
                    (item.verificationStatus !== 'VERIFIED' &&
                      item.source === 'PATIENT_REPORTED');
                  return (
                    <div
                      key={item.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#1C302B]">
                            {item.allergen}
                          </span>
                          <StatusBadge
                            label={item.severity}
                            tone={
                              item.severity === 'SEVERE'
                                ? 'danger'
                                : item.severity === 'MODERATE'
                                ? 'warning'
                                : 'neutral'
                            }
                          />
                          <StatusBadge label={badge.label} tone={badge.tone} />
                        </div>
                        <p className="text-[#82918A]">
                          {item.reaction ? `Reaction: ${item.reaction}` : 'No reaction noted'}
                          {item.notes ? ` · ${item.notes}` : ''}
                          {item.verifiedBy
                            ? ` · Verified by ${item.verifiedBy.name}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isClinician && item.verificationStatus !== 'VERIFIED' && (
                          <button
                            type="button"
                            onClick={async () =>
                              applyBundle(await verifyAllergy(patient.id, item.id))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#DDF3E6] hover:bg-[#c8ead6] text-[#073C35] font-medium cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Verify
                          </button>
                        )}
                        {canMutate ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setAllergyDraft({
                                  allergen: item.allergen,
                                  reaction: item.reaction,
                                  severity: item.severity,
                                  notes: item.notes,
                                });
                                setAllergyModal({ open: true, editing: item });
                              }}
                              className="p-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] text-[#1C302B] cursor-pointer"
                              title="Edit allergy"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () =>
                                applyBundle(await deleteAllergy(patient.id, item.id))
                              }
                              className="p-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#FCE6E5] text-[#9F2D28] cursor-pointer"
                              title="Delete allergy"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#82918A]">
                            <Lock className="w-3 h-3" /> Verified
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Medical Conditions & Medications 2-Column Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Medical Conditions */}
            <Card>
              <CardHeader
                title={`Medical Conditions (${medicalConditions.length})`}
                subtitle="Chronic or active diagnoses"
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setConditionDraft({
                        conditionName: '',
                        diagnosedDate: '',
                        status: 'ACTIVE',
                        notes: '',
                      });
                      setConditionModal({ open: true });
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add condition
                  </button>
                }
              />
              {medicalConditions.length === 0 ? (
                <EmptyState
                  compact
                  icon={Stethoscope}
                  title="No medical conditions logged"
                  description="Add ongoing or prior conditions for your care team."
                />
              ) : (
                <div className="divide-y divide-[#E3EBE5]">
                  {medicalConditions.map((cond) => {
                    const badge = getVerificationBadge(
                      cond.verificationStatus,
                      cond.source
                    );
                    const canMutate =
                      isClinician ||
                      (cond.verificationStatus !== 'VERIFIED' &&
                        cond.source === 'PATIENT_REPORTED');
                    return (
                      <div key={cond.id} className="p-4 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-[#1C302B]">
                              {cond.conditionName}
                            </p>
                            <p className="text-[#82918A] mt-0.5">
                              Status: {cond.status}
                              {cond.diagnosedDate
                                ? ` · Diagnosed ${cond.diagnosedDate}`
                                : ''}
                            </p>
                          </div>
                          <StatusBadge label={badge.label} tone={badge.tone} />
                        </div>
                        {cond.notes && (
                          <p className="text-[#1C302B]/80">{cond.notes}</p>
                        )}
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[11px] text-[#82918A]">
                            {cond.verifiedBy
                              ? `Verified by ${cond.verifiedBy.name}`
                              : `Added ${format(new Date(cond.createdAt), 'MMM d, yyyy')}`}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {isClinician && cond.verificationStatus !== 'VERIFIED' && (
                              <button
                                type="button"
                                onClick={async () =>
                                  applyBundle(
                                    await verifyMedicalCondition(patient.id, cond.id)
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#DDF3E6] text-[#073C35] font-medium cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Verify
                              </button>
                            )}
                            {canMutate && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConditionDraft({
                                      conditionName: cond.conditionName,
                                      diagnosedDate: cond.diagnosedDate,
                                      status: cond.status,
                                      notes: cond.notes,
                                    });
                                    setConditionModal({ open: true, editing: cond });
                                  }}
                                  className="p-1 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () =>
                                    applyBundle(
                                      await deleteMedicalCondition(patient.id, cond.id)
                                    )
                                  }
                                  className="p-1 rounded-lg border border-[#E3EBE5] hover:bg-[#FCE6E5] text-[#9F2D28] cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Medications */}
            <Card>
              <CardHeader
                title={`Current Medications (${medications.length})`}
                subtitle="Prescriptions and over-the-counter supplements"
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setMedicationDraft({
                        medicationName: '',
                        dosage: '',
                        frequency: '',
                        prescribedBy: '',
                        startDate: '',
                        active: true,
                        notes: '',
                      });
                      setMedicationModal({ open: true });
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add medication
                  </button>
                }
              />
              {medications.length === 0 ? (
                <EmptyState
                  compact
                  icon={Pill}
                  title="No medications listed"
                  description="Record current prescriptions, dosages, and frequencies."
                />
              ) : (
                <div className="divide-y divide-[#E3EBE5]">
                  {medications.map((med) => {
                    const badge = getVerificationBadge(
                      med.verificationStatus,
                      med.source
                    );
                    const canMutate =
                      isClinician ||
                      (med.verificationStatus !== 'VERIFIED' &&
                        med.source === 'PATIENT_REPORTED');
                    return (
                      <div key={med.id} className="p-4 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="font-semibold text-[#1C302B]">
                                {med.medicationName}
                              </p>
                              <StatusBadge
                                label={med.active ? 'Active' : 'Stopped'}
                                tone={med.active ? 'info' : 'neutral'}
                              />
                            </div>
                            <p className="text-[#82918A] mt-0.5">
                              {[med.dosage, med.frequency].filter(Boolean).join(' · ') ||
                                'Dosage not specified'}
                              {med.prescribedBy ? ` · Rx: ${med.prescribedBy}` : ''}
                            </p>
                          </div>
                          <StatusBadge label={badge.label} tone={badge.tone} />
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[11px] text-[#82918A]">
                            {med.verifiedBy
                              ? `Verified by ${med.verifiedBy.name}`
                              : `Added ${format(new Date(med.createdAt), 'MMM d, yyyy')}`}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {isClinician && med.verificationStatus !== 'VERIFIED' && (
                              <button
                                type="button"
                                onClick={async () =>
                                  applyBundle(
                                    await verifyMedication(patient.id, med.id)
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#DDF3E6] text-[#073C35] font-medium cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Verify
                              </button>
                            )}
                            {canMutate && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMedicationDraft({
                                      medicationName: med.medicationName,
                                      dosage: med.dosage,
                                      frequency: med.frequency,
                                      prescribedBy: med.prescribedBy,
                                      startDate: med.startDate,
                                      active: med.active,
                                      notes: med.notes,
                                    });
                                    setMedicationModal({ open: true, editing: med });
                                  }}
                                  className="p-1 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () =>
                                    applyBundle(
                                      await deleteMedication(patient.id, med.id)
                                    )
                                  }
                                  className="p-1 rounded-lg border border-[#E3EBE5] hover:bg-[#FCE6E5] text-[#9F2D28] cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* TAB 3: PHYSICAL MEASUREMENTS */}
      {tab === 'measurements' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1C302B]">
                Vitals & Physical Measurements
              </h2>
              <p className="text-xs text-[#82918A]">
                Append-only historical vitals log with automatic BMI calculation and verification badges
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setMeasurementDraft({
                  weightKg: '',
                  heightCm: latestWithHeight?.heightCm
                    ? String(latestWithHeight.heightCm)
                    : '',
                  bloodPressureSystolic: '',
                  bloodPressureDiastolic: '',
                  temperatureCelsius: '',
                  measuredAt: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
                  notes: '',
                });
                setMeasurementModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              {isClinician ? 'Record clinical vitals' : 'Submit self-reported vitals'}
            </button>
          </div>

          {/* Latest Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card padding="sm">
              <p className="text-[11px] font-medium text-[#82918A]">Latest Weight</p>
              <p className="font-display text-xl font-bold text-[#1C302B] mt-1 tabular-nums">
                {latestWithWeight?.weightKg != null
                  ? `${latestWithWeight.weightKg} kg`
                  : '—'}
              </p>
              <p className="text-[11px] text-[#82918A] mt-1">
                Height:{' '}
                {latestWithHeight?.heightCm != null
                  ? `${latestWithHeight.heightCm} cm`
                  : '—'}
              </p>
            </Card>
            <Card padding="sm">
              <p className="text-[11px] font-medium text-[#82918A]">Latest BMI</p>
              <p className="font-display text-xl font-bold text-[#0B6657] mt-1 tabular-nums">
                {latestWithBmi?.bmi != null ? latestWithBmi.bmi : '—'}
              </p>
              <p className="text-[11px] text-[#82918A] mt-1">
                {classifyBmi(latestWithBmi?.bmi)}
              </p>
            </Card>
            <Card padding="sm">
              <p className="text-[11px] font-medium text-[#82918A]">Blood Pressure</p>
              <p className="font-display text-xl font-bold text-[#1C302B] mt-1 tabular-nums">
                {latestWithBp
                  ? `${latestWithBp.bloodPressureSystolic}/${latestWithBp.bloodPressureDiastolic}`
                  : '—'}
              </p>
              <p className="text-[11px] text-[#82918A] mt-1">mmHg</p>
            </Card>
            <Card padding="sm">
              <p className="text-[11px] font-medium text-[#82918A]">Body Temperature</p>
              <p className="font-display text-xl font-bold text-[#1C302B] mt-1 tabular-nums">
                {latestWithTemp?.temperatureCelsius != null
                  ? `${latestWithTemp.temperatureCelsius} °C`
                  : '—'}
              </p>
              <p className="text-[11px] text-[#82918A] mt-1">
                {latestMeasurement
                  ? format(new Date(latestMeasurement.measuredAt), 'MMM d, HH:mm')
                  : 'No entries'}
              </p>
            </Card>
          </div>

          {/* Trend Chart */}
          {measurementChartData.length > 1 && (
            <Card>
              <CardHeader
                title="Historical Measurement Trends"
                subtitle="Weight (kg), BMI, and systolic blood pressure progression"
              />
              <div className="p-4 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={measurementChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E3EBE5" vertical={false} />
                    <XAxis
                      dataKey="date"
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
                    <Line
                      type="monotone"
                      dataKey="weightKg"
                      name="Weight (kg)"
                      stroke="#073C35"
                      strokeWidth={2}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="bmi"
                      name="BMI"
                      stroke="#20B875"
                      strokeWidth={2}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="systolic"
                      name="Systolic BP"
                      stroke="#0B6657"
                      strokeDasharray="4 2"
                      strokeWidth={2}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          {/* Historical Measurements Table */}
          <Card className="overflow-hidden">
            <CardHeader
              title={`Measurement History (${measurements.length})`}
              subtitle="Every measurement entry is preserved with recorder and verification metadata"
            />
            {measurements.length === 0 ? (
              <EmptyState
                compact
                icon={Activity}
                title="No physical measurements recorded yet"
                description="Record weight, height, blood pressure, or temperature to begin tracking trends."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#EFF6F1]/70 border-b border-[#E3EBE5] text-[11px] font-semibold text-[#82918A]">
                      <th className="py-2.5 px-4">Date & Time</th>
                      <th className="py-2.5 px-4">Weight / Height</th>
                      <th className="py-2.5 px-4">BMI</th>
                      <th className="py-2.5 px-4">BP (mmHg)</th>
                      <th className="py-2.5 px-4">Temp</th>
                      <th className="py-2.5 px-4">Recorded By</th>
                      <th className="py-2.5 px-4">Status</th>
                      {isClinician && <th className="py-2.5 px-4 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3EBE5]">
                    {measurements.map((m) => {
                      const badge = getVerificationBadge(
                        m.verificationStatus,
                        m.source
                      );
                      return (
                        <tr key={m.id} className="hover:bg-[#EFF6F1]/40">
                          <td className="py-3 px-4 tabular-nums font-medium text-[#1C302B] whitespace-nowrap">
                            {format(new Date(m.measuredAt), 'MMM d, yyyy HH:mm')}
                          </td>
                          <td className="py-3 px-4 tabular-nums text-[#1C302B]">
                            {m.weightKg != null ? `${m.weightKg} kg` : '—'} /{' '}
                            {m.heightCm != null ? `${m.heightCm} cm` : '—'}
                          </td>
                          <td className="py-3 px-4 tabular-nums font-semibold text-[#0B6657]">
                            {m.bmi != null ? m.bmi : '—'}
                          </td>
                          <td className="py-3 px-4 tabular-nums text-[#1C302B]">
                            {m.bloodPressureSystolic != null &&
                            m.bloodPressureDiastolic != null
                              ? `${m.bloodPressureSystolic}/${m.bloodPressureDiastolic}`
                              : '—'}
                          </td>
                          <td className="py-3 px-4 tabular-nums text-[#1C302B]">
                            {m.temperatureCelsius != null
                              ? `${m.temperatureCelsius} °C`
                              : '—'}
                          </td>
                          <td className="py-3 px-4 text-[#82918A]">
                            {m.doctor?.name ?? m.recordedBy?.name ?? 'Patient'}
                          </td>
                          <td className="py-3 px-4">
                            <StatusBadge label={badge.label} tone={badge.tone} />
                          </td>
                          {isClinician && (
                            <td className="py-3 px-4 text-right">
                              {m.verificationStatus !== 'VERIFIED' ? (
                                <button
                                  type="button"
                                  onClick={async () =>
                                    applyBundle(await verifyMeasurement(patient.id, m.id))
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#DDF3E6] hover:bg-[#c8ead6] text-[#073C35] font-medium cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  Verify
                                </button>
                              ) : (
                                <span className="text-[11px] text-[#82918A]">
                                  {m.verifiedBy?.name ?? 'Verified'}
                                </span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 4: MEDICAL HISTORY & CLINICAL NOTES */}
      {tab === 'history' && (
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Surgeries, Family & Relevant Medical History"
              subtitle={
                healthProfile.historyVerifiedBy
                  ? `Verified by ${healthProfile.historyVerifiedBy.name}`
                  : 'Document prior surgeries, family conditions, and relevant clinical context'
              }
              action={<StatusBadge label={histBadge.label} tone={histBadge.tone} />}
            />
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                    Previous surgeries & hospitalizations
                  </label>
                  <textarea
                    rows={3}
                    disabled={historyLockedForPatient}
                    value={historyForm.previousSurgeries}
                    onChange={(e) =>
                      setHistoryForm((h) => ({ ...h, previousSurgeries: e.target.value }))
                    }
                    placeholder="e.g. Appendectomy (2018), Knee arthroscopy (2021)"
                    className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-xs text-[#1C302B] disabled:bg-[#EFF6F1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                    Relevant personal medical history
                  </label>
                  <textarea
                    rows={3}
                    disabled={historyLockedForPatient}
                    value={historyForm.relevantMedicalHistory}
                    onChange={(e) =>
                      setHistoryForm((h) => ({
                        ...h,
                        relevantMedicalHistory: e.target.value,
                      }))
                    }
                    placeholder="Childhood illnesses, immunization notes, past hospitalizations..."
                    className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-xs text-[#1C302B] disabled:bg-[#EFF6F1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                    Family medical history
                  </label>
                  <textarea
                    rows={2}
                    disabled={historyLockedForPatient}
                    value={historyForm.familyMedicalHistory}
                    onChange={(e) =>
                      setHistoryForm((h) => ({
                        ...h,
                        familyMedicalHistory: e.target.value,
                      }))
                    }
                    placeholder="e.g. Maternal hypertension, Type 2 diabetes"
                    className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-xs text-[#1C302B] disabled:bg-[#EFF6F1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                    Lifestyle & preventive notes
                  </label>
                  <textarea
                    rows={2}
                    disabled={historyLockedForPatient}
                    value={historyForm.lifestyleNotes}
                    onChange={(e) =>
                      setHistoryForm((h) => ({ ...h, lifestyleNotes: e.target.value }))
                    }
                    placeholder="Smoking status, exercise habits, dietary notes..."
                    className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-xs text-[#1C302B] disabled:bg-[#EFF6F1]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E3EBE5]">
                {historyLockedForPatient ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#0B6657] font-medium">
                    <Lock className="w-3.5 h-3.5" />
                    Verified medical history is locked for clinical accuracy. Contact your doctor for updates.
                  </span>
                ) : (
                  <span className="text-[11px] text-[#82918A]">
                    {isClinician
                      ? 'Saving as a clinician marks history as Verified.'
                      : 'Submitted history is marked Patient-Reported until reviewed by your doctor.'}
                  </span>
                )}

                {!historyLockedForPatient && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveHistory(isClinician)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
                  >
                    {isClinician ? (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Save & Verify History
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        Save Medical History
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </Card>

          {/* Verified Clinical Notes & Diagnoses */}
          <Card>
            <CardHeader
              title={`Clinician Notes & Diagnoses (${clinicalNotes.length})`}
              subtitle="Verified physician assessment notes, diagnoses, and care instructions"
              action={
                isClinician ? (
                  <button
                    type="button"
                    onClick={() => setNoteModalOpen(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add clinical note
                  </button>
                ) : undefined
              }
            />
            {clinicalNotes.length === 0 ? (
              <EmptyState
                compact
                icon={FileCheck2}
                title="No clinician notes recorded yet"
                description={
                  isClinician
                    ? 'Add a verified clinical verification note, diagnosis, or follow-up plan.'
                    : 'Verified physician notes and diagnoses will appear here after clinical review.'
                }
              />
            ) : (
              <div className="divide-y divide-[#E3EBE5]">
                {clinicalNotes.map((note) => (
                  <div key={note.id} className="p-4 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#1C302B]">
                          {note.title}
                        </span>
                        <StatusBadge
                          label={note.noteType.replace(/_/g, ' ')}
                          tone="info"
                        />
                        <StatusBadge label="Verified" tone="success" />
                        {note.diagnosisCode && (
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-[#EFF6F1] text-[#073C35]">
                            {note.diagnosisCode}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#82918A] tabular-nums">
                        {format(new Date(note.createdAt), 'MMM d, yyyy HH:mm')}
                      </span>
                    </div>
                    <p className="text-[#1C302B]/90 leading-relaxed whitespace-pre-line">
                      {note.content}
                    </p>
                    <p className="text-[11px] text-[#82918A]">
                      Authored by {note.doctor?.name ?? note.authorName}
                      {note.doctor?.specialty ? ` (${note.doctor.specialty})` : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ALLERGY MODAL */}
      <Modal
        open={allergyModal.open}
        onClose={() => setAllergyModal({ open: false })}
        title={allergyModal.editing ? 'Edit Allergy' : 'Add Known Allergy'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleAllergySubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Allergen
            </label>
            <input
              type="text"
              required
              value={allergyDraft.allergen}
              onChange={(e) =>
                setAllergyDraft((d) => ({ ...d, allergen: e.target.value }))
              }
              placeholder="e.g. Penicillin, Peanuts, Latex"
              className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Severity
              </label>
              <select
                value={allergyDraft.severity}
                onChange={(e) =>
                  setAllergyDraft((d) => ({
                    ...d,
                    severity: e.target.value as 'MILD' | 'MODERATE' | 'SEVERE',
                  }))
                }
                className="cf-input w-full rounded-xl border border-[#E3EBE5] bg-white px-3 py-2 text-sm"
              >
                <option value="MILD">MILD</option>
                <option value="MODERATE">MODERATE</option>
                <option value="SEVERE">SEVERE</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Reaction
              </label>
              <input
                type="text"
                value={allergyDraft.reaction}
                onChange={(e) =>
                  setAllergyDraft((d) => ({ ...d, reaction: e.target.value }))
                }
                placeholder="e.g. Hives, swelling"
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={allergyDraft.notes}
              onChange={(e) =>
                setAllergyDraft((d) => ({ ...d, notes: e.target.value }))
              }
              className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAllergyModal({ open: false })}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
            >
              Save Allergy
            </button>
          </div>
        </form>
      </Modal>

      {/* CONDITION MODAL */}
      <Modal
        open={conditionModal.open}
        onClose={() => setConditionModal({ open: false })}
        title={
          conditionModal.editing ? 'Edit Medical Condition' : 'Add Medical Condition'
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleConditionSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Condition / Diagnosis Name
            </label>
            <input
              type="text"
              required
              value={conditionDraft.conditionName}
              onChange={(e) =>
                setConditionDraft((d) => ({ ...d, conditionName: e.target.value }))
              }
              placeholder="e.g. Asthma, Essential Hypertension"
              className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Status
              </label>
              <select
                value={conditionDraft.status}
                onChange={(e) =>
                  setConditionDraft((d) => ({
                    ...d,
                    status: e.target.value as 'ACTIVE' | 'MANAGED' | 'RESOLVED',
                  }))
                }
                className="cf-input w-full rounded-xl border border-[#E3EBE5] bg-white px-3 py-2 text-sm"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="MANAGED">MANAGED</option>
                <option value="RESOLVED">RESOLVED</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Diagnosed Date
              </label>
              <input
                type="date"
                value={conditionDraft.diagnosedDate}
                onChange={(e) =>
                  setConditionDraft((d) => ({ ...d, diagnosedDate: e.target.value }))
                }
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Clinical / Patient Notes
            </label>
            <textarea
              rows={2}
              value={conditionDraft.notes}
              onChange={(e) =>
                setConditionDraft((d) => ({ ...d, notes: e.target.value }))
              }
              className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConditionModal({ open: false })}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
            >
              Save Condition
            </button>
          </div>
        </form>
      </Modal>

      {/* MEDICATION MODAL */}
      <Modal
        open={medicationModal.open}
        onClose={() => setMedicationModal({ open: false })}
        title={medicationModal.editing ? 'Edit Medication' : 'Add Medication'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleMedicationSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Medication name
            </label>
            <input
              type="text"
              required
              value={medicationDraft.medicationName}
              onChange={(e) =>
                setMedicationDraft((d) => ({ ...d, medicationName: e.target.value }))
              }
              placeholder="e.g. Lisinopril, Metformin"
              className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Dosage
              </label>
              <input
                type="text"
                value={medicationDraft.dosage}
                onChange={(e) =>
                  setMedicationDraft((d) => ({ ...d, dosage: e.target.value }))
                }
                placeholder="e.g. 10 mg"
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Frequency
              </label>
              <input
                type="text"
                value={medicationDraft.frequency}
                onChange={(e) =>
                  setMedicationDraft((d) => ({ ...d, frequency: e.target.value }))
                }
                placeholder="e.g. Once daily"
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Prescribed by
              </label>
              <input
                type="text"
                value={medicationDraft.prescribedBy}
                onChange={(e) =>
                  setMedicationDraft((d) => ({ ...d, prescribedBy: e.target.value }))
                }
                placeholder="Doctor name"
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Start date
              </label>
              <input
                type="date"
                value={medicationDraft.startDate}
                onChange={(e) =>
                  setMedicationDraft((d) => ({ ...d, startDate: e.target.value }))
                }
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-[#1C302B] cursor-pointer">
            <input
              type="checkbox"
              checked={medicationDraft.active}
              onChange={(e) =>
                setMedicationDraft((d) => ({ ...d, active: e.target.checked }))
              }
              className="accent-[#073C35]"
            />
            Currently taking this medication
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMedicationModal({ open: false })}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
            >
              Save Medication
            </button>
          </div>
        </form>
      </Modal>

      {/* RECORD MEASUREMENT MODAL */}
      <Modal
        open={measurementModalOpen}
        onClose={() => setMeasurementModalOpen(false)}
        title={isClinician ? 'Record Clinical Measurements' : 'Submit Self-Reported Vitals'}
        subtitle="BMI is calculated automatically when both weight and height are provided"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleMeasurementSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Weight (kg)
              </label>
              <input
                type="number"
                step="0.1"
                min="1"
                max="500"
                value={measurementDraft.weightKg}
                onChange={(e) =>
                  setMeasurementDraft((d) => ({ ...d, weightKg: e.target.value }))
                }
                placeholder="e.g. 72.5"
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Height (cm)
              </label>
              <input
                type="number"
                step="0.1"
                min="30"
                max="280"
                value={measurementDraft.heightCm}
                onChange={(e) =>
                  setMeasurementDraft((d) => ({ ...d, heightCm: e.target.value }))
                }
                placeholder="e.g. 175"
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          {liveBmiPreview != null && (
            <div className="rounded-xl bg-[#DDF3E6]/70 border border-[#C5E8D4] px-3.5 py-2.5 flex items-center justify-between text-xs">
              <span className="font-medium text-[#073C35]">
                Auto-calculated BMI: <strong className="tabular-nums">{liveBmiPreview}</strong>
              </span>
              <span className="text-[#0B6657] font-semibold">
                {classifyBmi(liveBmiPreview)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Systolic BP
              </label>
              <input
                type="number"
                min="40"
                max="300"
                value={measurementDraft.bloodPressureSystolic}
                onChange={(e) =>
                  setMeasurementDraft((d) => ({
                    ...d,
                    bloodPressureSystolic: e.target.value,
                  }))
                }
                placeholder="120"
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Diastolic BP
              </label>
              <input
                type="number"
                min="20"
                max="200"
                value={measurementDraft.bloodPressureDiastolic}
                onChange={(e) =>
                  setMeasurementDraft((d) => ({
                    ...d,
                    bloodPressureDiastolic: e.target.value,
                  }))
                }
                placeholder="80"
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Temp (°C)
              </label>
              <input
                type="number"
                step="0.1"
                min="30"
                max="45"
                value={measurementDraft.temperatureCelsius}
                onChange={(e) =>
                  setMeasurementDraft((d) => ({
                    ...d,
                    temperatureCelsius: e.target.value,
                  }))
                }
                placeholder="36.8"
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Measurement Date & Time
            </label>
            <input
              type="datetime-local"
              value={measurementDraft.measuredAt}
              onChange={(e) =>
                setMeasurementDraft((d) => ({ ...d, measuredAt: e.target.value }))
              }
              className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={measurementDraft.notes}
              onChange={(e) =>
                setMeasurementDraft((d) => ({ ...d, notes: e.target.value }))
              }
              placeholder="Resting posture, home cuff, post-exercise, etc."
              className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setMeasurementModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
            >
              Save Measurement
            </button>
          </div>
        </form>
      </Modal>

      {/* CLINICAL NOTE MODAL (Clinician only) */}
      {isClinician && (
        <Modal
          open={noteModalOpen}
          onClose={() => setNoteModalOpen(false)}
          title="Add Verified Clinical Note"
          subtitle="Recorded permanently with your physician credentials and timestamp"
          maxWidthClass="max-w-lg"
        >
          <form onSubmit={handleNoteSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Note Title
              </label>
              <input
                type="text"
                required
                value={noteDraft.title}
                onChange={(e) =>
                  setNoteDraft((d) => ({ ...d, title: e.target.value }))
                }
                placeholder="e.g. Allergy verification & baseline intake review"
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Note Type
                </label>
                <select
                  value={noteDraft.noteType}
                  onChange={(e) =>
                    setNoteDraft((d) => ({
                      ...d,
                      noteType: e.target.value as typeof noteDraft.noteType,
                    }))
                  }
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] bg-white px-3 py-2 text-sm"
                >
                  <option value="CLINICAL_VERIFICATION">Clinical Verification</option>
                  <option value="DIAGNOSIS">Diagnosis</option>
                  <option value="FOLLOW_UP">Follow-up Plan</option>
                  <option value="GENERAL">General Assessment</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                  Diagnosis Code (optional)
                </label>
                <input
                  type="text"
                  value={noteDraft.diagnosisCode}
                  onChange={(e) =>
                    setNoteDraft((d) => ({ ...d, diagnosisCode: e.target.value }))
                  }
                  placeholder="e.g. ICD-10 I10"
                  className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1C302B] mb-1.5">
                Clinical Findings & Plan
              </label>
              <textarea
                rows={4}
                required
                value={noteDraft.content}
                onChange={(e) =>
                  setNoteDraft((d) => ({ ...d, content: e.target.value }))
                }
                placeholder="Document verified allergies, clinical assessment, diagnosis, and next steps..."
                className="cf-input w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNoteModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
              >
                Save Verified Note
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

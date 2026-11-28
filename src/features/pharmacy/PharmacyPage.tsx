import React, { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  AlertTriangle,
  Archive,
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  Eye,
  Flag,
  LayoutDashboard,
  Package,
  Pill,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Truck,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { apiRequest } from '../../lib/api';
import {
  DosageForm,
  Medicine,
  MedicineBatch,
  NavRoute,
  PharmacyReportBundle,
  Prescription,
  StockTransactionType,
  Supplier,
} from '../../types/clinic';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import {
  StatusBadge,
  prescriptionStatusTone,
  stockAlertTone,
} from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';

type PharmacyTab =
  | 'dashboard'
  | 'inventory'
  | 'prescriptions'
  | 'dispensing'
  | 'stock'
  | 'suppliers'
  | 'reports';

const ROUTE_TO_TAB: Partial<Record<NavRoute, PharmacyTab>> = {
  pharmacy_dashboard: 'dashboard',
  pharmacy_inventory: 'inventory',
  pharmacy_prescriptions: 'prescriptions',
  pharmacy_dispensing: 'dispensing',
  pharmacy_stock: 'stock',
  pharmacy_suppliers: 'suppliers',
  pharmacy_reports: 'reports',
};

const TAB_TO_ROUTE: Record<PharmacyTab, NavRoute> = {
  dashboard: 'pharmacy_dashboard',
  inventory: 'pharmacy_inventory',
  prescriptions: 'pharmacy_prescriptions',
  dispensing: 'pharmacy_dispensing',
  stock: 'pharmacy_stock',
  suppliers: 'pharmacy_suppliers',
  reports: 'pharmacy_reports',
};

const DOSAGE_FORMS: DosageForm[] = [
  'TABLET',
  'CAPSULE',
  'SYRUP',
  'INJECTION',
  'CREAM',
  'OINTMENT',
  'DROPS',
  'INHALER',
  'POWDER',
  'OTHER',
];

const ADJUSTMENT_TYPES: Array<{
  value: Exclude<StockTransactionType, 'STOCK_RECEIVED' | 'STOCK_DISPENSED'>;
  label: string;
}> = [
  { value: 'STOCK_ADJUSTED', label: 'Stock Count Adjustment (+/-)' },
  { value: 'STOCK_EXPIRED', label: 'Write-off Expired Stock' },
  { value: 'STOCK_DAMAGED', label: 'Write-off Damaged Stock' },
  { value: 'STOCK_RETURNED', label: 'Returned to Supplier / Restock' },
];

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PharmacyPage() {
  const {
    authUser,
    activeRoute,
    setActiveRoute,
    pharmacyOverview,
    medicineCategories,
    medicines,
    medicineBatches,
    suppliers,
    prescriptions,
    dispensings,
    stockTransactions,
    createMedicineCategory,
    saveMedicine,
    toggleArchiveMedicine,
    saveSupplier,
    receiveMedicineBatch,
    adjustBatchStock,
    reviewPrescription,
    dispensePrescription,
    downloadPrescriptionPdf,
    downloadDispensingReceiptPdf,
    fetchPharmacyReports,
    addToast,
  } = useClinic();

  const isPharmacist = authUser?.role === 'PHARMACIST';
  const [localTab, setLocalTab] = useState<PharmacyTab>('dashboard');
  const activeTab: PharmacyTab = ROUTE_TO_TAB[activeRoute] ?? localTab;

  const selectTab = (tab: PharmacyTab) => {
    setLocalTab(tab);
    if (isPharmacist || activeRoute.startsWith('pharmacy_')) {
      setActiveRoute(TAB_TO_ROUTE[tab]);
    }
  };

  // Inventory filters & modals
  const [medSearch, setMedSearch] = useState('');
  const [medCategoryFilter, setMedCategoryFilter] = useState('all');
  const [showArchivedMeds, setShowArchivedMeds] = useState(false);
  const [selectedMedDetail, setSelectedMedDetail] = useState<Medicine | null>(null);

  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMed, setEditingMed] = useState<Medicine | null>(null);
  const [medForm, setMedForm] = useState({
    name: '',
    genericName: '',
    brandName: '',
    categoryId: '',
    description: '',
    strength: '',
    dosageForm: 'TABLET' as DosageForm,
    unitOfMeasurement: 'tablets',
    reorderLevel: 20,
    storageInstructions: 'Store in a cool, dry place below 25°C',
    requiresPrescription: true,
  });

  // Batch Receive & Stock Adjust modals
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [receiveForm, setReceiveForm] = useState({
    medicineId: '',
    supplierId: '',
    batchNumber: '',
    quantityReceived: 50,
    purchasePriceCents: 0,
    expiryDate: format(new Date(Date.now() + 180 * 86400000), 'yyyy-MM-dd'),
    receivedDate: format(new Date(), 'yyyy-MM-dd'),
    notes: '',
  });

  const [adjustTargetBatch, setAdjustTargetBatch] = useState<MedicineBatch | null>(null);
  const [adjustType, setAdjustType] = useState<
    Exclude<StockTransactionType, 'STOCK_RECEIVED' | 'STOCK_DISPENSED'>
  >('STOCK_ADJUSTED');
  const [adjustQty, setAdjustQty] = useState<number>(1);
  const [adjustReason, setAdjustReason] = useState('');

  // Suppliers modal & batch drawer
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [supplierForm, setSupplierForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
    active: true,
  });
  const [supplierBatchesModal, setSupplierBatchesModal] = useState<{
    supplier: Supplier;
    batches: MedicineBatch[];
  } | null>(null);

  // Prescriptions & Dispensing modals
  const [rxStatusFilter, setRxStatusFilter] = useState<string>('all');
  const [rxSearch, setRxSearch] = useState('');
  const [concernModalRx, setConcernModalRx] = useState<Prescription | null>(null);
  const [concernText, setConcernText] = useState('');

  const [dispenseTargetRx, setDispenseTargetRx] = useState<Prescription | null>(null);
  const [dispenseNotes, setDispenseNotes] = useState('');
  const [dispenseLines, setDispenseLines] = useState<
    Record<string, { quantity: number; batchId: string }>
  >({});
  const [submittingDispense, setSubmittingDispense] = useState(false);

  // Reports state
  const [reportFrom, setReportFrom] = useState(
    format(new Date(Date.now() - 30 * 86400000), 'yyyy-MM-dd')
  );
  const [reportTo, setReportTo] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [reportSection, setReportSection] = useState<
    'inventory' | 'expiry' | 'movements' | 'dispensing' | 'prescriptions'
  >('inventory');
  const [reportData, setReportData] = useState<PharmacyReportBundle | null>(null);
  const [loadingReports, setLoadingReports] = useState(false);

  useEffect(() => {
    if (activeTab === 'reports') {
      setLoadingReports(true);
      fetchPharmacyReports({ fromDate: reportFrom, toDate: reportTo })
        .then(setReportData)
        .catch(() => undefined)
        .finally(() => setLoadingReports(false));
    }
  }, [activeTab, reportFrom, reportTo, fetchPharmacyReports]);

  const openNewMedicineModal = () => {
    setEditingMed(null);
    setMedForm({
      name: '',
      genericName: '',
      brandName: '',
      categoryId: medicineCategories[0]?.id ?? '',
      description: '',
      strength: '',
      dosageForm: 'TABLET',
      unitOfMeasurement: 'tablets',
      reorderLevel: 20,
      storageInstructions: 'Store in a cool, dry place below 25°C',
      requiresPrescription: true,
    });
    setMedModalOpen(true);
  };

  const openEditMedicineModal = (med: Medicine) => {
    setEditingMed(med);
    setMedForm({
      name: med.name,
      genericName: med.genericName,
      brandName: med.brandName,
      categoryId: med.categoryId,
      description: med.description,
      strength: med.strength,
      dosageForm: med.dosageForm,
      unitOfMeasurement: med.unitOfMeasurement,
      reorderLevel: med.reorderLevel,
      storageInstructions: med.storageInstructions,
      requiresPrescription: med.requiresPrescription,
    });
    setMedModalOpen(true);
  };

  const openReceiveBatchModal = (medicineId?: string) => {
    setReceiveForm({
      medicineId: medicineId || medicines.find((m) => m.active)?.id || '',
      supplierId: suppliers.find((s) => s.active)?.id || '',
      batchNumber: '',
      quantityReceived: 50,
      purchasePriceCents: 0,
      expiryDate: format(new Date(Date.now() + 180 * 86400000), 'yyyy-MM-dd'),
      receivedDate: format(new Date(), 'yyyy-MM-dd'),
      notes: '',
    });
    setReceiveModalOpen(true);
  };

  const openDispenseModal = (rx: Prescription) => {
    const initial: Record<string, { quantity: number; batchId: string }> = {};
    rx.items.forEach((item) => {
      const remaining = Math.max(0, item.quantityPrescribed - item.quantityDispensed);
      const stockAvail = item.availableStock ?? 0;
      initial[item.id] = {
        quantity: item.medicineId ? Math.min(remaining, stockAvail) : 0,
        batchId: '',
      };
    });
    setDispenseLines(initial);
    setDispenseNotes('');
    setDispenseTargetRx(rx);
  };

  const filteredMedicines = useMemo(() => {
    const q = medSearch.trim().toLowerCase();
    return medicines.filter((m) => {
      if (!showArchivedMeds && !m.active) return false;
      if (medCategoryFilter !== 'all' && m.categoryId !== medCategoryFilter) return false;
      if (q) {
        return (
          m.name.toLowerCase().includes(q) ||
          m.genericName.toLowerCase().includes(q) ||
          m.brandName.toLowerCase().includes(q) ||
          m.strength.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [medicines, medSearch, medCategoryFilter, showArchivedMeds]);

  const filteredPrescriptions = useMemo(() => {
    const q = rxSearch.trim().toLowerCase();
    return prescriptions.filter((rx) => {
      if (rxStatusFilter !== 'all' && rx.status !== rxStatusFilter) return false;
      if (q) {
        return (
          rx.prescriptionNumber.toLowerCase().includes(q) ||
          (rx.patient?.name ?? '').toLowerCase().includes(q) ||
          rx.doctor.name.toLowerCase().includes(q) ||
          rx.items.some((i) => i.medicineName.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [prescriptions, rxStatusFilter, rxSearch]);

  const handleOpenSupplierBatches = async (supplier: Supplier) => {
    try {
      const res = await apiRequest<{
        supplier: Supplier & { batches: MedicineBatch[] };
      }>(`/api/pharmacy/suppliers/${supplier.id}/batches`);
      setSupplierBatchesModal({ supplier: res.supplier, batches: res.supplier.batches });
    } catch (err) {
      addToast({
        title: 'Unable to load supplier deliveries',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const tabs: Array<{ id: PharmacyTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'inventory', label: 'Medicines', icon: Package },
    { id: 'prescriptions', label: 'Prescriptions', icon: ClipboardCheck },
    { id: 'dispensing', label: 'Dispensing', icon: Pill },
    { id: 'stock', label: 'Stock & Batches', icon: Boxes },
    { id: 'suppliers', label: 'Suppliers', icon: Truck },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pharmacy Management"
        subtitle="Medicine inventory, FEFO batch tracking, prescriptions, dispensing, and supplier operations"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openReceiveBatchModal()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer"
            >
              <Boxes className="w-3.5 h-3.5 text-[#0B6657]" />
              Receive Stock
            </button>
            <button
              type="button"
              onClick={openNewMedicineModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Register Medicine
            </button>
          </div>
        }
      />

      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-[#E3EBE5]">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => selectTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#073C35] text-white'
                  : 'text-[#52655E] hover:bg-[#EFF6F1] hover:text-[#1C302B]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {t.id === 'prescriptions' && (pharmacyOverview?.pendingPrescriptions ?? 0) > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-[#20B875] text-[#073C35] text-[10px] font-bold tabular-nums">
                  {pharmacyOverview?.pendingPrescriptions}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. DASHBOARD OVERVIEW */}
      {activeTab === 'dashboard' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <StatCard
              label="Active Medicines"
              value={pharmacyOverview?.totalMedicines ?? medicines.filter((m) => m.active).length}
              supporting={`${pharmacyOverview?.lowStockCount ?? 0} low stock alert(s)`}
              icon={Package}
              tone="default"
              onClick={() => selectTab('inventory')}
            />
            <StatCard
              label="Non-Expired Units"
              value={pharmacyOverview?.totalUnitsInStock ?? 0}
              supporting={`${pharmacyOverview?.nearExpiryCount ?? 0} batch(es) expiring ≤30d`}
              icon={Boxes}
              tone={(pharmacyOverview?.nearExpiryCount ?? 0) > 0 ? 'warning' : 'success'}
              onClick={() => selectTab('stock')}
            />
            <StatCard
              label="Pending Prescriptions"
              value={pharmacyOverview?.pendingPrescriptions ?? 0}
              supporting="Awaiting review or dispense"
              icon={ClipboardCheck}
              tone={(pharmacyOverview?.pendingPrescriptions ?? 0) > 0 ? 'info' : 'default'}
              onClick={() => selectTab('prescriptions')}
            />
            <StatCard
              label="Dispensed Today"
              value={pharmacyOverview?.dispensedToday ?? 0}
              supporting={`${dispensings.length} total receipt(s)`}
              icon={Pill}
              tone="success"
              onClick={() => selectTab('dispensing')}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Low Stock Alerts */}
            <Card>
              <CardHeader
                title="Low Stock Alerts"
                subtitle="Medicines at or below configured reorder level"
                action={
                  <button
                    type="button"
                    onClick={() => selectTab('inventory')}
                    className="text-xs font-medium text-[#0B6657] hover:underline cursor-pointer"
                  >
                    Manage inventory
                  </button>
                }
              />
              {(pharmacyOverview?.lowStockMedicines ?? []).length === 0 ? (
                <EmptyState
                  compact
                  icon={CheckCircle2}
                  title="All active medicines well-stocked"
                  description="No items are currently below their reorder threshold."
                />
              ) : (
                <div className="divide-y divide-[#E3EBE5]">
                  {pharmacyOverview!.lowStockMedicines.slice(0, 6).map((item) => (
                    <div
                      key={item.id}
                      className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1C302B] truncate">
                          {item.name} · {item.strength}
                        </p>
                        <p className="text-[#82918A] truncate">
                          {item.category} · Reorder level: {item.reorderLevel} {item.unitOfMeasurement}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge
                          label={`${item.availableQuantity} ${item.unitOfMeasurement}`}
                          tone={item.availableQuantity === 0 ? 'danger' : 'warning'}
                        />
                        <button
                          type="button"
                          onClick={() => openReceiveBatchModal(item.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#073C35] text-white text-[11px] font-medium cursor-pointer"
                        >
                          Restock
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Expiry & Near-Expiry Alerts */}
            <Card>
              <CardHeader
                title="Expiry & Near-Expiry Batches"
                subtitle="Expired stock is blocked from dispensing; ≤30 days flagged for priority FEFO"
                action={
                  <button
                    type="button"
                    onClick={() => selectTab('stock')}
                    className="text-xs font-medium text-[#0B6657] hover:underline cursor-pointer"
                  >
                    View batches
                  </button>
                }
              />
              {(pharmacyOverview?.expiredBatchesWithStock ?? []).length === 0 &&
              (pharmacyOverview?.nearExpiryBatches ?? []).length === 0 ? (
                <EmptyState
                  compact
                  icon={CheckCircle2}
                  title="No expiry alerts"
                  description="No stocked batches are expired or expiring within 30 days."
                />
              ) : (
                <div className="divide-y divide-[#E3EBE5]">
                  {[
                    ...(pharmacyOverview?.expiredBatchesWithStock ?? []).map((b) => ({
                      ...b,
                      _tag: 'EXPIRED' as const,
                    })),
                    ...(pharmacyOverview?.nearExpiryBatches ?? []).map((b) => ({
                      ...b,
                      _tag: 'NEAR_EXPIRY' as const,
                    })),
                  ]
                    .slice(0, 6)
                    .map((batch) => (
                      <div
                        key={batch.id}
                        className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#1C302B] truncate">
                            {batch.medicine?.name ?? 'Medicine'} · Batch {batch.batchNumber}
                          </p>
                          <p className="text-[#82918A] tabular-nums">
                            Expiry: {batch.expiryDate} · Qty: {batch.availableQuantity}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <StatusBadge
                            label={batch._tag === 'EXPIRED' ? 'Expired' : 'Expiring ≤30d'}
                            tone={stockAlertTone(batch._tag)}
                          />
                          {batch._tag === 'EXPIRED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustTargetBatch(batch);
                                setAdjustType('STOCK_EXPIRED');
                                setAdjustQty(batch.availableQuantity);
                                setAdjustReason('Expired batch write-off');
                              }}
                              className="px-2 py-1 rounded-lg border border-[#F4C8C6] bg-[#FCE6E5] text-[#9F2D28] text-[11px] font-medium cursor-pointer"
                            >
                              Write off
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </Card>
          </div>

          {/* Recent Dispensings */}
          <Card>
            <CardHeader
              title="Recent Dispensing Activity"
              subtitle="Latest FEFO medication issuances and receipts"
              action={
                <button
                  type="button"
                  onClick={() => selectTab('dispensing')}
                  className="text-xs font-medium text-[#0B6657] hover:underline cursor-pointer"
                >
                  All dispensings
                </button>
              }
            />
            {(pharmacyOverview?.recentDispensings ?? dispensings).length === 0 ? (
              <EmptyState
                compact
                icon={Pill}
                title="No dispensing records yet"
                description="Dispensed prescriptions and receipt PDFs will appear here."
              />
            ) : (
              <div className="divide-y divide-[#E3EBE5]">
                {(pharmacyOverview?.recentDispensings ?? dispensings).slice(0, 5).map((d) => (
                  <div
                    key={d.id}
                    className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1C302B] truncate">
                        {d.receiptNumber} · {d.patient?.name ?? 'Patient'} (
                        {d.prescription?.prescriptionNumber ?? 'Rx'})
                      </p>
                      <p className="text-[#82918A] truncate">
                        {d.items
                          .map((it) => `${it.medicine?.name ?? 'Med'} ×${it.quantityDispensed}`)
                          .join(', ')}{' '}
                        · {format(new Date(d.dispensedAt), 'MMM d, HH:mm')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        downloadDispensingReceiptPdf(d.id, `${d.receiptNumber}.pdf`)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#073C35] cursor-pointer self-start sm:self-auto"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Receipt PDF
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* 2. MEDICINE INVENTORY */}
      {activeTab === 'inventory' && (
        <div className="space-y-4">
          <Card padding="sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-4 h-4 text-[#82918A] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={medSearch}
                    onChange={(e) => setMedSearch(e.target.value)}
                    placeholder="Search medicine, generic, brand..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-[#E3EBE5] text-xs"
                  />
                </div>
                <select
                  value={medCategoryFilter}
                  onChange={(e) => setMedCategoryFilter(e.target.value)}
                  className="rounded-xl border border-[#E3EBE5] px-3 py-1.5 text-xs bg-white"
                >
                  <option value="all">All categories</option>
                  {medicineCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-[#52655E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showArchivedMeds}
                    onChange={(e) => setShowArchivedMeds(e.target.checked)}
                    className="accent-[#073C35]"
                  />
                  Show archived
                </label>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCategoryModalOpen(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Category
                </button>
                <button
                  type="button"
                  onClick={openNewMedicineModal}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Medicine
                </button>
              </div>
            </div>
          </Card>

          <Card>
            {filteredMedicines.length === 0 ? (
              <EmptyState
                icon={Package}
                title="No medicines found"
                description="Register medicines in the inventory or adjust your category/search filters."
                action={
                  <button
                    type="button"
                    onClick={openNewMedicineModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Register first medicine
                  </button>
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#EFF6F1] text-[#52655E] border-b border-[#E3EBE5]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Medicine</th>
                      <th className="px-4 py-3 font-semibold">Category</th>
                      <th className="px-4 py-3 font-semibold">Form & Strength</th>
                      <th className="px-4 py-3 font-semibold">Available Stock</th>
                      <th className="px-4 py-3 font-semibold">Nearest Expiry</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3EBE5]">
                    {filteredMedicines.map((med) => (
                      <tr key={med.id} className="hover:bg-[#EFF6F1]/40">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#1C302B]">{med.name}</p>
                          <p className="text-[11px] text-[#82918A]">
                            {med.genericName}
                            {med.brandName ? ` · ${med.brandName}` : ''}
                            {med.requiresPrescription ? ' · Rx Required' : ' · OTC'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-[#52655E]">{med.category?.name}</td>
                        <td className="px-4 py-3 text-[#1C302B]">
                          {med.dosageForm} · {med.strength}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <span className="font-semibold text-[#1C302B]">
                            {med.availableStock}
                          </span>{' '}
                          <span className="text-[#82918A]">{med.unitOfMeasurement}</span>
                          {med.expiredStock > 0 && (
                            <p className="text-[10px] text-[#9F2D28]">
                              +{med.expiredStock} expired
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[#52655E]">
                          {med.nearestExpiry ?? '—'}
                        </td>
                        <td className="px-4 py-3">
                          {!med.active ? (
                            <StatusBadge label="Archived" tone="neutral" />
                          ) : med.availableStock === 0 ? (
                            <StatusBadge label="Out of Stock" tone="danger" />
                          ) : med.isLowStock ? (
                            <StatusBadge label="Low Stock" tone="warning" />
                          ) : (
                            <StatusBadge label="In Stock" tone="success" />
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedMedDetail(med)}
                              title="View details & batches"
                              className="p-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] text-[#1C302B] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openReceiveBatchModal(med.id)}
                              title="Receive stock batch"
                              className="p-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] text-[#0B6657] cursor-pointer"
                            >
                              <Boxes className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditMedicineModal(med)}
                              title="Edit medicine"
                              className="p-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] text-[#1C302B] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleArchiveMedicine(med.id)}
                              title={med.active ? 'Archive medicine' : 'Restore medicine'}
                              className="p-1.5 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] text-[#82918A] cursor-pointer"
                            >
                              {med.active ? (
                                <Archive className="w-3.5 h-3.5" />
                              ) : (
                                <RotateCcw className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* 3. PRESCRIPTIONS QUEUE (PHARMACIST / ADMIN) */}
      {activeTab === 'prescriptions' && (
        <div className="space-y-4">
          <Card padding="sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-[#82918A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rxSearch}
                  onChange={(e) => setRxSearch(e.target.value)}
                  placeholder="Search Rx #, patient, doctor, or medication..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-[#E3EBE5] text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {['all', 'PENDING', 'UNDER_REVIEW', 'PARTIALLY_DISPENSED', 'DISPENSED', 'CANCELLED'].map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setRxStatusFilter(st)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                        rxStatusFilter === st
                          ? 'bg-[#073C35] text-white'
                          : 'bg-[#EFF6F1] text-[#52655E] hover:text-[#1C302B]'
                      }`}
                    >
                      {st === 'all' ? 'All' : st.replace(/_/g, ' ')}
                    </button>
                  )
                )}
              </div>
            </div>
          </Card>

          {filteredPrescriptions.length === 0 ? (
            <Card>
              <EmptyState
                icon={ClipboardCheck}
                title="No prescriptions match filters"
                description="Doctor-issued prescriptions will appear here for pharmacist verification and FEFO dispensing."
              />
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredPrescriptions.map((rx) => {
                const canDispense =
                  rx.status !== 'DISPENSED' && rx.status !== 'CANCELLED';
                return (
                  <Card key={rx.id} padding="md" className="space-y-3">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#073C35]">
                            {rx.prescriptionNumber}
                          </span>
                          <StatusBadge
                            label={rx.status.replace(/_/g, ' ')}
                            tone={prescriptionStatusTone(rx.status)}
                          />
                          <span className="text-[11px] text-[#82918A] tabular-nums">
                            {rx.prescriptionDate}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#1C302B]">
                          {rx.patient?.name ?? 'Patient'} ·{' '}
                          <span className="font-normal text-[#52655E]">
                            Prescribed by {rx.doctor.name} ({rx.doctor.specialty})
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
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
                        {canDispense && rx.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => reviewPrescription(rx.id, 'MARK_UNDER_REVIEW')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium text-[#1C302B] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Mark Under Review
                          </button>
                        )}
                        {canDispense && (
                          <button
                            type="button"
                            onClick={() => {
                              setConcernModalRx(rx);
                              setConcernText(rx.pharmacistConcern || '');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#F6DFB0] bg-[#FFF2D7] text-[#8C5A00] text-xs font-medium cursor-pointer"
                          >
                            <Flag className="w-3.5 h-3.5" />
                            Flag Concern
                          </button>
                        )}
                        {canDispense && (
                          <button
                            type="button"
                            onClick={() => openDispenseModal(rx)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#073C35] hover:bg-[#0B6657] text-white text-xs font-medium cursor-pointer"
                          >
                            <Pill className="w-3.5 h-3.5" />
                            Dispense
                          </button>
                        )}
                      </div>
                    </div>

                    {rx.pharmacistConcern && (
                      <div className="rounded-xl border border-[#F6DFB0] bg-[#FFF2D7]/70 px-3.5 py-2.5 text-xs text-[#8C5A00] flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-semibold">Pharmacist Concern Flagged</p>
                            <p>{rx.pharmacistConcern}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => reviewPrescription(rx.id, 'CLEAR_CONCERN')}
                          className="text-[11px] font-semibold underline cursor-pointer shrink-0"
                        >
                          Clear
                        </button>
                      </div>
                    )}

                    <div className="rounded-xl border border-[#E3EBE5] overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#EFF6F1] text-[#52655E]">
                          <tr>
                            <th className="px-3 py-2 font-semibold">Medication</th>
                            <th className="px-3 py-2 font-semibold">Dosage & Regimen</th>
                            <th className="px-3 py-2 font-semibold">Progress</th>
                            <th className="px-3 py-2 font-semibold">Inventory Stock</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E3EBE5]">
                          {rx.items.map((item) => {
                            const remaining = Math.max(
                              0,
                              item.quantityPrescribed - item.quantityDispensed
                            );
                            return (
                              <tr key={item.id}>
                                <td className="px-3 py-2 font-medium text-[#1C302B]">
                                  {item.medicineName}
                                  {item.instructions && (
                                    <p className="text-[11px] text-[#82918A] font-normal">
                                      {item.instructions}
                                    </p>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-[#52655E]">
                                  {item.dosage} · {item.frequency} · {item.duration}
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                  <span className="font-semibold text-[#1C302B]">
                                    {item.quantityDispensed}
                                  </span>{' '}
                                  / {item.quantityPrescribed} dispensed
                                  {remaining > 0 && (
                                    <span className="text-[11px] text-[#82918A] ml-1">
                                      ({remaining} remaining)
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                  {item.medicineId ? (
                                    <StatusBadge
                                      label={`${item.availableStock ?? 0} avail`}
                                      tone={(item.availableStock ?? 0) > 0 ? 'success' : 'danger'}
                                    />
                                  ) : (
                                    <StatusBadge label="Unlinked item" tone="neutral" />
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {rx.notes && (
                      <p className="text-[11px] text-[#82918A]">
                        Doctor notes: <span className="text-[#1C302B]">{rx.notes}</span>
                      </p>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. DISPENSING HISTORY */}
      {activeTab === 'dispensing' && (
        <Card>
          <CardHeader
            title="Dispensing History"
            subtitle="Complete audit trail of medication issuances, batch numbers, and patient receipts"
          />
          {dispensings.length === 0 ? (
            <EmptyState
              icon={Pill}
              title="No dispensings recorded yet"
              description="Use the Prescriptions tab to dispense prescribed medicines using FEFO batch selection."
            />
          ) : (
            <div className="divide-y divide-[#E3EBE5]">
              {dispensings.map((disp) => (
                <div
                  key={disp.id}
                  className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-[#073C35]">
                        {disp.receiptNumber}
                      </span>
                      <StatusBadge label="Dispensed" tone="success" />
                      <span className="text-[#82918A] tabular-nums">
                        {format(new Date(disp.dispensedAt), 'MMM d, yyyy HH:mm')}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-[#1C302B]">
                      {disp.patient?.name ?? 'Patient'} ·{' '}
                      <span className="font-normal text-[#52655E]">
                        Rx {disp.prescription?.prescriptionNumber ?? ''} · Pharmacist:{' '}
                        {disp.pharmacist?.name ?? 'Staff'}
                      </span>
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {disp.items.map((it) => (
                        <span
                          key={it.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#EFF6F1] border border-[#E3EBE5] text-[11px] text-[#1C302B]"
                        >
                          {it.medicine?.name ?? 'Med'} ×{it.quantityDispensed} (Batch{' '}
                          {it.batch?.batchNumber ?? '—'}, Exp {it.batch?.expiryDate ?? '—'})
                        </span>
                      ))}
                    </div>
                    {disp.notes && (
                      <p className="text-[11px] text-[#82918A]">Notes: {disp.notes}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadDispensingReceiptPdf(disp.id, `${disp.receiptNumber}.pdf`)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#DDF3E6] hover:bg-[#cae9d7] text-[#073C35] text-xs font-medium cursor-pointer shrink-0 self-start lg:self-auto"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Receipt PDF
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* 5. STOCK & BATCHES */}
      {activeTab === 'stock' && (
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Medicine Batches (FEFO Ordered)"
              subtitle="Earliest-expiring valid batches are dispensed first; expired batches are blocked from dispensing"
              action={
                <button
                  type="button"
                  onClick={() => openReceiveBatchModal()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Receive Batch
                </button>
              }
            />
            {medicineBatches.length === 0 ? (
              <EmptyState
                icon={Boxes}
                title="No medicine batches recorded"
                description="Receive new supplier stock batches to begin tracking expiry dates and available units."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#EFF6F1] text-[#52655E] border-b border-[#E3EBE5]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Medicine</th>
                      <th className="px-4 py-3 font-semibold">Batch #</th>
                      <th className="px-4 py-3 font-semibold">Supplier</th>
                      <th className="px-4 py-3 font-semibold">Received / Avail</th>
                      <th className="px-4 py-3 font-semibold">Expiry Date</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Adjust</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3EBE5]">
                    {medicineBatches.map((b) => (
                      <tr key={b.id} className="hover:bg-[#EFF6F1]/40">
                        <td className="px-4 py-3 font-semibold text-[#1C302B]">
                          {b.medicine?.name ?? 'Medicine'}{' '}
                          <span className="font-normal text-[#82918A]">
                            {b.medicine?.strength}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-[#1C302B]">{b.batchNumber}</td>
                        <td className="px-4 py-3 text-[#52655E]">
                          {b.supplier?.name ?? 'Direct / Unspecified'}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <span className="font-semibold text-[#1C302B]">
                            {b.availableQuantity}
                          </span>{' '}
                          / {b.quantityReceived}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[#52655E]">
                          {b.expiryDate}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            label={(b.expiryStatus ?? 'ACTIVE').replace(/_/g, ' ')}
                            tone={stockAlertTone(b.expiryStatus ?? 'ACTIVE')}
                          />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustTargetBatch(b);
                              setAdjustType(
                                b.expiryStatus === 'EXPIRED' ? 'STOCK_EXPIRED' : 'STOCK_ADJUSTED'
                              );
                              setAdjustQty(1);
                              setAdjustReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E3EBE5] hover:bg-[#EFF6F1] text-[11px] font-medium cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3 h-3" />
                            Adjust
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Stock Transaction Ledger"
              subtitle="All receipts, FEFO dispensings, manual count adjustments, and write-offs"
            />
            {stockTransactions.length === 0 ? (
              <EmptyState
                compact
                icon={RefreshCw}
                title="No stock movements yet"
                description="Every batch receipt, dispensing, and adjustment is recorded here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#EFF6F1] text-[#52655E] border-b border-[#E3EBE5]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Timestamp</th>
                      <th className="px-4 py-2.5 font-semibold">Type</th>
                      <th className="px-4 py-2.5 font-semibold">Medicine / Batch</th>
                      <th className="px-4 py-2.5 font-semibold">Change</th>
                      <th className="px-4 py-2.5 font-semibold">Balance</th>
                      <th className="px-4 py-2.5 font-semibold">Reason & Actor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3EBE5]">
                    {stockTransactions.slice(0, 40).map((tx) => (
                      <tr key={tx.id}>
                        <td className="px-4 py-2.5 tabular-nums text-[#82918A]">
                          {format(new Date(tx.createdAt), 'MMM d, HH:mm')}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge
                            label={tx.type.replace('STOCK_', '').replace(/_/g, ' ')}
                            tone={
                              tx.quantity > 0
                                ? 'success'
                                : tx.type === 'STOCK_DISPENSED'
                                ? 'info'
                                : 'warning'
                            }
                          />
                        </td>
                        <td className="px-4 py-2.5 text-[#1C302B]">
                          {tx.medicine?.name ?? 'Medicine'}{' '}
                          <span className="text-[#82918A]">
                            {tx.batch?.batchNumber ? `(${tx.batch.batchNumber})` : ''}
                          </span>
                        </td>
                        <td
                          className={`px-4 py-2.5 font-semibold tabular-nums ${
                            tx.quantity >= 0 ? 'text-[#0B6657]' : 'text-[#9F2D28]'
                          }`}
                        >
                          {tx.quantity > 0 ? `+${tx.quantity}` : tx.quantity}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums text-[#1C302B]">
                          {tx.balanceAfter}
                        </td>
                        <td className="px-4 py-2.5 text-[#52655E]">
                          {tx.reason}
                          {tx.user?.name ? ` · ${tx.user.name}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* 6. SUPPLIERS */}
      {activeTab === 'suppliers' && (
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Medicine Suppliers"
              subtitle="Maintain approved pharmaceutical vendors and inspect batch delivery history"
              action={
                <button
                  type="button"
                  onClick={() => {
                    setEditingSupplier(null);
                    setSupplierForm({
                      name: '',
                      contactPerson: '',
                      phone: '',
                      email: '',
                      address: '',
                      notes: '',
                      active: true,
                    });
                    setSupplierModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Supplier
                </button>
              }
            />
            {suppliers.length === 0 ? (
              <EmptyState
                icon={Truck}
                title="No suppliers registered"
                description="Add your clinic's pharmaceutical suppliers to link incoming batches and track deliveries."
              />
            ) : (
              <div className="divide-y divide-[#E3EBE5]">
                {suppliers.map((sup) => (
                  <div
                    key={sup.id}
                    className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-[#1C302B]">{sup.name}</p>
                        <StatusBadge
                          label={sup.active ? 'Active' : 'Inactive'}
                          tone={sup.active ? 'success' : 'neutral'}
                        />
                      </div>
                      <p className="text-[#52655E]">
                        Contact: {sup.contactPerson || '—'} · {sup.phone}
                        {sup.email ? ` · ${sup.email}` : ''}
                      </p>
                      <p className="text-[#82918A]">
                        {sup.batchCount ?? 0} batch(es) · {sup.totalUnitsReceived ?? 0} total units
                        {sup.lastReceivedDate ? ` · Last delivery: ${sup.lastReceivedDate}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenSupplierBatches(sup)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium cursor-pointer"
                      >
                        <Boxes className="w-3.5 h-3.5 text-[#0B6657]" />
                        Deliveries
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSupplier(sup);
                          setSupplierForm({
                            name: sup.name,
                            contactPerson: sup.contactPerson,
                            phone: sup.phone,
                            email: sup.email,
                            address: sup.address,
                            notes: sup.notes,
                            active: sup.active,
                          });
                          setSupplierModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* 7. PHARMACY REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          <Card padding="sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ['inventory', 'Inventory Levels'],
                    ['expiry', 'Expiry & Near-Expiry'],
                    ['movements', 'Stock Movements'],
                    ['dispensing', 'Dispensing History'],
                    ['prescriptions', 'Prescription Stats'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setReportSection(id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                      reportSection === id
                        ? 'bg-[#073C35] text-white'
                        : 'bg-[#EFF6F1] text-[#52655E]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="date"
                  value={reportFrom}
                  onChange={(e) => setReportFrom(e.target.value)}
                  className="rounded-xl border border-[#E3EBE5] px-2.5 py-1.5 text-xs"
                />
                <span className="text-[#82918A]">to</span>
                <input
                  type="date"
                  value={reportTo}
                  onChange={(e) => setReportTo(e.target.value)}
                  className="rounded-xl border border-[#E3EBE5] px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Pharmacy Analytics & Reports"
              subtitle={`Reporting period ${reportFrom} to ${reportTo}`}
              action={
                reportData && (
                  <button
                    type="button"
                    onClick={() => {
                      if (reportSection === 'inventory') {
                        downloadCsv(
                          `pharmacy-inventory-${reportTo}.csv`,
                          ['Medicine', 'Generic', 'Category', 'Strength', 'Form', 'Available', 'Expired', 'Reorder Level', 'Status'],
                          reportData.inventoryReport.map((r) => [
                            r.name,
                            r.genericName,
                            r.category,
                            r.strength,
                            r.dosageForm,
                            r.availableQuantity,
                            r.expiredQuantity,
                            r.reorderLevel,
                            r.status,
                          ])
                        );
                      } else if (reportSection === 'dispensing') {
                        downloadCsv(
                          `pharmacy-dispensing-${reportFrom}-to-${reportTo}.csv`,
                          ['Receipt #', 'Prescription #', 'Patient', 'Pharmacist', 'Date', 'Items'],
                          reportData.dispensingHistory.map((d) => [
                            d.receiptNumber,
                            d.prescription?.prescriptionNumber ?? '',
                            d.patient?.name ?? '',
                            d.pharmacist?.name ?? '',
                            format(new Date(d.dispensedAt), 'yyyy-MM-dd HH:mm'),
                            d.items.map((i) => `${i.medicine?.name} x${i.quantityDispensed}`).join('; '),
                          ])
                        );
                      } else {
                        downloadCsv(
                          `pharmacy-movements-${reportFrom}-to-${reportTo}.csv`,
                          ['Date', 'Type', 'Medicine', 'Batch', 'Qty Change', 'Balance After', 'Reason'],
                          reportData.stockMovements.map((m) => [
                            format(new Date(m.createdAt), 'yyyy-MM-dd HH:mm'),
                            m.type,
                            m.medicine?.name ?? '',
                            m.batch?.batchNumber ?? '',
                            m.quantity,
                            m.balanceAfter,
                            m.reason,
                          ])
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E3EBE5] bg-white hover:bg-[#EFF6F1] text-xs font-medium cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV
                  </button>
                )
              }
            />
            {loadingReports || !reportData ? (
              <div className="p-8 text-center text-xs text-[#82918A]">
                Loading pharmacy report data...
              </div>
            ) : reportSection === 'inventory' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#EFF6F1] text-[#52655E] border-b border-[#E3EBE5]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Medicine</th>
                      <th className="px-4 py-2.5 font-semibold">Category</th>
                      <th className="px-4 py-2.5 font-semibold">Available</th>
                      <th className="px-4 py-2.5 font-semibold">Expired</th>
                      <th className="px-4 py-2.5 font-semibold">Reorder</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3EBE5]">
                    {reportData.inventoryReport.map((row) => (
                      <tr key={row.id}>
                        <td className="px-4 py-2.5 font-semibold text-[#1C302B]">
                          {row.name} ({row.strength})
                        </td>
                        <td className="px-4 py-2.5 text-[#52655E]">{row.category}</td>
                        <td className="px-4 py-2.5 tabular-nums font-semibold">
                          {row.availableQuantity}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums text-[#9F2D28]">
                          {row.expiredQuantity}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums">{row.reorderLevel}</td>
                        <td className="px-4 py-2.5">
                          <StatusBadge
                            label={row.status.replace(/_/g, ' ')}
                            tone={stockAlertTone(row.status)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : reportSection === 'expiry' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#EFF6F1] text-[#52655E] border-b border-[#E3EBE5]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Medicine</th>
                      <th className="px-4 py-2.5 font-semibold">Batch #</th>
                      <th className="px-4 py-2.5 font-semibold">Supplier</th>
                      <th className="px-4 py-2.5 font-semibold">Remaining Qty</th>
                      <th className="px-4 py-2.5 font-semibold">Expiry Date</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3EBE5]">
                    {reportData.expiryReport.map((b) => (
                      <tr key={b.id}>
                        <td className="px-4 py-2.5 font-semibold text-[#1C302B]">
                          {b.medicine?.name}
                        </td>
                        <td className="px-4 py-2.5 font-mono">{b.batchNumber}</td>
                        <td className="px-4 py-2.5 text-[#52655E]">{b.supplier?.name ?? '—'}</td>
                        <td className="px-4 py-2.5 tabular-nums">{b.availableQuantity}</td>
                        <td className="px-4 py-2.5 tabular-nums">{b.expiryDate}</td>
                        <td className="px-4 py-2.5">
                          <StatusBadge
                            label={(b.expiryStatus ?? 'ACTIVE').replace(/_/g, ' ')}
                            tone={stockAlertTone(b.expiryStatus ?? 'ACTIVE')}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : reportSection === 'movements' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#EFF6F1] text-[#52655E] border-b border-[#E3EBE5]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Date</th>
                      <th className="px-4 py-2.5 font-semibold">Type</th>
                      <th className="px-4 py-2.5 font-semibold">Medicine</th>
                      <th className="px-4 py-2.5 font-semibold">Change</th>
                      <th className="px-4 py-2.5 font-semibold">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3EBE5]">
                    {reportData.stockMovements.map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-2.5 tabular-nums">
                          {format(new Date(m.createdAt), 'yyyy-MM-dd HH:mm')}
                        </td>
                        <td className="px-4 py-2.5">{m.type.replace(/_/g, ' ')}</td>
                        <td className="px-4 py-2.5 font-medium">{m.medicine?.name}</td>
                        <td className="px-4 py-2.5 tabular-nums font-semibold">
                          {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                        </td>
                        <td className="px-4 py-2.5 text-[#52655E]">{m.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : reportSection === 'dispensing' ? (
              <div className="divide-y divide-[#E3EBE5]">
                {reportData.dispensingHistory.length === 0 ? (
                  <EmptyState
                    compact
                    icon={Pill}
                    title="No dispensings in selected range"
                  />
                ) : (
                  reportData.dispensingHistory.map((d) => (
                    <div
                      key={d.id}
                      className="px-5 py-3 flex items-center justify-between text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#1C302B]">
                          {d.receiptNumber} · {d.patient?.name}
                        </p>
                        <p className="text-[#82918A]">
                          {d.items
                            .map((i) => `${i.medicine?.name} ×${i.quantityDispensed}`)
                            .join(', ')}
                        </p>
                      </div>
                      <span className="tabular-nums text-[#82918A]">
                        {format(new Date(d.dispensedAt), 'MMM d, yyyy')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="p-5 grid grid-cols-2 sm:grid-cols-5 gap-3">
                {Object.entries(reportData.prescriptionStatusBreakdown).map(([k, count]) => (
                  <div
                    key={k}
                    className="rounded-xl border border-[#E3EBE5] bg-[#EFF6F1]/60 p-3 text-center"
                  >
                    <p className="text-[11px] font-medium text-[#82918A]">
                      {k.replace(/_/g, ' ')}
                    </p>
                    <p className="font-display text-xl font-bold text-[#1C302B] mt-1 tabular-nums">
                      {count}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* MODALS */}
      {/* Category Modal */}
      <Modal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        title="Add Medicine Category"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await createMedicineCategory({ name: catName, description: catDesc });
            setCatName('');
            setCatDesc('');
            setCategoryModalOpen(false);
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1">
              Category Name *
            </label>
            <input
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="e.g. Cardiovascular"
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1C302B] mb-1">
              Description
            </label>
            <input
              type="text"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCategoryModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
            >
              Create Category
            </button>
          </div>
        </form>
      </Modal>

      {/* Register / Edit Medicine Modal */}
      <Modal
        open={medModalOpen}
        onClose={() => setMedModalOpen(false)}
        title={editingMed ? `Edit ${editingMed.name}` : 'Register Medicine'}
        maxWidthClass="max-w-xl"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveMedicine({
              id: editingMed?.id,
              ...medForm,
              reorderLevel: Number(medForm.reorderLevel) || 0,
            });
            setMedModalOpen(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Medicine Name *</label>
              <input
                type="text"
                required
                value={medForm.name}
                onChange={(e) => setMedForm({ ...medForm, name: e.target.value })}
                placeholder="e.g. Amoxicillin 500mg"
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Generic Name *</label>
              <input
                type="text"
                required
                value={medForm.genericName}
                onChange={(e) => setMedForm({ ...medForm, genericName: e.target.value })}
                placeholder="e.g. Amoxicillin"
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Brand Name</label>
              <input
                type="text"
                value={medForm.brandName}
                onChange={(e) => setMedForm({ ...medForm, brandName: e.target.value })}
                placeholder="Optional"
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category *</label>
              <select
                required
                value={medForm.categoryId}
                onChange={(e) => setMedForm({ ...medForm, categoryId: e.target.value })}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
              >
                <option value="">Select category...</option>
                {medicineCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Strength *</label>
              <input
                type="text"
                required
                value={medForm.strength}
                onChange={(e) => setMedForm({ ...medForm, strength: e.target.value })}
                placeholder="e.g. 500mg, 100ml"
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Dosage Form *</label>
              <select
                value={medForm.dosageForm}
                onChange={(e) =>
                  setMedForm({ ...medForm, dosageForm: e.target.value as DosageForm })
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
              >
                {DOSAGE_FORMS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Unit of Measurement *</label>
              <input
                type="text"
                required
                value={medForm.unitOfMeasurement}
                onChange={(e) =>
                  setMedForm({ ...medForm, unitOfMeasurement: e.target.value })
                }
                placeholder="e.g. capsules, tablets, bottles"
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reorder Level *</label>
              <input
                type="number"
                min={0}
                required
                value={medForm.reorderLevel}
                onChange={(e) =>
                  setMedForm({ ...medForm, reorderLevel: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Storage Instructions</label>
            <input
              type="text"
              value={medForm.storageInstructions}
              onChange={(e) =>
                setMedForm({ ...medForm, storageInstructions: e.target.value })
              }
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Clinical Description</label>
            <textarea
              rows={2}
              value={medForm.description}
              onChange={(e) => setMedForm({ ...medForm, description: e.target.value })}
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#1C302B] cursor-pointer">
            <input
              type="checkbox"
              checked={medForm.requiresPrescription}
              onChange={(e) =>
                setMedForm({ ...medForm, requiresPrescription: e.target.checked })
              }
              className="accent-[#073C35]"
            />
            Requires doctor prescription before dispensing
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E3EBE5]">
            <button
              type="button"
              onClick={() => setMedModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
            >
              {editingMed ? 'Save Changes' : 'Register Medicine'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Medicine Detail Modal */}
      <Modal
        open={Boolean(selectedMedDetail)}
        onClose={() => setSelectedMedDetail(null)}
        title={selectedMedDetail?.name ?? ''}
        subtitle={
          selectedMedDetail
            ? `${selectedMedDetail.genericName} · ${selectedMedDetail.strength} · ${selectedMedDetail.dosageForm}`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        {selectedMedDetail && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#EFF6F1] p-3 border border-[#E3EBE5]">
              <div>
                <p className="text-[#82918A]">Available Stock</p>
                <p className="font-semibold text-[#1C302B] text-sm tabular-nums">
                  {selectedMedDetail.availableStock} {selectedMedDetail.unitOfMeasurement}
                </p>
              </div>
              <div>
                <p className="text-[#82918A]">Reorder Level</p>
                <p className="font-semibold text-[#1C302B] text-sm tabular-nums">
                  {selectedMedDetail.reorderLevel} {selectedMedDetail.unitOfMeasurement}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-[#82918A]">Storage Instructions</p>
                <p className="text-[#1C302B]">{selectedMedDetail.storageInstructions || '—'}</p>
              </div>
            </div>
            <div>
              <p className="font-semibold text-[#1C302B] mb-2">Stock Batches</p>
              {selectedMedDetail.batches.length === 0 ? (
                <p className="text-[#82918A]">No batches received yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {selectedMedDetail.batches.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#E3EBE5]"
                    >
                      <div>
                        <p className="font-mono font-semibold text-[#1C302B]">
                          {b.batchNumber}
                        </p>
                        <p className="text-[11px] text-[#82918A]">
                          Exp {b.expiryDate} · Rec {b.receivedDate}
                        </p>
                      </div>
                      <span className="font-semibold tabular-nums">
                        {b.availableQuantity} / {b.quantityReceived}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Receive Stock Batch Modal */}
      <Modal
        open={receiveModalOpen}
        onClose={() => setReceiveModalOpen(false)}
        title="Receive Stock Batch"
        subtitle="Add batch-level stock; expired batches are rejected on entry"
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await receiveMedicineBatch({
              medicineId: receiveForm.medicineId,
              supplierId: receiveForm.supplierId || null,
              batchNumber: receiveForm.batchNumber,
              quantityReceived: Number(receiveForm.quantityReceived),
              purchasePriceCents: Number(receiveForm.purchasePriceCents) || 0,
              expiryDate: receiveForm.expiryDate,
              receivedDate: receiveForm.receivedDate,
              notes: receiveForm.notes,
            });
            setReceiveModalOpen(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Medicine *</label>
              <select
                required
                value={receiveForm.medicineId}
                onChange={(e) =>
                  setReceiveForm({ ...receiveForm, medicineId: e.target.value })
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
              >
                <option value="">Select medicine...</option>
                {medicines
                  .filter((m) => m.active)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.strength})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Supplier</label>
              <select
                value={receiveForm.supplierId}
                onChange={(e) =>
                  setReceiveForm({ ...receiveForm, supplierId: e.target.value })
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
              >
                <option value="">Direct / None</option>
                {suppliers
                  .filter((s) => s.active)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Batch Number *</label>
              <input
                type="text"
                required
                value={receiveForm.batchNumber}
                onChange={(e) =>
                  setReceiveForm({ ...receiveForm, batchNumber: e.target.value })
                }
                placeholder="e.g. BATCH-2026-01"
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Quantity Received *</label>
              <input
                type="number"
                min={1}
                required
                value={receiveForm.quantityReceived}
                onChange={(e) =>
                  setReceiveForm({
                    ...receiveForm,
                    quantityReceived: Number(e.target.value),
                  })
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Unit Cost (cents)</label>
              <input
                type="number"
                min={0}
                value={receiveForm.purchasePriceCents}
                onChange={(e) =>
                  setReceiveForm({
                    ...receiveForm,
                    purchasePriceCents: Number(e.target.value),
                  })
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Expiry Date *</label>
              <input
                type="date"
                required
                value={receiveForm.expiryDate}
                onChange={(e) =>
                  setReceiveForm({ ...receiveForm, expiryDate: e.target.value })
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Received Date *</label>
              <input
                type="date"
                required
                value={receiveForm.receivedDate}
                onChange={(e) =>
                  setReceiveForm({ ...receiveForm, receivedDate: e.target.value })
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <input
              type="text"
              value={receiveForm.notes}
              onChange={(e) => setReceiveForm({ ...receiveForm, notes: e.target.value })}
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E3EBE5]">
            <button
              type="button"
              onClick={() => setReceiveModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
            >
              Record Stock Receipt
            </button>
          </div>
        </form>
      </Modal>

      {/* Adjust / Write-off Batch Stock Modal */}
      <Modal
        open={Boolean(adjustTargetBatch)}
        onClose={() => setAdjustTargetBatch(null)}
        title={`Adjust Batch ${adjustTargetBatch?.batchNumber ?? ''}`}
        subtitle={
          adjustTargetBatch
            ? `${adjustTargetBatch.medicine?.name ?? ''} · Current available: ${
                adjustTargetBatch.availableQuantity
              }`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        {adjustTargetBatch && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await adjustBatchStock({
                batchId: adjustTargetBatch.id,
                type: adjustType,
                quantity: Number(adjustQty),
                reason: adjustReason,
              });
              setAdjustTargetBatch(null);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium mb-1">Adjustment Type *</label>
              <select
                value={adjustType}
                onChange={(e) =>
                  setAdjustType(
                    e.target.value as Exclude<
                      StockTransactionType,
                      'STOCK_RECEIVED' | 'STOCK_DISPENSED'
                    >
                  )
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm bg-white"
              >
                {ADJUSTMENT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                {adjustType === 'STOCK_ADJUSTED'
                  ? 'Delta Quantity (use negative to deduct, positive to add) *'
                  : 'Units to Write Off / Deduct *'}
              </label>
              <input
                type="number"
                required
                value={adjustQty}
                onChange={(e) => setAdjustQty(Number(e.target.value))}
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Audit Reason *</label>
              <input
                type="text"
                required
                minLength={3}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="Explain reason for stock adjustment"
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustTargetBatch(null)}
                className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
              >
                Apply Adjustment
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Supplier Add/Edit Modal */}
      <Modal
        open={supplierModalOpen}
        onClose={() => setSupplierModalOpen(false)}
        title={editingSupplier ? `Edit ${editingSupplier.name}` : 'Register Supplier'}
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveSupplier({
              id: editingSupplier?.id,
              ...supplierForm,
            });
            setSupplierModalOpen(false);
          }}
          className="space-y-3.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Supplier Name *</label>
              <input
                type="text"
                required
                value={supplierForm.name}
                onChange={(e) =>
                  setSupplierForm({ ...supplierForm, name: e.target.value })
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Contact Person</label>
              <input
                type="text"
                value={supplierForm.contactPerson}
                onChange={(e) =>
                  setSupplierForm({ ...supplierForm, contactPerson: e.target.value })
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone *</label>
              <input
                type="tel"
                required
                value={supplierForm.phone}
                onChange={(e) =>
                  setSupplierForm({ ...supplierForm, phone: e.target.value })
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <input
                type="email"
                value={supplierForm.email}
                onChange={(e) =>
                  setSupplierForm({ ...supplierForm, email: e.target.value })
                }
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Address</label>
            <input
              type="text"
              value={supplierForm.address}
              onChange={(e) =>
                setSupplierForm({ ...supplierForm, address: e.target.value })
              }
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <textarea
              rows={2}
              value={supplierForm.notes}
              onChange={(e) =>
                setSupplierForm({ ...supplierForm, notes: e.target.value })
              }
              className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={supplierForm.active}
              onChange={(e) =>
                setSupplierForm({ ...supplierForm, active: e.target.checked })
              }
              className="accent-[#073C35]"
            />
            Active supplier
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E3EBE5]">
            <button
              type="button"
              onClick={() => setSupplierModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
            >
              Save Supplier
            </button>
          </div>
        </form>
      </Modal>

      {/* Supplier Delivery History Modal */}
      <Modal
        open={Boolean(supplierBatchesModal)}
        onClose={() => setSupplierBatchesModal(null)}
        title={`Deliveries from ${supplierBatchesModal?.supplier.name ?? ''}`}
        maxWidthClass="max-w-xl"
      >
        {supplierBatchesModal && (
          <div className="space-y-3 text-xs">
            {supplierBatchesModal.batches.length === 0 ? (
              <p className="text-[#82918A]">No stock batches received from this supplier yet.</p>
            ) : (
              supplierBatchesModal.batches.map((b) => (
                <div
                  key={b.id}
                  className="p-3 rounded-xl border border-[#E3EBE5] flex items-center justify-between"
                >
                  <div>
                    <p className="font-semibold text-[#1C302B]">
                      {b.medicine?.name} ({b.medicine?.strength}) · Batch {b.batchNumber}
                    </p>
                    <p className="text-[#82918A]">
                      Received {b.receivedDate} · Expires {b.expiryDate}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">
                    {b.availableQuantity} / {b.quantityReceived}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </Modal>

      {/* Flag Clinical Concern Modal */}
      <Modal
        open={Boolean(concernModalRx)}
        onClose={() => setConcernModalRx(null)}
        title={`Flag Concern · ${concernModalRx?.prescriptionNumber ?? ''}`}
        subtitle="Pharmacists cannot edit prescribed items; flagging alerts the prescribing doctor."
        maxWidthClass="max-w-md"
      >
        {concernModalRx && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await reviewPrescription(concernModalRx.id, 'FLAG_CONCERN', concernText);
              setConcernModalRx(null);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium mb-1">
                Clinical / Stock Concern *
              </label>
              <textarea
                required
                rows={3}
                value={concernText}
                onChange={(e) => setConcernText(e.target.value)}
                placeholder="e.g. Potential allergy check, dosage clarification, or stock alternative needed..."
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConcernModalRx(null)}
                className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#073C35] text-white text-xs font-medium cursor-pointer"
              >
                Send Flag to Doctor
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Dispense Prescription Modal (FEFO) */}
      <Modal
        open={Boolean(dispenseTargetRx)}
        onClose={() => setDispenseTargetRx(null)}
        title={`Dispense ${dispenseTargetRx?.prescriptionNumber ?? ''}`}
        subtitle={
          dispenseTargetRx
            ? `Patient: ${dispenseTargetRx.patient?.name} · Auto-FEFO selects earliest non-expired batch`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {dispenseTargetRx && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const payloadItems = Object.entries(dispenseLines)
                .filter(([, val]) => val.quantity > 0)
                .map(([prescriptionItemId, val]) => ({
                  prescriptionItemId,
                  quantity: Number(val.quantity),
                  batchId: val.batchId || null,
                }));
              if (payloadItems.length === 0) {
                addToast({
                  title: 'Enter quantity to dispense',
                  description: 'At least one prescription item must have quantity > 0.',
                  variant: 'warning',
                });
                return;
              }
              setSubmittingDispense(true);
              try {
                await dispensePrescription(dispenseTargetRx.id, {
                  notes: dispenseNotes,
                  items: payloadItems,
                });
                setDispenseTargetRx(null);
              } finally {
                setSubmittingDispense(false);
              }
            }}
            className="space-y-4 text-xs"
          >
            <div className="space-y-3">
              {dispenseTargetRx.items.map((item) => {
                const remaining = Math.max(
                  0,
                  item.quantityPrescribed - item.quantityDispensed
                );
                const line = dispenseLines[item.id] ?? { quantity: 0, batchId: '' };
                const batches = item.availableBatches ?? [];
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl border border-[#E3EBE5] bg-[#EFF6F1]/40 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm text-[#1C302B]">
                          {item.medicineName}
                        </p>
                        <p className="text-[#52655E]">
                          {item.dosage} · {item.frequency} · Prescribed:{' '}
                          {item.quantityPrescribed} · Remaining: {remaining}
                        </p>
                      </div>
                      <StatusBadge
                        label={`${item.availableStock ?? 0} in stock`}
                        tone={(item.availableStock ?? 0) > 0 ? 'success' : 'danger'}
                      />
                    </div>

                    {remaining === 0 ? (
                      <p className="text-[#0B6657] font-medium">Fully dispensed</p>
                    ) : !item.medicineId ? (
                      <p className="text-[#8C5A00]">
                        Not linked to inventory catalog — cannot deduct batch stock.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium mb-1">
                            Quantity to Dispense (max {remaining})
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={remaining}
                            value={line.quantity}
                            onChange={(e) =>
                              setDispenseLines({
                                ...dispenseLines,
                                [item.id]: {
                                  ...line,
                                  quantity: Math.max(
                                    0,
                                    Math.min(remaining, Number(e.target.value) || 0)
                                  ),
                                },
                              })
                            }
                            className="w-full rounded-xl border border-[#E3EBE5] bg-white px-3 py-1.5 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium mb-1">
                            Batch Selection (FEFO default)
                          </label>
                          <select
                            value={line.batchId}
                            onChange={(e) =>
                              setDispenseLines({
                                ...dispenseLines,
                                [item.id]: { ...line, batchId: e.target.value },
                              })
                            }
                            className="w-full rounded-xl border border-[#E3EBE5] bg-white px-3 py-1.5 text-sm"
                          >
                            <option value="">Auto-FEFO (Earliest Expiry First)</option>
                            {batches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.batchNumber} (Exp {b.expiryDate} · Avail {b.availableQuantity})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Dispensing Notes</label>
              <input
                type="text"
                value={dispenseNotes}
                onChange={(e) => setDispenseNotes(e.target.value)}
                placeholder="Counseling notes or partial fill explanation..."
                className="w-full rounded-xl border border-[#E3EBE5] px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E3EBE5]">
              <button
                type="button"
                onClick={() => setDispenseTargetRx(null)}
                className="px-4 py-2 rounded-xl border border-[#E3EBE5] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingDispense}
                className="px-4 py-2 rounded-xl bg-[#073C35] hover:bg-[#0B6657] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
              >
                {submittingDispense ? 'Dispensing...' : 'Confirm & Issue Receipt'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

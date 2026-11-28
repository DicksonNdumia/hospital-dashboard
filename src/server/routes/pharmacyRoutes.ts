import { Router } from 'express';
import { format, addDays } from 'date-fns';
import { z } from 'zod';
import { prisma } from '../db.ts';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { writeAuditLog } from '../audit.ts';
import { generateClinicalPdf } from '../pdfGenerator.ts';

const router = Router();

const DOSAGE_FORMS = [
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
] as const;

const createCategorySchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(300).default(''),
});

const supplierSchema = z.object({
  name: z.string().min(2).max(120),
  contactPerson: z.string().max(100).default(''),
  phone: z.string().min(5).max(40),
  email: z.string().email().or(z.literal('')).default(''),
  address: z.string().max(240).default(''),
  notes: z.string().max(500).default(''),
  active: z.boolean().default(true),
});

const medicineSchema = z.object({
  name: z.string().min(2).max(140),
  genericName: z.string().min(2).max(140),
  brandName: z.string().max(140).default(''),
  categoryId: z.string().min(1),
  description: z.string().max(500).default(''),
  strength: z.string().min(1).max(60),
  dosageForm: z.enum(DOSAGE_FORMS).default('TABLET'),
  unitOfMeasurement: z.string().min(1).max(40).default('units'),
  reorderLevel: z.coerce.number().int().min(0).max(100000).default(20),
  storageInstructions: z
    .string()
    .max(240)
    .default('Store in a cool, dry place'),
  requiresPrescription: z.boolean().default(true),
});

const receiveBatchSchema = z.object({
  medicineId: z.string().min(1),
  supplierId: z.string().optional().nullable(),
  batchNumber: z.string().min(2).max(60).transform((s) => s.trim().toUpperCase()),
  quantityReceived: z.coerce.number().int().min(1).max(1000000),
  purchasePriceCents: z.coerce.number().int().min(0).max(10000000).default(0),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expiry date must be YYYY-MM-DD'),
  receivedDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Received date must be YYYY-MM-DD')
    .optional(),
  notes: z.string().max(400).default(''),
});

const stockAdjustSchema = z.object({
  batchId: z.string().min(1),
  type: z.enum(['STOCK_ADJUSTED', 'STOCK_EXPIRED', 'STOCK_DAMAGED', 'STOCK_RETURNED']),
  quantity: z.coerce.number().int().refine((n) => n !== 0, 'Quantity cannot be zero'),
  reason: z.string().min(2).max(300),
});

const prescriptionItemInputSchema = z.object({
  medicineId: z.string().optional().nullable(),
  medicineName: z.string().min(2).max(160),
  dosage: z.string().min(1).max(100),
  frequency: z.string().min(1).max(100),
  duration: z.string().min(1).max(100),
  quantityPrescribed: z.coerce.number().int().min(1).max(10000),
  instructions: z.string().max(400).default(''),
});

const createPrescriptionSchema = z.object({
  patientId: z.string().min(1),
  consultationId: z.string().optional().nullable(),
  visitId: z.string().optional().nullable(),
  appointmentId: z.string().optional().nullable(),
  prescriptionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  notes: z.string().max(1000).default(''),
  items: z.array(prescriptionItemInputSchema).min(1).max(25),
});

const updatePrescriptionDoctorSchema = z.object({
  notes: z.string().max(1000).optional(),
  items: z.array(prescriptionItemInputSchema).min(1).max(25).optional(),
  resolveConcern: z.boolean().optional(),
  status: z.enum(['CANCELLED']).optional(),
});

const reviewPrescriptionSchema = z.object({
  action: z.enum(['MARK_UNDER_REVIEW', 'FLAG_CONCERN', 'CLEAR_CONCERN']),
  pharmacistConcern: z.string().max(800).optional(),
});

const dispenseSchema = z.object({
  notes: z.string().max(600).default(''),
  items: z
    .array(
      z.object({
        prescriptionItemId: z.string().min(1),
        quantity: z.coerce.number().int().min(1).max(10000),
        batchId: z.string().optional().nullable(),
      })
    )
    .min(1)
    .max(25),
});

function generateRefCode(prefix: string): string {
  const datePart = format(new Date(), 'yyyyMMdd');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${datePart}-${rand}`;
}

function getBatchExpiryStatus(expiryDate: string, todayStr: string, plus30Str: string) {
  if (expiryDate < todayStr) return 'EXPIRED' as const;
  if (expiryDate <= plus30Str) return 'NEAR_EXPIRY' as const;
  return 'ACTIVE' as const;
}

// GET /api/pharmacy/overview — Pharmacist / Admin dashboard metrics
router.get(
  '/overview',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (_req, res) => {
    try {
      const today = new Date();
      const todayStr = format(today, 'yyyy-MM-dd');
      const plus30Str = format(addDays(today, 30), 'yyyy-MM-dd');
      const startOfToday = new Date(`${todayStr}T00:00:00.000Z`);

      const [
        medicines,
        batches,
        pendingPrescriptions,
        dispensedToday,
        recentDispensings,
        recentTransactions,
      ] = await Promise.all([
        prisma.medicine.findMany({
          where: { active: true },
          include: {
            category: true,
            batches: { orderBy: { expiryDate: 'asc' } },
          },
          orderBy: { name: 'asc' },
        }),
        prisma.medicineBatch.findMany({
          where: { availableQuantity: { gt: 0 } },
          include: {
            medicine: { include: { category: true } },
            supplier: { select: { id: true, name: true } },
          },
          orderBy: { expiryDate: 'asc' },
        }),
        prisma.prescription.count({
          where: {
            status: { in: ['PENDING', 'UNDER_REVIEW', 'PARTIALLY_DISPENSED'] },
          },
        }),
        prisma.dispensing.count({
          where: { dispensedAt: { gte: startOfToday } },
        }),
        prisma.dispensing.findMany({
          take: 10,
          orderBy: { dispensedAt: 'desc' },
          include: {
            patient: { select: { id: true, name: true } },
            pharmacist: { select: { id: true, name: true } },
            prescription: { select: { id: true, prescriptionNumber: true } },
            items: {
              include: {
                medicine: { select: { id: true, name: true, strength: true } },
                batch: { select: { id: true, batchNumber: true } },
              },
            },
          },
        }),
        prisma.stockTransaction.findMany({
          take: 15,
          orderBy: { createdAt: 'desc' },
          include: {
            medicine: { select: { id: true, name: true, strength: true } },
            batch: { select: { id: true, batchNumber: true } },
            user: { select: { id: true, name: true } },
          },
        }),
      ]);

      let totalUnitsInStock = 0;
      const lowStockMedicines = medicines
        .map((med) => {
          const nonExpiredQty = med.batches
            .filter((b) => b.expiryDate >= todayStr && b.availableQuantity > 0)
            .reduce((sum, b) => sum + b.availableQuantity, 0);
          totalUnitsInStock += nonExpiredQty;
          return {
            id: med.id,
            name: med.name,
            genericName: med.genericName,
            strength: med.strength,
            category: med.category.name,
            availableQuantity: nonExpiredQty,
            reorderLevel: med.reorderLevel,
            unitOfMeasurement: med.unitOfMeasurement,
          };
        })
        .filter((m) => m.availableQuantity <= m.reorderLevel);

      const nearExpiryBatches = batches.filter(
        (b) => b.expiryDate >= todayStr && b.expiryDate <= plus30Str
      );
      const expiredBatchesWithStock = batches.filter((b) => b.expiryDate < todayStr);

      res.json({
        totalMedicines: medicines.length,
        totalUnitsInStock,
        pendingPrescriptions,
        dispensedToday,
        lowStockCount: lowStockMedicines.length,
        nearExpiryCount: nearExpiryBatches.length,
        expiredWithStockCount: expiredBatchesWithStock.length,
        lowStockMedicines,
        nearExpiryBatches,
        expiredBatchesWithStock,
        recentDispensings,
        recentTransactions,
      });
    } catch (error) {
      console.error('Pharmacy overview error:', error);
      res.status(500).json({ error: 'Failed to load pharmacy overview' });
    }
  }
);

// GET /api/pharmacy/categories
router.get(
  '/categories',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN', 'DOCTOR'),
  async (_req, res) => {
    try {
      const categories = await prisma.medicineCategory.findMany({
        where: { active: true },
        orderBy: { name: 'asc' },
        include: { _count: { select: { medicines: true } } },
      });
      res.json({ categories });
    } catch (error) {
      console.error('List medicine categories error:', error);
      res.status(500).json({ error: 'Failed to load medicine categories' });
    }
  }
);

// POST /api/pharmacy/categories
router.post(
  '/categories',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = createCategorySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid category' });
        return;
      }
      const existing = await prisma.medicineCategory.findUnique({
        where: { name: parsed.data.name.trim() },
      });
      if (existing) {
        res.status(409).json({ error: 'Medicine category already exists' });
        return;
      }

      const category = await prisma.$transaction(async (tx) => {
        const created = await tx.medicineCategory.create({
          data: {
            name: parsed.data.name.trim(),
            description: parsed.data.description.trim(),
          },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'MEDICINE_CATEGORY_CREATED',
            entityType: 'MedicineCategory',
            entityId: created.id,
            details: created.name,
          },
          tx
        );
        return created;
      });
      res.status(201).json({ category });
    } catch (error) {
      console.error('Create medicine category error:', error);
      res.status(500).json({ error: 'Failed to create medicine category' });
    }
  }
);

// GET /api/pharmacy/suppliers
router.get(
  '/suppliers',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (_req, res) => {
    try {
      const suppliers = await prisma.supplier.findMany({
        orderBy: { name: 'asc' },
        include: {
          batches: {
            select: {
              id: true,
              quantityReceived: true,
              availableQuantity: true,
              receivedDate: true,
            },
          },
        },
      });
      const enriched = suppliers.map((s) => ({
        ...s,
        batchCount: s.batches.length,
        totalUnitsReceived: s.batches.reduce((sum, b) => sum + b.quantityReceived, 0),
        lastReceivedDate:
          s.batches.map((b) => b.receivedDate).sort().reverse()[0] ?? null,
      }));
      res.json({ suppliers: enriched });
    } catch (error) {
      console.error('List suppliers error:', error);
      res.status(500).json({ error: 'Failed to load suppliers' });
    }
  }
);

// POST /api/pharmacy/suppliers
router.post(
  '/suppliers',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = supplierSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid supplier data' });
        return;
      }
      const supplier = await prisma.$transaction(async (tx) => {
        const created = await tx.supplier.create({
          data: {
            name: parsed.data.name.trim(),
            contactPerson: parsed.data.contactPerson.trim(),
            phone: parsed.data.phone.trim(),
            email: parsed.data.email.trim(),
            address: parsed.data.address.trim(),
            notes: parsed.data.notes.trim(),
            active: parsed.data.active,
          },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'SUPPLIER_CREATED',
            entityType: 'Supplier',
            entityId: created.id,
            details: created.name,
          },
          tx
        );
        return created;
      });
      res.status(201).json({ supplier });
    } catch (error) {
      console.error('Create supplier error:', error);
      res.status(500).json({ error: 'Failed to register supplier' });
    }
  }
);

// PATCH /api/pharmacy/suppliers/:id
router.patch(
  '/suppliers/:id',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const parsed = supplierSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid supplier update' });
        return;
      }
      const supplier = await prisma.$transaction(async (tx) => {
        const updated = await tx.supplier.update({
          where: { id },
          data: parsed.data,
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'SUPPLIER_UPDATED',
            entityType: 'Supplier',
            entityId: updated.id,
            details: updated.name,
          },
          tx
        );
        return updated;
      });
      res.json({ supplier });
    } catch (error) {
      console.error('Update supplier error:', error);
      res.status(500).json({ error: 'Failed to update supplier' });
    }
  }
);

// GET /api/pharmacy/suppliers/:id/batches
router.get(
  '/suppliers/:id/batches',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req, res) => {
    try {
      const id = String(req.params.id);
      const supplier = await prisma.supplier.findUnique({
        where: { id },
        include: {
          batches: {
            orderBy: { receivedDate: 'desc' },
            include: {
              medicine: {
                select: { id: true, name: true, genericName: true, strength: true, unitOfMeasurement: true },
              },
            },
          },
        },
      });
      if (!supplier) {
        res.status(404).json({ error: 'Supplier not found' });
        return;
      }
      res.json({ supplier });
    } catch (error) {
      console.error('Supplier batches error:', error);
      res.status(500).json({ error: 'Failed to load supplier batches' });
    }
  }
);

// GET /api/pharmacy/medicines
router.get(
  '/medicines',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN', 'DOCTOR'),
  async (req, res) => {
    try {
      const includeArchived = req.query.includeArchived === 'true';
      const categoryId =
        typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const todayStr = format(new Date(), 'yyyy-MM-dd');

      const medicines = await prisma.medicine.findMany({
        where: {
          ...(includeArchived ? {} : { active: true }),
          ...(categoryId && categoryId !== 'all' ? { categoryId } : {}),
        },
        orderBy: [{ active: 'desc' }, { name: 'asc' }],
        include: {
          category: true,
          batches: {
            orderBy: { expiryDate: 'asc' },
            include: { supplier: { select: { id: true, name: true } } },
          },
        },
      });

      const filtered = medicines
        .filter((m) =>
          search
            ? m.name.toLowerCase().includes(search) ||
              m.genericName.toLowerCase().includes(search) ||
              m.brandName.toLowerCase().includes(search)
            : true
        )
        .map((m) => {
          const nonExpiredAvailable = m.batches
            .filter((b) => b.expiryDate >= todayStr && b.availableQuantity > 0)
            .reduce((sum, b) => sum + b.availableQuantity, 0);
          const expiredStock = m.batches
            .filter((b) => b.expiryDate < todayStr && b.availableQuantity > 0)
            .reduce((sum, b) => sum + b.availableQuantity, 0);
          const nearestExpiry =
            m.batches.find((b) => b.expiryDate >= todayStr && b.availableQuantity > 0)
              ?.expiryDate ?? null;

          return {
            ...m,
            availableStock: nonExpiredAvailable,
            expiredStock,
            nearestExpiry,
            isLowStock: m.active && nonExpiredAvailable <= m.reorderLevel,
          };
        });

      res.json({ medicines: filtered });
    } catch (error) {
      console.error('List medicines error:', error);
      res.status(500).json({ error: 'Failed to load medicine inventory' });
    }
  }
);

// POST /api/pharmacy/medicines
router.post(
  '/medicines',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = medicineSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid medicine data' });
        return;
      }

      const category = await prisma.medicineCategory.findUnique({
        where: { id: parsed.data.categoryId },
      });
      if (!category) {
        res.status(400).json({ error: 'Selected medicine category not found' });
        return;
      }

      const medicine = await prisma.$transaction(async (tx) => {
        const created = await tx.medicine.create({
          data: {
            ...parsed.data,
            name: parsed.data.name.trim(),
            genericName: parsed.data.genericName.trim(),
            brandName: parsed.data.brandName.trim(),
            strength: parsed.data.strength.trim(),
            unitOfMeasurement: parsed.data.unitOfMeasurement.trim(),
          },
          include: { category: true, batches: true },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'MEDICINE_REGISTERED',
            entityType: 'Medicine',
            entityId: created.id,
            details: `${created.name} (${created.strength}, ${created.dosageForm})`,
          },
          tx
        );
        return created;
      });

      res.status(201).json({ medicine });
    } catch (error) {
      console.error('Create medicine error:', error);
      res.status(500).json({ error: 'Failed to register medicine' });
    }
  }
);

// PATCH /api/pharmacy/medicines/:id
router.patch(
  '/medicines/:id',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const parsed = medicineSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid medicine update' });
        return;
      }

      const medicine = await prisma.$transaction(async (tx) => {
        const updated = await tx.medicine.update({
          where: { id },
          data: parsed.data,
          include: { category: true, batches: true },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'MEDICINE_UPDATED',
            entityType: 'Medicine',
            entityId: updated.id,
            details: updated.name,
          },
          tx
        );
        return updated;
      });

      res.json({ medicine });
    } catch (error) {
      console.error('Update medicine error:', error);
      res.status(500).json({ error: 'Failed to update medicine' });
    }
  }
);

// POST /api/pharmacy/medicines/:id/archive
router.post(
  '/medicines/:id/archive',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.medicine.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ error: 'Medicine not found' });
        return;
      }
      const nextActive = !existing.active;
      const medicine = await prisma.$transaction(async (tx) => {
        const updated = await tx.medicine.update({
          where: { id },
          data: {
            active: nextActive,
            archivedAt: nextActive ? null : new Date(),
          },
          include: { category: true },
        });
        await writeAuditLog(
          {
            actor: req.authUser,
            action: nextActive ? 'MEDICINE_RESTORED' : 'MEDICINE_ARCHIVED',
            entityType: 'Medicine',
            entityId: updated.id,
            details: updated.name,
          },
          tx
        );
        return updated;
      });
      res.json({ medicine });
    } catch (error) {
      console.error('Archive medicine error:', error);
      res.status(500).json({ error: 'Failed to change medicine status' });
    }
  }
);

// GET /api/pharmacy/batches
router.get(
  '/batches',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req, res) => {
    try {
      const medicineId =
        typeof req.query.medicineId === 'string' ? req.query.medicineId : undefined;
      const today = new Date();
      const todayStr = format(today, 'yyyy-MM-dd');
      const plus30Str = format(addDays(today, 30), 'yyyy-MM-dd');

      const batches = await prisma.medicineBatch.findMany({
        where: medicineId ? { medicineId } : {},
        orderBy: { expiryDate: 'asc' },
        include: {
          medicine: {
            include: { category: true },
          },
          supplier: {
            select: { id: true, name: true, phone: true },
          },
        },
      });

      const enriched = batches.map((b) => ({
        ...b,
        expiryStatus: getBatchExpiryStatus(b.expiryDate, todayStr, plus30Str),
      }));

      res.json({ batches: enriched });
    } catch (error) {
      console.error('List batches error:', error);
      res.status(500).json({ error: 'Failed to load medicine batches' });
    }
  }
);

// POST /api/pharmacy/batches — Receive new stock batch
router.post(
  '/batches',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = receiveBatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid batch payload' });
        return;
      }

      const todayStr = format(new Date(), 'yyyy-MM-dd');
      if (parsed.data.expiryDate < todayStr) {
        res.status(400).json({
          error: 'Cannot receive an already expired medicine batch into inventory',
        });
        return;
      }

      const [medicine, duplicateBatch] = await Promise.all([
        prisma.medicine.findUnique({ where: { id: parsed.data.medicineId } }),
        prisma.medicineBatch.findUnique({
          where: {
            medicineId_batchNumber: {
              medicineId: parsed.data.medicineId,
              batchNumber: parsed.data.batchNumber,
            },
          },
        }),
      ]);

      if (!medicine || !medicine.active) {
        res.status(400).json({ error: 'Active medicine record not found' });
        return;
      }
      if (duplicateBatch) {
        res.status(409).json({
          error: `Batch ${parsed.data.batchNumber} already exists for ${medicine.name}`,
        });
        return;
      }

      if (parsed.data.supplierId) {
        const sup = await prisma.supplier.findUnique({
          where: { id: parsed.data.supplierId },
        });
        if (!sup) {
          res.status(400).json({ error: 'Selected supplier not found' });
          return;
        }
      }

      const batch = await prisma.$transaction(async (tx) => {
        const created = await tx.medicineBatch.create({
          data: {
            medicineId: parsed.data.medicineId,
            supplierId: parsed.data.supplierId || null,
            batchNumber: parsed.data.batchNumber,
            quantityReceived: parsed.data.quantityReceived,
            availableQuantity: parsed.data.quantityReceived,
            purchasePriceCents: parsed.data.purchasePriceCents,
            expiryDate: parsed.data.expiryDate,
            receivedDate: parsed.data.receivedDate ?? todayStr,
            notes: parsed.data.notes.trim(),
          },
          include: {
            medicine: { include: { category: true } },
            supplier: { select: { id: true, name: true } },
          },
        });

        const totalAgg = await tx.medicineBatch.aggregate({
          where: { medicineId: parsed.data.medicineId },
          _sum: { availableQuantity: true },
        });

        await tx.stockTransaction.create({
          data: {
            medicineId: parsed.data.medicineId,
            batchId: created.id,
            userId: req.authUser?.id,
            type: 'STOCK_RECEIVED',
            quantity: parsed.data.quantityReceived,
            balanceAfter: totalAgg._sum.availableQuantity ?? parsed.data.quantityReceived,
            reason: parsed.data.notes.trim() || `Received batch ${created.batchNumber}`,
            referenceId: created.id,
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'PHARMACY_STOCK_RECEIVED',
            entityType: 'MedicineBatch',
            entityId: created.id,
            details: `${medicine.name} batch ${created.batchNumber}: +${created.quantityReceived} (exp ${created.expiryDate})`,
          },
          tx
        );

        return created;
      });

      res.status(201).json({ batch });
    } catch (error) {
      console.error('Receive stock batch error:', error);
      res.status(500).json({ error: 'Failed to receive medicine stock batch' });
    }
  }
);

// POST /api/pharmacy/stock-adjust — Record adjustments, expiry write-offs, damage, or returns
router.post(
  '/stock-adjust',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = stockAdjustSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid stock adjustment' });
        return;
      }

      const batch = await prisma.medicineBatch.findUnique({
        where: { id: parsed.data.batchId },
        include: { medicine: true },
      });
      if (!batch) {
        res.status(404).json({ error: 'Medicine batch not found' });
        return;
      }

      let signedDelta = parsed.data.quantity;
      if (parsed.data.type === 'STOCK_EXPIRED' || parsed.data.type === 'STOCK_DAMAGED') {
        signedDelta = -Math.abs(parsed.data.quantity);
      } else if (parsed.data.type === 'STOCK_RETURNED') {
        signedDelta = Math.abs(parsed.data.quantity);
      }

      const nextAvailable = batch.availableQuantity + signedDelta;
      if (nextAvailable < 0) {
        res.status(400).json({
          error: `Adjustment rejected: batch ${batch.batchNumber} only has ${batch.availableQuantity} units available (cannot go negative)`,
        });
        return;
      }

      const result = await prisma.$transaction(async (tx) => {
        const updatedBatch = await tx.medicineBatch.update({
          where: { id: batch.id },
          data: { availableQuantity: nextAvailable },
          include: { medicine: true, supplier: true },
        });

        const totalAgg = await tx.medicineBatch.aggregate({
          where: { medicineId: batch.medicineId },
          _sum: { availableQuantity: true },
        });

        const txRecord = await tx.stockTransaction.create({
          data: {
            medicineId: batch.medicineId,
            batchId: batch.id,
            userId: req.authUser?.id,
            type: parsed.data.type,
            quantity: signedDelta,
            balanceAfter: totalAgg._sum.availableQuantity ?? nextAvailable,
            reason: parsed.data.reason.trim(),
            referenceId: batch.id,
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: `PHARMACY_${parsed.data.type}`,
            entityType: 'MedicineBatch',
            entityId: batch.id,
            details: `${batch.medicine.name} (${batch.batchNumber}): ${signedDelta >= 0 ? '+' : ''}${signedDelta} (${parsed.data.reason})`,
          },
          tx
        );

        return { batch: updatedBatch, transaction: txRecord };
      });

      res.json(result);
    } catch (error) {
      console.error('Stock adjust error:', error);
      res.status(500).json({ error: 'Failed to adjust medicine stock' });
    }
  }
);

// GET /api/pharmacy/transactions
router.get(
  '/transactions',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req, res) => {
    try {
      const medicineId =
        typeof req.query.medicineId === 'string' ? req.query.medicineId : undefined;
      const type = typeof req.query.type === 'string' ? req.query.type : undefined;

      const transactions = await prisma.stockTransaction.findMany({
        where: {
          ...(medicineId && medicineId !== 'all' ? { medicineId } : {}),
          ...(type && type !== 'all' ? { type } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 150,
        include: {
          medicine: { select: { id: true, name: true, strength: true, unitOfMeasurement: true } },
          batch: { select: { id: true, batchNumber: true, expiryDate: true } },
          user: { select: { id: true, name: true } },
        },
      });
      res.json({ transactions });
    } catch (error) {
      console.error('List stock transactions error:', error);
      res.status(500).json({ error: 'Failed to load stock transactions' });
    }
  }
);

// GET /api/pharmacy/prescriptions — Role-scoped list
router.get(
  '/prescriptions',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN', 'DOCTOR', 'PATIENT'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const patientId =
        typeof req.query.patientId === 'string' ? req.query.patientId : undefined;
      const isPatient = req.authUser?.role === 'PATIENT';

      if (isPatient && !req.authUser?.patientId) {
        res.status(403).json({ error: 'Patient profile is not linked' });
        return;
      }

      const todayStr = format(new Date(), 'yyyy-MM-dd');

      const prescriptions = await prisma.prescription.findMany({
        where: {
          ...(isPatient ? { patientId: req.authUser!.patientId! } : {}),
          ...(!isPatient && patientId ? { patientId } : {}),
          ...(status && status !== 'all' ? { status } : {}),
          ...(req.query.mineOnly === 'true' && req.authUser?.doctorId
            ? { doctorId: req.authUser.doctorId }
            : {}),
        },
        orderBy: { createdAt: 'desc' },
        include: {
          patient: {
            select: { id: true, name: true, email: true, phone: true, dateOfBirth: true },
          },
          doctor: {
            select: { id: true, name: true, specialty: true, room: true },
          },
          reviewedBy: { select: { id: true, name: true } },
          concernFlaggedBy: { select: { id: true, name: true } },
          items: {
            include: {
              medicine: {
                include: {
                  batches: {
                    where: { availableQuantity: { gt: 0 }, expiryDate: { gte: todayStr } },
                    orderBy: { expiryDate: 'asc' },
                  },
                },
              },
            },
          },
          dispensings: {
            orderBy: { dispensedAt: 'desc' },
            include: {
              pharmacist: { select: { id: true, name: true } },
              items: {
                include: {
                  medicine: { select: { id: true, name: true, strength: true } },
                  batch: { select: { id: true, batchNumber: true, expiryDate: true } },
                },
              },
            },
          },
        },
      });

      const enriched = prescriptions.map((rx) => ({
        ...rx,
        items: rx.items.map((item) => {
          const nonExpiredBatches = item.medicine?.batches ?? [];
          const availableStock = nonExpiredBatches.reduce(
            (sum, b) => sum + b.availableQuantity,
            0
          );
          return {
            ...item,
            availableStock,
            availableBatches: nonExpiredBatches.map((b) => ({
              id: b.id,
              batchNumber: b.batchNumber,
              availableQuantity: b.availableQuantity,
              expiryDate: b.expiryDate,
            })),
          };
        }),
      }));

      res.json({ prescriptions: enriched });
    } catch (error) {
      console.error('List prescriptions error:', error);
      res.status(500).json({ error: 'Failed to load prescriptions' });
    }
  }
);

// POST /api/pharmacy/prescriptions — Doctor issues prescription
router.post(
  '/prescriptions',
  requireAuth,
  requireRole('DOCTOR'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const doctorId = req.authUser?.doctorId;
      if (!doctorId) {
        res.status(403).json({ error: 'Doctor profile not linked to your account' });
        return;
      }

      const parsed = createPrescriptionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid prescription data' });
        return;
      }

      const [patient, doctor] = await Promise.all([
        prisma.patient.findUnique({ where: { id: parsed.data.patientId } }),
        prisma.doctor.findUnique({ where: { id: doctorId } }),
      ]);

      if (!patient || patient.status === 'Archived') {
        res.status(404).json({ error: 'Active patient not found' });
        return;
      }
      if (!doctor) {
        res.status(404).json({ error: 'Doctor record not found' });
        return;
      }

      // Verify optional medicine references
      const medIds = parsed.data.items
        .map((i) => i.medicineId)
        .filter((id): id is string => Boolean(id));
      const foundMeds =
        medIds.length > 0
          ? await prisma.medicine.findMany({ where: { id: { in: medIds } } })
          : [];
      const medMap = new Map(foundMeds.map((m) => [m.id, m]));

      const rxDate = parsed.data.prescriptionDate ?? format(new Date(), 'yyyy-MM-dd');
      const prescriptionNumber = generateRefCode('RX');

      const prescription = await prisma.$transaction(async (tx) => {
        const created = await tx.prescription.create({
          data: {
            prescriptionNumber,
            patientId: patient.id,
            doctorId: doctor.id,
            consultationId: parsed.data.consultationId || null,
            visitId: parsed.data.visitId || null,
            appointmentId: parsed.data.appointmentId || null,
            prescriptionDate: rxDate,
            status: 'PENDING',
            notes: parsed.data.notes.trim(),
            items: {
              create: parsed.data.items.map((item) => {
                const med = item.medicineId ? medMap.get(item.medicineId) : undefined;
                return {
                  medicineId: med ? med.id : null,
                  medicineName: med
                    ? `${med.name} (${med.strength})`
                    : item.medicineName.trim(),
                  dosage: item.dosage.trim(),
                  frequency: item.frequency.trim(),
                  duration: item.duration.trim(),
                  quantityPrescribed: item.quantityPrescribed,
                  instructions: item.instructions.trim(),
                };
              }),
            },
          },
          include: {
            patient: {
              select: { id: true, name: true, email: true, phone: true, dateOfBirth: true },
            },
            doctor: { select: { id: true, name: true, specialty: true, room: true } },
            items: true,
          },
        });

        await tx.patientNotification.create({
          data: {
            patientId: patient.id,
            type: 'PRESCRIPTION',
            title: `New prescription issued (${created.prescriptionNumber})`,
            message: `${doctor.name} prescribed ${created.items.length} medication item(s). Visit the clinic pharmacy for dispensing.`,
            prescriptionId: created.id,
            actionRoute: 'prescriptions',
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'PRESCRIPTION_CREATED',
            entityType: 'Prescription',
            entityId: created.id,
            details: `${created.prescriptionNumber} for ${patient.name} (${created.items.length} items)`,
          },
          tx
        );

        return created;
      });

      res.status(201).json({ prescription });
    } catch (error) {
      console.error('Create prescription error:', error);
      res.status(500).json({ error: 'Failed to issue prescription' });
    }
  }
);

// PATCH /api/pharmacy/prescriptions/:id — Prescribing doctor updates or cancels before dispensing
router.patch(
  '/prescriptions/:id',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const parsed = updatePrescriptionDoctorSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload' });
        return;
      }

      const existing = await prisma.prescription.findUnique({
        where: { id },
        include: { items: true, dispensings: true },
      });
      if (!existing) {
        res.status(404).json({ error: 'Prescription not found' });
        return;
      }

      if (
        req.authUser?.role === 'DOCTOR' &&
        existing.doctorId !== req.authUser.doctorId
      ) {
        res.status(403).json({
          error: 'Only the prescribing doctor may modify this prescription',
        });
        return;
      }

      const hasDispensed =
        existing.dispensings.length > 0 ||
        existing.items.some((i) => i.quantityDispensed > 0);
      if (hasDispensed || existing.status === 'DISPENSED' || existing.status === 'CANCELLED') {
        res.status(400).json({
          error: 'Prescriptions cannot be modified or cancelled after dispensing or cancellation',
        });
        return;
      }

      if (parsed.data.items && req.authUser?.role !== 'DOCTOR') {
        res.status(403).json({ error: 'Only the prescribing doctor may edit prescription items' });
        return;
      }

      const updated = await prisma.$transaction(async (tx) => {
        if (parsed.data.items) {
          await tx.prescriptionItem.deleteMany({ where: { prescriptionId: id } });
          await tx.prescriptionItem.createMany({
            data: parsed.data.items.map((item) => ({
              prescriptionId: id,
              medicineId: item.medicineId || null,
              medicineName: item.medicineName.trim(),
              dosage: item.dosage.trim(),
              frequency: item.frequency.trim(),
              duration: item.duration.trim(),
              quantityPrescribed: item.quantityPrescribed,
              instructions: item.instructions.trim(),
            })),
          });
        }

        const rx = await tx.prescription.update({
          where: { id },
          data: {
            ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes.trim() } : {}),
            ...(parsed.data.status === 'CANCELLED' ? { status: 'CANCELLED' } : {}),
            ...(parsed.data.resolveConcern
              ? { pharmacistConcern: '', status: parsed.data.status ?? 'PENDING' }
              : {}),
          },
          include: {
            patient: { select: { id: true, name: true, email: true, phone: true, dateOfBirth: true } },
            doctor: { select: { id: true, name: true, specialty: true, room: true } },
            items: true,
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action:
              parsed.data.status === 'CANCELLED'
                ? 'PRESCRIPTION_CANCELLED'
                : 'PRESCRIPTION_UPDATED',
            entityType: 'Prescription',
            entityId: id,
            details: `${rx.prescriptionNumber}`,
          },
          tx
        );

        return rx;
      });

      res.json({ prescription: updated });
    } catch (error) {
      console.error('Update prescription error:', error);
      res.status(500).json({ error: 'Failed to update prescription' });
    }
  }
);

// POST /api/pharmacy/prescriptions/:id/review — Pharmacist reviews or flags concern (never alters items)
router.post(
  '/prescriptions/:id/review',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const parsed = reviewPrescriptionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid review payload' });
        return;
      }

      const existing = await prisma.prescription.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ error: 'Prescription not found' });
        return;
      }
      if (existing.status === 'CANCELLED' || existing.status === 'DISPENSED') {
        res.status(400).json({ error: `Cannot review a ${existing.status} prescription` });
        return;
      }
      if (
        parsed.data.action === 'FLAG_CONCERN' &&
        !parsed.data.pharmacistConcern?.trim()
      ) {
        res.status(400).json({ error: 'Please enter the clinical concern for the prescribing doctor' });
        return;
      }

      const now = new Date();
      const updated = await prisma.$transaction(async (tx) => {
        const rx = await tx.prescription.update({
          where: { id },
          data: {
            reviewedById: req.authUser?.id,
            reviewedAt: now,
            ...(parsed.data.action === 'MARK_UNDER_REVIEW'
              ? {
                  status:
                    existing.status === 'PENDING' ? 'UNDER_REVIEW' : existing.status,
                }
              : {}),
            ...(parsed.data.action === 'FLAG_CONCERN'
              ? {
                  status:
                    existing.status === 'PENDING' ? 'UNDER_REVIEW' : existing.status,
                  pharmacistConcern: parsed.data.pharmacistConcern!.trim(),
                  concernFlaggedById: req.authUser?.id,
                  concernFlaggedAt: now,
                }
              : {}),
            ...(parsed.data.action === 'CLEAR_CONCERN'
              ? {
                  pharmacistConcern: '',
                }
              : {}),
          },
          include: {
            patient: { select: { id: true, name: true } },
            doctor: { select: { id: true, name: true } },
            items: true,
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: `PRESCRIPTION_${parsed.data.action}`,
            entityType: 'Prescription',
            entityId: id,
            details: `${rx.prescriptionNumber}${
              parsed.data.pharmacistConcern ? `: ${parsed.data.pharmacistConcern}` : ''
            }`,
          },
          tx
        );

        return rx;
      });

      res.json({ prescription: updated });
    } catch (error) {
      console.error('Review prescription error:', error);
      res.status(500).json({ error: 'Failed to update prescription review' });
    }
  }
);

// POST /api/pharmacy/prescriptions/:id/dispense — Transactional FEFO dispensing
router.post(
  '/prescriptions/:id/dispense',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const parsed = dispenseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid dispensing payload' });
        return;
      }

      const todayStr = format(new Date(), 'yyyy-MM-dd');

      const dispensingResult = await prisma.$transaction(async (tx) => {
        const prescription = await tx.prescription.findUnique({
          where: { id },
          include: {
            patient: true,
            doctor: true,
            items: { include: { medicine: true } },
          },
        });

        if (!prescription) {
          throw Object.assign(new Error('Prescription not found'), { statusCode: 404 });
        }
        if (prescription.status === 'CANCELLED' || prescription.status === 'DISPENSED') {
          throw Object.assign(
            new Error(`Cannot dispense a ${prescription.status} prescription`),
            { statusCode: 400 }
          );
        }

        const itemMap = new Map(prescription.items.map((i) => [i.id, i]));
        const receiptNumber = generateRefCode('DSP');

        const createdDispensing = await tx.dispensing.create({
          data: {
            receiptNumber,
            prescriptionId: prescription.id,
            patientId: prescription.patientId,
            pharmacistId: req.authUser?.id,
            notes: parsed.data.notes.trim(),
          },
        });

        for (const reqItem of parsed.data.items) {
          const rxItem = itemMap.get(reqItem.prescriptionItemId);
          if (!rxItem) {
            throw Object.assign(
              new Error('Prescription item does not belong to this prescription'),
              { statusCode: 400 }
            );
          }
          const remainingQty = rxItem.quantityPrescribed - rxItem.quantityDispensed;
          if (reqItem.quantity > remainingQty) {
            throw Object.assign(
              new Error(
                `Cannot dispense ${reqItem.quantity} for ${rxItem.medicineName}; only ${remainingQty} remaining of ${rxItem.quantityPrescribed} prescribed`
              ),
              { statusCode: 400 }
            );
          }
          if (!rxItem.medicineId || !rxItem.medicine) {
            throw Object.assign(
              new Error(
                `"${rxItem.medicineName}" is not linked to an inventory medicine record`
              ),
              { statusCode: 400 }
            );
          }

          // Select candidate batches (explicit or FEFO ordered by expiryDate ASC)
          let allocations: Array<{ batchId: string; batchNumber: string; qty: number; unitPriceCents: number }> = [];

          if (reqItem.batchId) {
            const batch = await tx.medicineBatch.findUnique({
              where: { id: reqItem.batchId },
            });
            if (!batch || batch.medicineId !== rxItem.medicineId) {
              throw Object.assign(new Error('Selected batch does not match prescribed medicine'), {
                statusCode: 400,
              });
            }
            if (batch.expiryDate < todayStr) {
              throw Object.assign(
                new Error(
                  `Batch ${batch.batchNumber} expired on ${batch.expiryDate} and cannot be dispensed`
                ),
                { statusCode: 400 }
              );
            }
            if (batch.availableQuantity < reqItem.quantity) {
              throw Object.assign(
                new Error(
                  `Batch ${batch.batchNumber} only has ${batch.availableQuantity} units available`
                ),
                { statusCode: 400 }
              );
            }
            allocations.push({
              batchId: batch.id,
              batchNumber: batch.batchNumber,
              qty: reqItem.quantity,
              unitPriceCents: batch.purchasePriceCents,
            });
          } else {
            const fefoBatches = await tx.medicineBatch.findMany({
              where: {
                medicineId: rxItem.medicineId,
                expiryDate: { gte: todayStr },
                availableQuantity: { gt: 0 },
              },
              orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }],
            });

            let needed = reqItem.quantity;
            for (const b of fefoBatches) {
              if (needed <= 0) break;
              const take = Math.min(b.availableQuantity, needed);
              allocations.push({
                batchId: b.id,
                batchNumber: b.batchNumber,
                qty: take,
                unitPriceCents: b.purchasePriceCents,
              });
              needed -= take;
            }

            if (needed > 0) {
              const avail = reqItem.quantity - needed;
              throw Object.assign(
                new Error(
                  `Insufficient non-expired stock for ${rxItem.medicineName}: requested ${reqItem.quantity}, available ${avail}`
                ),
                { statusCode: 400 }
              );
            }
          }

          for (const alloc of allocations) {
            const updatedCount = await tx.medicineBatch.updateMany({
              where: {
                id: alloc.batchId,
                availableQuantity: { gte: alloc.qty },
                expiryDate: { gte: todayStr },
              },
              data: {
                availableQuantity: { decrement: alloc.qty },
              },
            });

            if (updatedCount.count !== 1) {
              throw Object.assign(
                new Error(`Concurrent stock change detected on batch ${alloc.batchNumber}; retry dispensing`),
                { statusCode: 409 }
              );
            }

            await tx.dispensingItem.create({
              data: {
                dispensingId: createdDispensing.id,
                prescriptionItemId: rxItem.id,
                medicineId: rxItem.medicineId,
                batchId: alloc.batchId,
                quantityDispensed: alloc.qty,
                unitPriceCents: alloc.unitPriceCents,
              },
            });

            const medBalance = await tx.medicineBatch.aggregate({
              where: { medicineId: rxItem.medicineId },
              _sum: { availableQuantity: true },
            });

            await tx.stockTransaction.create({
              data: {
                medicineId: rxItem.medicineId,
                batchId: alloc.batchId,
                userId: req.authUser?.id,
                type: 'STOCK_DISPENSED',
                quantity: -alloc.qty,
                balanceAfter: medBalance._sum.availableQuantity ?? 0,
                reason: `Dispensed for ${prescription.prescriptionNumber} (${prescription.patient.name})`,
                referenceId: createdDispensing.id,
              },
            });
          }

          await tx.prescriptionItem.update({
            where: { id: rxItem.id },
            data: { quantityDispensed: { increment: reqItem.quantity } },
          });
          rxItem.quantityDispensed += reqItem.quantity;
        }

        const allFullyDispensed = prescription.items.every(
          (i) => i.quantityDispensed >= i.quantityPrescribed
        );
        const nextStatus = allFullyDispensed ? 'DISPENSED' : 'PARTIALLY_DISPENSED';

        await tx.prescription.update({
          where: { id: prescription.id },
          data: { status: nextStatus },
        });

        await tx.patientNotification.create({
          data: {
            patientId: prescription.patientId,
            type: 'PRESCRIPTION',
            title:
              nextStatus === 'DISPENSED'
                ? `Prescription dispensed (${receiptNumber})`
                : `Prescription partially dispensed (${receiptNumber})`,
            message: `Your prescription ${prescription.prescriptionNumber} has been ${
              nextStatus === 'DISPENSED' ? 'fully' : 'partially'
            } dispensed at the clinic pharmacy.`,
            prescriptionId: prescription.id,
            actionRoute: 'prescriptions',
          },
        });

        await writeAuditLog(
          {
            actor: req.authUser,
            action: 'PHARMACY_MEDICINE_DISPENSED',
            entityType: 'Dispensing',
            entityId: createdDispensing.id,
            details: `${receiptNumber} for ${prescription.prescriptionNumber} (${prescription.patient.name}) -> ${nextStatus}`,
          },
          tx
        );

        return tx.dispensing.findUnique({
          where: { id: createdDispensing.id },
          include: {
            patient: { select: { id: true, name: true } },
            pharmacist: { select: { id: true, name: true } },
            prescription: { select: { id: true, prescriptionNumber: true, status: true } },
            items: {
              include: {
                medicine: { select: { id: true, name: true, strength: true } },
                batch: { select: { id: true, batchNumber: true, expiryDate: true } },
              },
            },
          },
        });
      });

      res.status(201).json({ dispensing: dispensingResult });
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status) {
        res.status(status).json({ error: (error as Error).message });
        return;
      }
      console.error('Dispense prescription error:', error);
      res.status(500).json({ error: 'Failed to dispense prescription' });
    }
  }
);

// GET /api/pharmacy/dispensings
router.get(
  '/dispensings',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN', 'PATIENT'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const isPatient = req.authUser?.role === 'PATIENT';
      if (isPatient && !req.authUser?.patientId) {
        res.status(403).json({ error: 'Patient profile is not linked' });
        return;
      }

      const dispensings = await prisma.dispensing.findMany({
        where: isPatient ? { patientId: req.authUser!.patientId! } : {},
        orderBy: { dispensedAt: 'desc' },
        take: 100,
        include: {
          patient: { select: { id: true, name: true, email: true, phone: true } },
          pharmacist: { select: { id: true, name: true } },
          prescription: {
            select: {
              id: true,
              prescriptionNumber: true,
              status: true,
              doctor: { select: { id: true, name: true } },
            },
          },
          items: {
            include: {
              medicine: { select: { id: true, name: true, strength: true, unitOfMeasurement: true } },
              batch: { select: { id: true, batchNumber: true, expiryDate: true } },
            },
          },
        },
      });
      res.json({ dispensings });
    } catch (error) {
      console.error('List dispensings error:', error);
      res.status(500).json({ error: 'Failed to load dispensing history' });
    }
  }
);

// GET /api/pharmacy/prescriptions/:id/pdf
router.get(
  '/prescriptions/:id/pdf',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN', 'DOCTOR', 'PATIENT'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const rx = await prisma.prescription.findUnique({
        where: { id },
        include: {
          patient: true,
          doctor: true,
          items: true,
        },
      });
      if (!rx) {
        res.status(404).json({ error: 'Prescription not found' });
        return;
      }
      if (req.authUser?.role === 'PATIENT' && rx.patientId !== req.authUser.patientId) {
        res.status(403).json({ error: 'Access denied to another patient prescription' });
        return;
      }

      const settings = await prisma.clinicSetting.findUnique({ where: { id: 'default' } });
      const pdf = generateClinicalPdf({
        clinicName: settings?.clinicName ?? 'Northfield Family Clinic',
        clinicSubtitle: `${settings?.address ?? ''} | ${settings?.phone ?? ''}`,
        documentTitle: 'Medical Prescription',
        referenceNumber: rx.prescriptionNumber,
        issuedDate: rx.prescriptionDate,
        sections: [
          {
            heading: 'Patient & Prescriber',
            lines: [
              { label: 'Patient Name', value: rx.patient.name, bold: true },
              { label: 'Date of Birth', value: rx.patient.dateOfBirth },
              { label: 'Prescribing Doctor', value: `${rx.doctor.name} (${rx.doctor.specialty})` },
              { label: 'Prescription Status', value: rx.status.replace(/_/g, ' ') },
            ],
          },
          {
            heading: 'Prescribed Medications',
            lines: rx.items.map((item, idx) => ({
              label: `${idx + 1}. ${item.medicineName}`,
              value: `${item.dosage} | ${item.frequency} | ${item.duration} | Qty: ${item.quantityPrescribed} (Dispensed: ${item.quantityDispensed})${
                item.instructions ? ` - ${item.instructions}` : ''
              }`,
            })),
          },
          ...(rx.notes
            ? [
                {
                  heading: 'Clinical Notes',
                  lines: [{ value: rx.notes }],
                },
              ]
            : []),
        ],
        signatureLine: {
          name: rx.doctor.name,
          credentials: rx.doctor.specialty,
          date: rx.prescriptionDate,
        },
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${rx.prescriptionNumber}.pdf"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(pdf);
    } catch (error) {
      console.error('Prescription PDF error:', error);
      res.status(500).json({ error: 'Failed to generate prescription PDF' });
    }
  }
);

// GET /api/pharmacy/dispensings/:id/receipt-pdf
router.get(
  '/dispensings/:id/receipt-pdf',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN', 'PATIENT'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const disp = await prisma.dispensing.findUnique({
        where: { id },
        include: {
          patient: true,
          pharmacist: { select: { name: true } },
          prescription: { include: { doctor: true } },
          items: {
            include: {
              medicine: true,
              batch: true,
            },
          },
        },
      });
      if (!disp) {
        res.status(404).json({ error: 'Dispensing receipt not found' });
        return;
      }
      if (req.authUser?.role === 'PATIENT' && disp.patientId !== req.authUser.patientId) {
        res.status(403).json({ error: 'Access denied to another patient dispensing receipt' });
        return;
      }

      const settings = await prisma.clinicSetting.findUnique({ where: { id: 'default' } });
      const issuedDate = format(disp.dispensedAt, 'yyyy-MM-dd');
      const pdf = generateClinicalPdf({
        clinicName: settings?.clinicName ?? 'Northfield Family Clinic',
        clinicSubtitle: 'Clinic Pharmacy Dispensing Receipt',
        documentTitle: 'Pharmacy Dispensing Summary',
        referenceNumber: disp.receiptNumber,
        issuedDate,
        sections: [
          {
            heading: 'Patient & Prescription',
            lines: [
              { label: 'Patient', value: disp.patient.name, bold: true },
              { label: 'Prescription Ref', value: disp.prescription.prescriptionNumber },
              { label: 'Prescribing Doctor', value: disp.prescription.doctor.name },
              { label: 'Dispensed By', value: disp.pharmacist?.name ?? 'Clinic Pharmacist' },
            ],
          },
          {
            heading: 'Dispensed Items',
            lines: disp.items.map((item, idx) => ({
              label: `${idx + 1}. ${item.medicine.name} (${item.medicine.strength})`,
              value: `Qty: ${item.quantityDispensed} ${item.medicine.unitOfMeasurement} | Batch: ${item.batch.batchNumber} | Exp: ${item.batch.expiryDate}`,
            })),
          },
          ...(disp.notes
            ? [{ heading: 'Pharmacist Notes', lines: [{ value: disp.notes }] }]
            : []),
        ],
        signatureLine: {
          name: disp.pharmacist?.name ?? 'Authorized Pharmacist',
          credentials: 'Clinic Pharmacy Department',
          date: issuedDate,
        },
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${disp.receiptNumber}.pdf"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(pdf);
    } catch (error) {
      console.error('Dispensing receipt PDF error:', error);
      res.status(500).json({ error: 'Failed to generate dispensing receipt PDF' });
    }
  }
);

// GET /api/pharmacy/reports
router.get(
  '/reports',
  requireAuth,
  requireRole('PHARMACIST', 'ADMIN'),
  async (req, res) => {
    try {
      const fromDate =
        typeof req.query.fromDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.fromDate)
          ? req.query.fromDate
          : undefined;
      const toDate =
        typeof req.query.toDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.toDate)
          ? req.query.toDate
          : undefined;

      const today = new Date();
      const todayStr = format(today, 'yyyy-MM-dd');
      const plus30Str = format(addDays(today, 30), 'yyyy-MM-dd');

      const createdAtFilter =
        fromDate || toDate
          ? {
              ...(fromDate ? { gte: new Date(`${fromDate}T00:00:00.000Z`) } : {}),
              ...(toDate ? { lte: new Date(`${toDate}T23:59:59.999Z`) } : {}),
            }
          : undefined;

      const [medicines, batches, transactions, dispensings, prescriptions] =
        await Promise.all([
          prisma.medicine.findMany({
            include: { category: true, batches: true },
            orderBy: { name: 'asc' },
          }),
          prisma.medicineBatch.findMany({
            where: { availableQuantity: { gt: 0 } },
            include: {
              medicine: { select: { id: true, name: true, strength: true, unitOfMeasurement: true } },
              supplier: { select: { id: true, name: true } },
            },
            orderBy: { expiryDate: 'asc' },
          }),
          prisma.stockTransaction.findMany({
            where: createdAtFilter ? { createdAt: createdAtFilter } : {},
            include: {
              medicine: { select: { name: true, strength: true } },
              batch: { select: { batchNumber: true } },
              user: { select: { name: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 200,
          }),
          prisma.dispensing.findMany({
            where: createdAtFilter ? { dispensedAt: createdAtFilter } : {},
            include: {
              patient: { select: { name: true } },
              pharmacist: { select: { name: true } },
              prescription: { select: { prescriptionNumber: true } },
              items: {
                include: {
                  medicine: { select: { name: true, strength: true } },
                  batch: { select: { batchNumber: true } },
                },
              },
            },
            orderBy: { dispensedAt: 'desc' },
            take: 200,
          }),
          prisma.prescription.findMany({
            where: createdAtFilter ? { createdAt: createdAtFilter } : {},
            select: { status: true },
          }),
        ]);

      const inventoryReport = medicines.map((m) => {
        const nonExpiredQty = m.batches
          .filter((b) => b.expiryDate >= todayStr)
          .reduce((s, b) => s + b.availableQuantity, 0);
        const expiredQty = m.batches
          .filter((b) => b.expiryDate < todayStr)
          .reduce((s, b) => s + b.availableQuantity, 0);
        return {
          id: m.id,
          name: m.name,
          genericName: m.genericName,
          category: m.category.name,
          strength: m.strength,
          dosageForm: m.dosageForm,
          availableQuantity: nonExpiredQty,
          expiredQuantity: expiredQty,
          reorderLevel: m.reorderLevel,
          status: !m.active
            ? 'ARCHIVED'
            : nonExpiredQty <= m.reorderLevel
            ? 'LOW_STOCK'
            : 'ADEQUATE',
        };
      });

      const expiryReport = batches
        .filter((b) => b.expiryDate <= plus30Str)
        .map((b) => ({
          ...b,
          expiryStatus: getBatchExpiryStatus(b.expiryDate, todayStr, plus30Str),
        }));

      const prescriptionStatusBreakdown = prescriptions.reduce<Record<string, number>>(
        (acc, p) => {
          acc[p.status] = (acc[p.status] ?? 0) + 1;
          return acc;
        },
        {}
      );

      res.json({
        inventoryReport,
        expiryReport,
        stockMovements: transactions,
        dispensingHistory: dispensings,
        prescriptionStatusBreakdown,
        totalPrescriptions: prescriptions.length,
      });
    } catch (error) {
      console.error('Pharmacy reports error:', error);
      res.status(500).json({ error: 'Failed to generate pharmacy reports' });
    }
  }
);

export default router;

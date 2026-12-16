import type { FastifyInstance } from 'fastify';
import { desc, eq, ilike, or } from 'drizzle-orm';
import {
  REFERENCE_MEDICINES,
  batches,
  branchTransfers,
  branches,
  customers,
  documentVault,
  products,
  sales,
  salesmanVisits,
  supplierPurchaseOrders,
  suppliers,
  tradePartners,
  wholesaleListings,
  type AppDatabase,
} from '@gyan/database';
import { round2 } from '@gyan/business-logic';
import { recordAuditLog, requireAuth, requirePermission } from '../lib/auth.js';

export async function registerV8Routes(app: FastifyInstance, db: AppDatabase): Promise<void> {
  // 1. Wholesale Marketplace Partners & Verification
  app.get('/api/v8/partners', { preHandler: requireAuth(db) }, async () => {
    const partners = await db.select().from(tradePartners).orderBy(desc(tradePartners.createdAt));
    return { partners };
  });

  app.post(
    '/api/v8/partners',
    { preHandler: requirePermission(db, 'suppliers:manage') },
    async (req, reply) => {
      const body = req.body as {
        businessName?: string;
        partnerType?: string;
        gstin?: string;
        drugLicence?: string;
        phone?: string;
        city?: string;
      };
      if (!body?.businessName) {
        return reply.status(400).send({ error: 'businessName is required' });
      }
      const [created] = await db
        .insert(tradePartners)
        .values({
          businessName: body.businessName,
          partnerType: body.partnerType || 'WHOLESALER',
          gstin: body.gstin || '',
          drugLicence: body.drugLicence || '',
          phone: body.phone || '',
          city: body.city || '',
          verificationStatus: 'PENDING',
        })
        .returning();
      return reply.status(201).send({ partner: created });
    },
  );

  app.post(
    '/api/v8/partners/:id/verify',
    { preHandler: requirePermission(db, 'settings:manage') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = req.body as { status?: 'VERIFIED' | 'REJECTED' };
      const status = body?.status || 'VERIFIED';
      const [updated] = await db
        .update(tradePartners)
        .set({
          verificationStatus: status,
          verifiedBy: req.authUser?.id,
          verifiedAt: new Date(),
        })
        .where(eq(tradePartners.id, id))
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Trade partner not found' });
      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'TRADE_PARTNER_VERIFIED',
        entityType: 'trade_partner',
        entityId: id,
        details: { status },
      });
      return { partner: updated };
    },
  );

  // 2. Wholesale Listings & Multi-Wholesaler Total Landed Cost Comparison
  app.get('/api/v8/marketplace/listings', { preHandler: requireAuth(db) }, async () => {
    const rows = await db
      .select({
        id: wholesaleListings.id,
        tradePartnerId: wholesaleListings.tradePartnerId,
        businessName: tradePartners.businessName,
        verificationStatus: tradePartners.verificationStatus,
        productId: wholesaleListings.productId,
        productName: products.name,
        brand: products.brand,
        packSize: wholesaleListings.packSize,
        wholesaleRate: wholesaleListings.wholesaleRate,
        discountPercent: wholesaleListings.discountPercent,
        gstRate: wholesaleListings.gstRate,
        freightPerUnit: wholesaleListings.freightPerUnit,
        moq: wholesaleListings.moq,
        availableQuantity: wholesaleListings.availableQuantity,
        deliveryDays: wholesaleListings.deliveryDays,
        expiryDate: wholesaleListings.expiryDate,
        validUntil: wholesaleListings.validUntil,
      })
      .from(wholesaleListings)
      .innerJoin(tradePartners, eq(wholesaleListings.tradePartnerId, tradePartners.id))
      .innerJoin(products, eq(wholesaleListings.productId, products.id))
      .orderBy(desc(wholesaleListings.createdAt));

    const enriched = rows.map((r) => {
      const rate = Number(r.wholesaleRate);
      const afterDisc = rate * (1 - Number(r.discountPercent) / 100);
      const withTax = afterDisc * (1 + Number(r.gstRate) / 100);
      const estimatedLandedCost = round2(withTax + Number(r.freightPerUnit));
      return { ...r, estimatedLandedCost };
    });

    return { listings: enriched };
  });

  app.post(
    '/api/v8/marketplace/listings',
    { preHandler: requirePermission(db, 'purchase:create') },
    async (req, reply) => {
      const body = req.body as {
        tradePartnerId?: string;
        productId?: string;
        wholesaleRate?: number;
        discountPercent?: number;
        gstRate?: number;
        freightPerUnit?: number;
        moq?: number;
        availableQuantity?: number;
        deliveryDays?: number;
        expiryDate?: string;
        validUntil?: string;
      };
      if (!body?.tradePartnerId || !body?.productId || !body?.wholesaleRate) {
        return reply
          .status(400)
          .send({ error: 'tradePartnerId, productId, and wholesaleRate are required' });
      }
      const [partner] = await db
        .select()
        .from(tradePartners)
        .where(eq(tradePartners.id, body.tradePartnerId))
        .limit(1);
      if (!partner || partner.verificationStatus !== 'VERIFIED') {
        return reply.status(403).send({
          error: 'Only VERIFIED trade partners can list regulated wholesale products',
        });
      }

      const [created] = await db
        .insert(wholesaleListings)
        .values({
          tradePartnerId: body.tradePartnerId,
          productId: body.productId,
          wholesaleRate: Number(body.wholesaleRate).toFixed(2),
          discountPercent: Number(body.discountPercent || 0).toFixed(2),
          gstRate: Number(body.gstRate ?? 12).toFixed(2),
          freightPerUnit: Number(body.freightPerUnit || 0).toFixed(2),
          moq: body.moq || 1,
          availableQuantity: body.availableQuantity || 0,
          deliveryDays: body.deliveryDays || 2,
          expiryDate: body.expiryDate || '',
          validUntil: body.validUntil || '',
        })
        .returning();
      return reply.status(201).send({ listing: created });
    },
  );

  app.get('/api/v8/marketplace/compare/:productId', { preHandler: requireAuth(db) }, async (req) => {
    const { productId } = req.params as { productId: string };
    const rows = await db
      .select({
        id: wholesaleListings.id,
        businessName: tradePartners.businessName,
        verificationStatus: tradePartners.verificationStatus,
        wholesaleRate: wholesaleListings.wholesaleRate,
        discountPercent: wholesaleListings.discountPercent,
        gstRate: wholesaleListings.gstRate,
        freightPerUnit: wholesaleListings.freightPerUnit,
        moq: wholesaleListings.moq,
        availableQuantity: wholesaleListings.availableQuantity,
        deliveryDays: wholesaleListings.deliveryDays,
        expiryDate: wholesaleListings.expiryDate,
      })
      .from(wholesaleListings)
      .innerJoin(tradePartners, eq(wholesaleListings.tradePartnerId, tradePartners.id))
      .where(eq(wholesaleListings.productId, productId));

    const offers = rows
      .filter((r) => r.verificationStatus === 'VERIFIED')
      .map((r) => {
        const afterDisc = Number(r.wholesaleRate) * (1 - Number(r.discountPercent) / 100);
        const withTax = afterDisc * (1 + Number(r.gstRate) / 100);
        const estimatedLandedCost = round2(withTax + Number(r.freightPerUnit));
        return { ...r, estimatedLandedCost };
      })
      .sort((a, b) => a.estimatedLandedCost - b.estimatedLandedCost);

    return { offers, bestOffer: offers[0] ?? null };
  });

  // 3. PO Approval Workflow
  app.post(
    '/api/v8/purchase-orders/:id/status',
    { preHandler: requirePermission(db, 'purchase:create') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = req.body as { status?: string };
      if (!body?.status) return reply.status(400).send({ error: 'status is required' });
      const [updated] = await db
        .update(supplierPurchaseOrders)
        .set({ status: body.status })
        .where(eq(supplierPurchaseOrders.id, id))
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Purchase order not found' });
      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'PO_STATUS_UPDATED',
        entityType: 'purchase_order',
        entityId: id,
        details: { status: body.status },
      });
      return { purchaseOrder: updated };
    },
  );

  // 4. Salesman & Field Force Visits
  app.get('/api/v8/salesman/visits', { preHandler: requireAuth(db) }, async () => {
    const visits = await db
      .select()
      .from(salesmanVisits)
      .orderBy(desc(salesmanVisits.checkInAt))
      .limit(100);
    return { visits };
  });

  app.post('/api/v8/salesman/visits', { preHandler: requireAuth(db) }, async (req, reply) => {
    const body = req.body as {
      retailerName?: string;
      retailerPhone?: string;
      locationNotes?: string;
      notes?: string;
      orderValue?: number;
    };
    if (!body?.retailerName) return reply.status(400).send({ error: 'retailerName is required' });
    const [visit] = await db
      .insert(salesmanVisits)
      .values({
        salesmanUserId: req.authUser?.id,
        retailerName: body.retailerName,
        retailerPhone: body.retailerPhone || '',
        locationNotes: body.locationNotes || '',
        notes: body.notes || '',
        orderValue: Number(body.orderValue || 0).toFixed(2),
        status: 'CHECKED_IN',
      })
      .returning();
    return reply.status(201).send({ visit });
  });

  app.post(
    '/api/v8/salesman/visits/:id/checkout',
    { preHandler: requireAuth(db) },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = req.body as { orderValue?: number; notes?: string };
      const [updated] = await db
        .update(salesmanVisits)
        .set({
          status: 'COMPLETED',
          orderValue: body?.orderValue !== undefined ? Number(body.orderValue).toFixed(2) : undefined,
          notes: body?.notes ?? undefined,
          checkOutAt: new Date(),
        })
        .where(eq(salesmanVisits.id, id))
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Visit not found' });
      return { visit: updated };
    },
  );

  // 5. Multi-Branch & Branch Transfers (Inactive by default unless admin adds a 2nd branch)
  app.get('/api/v8/branches', { preHandler: requireAuth(db) }, async () => {
    const list = await db.select().from(branches);
    const transfers = await db
      .select()
      .from(branchTransfers)
      .orderBy(desc(branchTransfers.createdAt))
      .limit(50);
    return { branches: list, transfers };
  });

  app.post(
    '/api/v8/branches',
    { preHandler: requirePermission(db, 'settings:manage') },
    async (req, reply) => {
      const body = req.body as { code?: string; name?: string; address?: string };
      if (!body?.code || !body?.name || !body?.address) {
        return reply.status(400).send({ error: 'code, name, and address are required' });
      }
      const [b] = await db
        .insert(branches)
        .values({ code: body.code.toUpperCase(), name: body.name, address: body.address })
        .returning();
      return reply.status(201).send({ branch: b });
    },
  );

  app.post(
    '/api/v8/branch-transfers',
    { preHandler: requirePermission(db, 'inventory:manage') },
    async (req, reply) => {
      const body = req.body as {
        fromBranchId?: string;
        toBranchId?: string;
        productId?: string;
        quantity?: number;
      };
      if (!body?.fromBranchId || !body?.toBranchId || !body?.productId || !body?.quantity) {
        return reply.status(400).send({ error: 'All transfer fields are required' });
      }
      const [tr] = await db
        .insert(branchTransfers)
        .values({
          fromBranchId: body.fromBranchId,
          toBranchId: body.toBranchId,
          productId: body.productId,
          quantity: body.quantity,
          requestedBy: req.authUser?.id,
        })
        .returning();
      return reply.status(201).send({ transfer: tr });
    },
  );

  // 6. Compliance Expiring Documents
  app.get('/api/v8/compliance/expiring', { preHandler: requireAuth(db) }, async () => {
    const docs = await db.select().from(documentVault).orderBy(desc(documentVault.createdAt));
    return { documents: docs };
  });

  // 7. Universal Global Search across Products, Customers, Suppliers, Invoices, POs, Batches
  app.get('/api/v8/global-search', { preHandler: requireAuth(db) }, async (req) => {
    const q = ((req.query as { q?: string })?.q || '').trim();
    if (q.length < 2) return { results: [] };
    const pattern = `%${q}%`;

    const [prodRes, custRes, supRes, saleRes, poRes, batchRes] = await Promise.all([
      db
        .select({ id: products.id, name: products.name, sub: products.genericName })
        .from(products)
        .where(or(ilike(products.name, pattern), ilike(products.genericName, pattern)))
        .limit(8),
      db
        .select({ id: customers.id, name: customers.name, sub: customers.mobile })
        .from(customers)
        .where(or(ilike(customers.name, pattern), ilike(customers.mobile, pattern)))
        .limit(8),
      db
        .select({ id: suppliers.id, name: suppliers.companyName, sub: suppliers.phone })
        .from(suppliers)
        .where(or(ilike(suppliers.companyName, pattern), ilike(suppliers.supplierName, pattern)))
        .limit(8),
      db
        .select({ id: sales.id, name: sales.invoiceNumber, sub: sales.customerName })
        .from(sales)
        .where(or(ilike(sales.invoiceNumber, pattern), ilike(sales.customerName, pattern)))
        .limit(8),
      db
        .select({ id: supplierPurchaseOrders.id, name: supplierPurchaseOrders.poNumber, sub: supplierPurchaseOrders.status })
        .from(supplierPurchaseOrders)
        .where(ilike(supplierPurchaseOrders.poNumber, pattern))
        .limit(5),
      db
        .select({ id: batches.id, name: batches.batchNumber, sub: batches.expiryDate })
        .from(batches)
        .where(ilike(batches.batchNumber, pattern))
        .limit(8),
    ]);

    return {
      results: [
        ...prodRes.map((r) => ({ type: 'Medicine', tab: 'inventory', ...r })),
        ...custRes.map((r) => ({ type: 'Customer', tab: 'customers', ...r })),
        ...supRes.map((r) => ({ type: 'Supplier', tab: 'purchase', ...r })),
        ...saleRes.map((r) => ({ type: 'Invoice', tab: 'billing', ...r })),
        ...poRes.map((r) => ({ type: 'Purchase Order', tab: 'trade', ...r })),
        ...batchRes.map((r) => ({ type: 'Batch', tab: 'inventory', id: r.id, name: r.name, sub: String(r.sub) })),
      ],
    };
  });

  // 8. Global & Indian Medicine Reference Auto-Fill (Offline Dictionary + Free NIH RxTerms Fallback when online)
  app.get('/api/v8/reference-medicines', { preHandler: requireAuth(db) }, async (req) => {
    const q = ((req.query as { q?: string })?.q || '').trim().toLowerCase();
    if (!q) return { items: REFERENCE_MEDICINES.slice(0, 20), source: 'local' };

    const localMatches = REFERENCE_MEDICINES.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.saltComposition.toLowerCase().includes(q) ||
        m.brand.toLowerCase().includes(q) ||
        m.manufacturerName.toLowerCase().includes(q) ||
        m.categoryName.toLowerCase().includes(q),
    ).slice(0, 15);

    if (localMatches.length >= 5 || q.length < 3) {
      return { items: localMatches, source: 'local' };
    }

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      const resp = await fetch(
        `https://clinicaltables.nlm.nih.gov/api/rxterms/v3/search?terms=${encodeURIComponent(q)}&maxList=8&ef=STRENGTHS_AND_FORMS`,
        { signal: ctrl.signal },
      );
      clearTimeout(timer);
      if (resp.ok) {
        const json = (await resp.json()) as [number, string[], Record<string, string[][]>];
        const names = json[1] || [];
        const strengthsMap = json[2]?.STRENGTHS_AND_FORMS || [];
        const remoteItems = names.map((nm, idx) => ({
          name: nm,
          genericName: nm.split(' (')[0],
          saltComposition: nm,
          brand: nm.split(' ')[0],
          manufacturerName: '',
          categoryName: 'Allopathic' as const,
          dosageForm: 'Tablet',
          strength: strengthsMap[idx]?.[0] || '',
          packSize: '10 Tabs',
          unit: 'Strip',
          gstRate: 12,
          scheduleType: 'NONE' as const,
          isRemote: true,
        }));
        return { items: [...localMatches, ...remoteItems].slice(0, 15), source: 'local+online' };
      }
    } catch {
      // Offline or timeout — return local matches cleanly
    }

    return { items: localMatches, source: 'local' };
  });
}

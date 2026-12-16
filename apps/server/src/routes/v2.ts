import type { FastifyInstance } from 'fastify';
import { desc, eq, gte } from 'drizzle-orm';
import {
  batches,
  cashRegisters,
  communicationLogs,
  customerLedger,
  customers,
  financialTransactions,
  heldBills,
  products,
  purchaseItems,
  purchases,
  saleItems,
  sales,
  supplierLedger,
  suppliers,
  type AppDatabase,
} from '@gyan/database';
import { classifyExpiryStatus, round2 } from '@gyan/business-logic';
import { recordAuditLog, requireAuth, requirePermission } from '../lib/auth.js';

export async function registerV2Routes(app: FastifyInstance, db: AppDatabase): Promise<void> {
  // 1. Hold & Resume Bills
  app.get('/api/held-bills', { preHandler: requireAuth(db) }, async () => {
    const list = await db.select().from(heldBills).orderBy(desc(heldBills.createdAt)).limit(50);
    return { heldBills: list };
  });

  app.post(
    '/api/held-bills',
    { preHandler: requirePermission(db, 'billing:create') },
    async (req, reply) => {
      const body = req.body as {
        label?: string;
        customerId?: string | null;
        walkInName?: string;
        walkInPhone?: string;
        billingMode?: string;
        overallDiscountPercent?: number;
        items?: unknown[];
      };
      if (!body?.items || body.items.length === 0) {
        return reply.status(400).send({ error: 'Cannot hold an empty bill' });
      }
      const [created] = await db
        .insert(heldBills)
        .values({
          label: body.label || `Held ${new Date().toLocaleTimeString('en-IN')}`,
          customerId: body.customerId || null,
          walkInName: body.walkInName || 'Walk-in Customer',
          walkInPhone: body.walkInPhone || '',
          billingMode: body.billingMode || 'GST',
          overallDiscountPercent: Number(body.overallDiscountPercent || 0).toFixed(2),
          itemsJson: body.items,
          createdBy: req.authUser?.id,
        })
        .returning();
      return reply.status(201).send({ heldBill: created });
    },
  );

  app.delete('/api/held-bills/:id', { preHandler: requireAuth(db) }, async (req) => {
    const { id } = req.params as { id: string };
    await db.delete(heldBills).where(eq(heldBills.id, id));
    return { ok: true };
  });

  // 2. Cash Register Management (Opening / Closing / Discrepancy)
  app.get('/api/cash-register/status', { preHandler: requireAuth(db) }, async () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayStart = new Date(`${todayIso}T00:00:00.000Z`);

    const latest = await db
      .select()
      .from(cashRegisters)
      .orderBy(desc(cashRegisters.openedAt))
      .limit(10);

    const openReg = latest.find((r) => r.status === 'OPEN') ?? null;

    const cashTxns = await db
      .select()
      .from(financialTransactions)
      .where(gte(financialTransactions.createdAt, todayStart));

    let todayCashNet = 0;
    for (const t of cashTxns) {
      if (t.paymentMode !== 'CASH') continue;
      const amt = Number(t.amount);
      todayCashNet = round2(todayCashNet + (t.direction === 'INFLOW' ? amt : -amt));
    }

    const expectedCash = openReg ? round2(Number(openReg.openingCash) + todayCashNet) : todayCashNet;

    return {
      currentRegister: openReg,
      todayCashNet,
      expectedCash,
      history: latest,
    };
  });

  app.post(
    '/api/cash-register/open',
    { preHandler: requirePermission(db, 'accounting:manage') },
    async (req, reply) => {
      const body = req.body as { openingCash?: number; notes?: string };
      const existingOpen = await db
        .select()
        .from(cashRegisters)
        .where(eq(cashRegisters.status, 'OPEN'))
        .limit(1);
      if (existingOpen[0]) {
        return reply.status(400).send({ error: 'A cash register is already open. Close it first.' });
      }
      const todayIso = new Date().toISOString().slice(0, 10);
      const opening = round2(Number(body?.openingCash || 0));
      const [created] = await db
        .insert(cashRegisters)
        .values({
          registerDate: todayIso,
          openingCash: opening.toFixed(2),
          expectedCash: opening.toFixed(2),
          notes: body?.notes || '',
          status: 'OPEN',
          openedBy: req.authUser?.id,
        })
        .returning();
      return reply.status(201).send({ register: created });
    },
  );

  app.post(
    '/api/cash-register/close',
    { preHandler: requirePermission(db, 'accounting:manage') },
    async (req, reply) => {
      const body = req.body as { countedCash?: number; notes?: string };
      const openRows = await db
        .select()
        .from(cashRegisters)
        .where(eq(cashRegisters.status, 'OPEN'))
        .limit(1);
      const reg = openRows[0];
      if (!reg) return reply.status(404).send({ error: 'No open cash register found' });

      const txns = await db
        .select()
        .from(financialTransactions)
        .where(gte(financialTransactions.createdAt, reg.openedAt));
      let cashNet = 0;
      for (const t of txns) {
        if (t.paymentMode !== 'CASH') continue;
        const amt = Number(t.amount);
        cashNet = round2(cashNet + (t.direction === 'INFLOW' ? amt : -amt));
      }
      const expectedCash = round2(Number(reg.openingCash) + cashNet);
      const countedCash = round2(Number(body?.countedCash ?? expectedCash));
      const difference = round2(countedCash - expectedCash);

      const [closed] = await db
        .update(cashRegisters)
        .set({
          expectedCash: expectedCash.toFixed(2),
          countedCash: countedCash.toFixed(2),
          difference: difference.toFixed(2),
          notes: body?.notes || reg.notes,
          status: 'CLOSED',
          closedBy: req.authUser?.id,
          closedAt: new Date(),
        })
        .where(eq(cashRegisters.id, reg.id))
        .returning();

      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'CASH_REGISTER_CLOSED',
        entityType: 'cash_register',
        entityId: closed.id,
        details: { expectedCash, countedCash, difference },
        ipAddress: req.ip,
      });

      return { register: closed };
    },
  );

  // 3. Wholesaler Intelligence & Product Price Comparison
  app.get('/api/suppliers/intelligence', { preHandler: requireAuth(db) }, async () => {
    const allSuppliers = await db.select().from(suppliers);
    const allPurchases = await db.select().from(purchases);

    const stats = allSuppliers.map((sup) => {
      const supPurchases = allPurchases.filter((p) => p.supplierId === sup.id);
      const totalPurchaseValue = round2(
        supPurchases.reduce((sum, p) => sum + Number(p.totalAmount), 0),
      );
      const totalPaid = round2(supPurchases.reduce((sum, p) => sum + Number(p.paidAmount), 0));
      const avgOrder =
        supPurchases.length > 0 ? round2(totalPurchaseValue / supPurchases.length) : 0;
      const lastPurchaseDate = supPurchases[0]?.purchaseDate ?? null;
      return {
        ...sup,
        purchaseCount: supPurchases.length,
        totalPurchaseValue,
        totalPaid,
        averagePurchaseValue: avgOrder,
        lastPurchaseDate,
      };
    });

    return { suppliers: stats };
  });

  app.get('/api/suppliers/compare/:productId', { preHandler: requireAuth(db) }, async (req) => {
    const { productId } = req.params as { productId: string };
    const todayIso = new Date().toISOString().slice(0, 10);

    const rows = await db
      .select({
        supplierId: suppliers.id,
        companyName: suppliers.companyName,
        batchNumber: batches.batchNumber,
        expiryDate: batches.expiryDate,
        purchaseRate: batches.purchaseRate,
        discountPercent: batches.discountPercent,
        freeQuantity: batches.freeQuantity,
        receivedQuantity: batches.receivedQuantity,
        landedCost: batches.landedCost,
        createdAt: batches.createdAt,
      })
      .from(purchaseItems)
      .innerJoin(purchases, eq(purchaseItems.purchaseId, purchases.id))
      .innerJoin(suppliers, eq(purchases.supplierId, suppliers.id))
      .innerJoin(batches, eq(purchaseItems.batchId, batches.id))
      .where(eq(purchaseItems.productId, productId))
      .orderBy(desc(batches.createdAt));

    const comparable = rows.map((r) => ({
      ...r,
      isExpired: String(r.expiryDate).slice(0, 10) <= todayIso,
    }));

    const bestOption =
      comparable
        .filter((c) => !c.isExpired)
        .sort((a, b) => Number(a.landedCost) - Number(b.landedCost))[0] ?? null;

    return { comparisons: comparable, bestOption };
  });

  // 4. Stock & Financial Audit Center
  app.get(
    '/api/audit/health-check',
    { preHandler: requirePermission(db, 'reports:view') },
    async () => {
      const todayIso = new Date().toISOString().slice(0, 10);
      const issues: {
        severity: 'HIGH' | 'MEDIUM' | 'LOW';
        category: string;
        record: string;
        message: string;
      }[] = [];

      const allBatches = await db.select().from(batches);
      const allProducts = await db.select().from(products);
      const prodMap = new Map(allProducts.map((p) => [p.id, p.name]));

      for (const b of allBatches) {
        if (b.availableQuantity < 0) {
          issues.push({
            severity: 'HIGH',
            category: 'NEGATIVE_STOCK',
            record: `${prodMap.get(b.productId) ?? b.productId} (${b.batchNumber})`,
            message: `Batch has negative available stock: ${b.availableQuantity}`,
          });
        }
        if (b.availableQuantity > 0 && String(b.expiryDate).slice(0, 10) <= todayIso) {
          issues.push({
            severity: 'MEDIUM',
            category: 'EXPIRED_STOCK_ON_SHELF',
            record: `${prodMap.get(b.productId) ?? b.productId} (${b.batchNumber})`,
            message: `Expired batch (${String(b.expiryDate).slice(0, 10)}) still has ${b.availableQuantity} units in active stock. Move to quarantine.`,
          });
        }
      }

      // Check Customer Ledger Consistency
      const allCustomers = await db.select().from(customers);
      const allCustLedger = await db.select().from(customerLedger);
      for (const c of allCustomers) {
        const entries = allCustLedger.filter((e) => e.customerId === c.id);
        if (entries.length === 0 && Number(c.outstandingBalance) === 0) continue;
        const sumBal = round2(
          entries.reduce(
            (s, e) => s + Number(e.debitAmount) - Number(e.creditAmount),
            0,
          ),
        );
        if (Math.abs(sumBal - Number(c.outstandingBalance)) > 0.5) {
          issues.push({
            severity: 'HIGH',
            category: 'CUSTOMER_LEDGER_MISMATCH',
            record: c.name,
            message: `Customer balance (₹${c.outstandingBalance}) differs from ledger sum (₹${sumBal.toFixed(2)})`,
          });
        }
      }

      // Check Supplier Ledger Consistency
      const allSuppliers = await db.select().from(suppliers);
      const allSupLedger = await db.select().from(supplierLedger);
      for (const sup of allSuppliers) {
        const entries = allSupLedger.filter((e) => e.supplierId === sup.id);
        if (entries.length === 0 && Number(sup.outstandingBalance) === 0) continue;
        const sumBal = round2(
          entries.reduce(
            (s, e) => s + Number(e.creditAmount) - Number(e.debitAmount),
            0,
          ),
        );
        if (Math.abs(sumBal - Number(sup.outstandingBalance)) > 0.5) {
          issues.push({
            severity: 'HIGH',
            category: 'SUPPLIER_LEDGER_MISMATCH',
            record: sup.companyName,
            message: `Supplier balance (₹${sup.outstandingBalance}) differs from ledger sum (₹${sumBal.toFixed(2)})`,
          });
        }
      }

      return {
        checkedAt: new Date().toISOString(),
        issueCount: issues.length,
        status: issues.length === 0 ? 'HEALTHY' : 'ATTENTION_REQUIRED',
        issues,
      };
    },
  );

  // 5. Smart Notifications Center
  app.get('/api/notifications', { preHandler: requireAuth(db) }, async () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const notifications: {
      id: string;
      type: string;
      priority: 'HIGH' | 'MEDIUM' | 'LOW';
      title: string;
      message: string;
      tab: string;
    }[] = [];

    const allProducts = await db.select().from(products).where(eq(products.isActive, true));
    const allBatches = await db.select().from(batches).where(eq(batches.isActive, true));
    const stockByProd = new Map<string, number>();

    for (const b of allBatches) {
      if (b.availableQuantity <= 0) continue;
      const bucket = classifyExpiryStatus(String(b.expiryDate).slice(0, 10), todayIso);
      const prodName = allProducts.find((p) => p.id === b.productId)?.name ?? 'Medicine';
      if (bucket === 'EXPIRED') {
        notifications.push({
          id: `exp-${b.id}`,
          type: 'EXPIRED',
          priority: 'HIGH',
          title: `Expired: ${prodName}`,
          message: `Batch ${b.batchNumber} expired on ${String(b.expiryDate).slice(0, 10)} (${b.availableQuantity} units)`,
          tab: 'inventory',
        });
      } else {
        stockByProd.set(b.productId, (stockByProd.get(b.productId) ?? 0) + b.availableQuantity);
        if (bucket === 'UNDER_30') {
          notifications.push({
            id: `near30-${b.id}`,
            type: 'NEAR_EXPIRY',
            priority: 'MEDIUM',
            title: `Expiring <30d: ${prodName}`,
            message: `Batch ${b.batchNumber} expires ${String(b.expiryDate).slice(0, 10)}`,
            tab: 'inventory',
          });
        }
      }
    }

    for (const p of allProducts) {
      const qty = stockByProd.get(p.id) ?? 0;
      if (qty === 0) {
        notifications.push({
          id: `oos-${p.id}`,
          type: 'OUT_OF_STOCK',
          priority: 'HIGH',
          title: `Out of Stock: ${p.name}`,
          message: `0 units available. Reorder level is ${p.reorderLevel}.`,
          tab: 'inventory',
        });
      } else if (qty <= p.reorderLevel) {
        notifications.push({
          id: `low-${p.id}`,
          type: 'LOW_STOCK',
          priority: 'MEDIUM',
          title: `Low Stock: ${p.name}`,
          message: `Only ${qty} units left (reorder at ${p.reorderLevel}).`,
          tab: 'inventory',
        });
      }
    }

    const allCust = await db.select().from(customers);
    for (const c of allCust) {
      if (Number(c.outstandingBalance) > Number(c.creditLimit || 5000)) {
        notifications.push({
          id: `cust-${c.id}`,
          type: 'CUSTOMER_DUE',
          priority: 'MEDIUM',
          title: `Credit Limit Exceeded: ${c.name}`,
          message: `Outstanding ₹${c.outstandingBalance} exceeds limit ₹${c.creditLimit}.`,
          tab: 'customers',
        });
      }
    }

    return { notifications: notifications.slice(0, 50) };
  });

  // 6. Communication Logs
  app.get('/api/communications', { preHandler: requireAuth(db) }, async () => {
    const logs = await db
      .select()
      .from(communicationLogs)
      .orderBy(desc(communicationLogs.createdAt))
      .limit(100);
    return { logs };
  });

  app.post('/api/communications', { preHandler: requireAuth(db) }, async (req, reply) => {
    const body = req.body as {
      customerId?: string | null;
      recipientName?: string;
      recipientPhone?: string;
      templateType?: string;
      messagePreview: string;
    };
    if (!body?.messagePreview) {
      return reply.status(400).send({ error: 'messagePreview is required' });
    }
    const [created] = await db
      .insert(communicationLogs)
      .values({
        customerId: body.customerId || null,
        recipientName: body.recipientName || '',
        recipientPhone: body.recipientPhone || '',
        channel: 'WHATSAPP_WA_ME',
        templateType: body.templateType || 'GENERAL',
        messagePreview: body.messagePreview.slice(0, 500),
        createdBy: req.authUser?.id,
      })
      .returning();
    return reply.status(201).send({ log: created });
  });

  // 7. Dashboard 2.0 Comparisons & Fast/Slow Moving
  app.get('/api/dashboard/v2', { preHandler: requireAuth(db) }, async () => {
    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);
    const yesterdayIso = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
    const weekAgo = new Date(now.getTime() - 7 * 86400000);
    const twoWeeksAgo = new Date(now.getTime() - 14 * 86400000);

    const allSales = await db.select().from(sales).where(eq(sales.status, 'COMPLETED'));
    const todaySales = allSales
      .filter((s) => new Date(s.createdAt).toISOString().slice(0, 10) === todayIso)
      .reduce((sum, s) => sum + Number(s.totalAmount), 0);
    const yesterdaySales = allSales
      .filter((s) => new Date(s.createdAt).toISOString().slice(0, 10) === yesterdayIso)
      .reduce((sum, s) => sum + Number(s.totalAmount), 0);

    const thisWeekSales = allSales
      .filter((s) => new Date(s.createdAt) >= weekAgo)
      .reduce((sum, s) => sum + Number(s.totalAmount), 0);
    const lastWeekSales = allSales
      .filter((s) => new Date(s.createdAt) >= twoWeeksAgo && new Date(s.createdAt) < weekAgo)
      .reduce((sum, s) => sum + Number(s.totalAmount), 0);

    const allItems = await db.select().from(saleItems);
    const allProducts = await db.select().from(products).where(eq(products.isActive, true));
    const qtyByProd = new Map<string, number>();
    for (const it of allItems) {
      qtyByProd.set(it.productId, (qtyByProd.get(it.productId) ?? 0) + (it.quantity - it.returnedQuantity));
    }

    const movementList = allProducts.map((p) => ({
      productId: p.id,
      name: p.name,
      soldQty: qtyByProd.get(p.id) ?? 0,
    }));

    const fastMoving = [...movementList].sort((a, b) => b.soldQty - a.soldQty).slice(0, 5);
    const slowMoving = [...movementList].sort((a, b) => a.soldQty - b.soldQty).slice(0, 5);

    return {
      comparisons: {
        todaySales: round2(todaySales),
        yesterdaySales: round2(yesterdaySales),
        dayChangePct:
          yesterdaySales > 0 ? round2(((todaySales - yesterdaySales) / yesterdaySales) * 100) : null,
        thisWeekSales: round2(thisWeekSales),
        lastWeekSales: round2(lastWeekSales),
        weekChangePct:
          lastWeekSales > 0 ? round2(((thisWeekSales - lastWeekSales) / lastWeekSales) * 100) : null,
      },
      fastMoving,
      slowMoving,
    };
  });
}

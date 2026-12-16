import type { FastifyInstance } from 'fastify';
import { desc, eq, gte, lte, and } from 'drizzle-orm';
import {
  batches,
  customers,
  expenses,
  financialTransactions,
  products,
  purchases,
  saleItems,
  salePayments,
  sales,
  suppliers,
  type AppDatabase,
} from '@gyan/database';
import { expenseSchema } from '@gyan/validation';
import { classifyExpiryStatus, round2 } from '@gyan/business-logic';
import { requireAuth, requirePermission } from '../lib/auth.js';
import type { RealtimeHub } from '../lib/realtime.js';

export async function registerFinanceRoutes(
  app: FastifyInstance,
  db: AppDatabase,
  hub: RealtimeHub,
): Promise<void> {
  app.get('/api/dashboard', { preHandler: requireAuth(db) }, async () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayStart = new Date(`${todayIso}T00:00:00.000Z`);

    const allSales = await db.select().from(sales).where(eq(sales.status, 'COMPLETED'));
    const todaySales = allSales.filter((s) => new Date(s.createdAt) >= todayStart);

    const todayPayments = await db
      .select()
      .from(salePayments)
      .where(gte(salePayments.createdAt, todayStart));

    const cashCollection = round2(
      todayPayments
        .filter((p) => p.paymentMode === 'CASH')
        .reduce((s, p) => s + Number(p.amount), 0),
    );
    const upiCollection = round2(
      todayPayments
        .filter((p) => p.paymentMode === 'UPI')
        .reduce((s, p) => s + Number(p.amount), 0),
    );
    const creditSales = round2(
      todaySales.reduce((s, sale) => s + Number(sale.creditAmount), 0),
    );
    const todaySalesTotal = round2(
      todaySales.reduce((s, sale) => s + Number(sale.totalAmount), 0),
    );
    const todayCogs = round2(
      todaySales.reduce((s, sale) => s + Number(sale.costOfGoodsSold), 0),
    );
    const todayGrossProfit = round2(todaySalesTotal - todayCogs);

    const allPurchases = await db.select().from(purchases);
    const todayPurchasesTotal = round2(
      allPurchases
        .filter((p) => String(p.purchaseDate) === todayIso)
        .reduce((s, p) => s + Number(p.totalAmount), 0),
    );

    const allExpenses = await db.select().from(expenses);
    const todayExpensesTotal = round2(
      allExpenses
        .filter((e) => String(e.expenseDate) === todayIso)
        .reduce((s, e) => s + Number(e.amount), 0),
    );

    const allCustomers = await db.select().from(customers);
    const customerOutstanding = round2(
      allCustomers.reduce((s, c) => s + Math.max(0, Number(c.outstandingBalance)), 0),
    );

    const allSuppliers = await db.select().from(suppliers);
    const supplierOutstanding = round2(
      allSuppliers.reduce((s, sup) => s + Math.max(0, Number(sup.outstandingBalance)), 0),
    );

    const allBatches = await db.select().from(batches).where(eq(batches.isActive, true));
    const allProducts = await db.select().from(products).where(eq(products.isActive, true));

    let totalStockValue = 0;
    let expiredStockCount = 0;
    let nearExpiryCount = 0;
    const stockByProduct = new Map<string, number>();

    for (const b of allBatches) {
      if (b.availableQuantity <= 0) continue;
      const bucket = classifyExpiryStatus(String(b.expiryDate), todayIso);
      if (bucket === 'EXPIRED') {
        expiredStockCount += 1;
      } else {
        totalStockValue = round2(totalStockValue + b.availableQuantity * Number(b.landedCost));
        if (bucket === 'UNDER_30' || bucket === 'UNDER_60' || bucket === 'UNDER_90') {
          nearExpiryCount += 1;
        }
        stockByProduct.set(b.productId, (stockByProduct.get(b.productId) ?? 0) + b.availableQuantity);
      }
    }

    let lowStockCount = 0;
    let outOfStockCount = 0;
    for (const p of allProducts) {
      const avail = stockByProduct.get(p.id) ?? 0;
      if (avail === 0) outOfStockCount += 1;
      else if (avail <= p.reorderLevel) lowStockCount += 1;
    }

    // Last 7 days chart
    const dailySeries: { date: string; sales: number; profit: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      const daySales = allSales.filter(
        (s) => new Date(s.createdAt).toISOString().slice(0, 10) === d,
      );
      const rev = round2(daySales.reduce((sum, s) => sum + Number(s.totalAmount), 0));
      const cogs = round2(daySales.reduce((sum, s) => sum + Number(s.costOfGoodsSold), 0));
      dailySeries.push({ date: d, sales: rev, profit: round2(rev - cogs) });
    }

    return {
      kpis: {
        todaySales: todaySalesTotal,
        todaySalesCount: todaySales.length,
        todayPurchases: todayPurchasesTotal,
        todayGrossProfit,
        todayExpenses: todayExpensesTotal,
        cashCollection,
        upiCollection,
        creditSales,
        customerOutstanding,
        supplierOutstanding,
        totalStockValue,
        nearExpiryCount,
        expiredStockCount,
        lowStockCount,
        outOfStockCount,
        totalProducts: allProducts.length,
      },
      dailySeries,
    };
  });

  app.get('/api/expenses', { preHandler: requireAuth(db) }, async () => {
    const list = await db.select().from(expenses).orderBy(desc(expenses.expenseDate)).limit(200);
    return { expenses: list };
  });

  app.post(
    '/api/expenses',
    { preHandler: requirePermission(db, 'accounting:manage') },
    async (req, reply) => {
      const parsed = expenseSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const data = parsed.data;

      const created = await db.transaction(async (tx) => {
        const [exp] = await tx
          .insert(expenses)
          .values({
            ...data,
            amount: data.amount.toFixed(2),
            createdBy: req.authUser?.id,
          })
          .returning();

        await tx.insert(financialTransactions).values({
          txnType: 'EXPENSE',
          direction: 'OUTFLOW',
          paymentMode: data.paymentMode,
          amount: data.amount.toFixed(2),
          referenceType: 'expense',
          referenceId: exp.id,
          description: `${data.category}: ${data.description}`,
          createdBy: req.authUser?.id,
        });
        return exp;
      });

      hub.broadcast({
        type: 'expense:created',
        actorId: req.authUser?.id,
        entityId: created.id,
        summary: `Expense ₹${created.amount} (${created.category})`,
      });

      return reply.status(201).send({ expense: created });
    },
  );

  app.get('/api/accounting/cashbook', { preHandler: requireAuth(db) }, async () => {
    const txns = await db
      .select()
      .from(financialTransactions)
      .orderBy(desc(financialTransactions.createdAt))
      .limit(300);

    let cashBalance = 0;
    let upiTotal = 0;
    let bankTotal = 0;

    for (const t of txns) {
      const amt = Number(t.amount);
      const signed = t.direction === 'INFLOW' ? amt : -amt;
      if (t.paymentMode === 'CASH') cashBalance = round2(cashBalance + signed);
      if (t.paymentMode === 'UPI') upiTotal = round2(upiTotal + signed);
      if (t.paymentMode === 'BANK' || t.paymentMode === 'CARD') bankTotal = round2(bankTotal + signed);
    }

    return {
      summary: { cashBalance, upiTotal, bankTotal },
      transactions: txns,
    };
  });

  app.get(
    '/api/reports/summary',
    { preHandler: requirePermission(db, 'reports:view') },
    async (req) => {
      const query = req.query as { from?: string; to?: string };
      const from = query.from || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      const to = query.to || new Date().toISOString().slice(0, 10);

      const fromDate = new Date(`${from}T00:00:00.000Z`);
      const toDate = new Date(`${to}T23:59:59.999Z`);

      const periodSales = await db
        .select()
        .from(sales)
        .where(
          and(
            eq(sales.status, 'COMPLETED'),
            gte(sales.createdAt, fromDate),
            lte(sales.createdAt, toDate),
          ),
        );

      const periodExpenses = await db
        .select()
        .from(expenses)
        .where(and(gte(expenses.expenseDate, from), lte(expenses.expenseDate, to)));

      const periodPurchases = await db
        .select()
        .from(purchases)
        .where(and(gte(purchases.purchaseDate, from), lte(purchases.purchaseDate, to)));

      const totalRevenue = round2(periodSales.reduce((s, r) => s + Number(r.totalAmount), 0));
      const totalDiscount = round2(periodSales.reduce((s, r) => s + Number(r.discountAmount), 0));
      const totalCgst = round2(periodSales.reduce((s, r) => s + Number(r.cgstAmount), 0));
      const totalSgst = round2(periodSales.reduce((s, r) => s + Number(r.sgstAmount), 0));
      const totalIgst = round2(periodSales.reduce((s, r) => s + Number(r.igstAmount), 0));
      const totalCogs = round2(periodSales.reduce((s, r) => s + Number(r.costOfGoodsSold), 0));
      const grossProfit = round2(totalRevenue - totalCogs);
      const operatingExpenses = round2(periodExpenses.reduce((s, e) => s + Number(e.amount), 0));
      const estimatedNetProfit = round2(grossProfit - operatingExpenses);
      const totalPurchases = round2(periodPurchases.reduce((s, p) => s + Number(p.totalAmount), 0));

      const gstSalesCount = periodSales.filter((s) => s.billingMode === 'GST').length;
      const nonGstSalesCount = periodSales.filter((s) => s.billingMode === 'NON_GST').length;

      // Top selling products
      const items = await db.select().from(saleItems);
      const saleIdSet = new Set(periodSales.map((s) => s.id));
      const productSales = new Map<string, { name: string; qty: number; revenue: number }>();
      for (const item of items) {
        if (!saleIdSet.has(item.saleId)) continue;
        const cur = productSales.get(item.productId) ?? {
          name: item.productName,
          qty: 0,
          revenue: 0,
        };
        cur.qty += item.quantity - item.returnedQuantity;
        cur.revenue = round2(cur.revenue + Number(item.totalAmount));
        productSales.set(item.productId, cur);
      }

      const topProducts = Array.from(productSales.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 15);

      return {
        range: { from, to },
        salesSummary: {
          invoiceCount: periodSales.length,
          gstSalesCount,
          nonGstSalesCount,
          totalRevenue,
          totalDiscount,
          totalCgst,
          totalSgst,
          totalIgst,
        },
        purchaseSummary: {
          purchaseCount: periodPurchases.length,
          totalPurchases,
        },
        profitSummary: {
          totalRevenue,
          costOfGoodsSold: totalCogs,
          grossProfit,
          operatingExpenses,
          estimatedNetProfit,
        },
        topProducts,
      };
    },
  );
}

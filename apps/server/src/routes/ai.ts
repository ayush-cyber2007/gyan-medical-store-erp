import type { FastifyInstance } from 'fastify';
import { eq, gte } from 'drizzle-orm';
import {
  batches,
  cashRegisters,
  customers,
  products,
  saleItems,
  salePayments,
  sales,
  suppliers,
  type AppDatabase,
} from '@gyan/database';
import { classifyExpiryStatus, round2 } from '@gyan/business-logic';
import { recordAuditLog, requireAuth, requirePermission } from '../lib/auth.js';

export async function registerAiRoutes(app: FastifyInstance, db: AppDatabase): Promise<void> {
  // 1. Natural Language Hindi / Hinglish / English AI Business Assistant
  app.post('/api/ai/query', { preHandler: requireAuth(db) }, async (req, reply) => {
    const body = req.body as { question?: string };
    const rawQ = (body?.question || '').trim();
    if (!rawQ) return reply.status(400).send({ error: 'Question is required' });
    const q = rawQ.toLowerCase();

    const todayIso = new Date().toISOString().slice(0, 10);
    const todayStart = new Date(`${todayIso}T00:00:00.000Z`);
    const monthStart = new Date(`${todayIso.slice(0, 7)}-01T00:00:00.000Z`);

    let answer = '';
    let data: unknown = null;

    if (q.includes('cash') || q.includes('upi') || q.includes('nakad')) {
      const payments = await db
        .select()
        .from(salePayments)
        .where(gte(salePayments.createdAt, todayStart));
      const cash = round2(
        payments.filter((p) => p.paymentMode === 'CASH').reduce((s, p) => s + Number(p.amount), 0),
      );
      const upi = round2(
        payments.filter((p) => p.paymentMode === 'UPI').reduce((s, p) => s + Number(p.amount), 0),
      );
      answer = `Aaj (Today) Cash collection ₹${cash.toFixed(2)} aur UPI collection ₹${upi.toFixed(
        2,
      )} receive hua hai.`;
      data = { cash, upi };
    } else if (q.includes('profit') || q.includes('munafa') || q.includes('margin')) {
      const monthSales = await db
        .select()
        .from(sales)
        .where(gte(sales.createdAt, monthStart));
      const completed = monthSales.filter((s) => s.status === 'COMPLETED');
      const rev = round2(completed.reduce((s, r) => s + Number(r.totalAmount), 0));
      const cogs = round2(completed.reduce((s, r) => s + Number(r.costOfGoodsSold), 0));
      const grossProfit = round2(rev - cogs);
      answer = `Is month (${todayIso.slice(0, 7)}) me total sales ₹${rev.toFixed(
        2,
      )} aur actual batch-cost Gross Profit ₹${grossProfit.toFixed(2)} hai.`;
      data = { revenue: rev, costOfGoodsSold: cogs, grossProfit };
    } else if (q.includes('sale') || q.includes('bikri') || q.includes('kitni')) {
      const todaySales = await db
        .select()
        .from(sales)
        .where(gte(sales.createdAt, todayStart));
      const completed = todaySales.filter((s) => s.status === 'COMPLETED');
      const total = round2(completed.reduce((s, r) => s + Number(r.totalAmount), 0));
      answer = `Aaj total ${completed.length} bills bane hain aur total sale ₹${total.toFixed(
        2,
      )} hui hai.`;
      data = { count: completed.length, total };
    } else if (q.includes('expir') || q.includes('kareeb')) {
      const allBatches = await db.select().from(batches).where(eq(batches.isActive, true));
      const allProds = await db.select().from(products);
      const pMap = new Map(allProds.map((p) => [p.id, p.name]));
      const risky = allBatches
        .filter((b) => b.availableQuantity > 0)
        .map((b) => ({
          medicine: pMap.get(b.productId) ?? 'Medicine',
          batch: b.batchNumber,
          expiryDate: String(b.expiryDate).slice(0, 10),
          qty: b.availableQuantity,
          bucket: classifyExpiryStatus(String(b.expiryDate).slice(0, 10), todayIso),
        }))
        .filter((x) => x.bucket !== 'SAFE');
      answer = `Abhi ${risky.length} batches expired ya 180 din ke andar expire hone wale hain.`;
      data = risky.slice(0, 20);
    } else if (q.includes('supplier') || q.includes('wholesaler')) {
      const sups = await db.select().from(suppliers);
      const sorted = [...sups].sort(
        (a, b) => Number(b.outstandingBalance) - Number(a.outstandingBalance),
      );
      const top = sorted[0];
      answer = top
        ? `Sabse zyada outstanding ${top.companyName} ka hai: ₹${Number(
            top.outstandingBalance,
          ).toFixed(2)}.`
        : 'Abhi koi supplier record nahi hai.';
      data = sorted.slice(0, 5);
    } else if (q.includes('reorder') || q.includes('low') || q.includes('kam')) {
      const allProds = await db.select().from(products).where(eq(products.isActive, true));
      const allBatches = await db.select().from(batches).where(eq(batches.isActive, true));
      const stockMap = new Map<string, number>();
      for (const b of allBatches) {
        if (String(b.expiryDate).slice(0, 10) > todayIso) {
          stockMap.set(b.productId, (stockMap.get(b.productId) ?? 0) + b.availableQuantity);
        }
      }
      const low = allProds
        .map((p) => ({
          name: p.name,
          available: stockMap.get(p.id) ?? 0,
          reorderLevel: p.reorderLevel,
          suggested: Math.max(0, p.maxStock - (stockMap.get(p.id) ?? 0)),
        }))
        .filter((x) => x.available <= x.reorderLevel);
      answer = `${low.length} medicines reorder level par ya usse kam hain.`;
      data = low.slice(0, 15);
    } else if (q.includes('top') || q.includes('zyada') || q.includes('bikne')) {
      const items = await db.select().from(saleItems);
      const map = new Map<string, { name: string; qty: number; revenue: number }>();
      for (const it of items) {
        const cur = map.get(it.productId) ?? { name: it.productName, qty: 0, revenue: 0 };
        cur.qty += it.quantity - it.returnedQuantity;
        cur.revenue = round2(cur.revenue + Number(it.totalAmount));
        map.set(it.productId, cur);
      }
      const top = Array.from(map.values())
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 10);
      answer =
        top.length > 0
          ? `Sabse zyada bikne wali medicine ${top[0].name} (${top[0].qty} units) hai.`
          : 'Abhi koi sales data available nahi hai.';
      data = top;
    } else if (q.includes('udhar') || q.includes('customer')) {
      const allCust = await db.select().from(customers);
      const totalDue = round2(
        allCust.reduce((s, c) => s + Math.max(0, Number(c.outstandingBalance)), 0),
      );
      answer = `Customers se kul ₹${totalDue.toFixed(2)} udhar lena baki hai.`;
      data = { totalDue };
    } else {
      // Medicine stock lookup fallback (e.g. "Paracetamol ka stock dikhao")
      const cleanTokens = q
        .replace(/ka|ki|ke|stock|dikhao|batao|available|hai|kya|kitna/g, ' ')
        .trim()
        .split(/\s+/)
        .filter((t) => t.length >= 2);
      const allProds = await db.select().from(products).where(eq(products.isActive, true));
      const allBatches = await db.select().from(batches).where(eq(batches.isActive, true));

      const matched = allProds.filter((p) =>
        cleanTokens.some(
          (tok) =>
            p.name.toLowerCase().includes(tok) || p.genericName.toLowerCase().includes(tok),
        ),
      );

      if (matched.length > 0) {
        const results = matched.slice(0, 10).map((p) => {
          const avail = allBatches
            .filter((b) => b.productId === p.id && String(b.expiryDate).slice(0, 10) > todayIso)
            .reduce((s, b) => s + b.availableQuantity, 0);
          return { name: p.name, genericName: p.genericName, availableStock: avail, mrp: p.mrp };
        });
        answer = `${results[0].name}: ${results[0].availableStock} units available hain (MRP ₹${results[0].mrp}).`;
        data = results;
      } else {
        answer =
          'Aap pooch sakte hain: "Aaj total kitni sale hui?", "Is month ka gross profit?", "Aaj cash aur UPI?", "Kaun se products expiry ke kareeb hain?", "Reorder kya karna hai?", ya kisi dवाई ka naam.';
      }
    }

    await recordAuditLog(db, {
      userId: req.authUser?.id,
      username: req.authUser?.username,
      action: 'AI_QUERY',
      entityType: 'ai_assistant',
      details: { question: rawQ },
    });

    return { question: rawQ, answer, data };
  });

  // 2. Duplicate Product Detection (never auto-merges)
  app.get(
    '/api/ai/duplicates',
    { preHandler: requirePermission(db, 'inventory:view') },
    async () => {
      const allProds = await db.select().from(products).where(eq(products.isActive, true));
      const groups = new Map<string, typeof allProds>();
      for (const p of allProds) {
        const key = p.name.toLowerCase().replace(/[^a-z0-9]/g, '');
        const list = groups.get(key) ?? [];
        list.push(p);
        groups.set(key, list);
      }
      const duplicates = Array.from(groups.values())
        .filter((g) => g.length > 1)
        .map((g) => ({
          normalizedName: g[0].name,
          count: g.length,
          products: g.map((x) => ({
            id: x.id,
            name: x.name,
            strength: x.strength,
            manufacturer: x.manufacturerName,
            barcode: x.barcode,
          })),
        }));
      return { duplicates };
    },
  );

  // 3. AI Error & Anomaly Detection
  app.get(
    '/api/ai/anomalies',
    { preHandler: requirePermission(db, 'reports:view') },
    async () => {
      const alerts: { severity: 'HIGH' | 'MEDIUM'; type: string; message: string }[] = [];

      const allSales = await db.select().from(sales);
      for (const s of allSales) {
        const sub = Number(s.subtotalAmount);
        const disc = Number(s.discountAmount);
        if (sub > 0 && disc / sub > 0.25) {
          alerts.push({
            severity: 'MEDIUM',
            type: 'UNUSUAL_DISCOUNT',
            message: `Invoice ${s.invoiceNumber} has >25% discount (₹${disc.toFixed(2)} on ₹${sub.toFixed(2)}).`,
          });
        }
      }

      const regs = await db.select().from(cashRegisters);
      for (const r of regs) {
        if (r.difference !== null && Math.abs(Number(r.difference)) > 10) {
          alerts.push({
            severity: 'HIGH',
            type: 'CASH_DISCREPANCY',
            message: `Cash register on ${r.registerDate} closed with difference of ₹${r.difference}.`,
          });
        }
      }

      return { alerts };
    },
  );

  // 4. Smart Purchase Planning (Explainable, never auto-orders)
  app.get(
    '/api/ai/purchase-plan',
    { preHandler: requirePermission(db, 'purchase:view') },
    async () => {
      const todayIso = new Date().toISOString().slice(0, 10);
      const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000);
      const allProds = await db.select().from(products).where(eq(products.isActive, true));
      const allBatches = await db.select().from(batches).where(eq(batches.isActive, true));
      const recentSales = await db
        .select()
        .from(sales)
        .where(gte(sales.createdAt, thirtyDaysAgo));
      const saleIdSet = new Set(recentSales.map((s) => s.id));
      const allSaleItems = await db.select().from(saleItems);

      const sold30d = new Map<string, number>();
      for (const it of allSaleItems) {
        if (!saleIdSet.has(it.saleId)) continue;
        sold30d.set(
          it.productId,
          (sold30d.get(it.productId) ?? 0) + (it.quantity - it.returnedQuantity),
        );
      }

      const stockMap = new Map<string, number>();
      for (const b of allBatches) {
        if (String(b.expiryDate).slice(0, 10) > todayIso) {
          stockMap.set(b.productId, (stockMap.get(b.productId) ?? 0) + b.availableQuantity);
        }
      }

      const recommendations = allProds
        .map((p) => {
          const currentStock = stockMap.get(p.id) ?? 0;
          const monthlySales = sold30d.get(p.id) ?? 0;
          const targetStock = Math.max(p.reorderLevel * 2, monthlySales);
          const suggestedQty = Math.max(0, targetStock - currentStock);
          return {
            productId: p.id,
            name: p.name,
            currentStock,
            monthlySales30d: monthlySales,
            reorderLevel: p.reorderLevel,
            suggestedQty,
            explanation: `30-day sales: ${monthlySales} units, Current stock: ${currentStock} units, Reorder level: ${p.reorderLevel}.`,
          };
        })
        .filter((r) => r.currentStock <= r.reorderLevel || r.suggestedQty > 0)
        .sort((a, b) => b.suggestedQty - a.suggestedQty);

      return { recommendations };
    },
  );
}

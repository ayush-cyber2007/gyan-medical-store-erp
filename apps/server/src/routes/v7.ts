import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { desc, eq, ilike, or } from 'drizzle-orm';
import {
  batches,
  customerAccounts,
  customers,
  products,
  stockAdjustments,
  stockCountSessions,
  stockMovements,
  suppliers,
  type AppDatabase,
} from '@gyan/database';
import { recordAuditLog, requireAuth, requirePermission } from '../lib/auth.js';

const WORD_NUMBERS: Record<string, number> = {
  ek: 1,
  one: 1,
  do: 2,
  two: 2,
  teen: 3,
  three: 3,
  chaar: 4,
  char: 4,
  four: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  chhe: 6,
  six: 6,
  saat: 7,
  seven: 7,
  aath: 8,
  eight: 8,
  nau: 9,
  nine: 9,
  das: 10,
  ten: 10,
};

function extractQuantity(text: string): number {
  const unitRegex = /(\d+|ek|one|do|two|teen|three|chaar|char|four|paanch|panch|five|chhe|six|saat|seven|aath|eight|nau|nine|das|ten)\s*(?:strip|strips|bottle|bottles|tablet|tablets|box|pack|unit|units)/i;
  const unitMatch = text.match(unitRegex);
  if (unitMatch?.[1]) {
    const token = unitMatch[1].toLowerCase();
    if (/^\d+$/.test(token)) return Math.max(1, Number(token));
    if (WORD_NUMBERS[token]) return WORD_NUMBERS[token];
  }
  for (const [word, num] of Object.entries(WORD_NUMBERS)) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(text)) return num;
  }
  const digitMatch = text.match(/\b(\d{1,2})\b/);
  if (digitMatch) return Math.max(1, Number(digitMatch[1]));
  return 1;
}

export async function registerV7Routes(app: FastifyInstance, db: AppDatabase): Promise<void> {
  // 1. Universal Hindi / Hinglish / English Voice Command Parser
  app.post('/api/v7/voice-command', { preHandler: requireAuth(db) }, async (req, reply) => {
    const body = req.body as { text?: string; context?: string };
    const raw = (body?.text || '').trim();
    if (!raw) return reply.status(400).send({ error: 'Voice text is required' });
    const q = raw.toLowerCase();
    const todayIso = new Date().toISOString().slice(0, 10);

    // Navigation intents
    if (
      (q.includes('kholo') || q.includes('open') || q.includes('dikhao') || q.includes('banao')) &&
      !q.includes('stock') &&
      !q.includes('account') &&
      !q.includes('ledger')
    ) {
      if (q.includes('billing') || q.includes('bill')) {
        return {
          intent: 'NAVIGATE',
          tab: 'billing',
          spokenReply: 'Billing screen khol diya gaya hai.',
        };
      }
      if (q.includes('purchase') || q.includes('khareed') || q.includes('kharid')) {
        return {
          intent: 'NAVIGATE',
          tab: 'purchase',
          spokenReply: 'Purchase section khol diya gaya hai.',
        };
      }
      if (q.includes('inventory') || q.includes('expiry')) {
        return {
          intent: 'NAVIGATE',
          tab: 'inventory',
          spokenReply: 'Inventory aur expiry screen khol diya gaya hai.',
        };
      }
      if (q.includes('report') || q.includes('sales')) {
        return {
          intent: 'NAVIGATE',
          tab: 'reports',
          spokenReply: 'Reports screen khol diya gaya hai.',
        };
      }
      if (q.includes('customer') || q.includes('grahak')) {
        return {
          intent: 'NAVIGATE',
          tab: 'customers',
          spokenReply: 'Customers screen khol diya gaya hai.',
        };
      }
    }

    // Bill control intents
    if (q.includes('total batao') || q.includes('bill total')) {
      return { intent: 'BILL_ACTION', action: 'READ_TOTAL', spokenReply: 'Bill total check kiya ja raha hai.' };
    }
    if (q.includes('upi payment') || q === 'upi') {
      return { intent: 'BILL_ACTION', action: 'SET_PAYMENT', paymentMode: 'UPI', spokenReply: 'UPI payment select ho gaya hai.' };
    }
    if (q.includes('cash payment') || q === 'cash') {
      return { intent: 'BILL_ACTION', action: 'SET_PAYMENT', paymentMode: 'CASH', spokenReply: 'Cash payment select ho gaya hai.' };
    }
    if (q.includes('hold bill')) {
      return { intent: 'BILL_ACTION', action: 'HOLD_BILL', spokenReply: 'Bill hold par rakhne ke liye confirm karein.' };
    }

    // Customer search
    if (q.includes('customer') || q.includes('account') || q.includes('rahul') || /\d{4,}/.test(q)) {
      const cleaned = q
        .replace(/customer|account|kholo|search|karo|number|ka|ki|ke|outstanding|balance|batao/g, ' ')
        .trim();
      if (cleaned.length >= 2) {
        const custRows = await db
          .select()
          .from(customers)
          .where(or(ilike(customers.name, `%${cleaned}%`), ilike(customers.mobile, `%${cleaned}%`)))
          .limit(10);
        if (custRows.length > 0) {
          return {
            intent: 'SEARCH_CUSTOMER',
            customers: custRows,
            spokenReply: `${custRows[0].name} mila. Outstanding balance ₹${custRows[0].outstandingBalance} hai.`,
          };
        }
      }
    }

    // Supplier search
    if (q.includes('supplier') || q.includes('traders') || q.includes('ledger')) {
      const cleaned = q
        .replace(/supplier|ledger|kholo|ka|ki|ke|pending|payment|batao/g, ' ')
        .trim();
      if (cleaned.length >= 2) {
        const supRows = await db
          .select()
          .from(suppliers)
          .where(
            or(ilike(suppliers.companyName, `%${cleaned}%`), ilike(suppliers.supplierName, `%${cleaned}%`)),
          )
          .limit(10);
        if (supRows.length > 0) {
          return {
            intent: 'SEARCH_SUPPLIER',
            suppliers: supRows,
            spokenReply: `${supRows[0].companyName} mila. Pending balance ₹${supRows[0].outstandingBalance} hai.`,
          };
        }
      }
    }

    // Medicine add / search
    const qty = extractQuantity(q);
    const medTokens = q
      .replace(
        /ka|ki|ke|stock|dikhao|search|karo|batao|mrp|add|jodo|strips|strip|bottle|bottles|tablet|tablets|ek|do|teen|chaar|paanch|one|two|three|four|five|\b\d+\b/g,
        ' ',
      )
      .trim()
      .split(/\s+/)
      .filter((t) => t.length >= 2);

    if (medTokens.length > 0) {
      const allProds = await db.select().from(products).where(eq(products.isActive, true));
      const allBatches = await db.select().from(batches).where(eq(batches.isActive, true));
      const matched = allProds
        .filter((p) =>
          medTokens.some(
            (tok) =>
              p.name.toLowerCase().includes(tok) ||
              p.genericName.toLowerCase().includes(tok) ||
              p.saltComposition.toLowerCase().includes(tok),
          ),
        )
        .slice(0, 10)
        .map((p) => {
          const validBatches = allBatches.filter(
            (b) => b.productId === p.id && b.availableQuantity > 0 && String(b.expiryDate).slice(0, 10) > todayIso,
          );
          const avail = validBatches.reduce((s, b) => s + b.availableQuantity, 0);
          return { ...p, availableStock: avail, batches: validBatches };
        });

      if (matched.length > 0) {
        const isAdd = q.includes('add') || q.includes('jodo') || body?.context === 'billing';
        return {
          intent: isAdd ? 'BILL_ADD_ITEM' : 'SEARCH_MEDICINE',
          products: matched,
          quantity: qty,
          spokenReply: isAdd
            ? `${matched[0].name} ki ${qty} unit bill me add karne ke liye confirm karein.`
            : `${matched[0].name}: ${matched[0].availableStock} units available hain, MRP ₹${matched[0].mrp}.`,
        };
      }
    }

    return {
      intent: 'UNKNOWN',
      spokenReply: 'Samajh nahi aaya. Kripya dawai ka naam, "Billing kholo", ya "Paracetamol ka stock dikhao" bolein.',
    };
  });

  // 2. Opaque Membership QR Lookup for Billing
  app.post('/api/v7/membership-lookup', { preHandler: requireAuth(db) }, async (req, reply) => {
    const body = req.body as { cardCode?: string };
    const code = (body?.cardCode || '').trim();
    if (!code) return reply.status(400).send({ error: 'cardCode is required' });

    const rows = await db
      .select({
        customerId: customers.id,
        name: customers.name,
        mobile: customers.mobile,
        outstandingBalance: customers.outstandingBalance,
      })
      .from(customerAccounts)
      .innerJoin(customers, eq(customerAccounts.customerId, customers.id))
      .where(eq(customerAccounts.digitalCardCode, code))
      .limit(1);

    if (!rows[0]) return reply.status(404).send({ error: 'Membership card not found' });
    return { customer: rows[0] };
  });

  // 3. Verified Rack / Shelf / Drawer Locator
  app.patch(
    '/api/v7/products/:id/rack',
    { preHandler: requirePermission(db, 'inventory:manage') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = req.body as {
        rackLocation?: string;
        shelfLocation?: string;
        drawerLocation?: string;
      };
      const [updated] = await db
        .update(products)
        .set({
          rackLocation: body.rackLocation ?? '',
          shelfLocation: body.shelfLocation ?? '',
          drawerLocation: body.drawerLocation ?? '',
          updatedAt: new Date(),
        })
        .where(eq(products.id, id))
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Medicine not found' });
      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'RACK_UPDATED',
        entityType: 'product',
        entityId: id,
        details: {
          rackLocation: updated.rackLocation,
          shelfLocation: updated.shelfLocation,
          drawerLocation: updated.drawerLocation,
        },
      });
      return { product: updated };
    },
  );

  // 4. Internal Store Barcode Generation (never overwrites manufacturer barcode)
  app.post(
    '/api/v7/barcodes/generate',
    { preHandler: requirePermission(db, 'inventory:manage') },
    async (req, reply) => {
      const body = req.body as { productId?: string };
      if (!body?.productId) return reply.status(400).send({ error: 'productId is required' });
      const code = `GMS-INT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const [updated] = await db
        .update(products)
        .set({ internalBarcode: code, updatedAt: new Date() })
        .where(eq(products.id, body.productId))
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Medicine not found' });
      return { internalBarcode: code, product: updated };
    },
  );

  // 5. Camera-Assisted Stock Counting & Discrepancy Approval
  app.get('/api/v7/stock-counts', { preHandler: requireAuth(db) }, async () => {
    const rows = await db
      .select({
        id: stockCountSessions.id,
        productId: stockCountSessions.productId,
        productName: products.name,
        batchId: stockCountSessions.batchId,
        systemQuantity: stockCountSessions.systemQuantity,
        countedQuantity: stockCountSessions.countedQuantity,
        discrepancy: stockCountSessions.discrepancy,
        status: stockCountSessions.status,
        notes: stockCountSessions.notes,
        createdAt: stockCountSessions.createdAt,
      })
      .from(stockCountSessions)
      .innerJoin(products, eq(stockCountSessions.productId, products.id))
      .orderBy(desc(stockCountSessions.createdAt))
      .limit(100);
    return { counts: rows };
  });

  app.post(
    '/api/v7/stock-counts',
    { preHandler: requirePermission(db, 'inventory:view') },
    async (req, reply) => {
      const body = req.body as {
        productId?: string;
        batchId?: string;
        countedQuantity?: number;
        notes?: string;
      };
      if (!body?.productId || body.countedQuantity === undefined || body.countedQuantity < 0) {
        return reply.status(400).send({ error: 'productId and non-negative countedQuantity are required' });
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      let systemQty = 0;
      if (body.batchId) {
        const [b] = await db.select().from(batches).where(eq(batches.id, body.batchId)).limit(1);
        systemQty = b?.availableQuantity ?? 0;
      } else {
        const bList = await db
          .select()
          .from(batches)
          .where(eq(batches.productId, body.productId));
        systemQty = bList
          .filter((b) => String(b.expiryDate).slice(0, 10) > todayIso)
          .reduce((s, b) => s + b.availableQuantity, 0);
      }

      const discrepancy = body.countedQuantity - systemQty;
      const [created] = await db
        .insert(stockCountSessions)
        .values({
          productId: body.productId,
          batchId: body.batchId || null,
          systemQuantity: systemQty,
          countedQuantity: body.countedQuantity,
          discrepancy,
          status: 'PROPOSED',
          notes: body.notes || '',
          countedBy: req.authUser?.id,
        })
        .returning();

      return reply.status(201).send({ count: created });
    },
  );

  app.post(
    '/api/v7/stock-counts/:id/approve',
    { preHandler: requirePermission(db, 'inventory:manage') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      try {
        const updated = await db.transaction(async (tx) => {
          const [sc] = await tx
            .select()
            .from(stockCountSessions)
            .where(eq(stockCountSessions.id, id))
            .limit(1);
          if (!sc) throw new Error('Stock count record not found');
          if (sc.status !== 'PROPOSED') throw new Error('Stock count already processed');

          if (sc.batchId && sc.discrepancy !== 0) {
            const [b] = await tx
              .select()
              .from(batches)
              .where(eq(batches.id, sc.batchId))
              .limit(1);
            if (b) {
              const newAvail = Math.max(0, b.availableQuantity + sc.discrepancy);
              await tx
                .update(batches)
                .set({ availableQuantity: newAvail, updatedAt: new Date() })
                .where(eq(batches.id, b.id));
              await tx.insert(stockAdjustments).values({
                batchId: b.id,
                productId: sc.productId,
                adjustmentType: sc.discrepancy > 0 ? 'INCREASE' : 'DECREASE',
                quantity: Math.abs(sc.discrepancy),
                reason: `Physical stock count reconciliation (${sc.notes || id})`,
                createdBy: req.authUser?.id,
              });
              await tx.insert(stockMovements).values({
                productId: sc.productId,
                batchId: b.id,
                movementType: 'STOCK_COUNT_RECONCILIATION',
                quantityChange: sc.discrepancy,
                balanceAfter: newAvail,
                referenceType: 'stock_count',
                referenceId: sc.id,
                notes: 'Approved physical stock count',
                createdBy: req.authUser?.id,
              });
            }
          }

          const [upd] = await tx
            .update(stockCountSessions)
            .set({ status: 'APPROVED', approvedBy: req.authUser?.id })
            .where(eq(stockCountSessions.id, id))
            .returning();
          return upd;
        });
        return { count: updated };
      } catch (err) {
        return reply.status(400).send({ error: (err as Error).message });
      }
    },
  );
}

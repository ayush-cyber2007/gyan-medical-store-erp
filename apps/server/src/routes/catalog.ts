import type { FastifyInstance } from 'fastify';
import { asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import {
  batches,
  categories,
  manufacturers,
  products,
  stockAdjustments,
  stockMovements,
  storeSettings,
  type AppDatabase,
} from '@gyan/database';
import { productSchema, stockAdjustmentSchema } from '@gyan/validation';
import { classifyExpiryStatus } from '@gyan/business-logic';
import { recordAuditLog, requireAuth, requirePermission } from '../lib/auth.js';
import type { RealtimeHub } from '../lib/realtime.js';

export async function registerCatalogRoutes(
  app: FastifyInstance,
  db: AppDatabase,
  hub: RealtimeHub,
): Promise<void> {
  app.get('/api/products', { preHandler: requireAuth(db) }, async (req) => {
    const q = ((req.query as { q?: string; barcode?: string; includeInactive?: string })?.q || '').trim();
    const barcode = ((req.query as { barcode?: string })?.barcode || '').trim();
    const includeInactive = (req.query as { includeInactive?: string })?.includeInactive === 'true';

    let rows;
    if (barcode) {
      rows = await db.select().from(products).where(eq(products.barcode, barcode));
    } else if (q) {
      const pattern = `%${q}%`;
      rows = await db
        .select()
        .from(products)
        .where(
          or(
            ilike(products.name, pattern),
            ilike(products.genericName, pattern),
            ilike(products.brand, pattern),
            ilike(products.saltComposition, pattern),
            ilike(products.barcode, pattern),
          ),
        )
        .orderBy(asc(products.name))
        .limit(100);
    } else {
      rows = await db.select().from(products).orderBy(asc(products.name)).limit(500);
    }

    const filtered = includeInactive ? rows : rows.filter((p) => p.isActive);

    const allBatches = await db
      .select()
      .from(batches)
      .where(eq(batches.isActive, true))
      .orderBy(asc(batches.expiryDate));

    const todayIso = new Date().toISOString().slice(0, 10);
    const batchMap = new Map<string, typeof allBatches>();
    for (const b of allBatches) {
      const list = batchMap.get(b.productId) ?? [];
      list.push(b);
      batchMap.set(b.productId, list);
    }

    const enriched = filtered.map((p) => {
      const pBatches = batchMap.get(p.id) ?? [];
      const availableStock = pBatches
        .filter((b) => b.expiryDate > todayIso)
        .reduce((sum, b) => sum + b.availableQuantity, 0);
      const expiredStock = pBatches
        .filter((b) => b.expiryDate <= todayIso)
        .reduce((sum, b) => sum + b.availableQuantity, 0);
      return {
        ...p,
        availableStock,
        expiredStock,
        batches: pBatches,
      };
    });

    return { products: enriched };
  });

  app.post(
    '/api/products',
    { preHandler: requirePermission(db, 'inventory:manage') },
    async (req, reply) => {
      const parsed = productSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const data = parsed.data;

      await db.insert(categories).values({ name: data.categoryName }).onConflictDoNothing();
      if (data.manufacturerName) {
        await db
          .insert(manufacturers)
          .values({ name: data.manufacturerName })
          .onConflictDoNothing();
      }

      const [created] = await db
        .insert(products)
        .values({
          ...data,
          gstRate: data.gstRate.toFixed(2),
          defaultDiscountPercent: data.defaultDiscountPercent.toFixed(2),
          mrp: data.mrp.toFixed(2),
        })
        .returning();

      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'PRODUCT_CREATED',
        entityType: 'product',
        entityId: created.id,
        details: { name: created.name },
        ipAddress: req.ip,
      });

      hub.broadcast({
        type: 'inventory:updated',
        actorId: req.authUser?.id,
        entityId: created.id,
        summary: `Added medicine ${created.name}`,
      });

      return reply.status(201).send({ product: created });
    },
  );

  app.post(
    '/api/products/bulk-import',
    { preHandler: requirePermission(db, 'inventory:manage') },
    async (req, reply) => {
      const body = req.body as { items?: Record<string, unknown>[] };
      if (!body?.items || !Array.isArray(body.items) || body.items.length === 0) {
        return reply.status(400).send({ error: 'items array is required' });
      }
      let imported = 0;
      let skipped = 0;
      for (const raw of body.items.slice(0, 500)) {
        const parsed = productSchema.safeParse(raw);
        if (!parsed.success) {
          skipped += 1;
          continue;
        }
        const data = parsed.data;
        await db.insert(categories).values({ name: data.categoryName }).onConflictDoNothing();
        await db.insert(products).values({
          ...data,
          gstRate: data.gstRate.toFixed(2),
          defaultDiscountPercent: data.defaultDiscountPercent.toFixed(2),
          mrp: data.mrp.toFixed(2),
        });
        imported += 1;
      }
      return reply.status(201).send({ imported, skipped });
    },
  );

  app.put(
    '/api/products/:id',
    { preHandler: requirePermission(db, 'inventory:manage') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = productSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const data = parsed.data;
      const updates: Record<string, unknown> = { ...data, updatedAt: new Date() };
      if (data.gstRate !== undefined) updates.gstRate = data.gstRate.toFixed(2);
      if (data.defaultDiscountPercent !== undefined) {
        updates.defaultDiscountPercent = data.defaultDiscountPercent.toFixed(2);
      }
      if (data.mrp !== undefined) updates.mrp = data.mrp.toFixed(2);

      const [updated] = await db
        .update(products)
        .set(updates)
        .where(eq(products.id, id))
        .returning();

      if (!updated) return reply.status(404).send({ error: 'Medicine not found' });

      hub.broadcast({
        type: 'inventory:updated',
        actorId: req.authUser?.id,
        entityId: updated.id,
        summary: `Updated medicine ${updated.name}`,
      });

      return { product: updated };
    },
  );

  app.get('/api/inventory/expiry', { preHandler: requireAuth(db) }, async () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const rows = await db
      .select({
        batchId: batches.id,
        batchNumber: batches.batchNumber,
        expiryDate: batches.expiryDate,
        availableQuantity: batches.availableQuantity,
        damagedQuantity: batches.damagedQuantity,
        quarantineQuantity: batches.quarantineQuantity,
        purchaseRate: batches.purchaseRate,
        mrp: batches.mrp,
        sellingPrice: batches.sellingPrice,
        productId: products.id,
        productName: products.name,
        genericName: products.genericName,
        rackLocation: products.rackLocation,
      })
      .from(batches)
      .innerJoin(products, eq(batches.productId, products.id))
      .where(sql`${batches.availableQuantity} > 0 OR ${batches.quarantineQuantity} > 0`)
      .orderBy(asc(batches.expiryDate));

    const items = rows.map((r) => ({
      ...r,
      bucket: classifyExpiryStatus(String(r.expiryDate), todayIso),
      stockValue: Number(r.purchaseRate) * r.availableQuantity,
    }));

    return { items };
  });

  app.get('/api/inventory/low-stock', { preHandler: requireAuth(db) }, async () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const allProducts = await db.select().from(products).where(eq(products.isActive, true));
    const allBatches = await db.select().from(batches).where(eq(batches.isActive, true));

    const stockByProduct = new Map<string, number>();
    for (const b of allBatches) {
      if (String(b.expiryDate) > todayIso) {
        stockByProduct.set(b.productId, (stockByProduct.get(b.productId) ?? 0) + b.availableQuantity);
      }
    }

    const alerts = allProducts
      .map((p) => {
        const available = stockByProduct.get(p.id) ?? 0;
        const suggestedOrder = Math.max(0, p.maxStock - available);
        return {
          productId: p.id,
          name: p.name,
          genericName: p.genericName,
          availableStock: available,
          minStock: p.minStock,
          reorderLevel: p.reorderLevel,
          maxStock: p.maxStock,
          suggestedOrderQty: suggestedOrder,
          status: available === 0 ? 'OUT_OF_STOCK' : available <= p.reorderLevel ? 'LOW_STOCK' : 'OK',
        };
      })
      .filter((i) => i.status !== 'OK');

    return { alerts };
  });

  app.post(
    '/api/inventory/adjustments',
    { preHandler: requirePermission(db, 'inventory:manage') },
    async (req, reply) => {
      const parsed = stockAdjustmentSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const { batchId, adjustmentType, quantity, reason } = parsed.data;

      try {
        const result = await db.transaction(async (tx) => {
          const batchRows = await tx
            .select()
            .from(batches)
            .where(eq(batches.id, batchId))
            .limit(1);
          const batch = batchRows[0];
          if (!batch) throw new Error('Batch not found');

          let newAvail = batch.availableQuantity;
          let newDamaged = batch.damagedQuantity;
          let newQuarantine = batch.quarantineQuantity;
          let qtyChange = 0;

          if (adjustmentType === 'INCREASE') {
            newAvail += quantity;
            qtyChange = quantity;
          } else {
            if (batch.availableQuantity < quantity) {
              throw new Error('Adjustment quantity exceeds available batch stock');
            }
            newAvail -= quantity;
            qtyChange = -quantity;
            if (adjustmentType === 'DAMAGED') newDamaged += quantity;
            if (adjustmentType === 'QUARANTINE' || adjustmentType === 'EXPIRED') {
              newQuarantine += quantity;
            }
          }

          await tx
            .update(batches)
            .set({
              availableQuantity: newAvail,
              damagedQuantity: newDamaged,
              quarantineQuantity: newQuarantine,
              updatedAt: new Date(),
            })
            .where(eq(batches.id, batchId));

          const [adj] = await tx
            .insert(stockAdjustments)
            .values({
              batchId,
              productId: batch.productId,
              adjustmentType,
              quantity,
              reason,
              createdBy: req.authUser?.id,
            })
            .returning();

          await tx.insert(stockMovements).values({
            productId: batch.productId,
            batchId,
            movementType: `ADJUSTMENT_${adjustmentType}`,
            quantityChange: qtyChange,
            balanceAfter: newAvail,
            referenceType: 'stock_adjustment',
            referenceId: adj.id,
            notes: reason,
            createdBy: req.authUser?.id,
          });

          return adj;
        });

        hub.broadcast({
          type: 'inventory:updated',
          actorId: req.authUser?.id,
          summary: `Stock adjustment (${adjustmentType}) recorded`,
        });

        return reply.status(201).send({ adjustment: result });
      } catch (err) {
        return reply.status(400).send({ error: (err as Error).message });
      }
    },
  );

  app.get('/api/inventory/movements', { preHandler: requireAuth(db) }, async () => {
    const rows = await db
      .select({
        id: stockMovements.id,
        productName: products.name,
        batchNumber: batches.batchNumber,
        movementType: stockMovements.movementType,
        quantityChange: stockMovements.quantityChange,
        balanceAfter: stockMovements.balanceAfter,
        notes: stockMovements.notes,
        createdAt: stockMovements.createdAt,
      })
      .from(stockMovements)
      .innerJoin(products, eq(stockMovements.productId, products.id))
      .innerJoin(batches, eq(stockMovements.batchId, batches.id))
      .orderBy(desc(stockMovements.createdAt))
      .limit(200);
    return { movements: rows };
  });

  app.get('/api/settings/summary', { preHandler: requireAuth(db) }, async () => {
    const rows = await db.select().from(storeSettings).limit(1);
    return { settings: rows[0] ?? null };
  });
}

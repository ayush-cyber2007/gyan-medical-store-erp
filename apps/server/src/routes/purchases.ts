import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import {
  batches,
  financialTransactions,
  invoiceSequences,
  products,
  purchaseItems,
  purchasePayments,
  purchaseReturnItems,
  purchaseReturns,
  purchases,
  stockMovements,
  supplierLedger,
  suppliers,
  type AppDatabase,
} from '@gyan/database';
import {
  createPurchaseSchema,
  ledgerPaymentSchema,
  purchaseReturnSchema,
  supplierSchema,
} from '@gyan/validation';
import { calculateLandedCost, round2 } from '@gyan/business-logic';
import { recordAuditLog, requireAuth, requirePermission } from '../lib/auth.js';
import type { RealtimeHub } from '../lib/realtime.js';

export async function registerPurchaseRoutes(
  app: FastifyInstance,
  db: AppDatabase,
  hub: RealtimeHub,
): Promise<void> {
  app.get('/api/suppliers', { preHandler: requireAuth(db) }, async (req) => {
    const q = ((req.query as { q?: string })?.q || '').trim();
    const list = q
      ? await db
          .select()
          .from(suppliers)
          .where(
            or(
              ilike(suppliers.companyName, `%${q}%`),
              ilike(suppliers.supplierName, `%${q}%`),
              ilike(suppliers.phone, `%${q}%`),
            ),
          )
          .orderBy(asc(suppliers.companyName))
      : await db.select().from(suppliers).orderBy(asc(suppliers.companyName));
    return { suppliers: list };
  });

  app.post(
    '/api/suppliers',
    { preHandler: requirePermission(db, 'suppliers:manage') },
    async (req, reply) => {
      const parsed = supplierSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const data = parsed.data;
      const [created] = await db
        .insert(suppliers)
        .values({
          ...data,
          openingBalance: data.openingBalance.toFixed(2),
          creditLimit: data.creditLimit.toFixed(2),
          outstandingBalance: data.openingBalance.toFixed(2),
        })
        .returning();

      if (data.openingBalance !== 0) {
        await db.insert(supplierLedger).values({
          supplierId: created.id,
          entryType: 'OPENING_BALANCE',
          description: 'Opening balance',
          creditAmount: data.openingBalance > 0 ? data.openingBalance.toFixed(2) : '0.00',
          debitAmount: data.openingBalance < 0 ? Math.abs(data.openingBalance).toFixed(2) : '0.00',
          balanceAfter: data.openingBalance.toFixed(2),
          createdBy: req.authUser?.id,
        });
      }

      hub.broadcast({
        type: 'supplier:updated',
        actorId: req.authUser?.id,
        entityId: created.id,
        summary: `Added supplier ${created.companyName}`,
      });

      return reply.status(201).send({ supplier: created });
    },
  );

  app.get('/api/suppliers/:id/ledger', { preHandler: requireAuth(db) }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const rows = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    if (!rows[0]) return reply.status(404).send({ error: 'Supplier not found' });

    const entries = await db
      .select()
      .from(supplierLedger)
      .where(eq(supplierLedger.supplierId, id))
      .orderBy(desc(supplierLedger.createdAt));

    return { supplier: rows[0], entries };
  });

  app.post(
    '/api/suppliers/:id/payments',
    { preHandler: requirePermission(db, 'suppliers:manage') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = ledgerPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const { amount, paymentMode, reference, notes } = parsed.data;

      try {
        const result = await db.transaction(async (tx) => {
          const rows = await tx.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
          const supplier = rows[0];
          if (!supplier) throw new Error('Supplier not found');

          const newBalance = round2(Number(supplier.outstandingBalance) - amount);
          await tx
            .update(suppliers)
            .set({ outstandingBalance: newBalance.toFixed(2), updatedAt: new Date() })
            .where(eq(suppliers.id, id));

          const [payment] = await tx
            .insert(purchasePayments)
            .values({
              supplierId: id,
              amount: amount.toFixed(2),
              paymentMode,
              reference,
              notes,
              createdBy: req.authUser?.id,
            })
            .returning();

          await tx.insert(supplierLedger).values({
            supplierId: id,
            entryType: 'PAYMENT_MADE',
            referenceId: payment.id,
            description: notes || `Paid via ${paymentMode}`,
            debitAmount: amount.toFixed(2),
            creditAmount: '0.00',
            balanceAfter: newBalance.toFixed(2),
            createdBy: req.authUser?.id,
          });

          await tx.insert(financialTransactions).values({
            txnType: 'SUPPLIER_PAYMENT',
            direction: 'OUTFLOW',
            paymentMode,
            amount: amount.toFixed(2),
            referenceType: 'purchase_payment',
            referenceId: payment.id,
            description: `Payment to ${supplier.companyName}`,
            createdBy: req.authUser?.id,
          });

          return { payment, newBalance };
        });

        hub.broadcast({
          type: 'supplier:updated',
          actorId: req.authUser?.id,
          entityId: id,
          summary: `Supplier payment ₹${amount} recorded`,
        });

        return reply.status(201).send(result);
      } catch (err) {
        return reply.status(400).send({ error: (err as Error).message });
      }
    },
  );

  app.get('/api/purchases', { preHandler: requireAuth(db) }, async () => {
    const list = await db
      .select({
        id: purchases.id,
        purchaseNumber: purchases.purchaseNumber,
        supplierId: purchases.supplierId,
        supplierName: suppliers.companyName,
        supplierInvoiceNumber: purchases.supplierInvoiceNumber,
        purchaseDate: purchases.purchaseDate,
        totalAmount: purchases.totalAmount,
        paidAmount: purchases.paidAmount,
        balanceAmount: purchases.balanceAmount,
        paymentStatus: purchases.paymentStatus,
        createdAt: purchases.createdAt,
      })
      .from(purchases)
      .innerJoin(suppliers, eq(purchases.supplierId, suppliers.id))
      .orderBy(desc(purchases.createdAt))
      .limit(200);
    return { purchases: list };
  });

  app.get('/api/purchases/:id', { preHandler: requireAuth(db) }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const rows = await db.select().from(purchases).where(eq(purchases.id, id)).limit(1);
    if (!rows[0]) return reply.status(404).send({ error: 'Purchase not found' });

    const items = await db
      .select({
        id: purchaseItems.id,
        productId: purchaseItems.productId,
        productName: products.name,
        batchId: purchaseItems.batchId,
        batchNumber: purchaseItems.batchNumber,
        expiryDate: purchaseItems.expiryDate,
        quantity: purchaseItems.quantity,
        freeQuantity: purchaseItems.freeQuantity,
        returnedQuantity: purchaseItems.returnedQuantity,
        purchaseRate: purchaseItems.purchaseRate,
        totalAmount: purchaseItems.totalAmount,
      })
      .from(purchaseItems)
      .innerJoin(products, eq(purchaseItems.productId, products.id))
      .where(eq(purchaseItems.purchaseId, id));

    return { purchase: rows[0], items };
  });

  app.post(
    '/api/purchases',
    { preHandler: requirePermission(db, 'purchase:create') },
    async (req, reply) => {
      const parsed = createPurchaseSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const data = parsed.data;

      try {
        const createdPurchase = await db.transaction(async (tx) => {
          const dupCheck = await tx
            .select({ id: purchases.id })
            .from(purchases)
            .where(
              and(
                eq(purchases.supplierId, data.supplierId),
                eq(purchases.supplierInvoiceNumber, data.supplierInvoiceNumber),
              ),
            )
            .limit(1);
          if (dupCheck[0]) {
            throw new Error(
              `Duplicate supplier invoice number: ${data.supplierInvoiceNumber}`,
            );
          }

          const supRows = await tx
            .select()
            .from(suppliers)
            .where(eq(suppliers.id, data.supplierId))
            .limit(1);
          const supplier = supRows[0];
          if (!supplier) throw new Error('Supplier not found');

          const seqRows = await tx
            .update(invoiceSequences)
            .set({ lastNumber: sql`${invoiceSequences.lastNumber} + 1` })
            .where(eq(invoiceSequences.code, 'PURCHASE'))
            .returning();
          const seq = seqRows[0];
          const purchaseNumber = `${seq?.prefix ?? 'PUR-'}${String(
            seq?.lastNumber ?? Date.now(),
          ).padStart(5, '0')}`;

          let subtotalAmount = 0;
          let discountAmount = 0;
          let taxAmount = 0;

          const computedItems = data.items.map((item) => {
            const gross = round2(item.purchaseRate * item.quantity);
            const disc = round2(gross * (item.discountPercent / 100));
            const lc = calculateLandedCost({
              purchaseRate: item.purchaseRate,
              discountPercent: item.discountPercent,
              gstRate: item.gstRate,
              quantity: item.quantity,
              freeQuantity: item.freeQuantity,
            });
            subtotalAmount = round2(subtotalAmount + gross);
            discountAmount = round2(discountAmount + disc);
            taxAmount = round2(taxAmount + lc.taxAmount);
            return { item, lc };
          });

          const totalAmount = round2(
            subtotalAmount - discountAmount + taxAmount + data.additionalCharges,
          );
          const paidAmount = Math.min(data.paidAmount, totalAmount);
          const balanceAmount = round2(totalAmount - paidAmount);
          const paymentStatus =
            balanceAmount === 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'UNPAID';

          const [purchase] = await tx
            .insert(purchases)
            .values({
              purchaseNumber,
              supplierId: data.supplierId,
              supplierInvoiceNumber: data.supplierInvoiceNumber,
              purchaseDate: data.purchaseDate,
              subtotalAmount: subtotalAmount.toFixed(2),
              discountAmount: discountAmount.toFixed(2),
              taxAmount: taxAmount.toFixed(2),
              additionalCharges: data.additionalCharges.toFixed(2),
              totalAmount: totalAmount.toFixed(2),
              paidAmount: paidAmount.toFixed(2),
              balanceAmount: balanceAmount.toFixed(2),
              paymentStatus,
              notes: data.notes,
              createdBy: req.authUser?.id,
            })
            .returning();

          for (const { item, lc } of computedItems) {
            const totalQty = item.quantity + item.freeQuantity;
            const [batch] = await tx
              .insert(batches)
              .values({
                productId: item.productId,
                supplierId: data.supplierId,
                purchaseId: purchase.id,
                batchNumber: item.batchNumber,
                mfgDate: item.mfgDate,
                expiryDate: item.expiryDate,
                receivedQuantity: item.quantity,
                freeQuantity: item.freeQuantity,
                availableQuantity: totalQty,
                purchaseRate: item.purchaseRate.toFixed(2),
                discountPercent: item.discountPercent.toFixed(2),
                gstRate: item.gstRate.toFixed(2),
                landedCost: lc.unitLandedCost.toFixed(2),
                mrp: item.mrp.toFixed(2),
                sellingPrice: item.sellingPrice.toFixed(2),
              })
              .returning();

            await tx.insert(purchaseItems).values({
              purchaseId: purchase.id,
              productId: item.productId,
              batchId: batch.id,
              batchNumber: item.batchNumber,
              expiryDate: item.expiryDate,
              quantity: item.quantity,
              freeQuantity: item.freeQuantity,
              purchaseRate: item.purchaseRate.toFixed(2),
              discountPercent: item.discountPercent.toFixed(2),
              gstRate: item.gstRate.toFixed(2),
              taxAmount: lc.taxAmount.toFixed(2),
              totalAmount: lc.totalAmount.toFixed(2),
              mrp: item.mrp.toFixed(2),
              sellingPrice: item.sellingPrice.toFixed(2),
            });

            await tx.insert(stockMovements).values({
              productId: item.productId,
              batchId: batch.id,
              movementType: 'PURCHASE_INWARD',
              quantityChange: totalQty,
              balanceAfter: totalQty,
              referenceType: 'purchase',
              referenceId: purchase.id,
              notes: `Purchase ${purchaseNumber} (${data.supplierInvoiceNumber})`,
              createdBy: req.authUser?.id,
            });
          }

          const newSupplierBalance = round2(Number(supplier.outstandingBalance) + balanceAmount);
          await tx
            .update(suppliers)
            .set({ outstandingBalance: newSupplierBalance.toFixed(2), updatedAt: new Date() })
            .where(eq(suppliers.id, data.supplierId));

          await tx.insert(supplierLedger).values({
            supplierId: data.supplierId,
            entryType: 'PURCHASE',
            referenceId: purchase.id,
            description: `Purchase ${purchaseNumber} (Inv: ${data.supplierInvoiceNumber})`,
            creditAmount: totalAmount.toFixed(2),
            debitAmount: paidAmount.toFixed(2),
            balanceAfter: newSupplierBalance.toFixed(2),
            createdBy: req.authUser?.id,
          });

          if (paidAmount > 0 && data.paymentMode !== 'CREDIT') {
            await tx.insert(purchasePayments).values({
              supplierId: data.supplierId,
              purchaseId: purchase.id,
              amount: paidAmount.toFixed(2),
              paymentMode: data.paymentMode,
              notes: `Initial payment for ${purchaseNumber}`,
              createdBy: req.authUser?.id,
            });

            await tx.insert(financialTransactions).values({
              txnType: 'PURCHASE_PAYMENT',
              direction: 'OUTFLOW',
              paymentMode: data.paymentMode,
              amount: paidAmount.toFixed(2),
              referenceType: 'purchase',
              referenceId: purchase.id,
              description: `Purchase payment to ${supplier.companyName} (${purchaseNumber})`,
              createdBy: req.authUser?.id,
            });
          }

          return purchase;
        });

        await recordAuditLog(db, {
          userId: req.authUser?.id,
          username: req.authUser?.username,
          action: 'PURCHASE_CREATED',
          entityType: 'purchase',
          entityId: createdPurchase.id,
          details: { purchaseNumber: createdPurchase.purchaseNumber, total: createdPurchase.totalAmount },
          ipAddress: req.ip,
        });

        hub.broadcast({
          type: 'purchase:created',
          actorId: req.authUser?.id,
          entityId: createdPurchase.id,
          summary: `Purchase ${createdPurchase.purchaseNumber} saved`,
        });

        return reply.status(201).send({ purchase: createdPurchase });
      } catch (err) {
        const msg = (err as Error).message;
        const status = msg.includes('Duplicate') ? 409 : 400;
        return reply.status(status).send({ error: msg });
      }
    },
  );

  app.post(
    '/api/purchase-returns',
    { preHandler: requirePermission(db, 'purchase:return') },
    async (req, reply) => {
      const parsed = purchaseReturnSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const { purchaseId, reason, items } = parsed.data;

      try {
        const result = await db.transaction(async (tx) => {
          const pRows = await tx
            .select()
            .from(purchases)
            .where(eq(purchases.id, purchaseId))
            .limit(1);
          const purchase = pRows[0];
          if (!purchase) throw new Error('Purchase not found');

          const seqRows = await tx
            .update(invoiceSequences)
            .set({ lastNumber: sql`${invoiceSequences.lastNumber} + 1` })
            .where(eq(invoiceSequences.code, 'PURCHASE_RETURN'))
            .returning();
          const returnNumber = `${seqRows[0]?.prefix ?? 'PR-'}${String(
            seqRows[0]?.lastNumber ?? Date.now(),
          ).padStart(5, '0')}`;

          let totalReturnAmount = 0;
          const returnLines: {
            purchaseItemId: string;
            batchId: string;
            productId: string;
            quantity: number;
            amount: number;
            newBatchAvail: number;
          }[] = [];

          for (const line of items) {
            const piRows = await tx
              .select()
              .from(purchaseItems)
              .where(
                and(eq(purchaseItems.id, line.purchaseItemId), eq(purchaseItems.purchaseId, purchaseId)),
              )
              .limit(1);
            const pi = piRows[0];
            if (!pi) throw new Error('Purchase item not found');

            const eligibleQty = pi.quantity + pi.freeQuantity - pi.returnedQuantity;
            if (line.quantity > eligibleQty) {
              throw new Error(`Return qty ${line.quantity} exceeds eligible qty ${eligibleQty}`);
            }

            const bRows = await tx.select().from(batches).where(eq(batches.id, pi.batchId)).limit(1);
            const batch = bRows[0];
            if (!batch || batch.availableQuantity < line.quantity) {
              throw new Error('Insufficient batch stock to process purchase return');
            }

            const unitCost = Number(batch.landedCost);
            const lineAmount = round2(unitCost * line.quantity);
            totalReturnAmount = round2(totalReturnAmount + lineAmount);

            const newBatchAvail = batch.availableQuantity - line.quantity;
            await tx
              .update(batches)
              .set({ availableQuantity: newBatchAvail, updatedAt: new Date() })
              .where(eq(batches.id, batch.id));

            await tx
              .update(purchaseItems)
              .set({ returnedQuantity: pi.returnedQuantity + line.quantity })
              .where(eq(purchaseItems.id, pi.id));

            returnLines.push({
              purchaseItemId: pi.id,
              batchId: batch.id,
              productId: pi.productId,
              quantity: line.quantity,
              amount: lineAmount,
              newBatchAvail,
            });
          }

          const [pr] = await tx
            .insert(purchaseReturns)
            .values({
              returnNumber,
              purchaseId,
              supplierId: purchase.supplierId,
              reason,
              totalAmount: totalReturnAmount.toFixed(2),
              createdBy: req.authUser?.id,
            })
            .returning();

          for (const rl of returnLines) {
            await tx.insert(purchaseReturnItems).values({
              purchaseReturnId: pr.id,
              purchaseItemId: rl.purchaseItemId,
              batchId: rl.batchId,
              quantity: rl.quantity,
              amount: rl.amount.toFixed(2),
            });
            await tx.insert(stockMovements).values({
              productId: rl.productId,
              batchId: rl.batchId,
              movementType: 'PURCHASE_RETURN',
              quantityChange: -rl.quantity,
              balanceAfter: rl.newBatchAvail,
              referenceType: 'purchase_return',
              referenceId: pr.id,
              notes: `Purchase return ${returnNumber}: ${reason}`,
              createdBy: req.authUser?.id,
            });
          }

          const supRows = await tx
            .select()
            .from(suppliers)
            .where(eq(suppliers.id, purchase.supplierId))
            .limit(1);
          const supplier = supRows[0];
          if (supplier) {
            const newBalance = round2(Number(supplier.outstandingBalance) - totalReturnAmount);
            await tx
              .update(suppliers)
              .set({ outstandingBalance: newBalance.toFixed(2), updatedAt: new Date() })
              .where(eq(suppliers.id, supplier.id));

            await tx.insert(supplierLedger).values({
              supplierId: supplier.id,
              entryType: 'PURCHASE_RETURN',
              referenceId: pr.id,
              description: `Purchase return ${returnNumber}: ${reason}`,
              debitAmount: totalReturnAmount.toFixed(2),
              creditAmount: '0.00',
              balanceAfter: newBalance.toFixed(2),
              createdBy: req.authUser?.id,
            });
          }

          return pr;
        });

        hub.broadcast({
          type: 'purchase:returned',
          actorId: req.authUser?.id,
          entityId: result.id,
          summary: `Purchase return ${result.returnNumber} processed`,
        });

        return reply.status(201).send({ purchaseReturn: result });
      } catch (err) {
        return reply.status(400).send({ error: (err as Error).message });
      }
    },
  );
}

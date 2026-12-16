import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import {
  batches,
  customerLedger,
  customers,
  financialTransactions,
  invoiceSequences,
  products,
  saleItems,
  salePayments,
  sales,
  salesReturnItems,
  salesReturns,
  stockMovements,
  storeSettings,
  type AppDatabase,
} from '@gyan/database';
import { createSaleSchema, salesReturnSchema } from '@gyan/validation';
import { allocateBatchesFEFO, calculateSaleLine, round2 } from '@gyan/business-logic';
import { recordAuditLog, requireAuth, requirePermission } from '../lib/auth.js';
import type { RealtimeHub } from '../lib/realtime.js';

export async function registerSalesRoutes(
  app: FastifyInstance,
  db: AppDatabase,
  hub: RealtimeHub,
): Promise<void> {
  app.get('/api/sales', { preHandler: requireAuth(db) }, async () => {
    const list = await db
      .select()
      .from(sales)
      .orderBy(desc(sales.createdAt))
      .limit(200);
    return { sales: list };
  });

  app.get('/api/sales/:id', { preHandler: requireAuth(db) }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const rows = await db.select().from(sales).where(eq(sales.id, id)).limit(1);
    if (!rows[0]) return reply.status(404).send({ error: 'Invoice not found' });

    const items = await db.select().from(saleItems).where(eq(saleItems.saleId, id));
    const payments = await db.select().from(salePayments).where(eq(salePayments.saleId, id));
    return { sale: rows[0], items, payments };
  });

  app.post(
    '/api/sales',
    { preHandler: requirePermission(db, 'billing:create') },
    async (req, reply) => {
      const parsed = createSaleSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const data = parsed.data;

      if (
        data.billingMode === 'NON_GST' &&
        req.authUser?.role !== 'ADMIN' &&
        !req.authUser?.permissions.includes('billing:non_gst')
      ) {
        return reply
          .status(403)
          .send({ error: 'Permission denied: billing:non_gst is required for Non-GST billing' });
      }

      // Idempotency check before entering transaction
      const existingDup = await db
        .select()
        .from(sales)
        .where(eq(sales.idempotencyKey, data.idempotencyKey))
        .limit(1);
      if (existingDup[0]) {
        const items = await db
          .select()
          .from(saleItems)
          .where(eq(saleItems.saleId, existingDup[0].id));
        const payments = await db
          .select()
          .from(salePayments)
          .where(eq(salePayments.saleId, existingDup[0].id));
        return reply.status(200).send({ sale: existingDup[0], items, payments, deduplicated: true });
      }

      const todayIso = new Date().toISOString().slice(0, 10);

      try {
        const created = await db.transaction(async (tx) => {
          // Double-check idempotency inside transaction
          const txDup = await tx
            .select()
            .from(sales)
            .where(eq(sales.idempotencyKey, data.idempotencyKey))
            .limit(1);
          if (txDup[0]) {
            return { sale: txDup[0], items: [], payments: [], deduplicated: true };
          }

          const storeRows = await tx.select().from(storeSettings).limit(1);
          const store = storeRows[0];
          const seqCode = data.billingMode === 'GST' ? 'GST' : 'NON_GST';
          const fallbackPrefix =
            data.billingMode === 'GST'
              ? store?.gstInvoicePrefix ?? 'GMS-GST-'
              : store?.nonGstInvoicePrefix ?? 'GMS-';

          const seqRows = await tx
            .update(invoiceSequences)
            .set({ lastNumber: sql`${invoiceSequences.lastNumber} + 1` })
            .where(eq(invoiceSequences.code, seqCode))
            .returning();
          const nextNum = seqRows[0]?.lastNumber ?? 1;
          const prefix = seqRows[0]?.prefix ?? fallbackPrefix;
          const invoiceNumber = `${prefix}${String(nextNum).padStart(5, '0')}`;

          let customerName = data.walkInName || 'Walk-in Customer';
          let customerPhone = data.walkInPhone || '';
          let customerRecord = null;
          if (data.customerId) {
            const cRows = await tx
              .select()
              .from(customers)
              .where(eq(customers.id, data.customerId))
              .limit(1);
            if (!cRows[0]) throw new Error('Selected customer not found');
            customerRecord = cRows[0];
            customerName = customerRecord.name;
            customerPhone = customerRecord.mobile || customerPhone;
          }

          let subtotalAmount = 0;
          let discountAmount = 0;
          let taxableAmount = 0;
          let cgstAmount = 0;
          let sgstAmount = 0;
          let igstAmount = 0;
          let totalAmount = 0;
          let totalCogs = 0;

          const preparedSaleItems: (typeof saleItems.$inferInsert)[] = [];
          const stockMovementsToInsert: (typeof stockMovements.$inferInsert)[] = [];

          const canOverrideDiscount =
            req.authUser?.role === 'ADMIN' ||
            req.authUser?.permissions.includes('billing:discount_override');

          if (data.overallDiscountPercent > 0 && !canOverrideDiscount) {
            throw new Error(
              'Permission denied: billing:discount_override is required for overall bill discount',
            );
          }

          for (const itemInput of data.items) {
            const prodRows = await tx
              .select()
              .from(products)
              .where(eq(products.id, itemInput.productId))
              .limit(1);
            const product = prodRows[0];
            if (!product || !product.isActive) {
              throw new Error('Medicine not found or inactive');
            }

            if (
              !canOverrideDiscount &&
              (itemInput.sellingPriceOverride !== undefined ||
                itemInput.discountPercent > Number(product.defaultDiscountPercent || 0))
            ) {
              throw new Error(
                `Permission denied: billing:discount_override is required to override price or discount on ${product.name}`,
              );
            }

            if (
              (product.prescriptionRequired || product.scheduleType !== 'NONE') &&
              req.authUser?.role !== 'ADMIN' &&
              !req.authUser?.permissions.includes('schedule_drugs:dispense')
            ) {
              throw new Error(
                `Permission denied: ${product.name} requires schedule_drugs:dispense permission`,
              );
            }

            // Row-level lock on candidate batches for this product
            const lockedBatchResult = await tx.execute(
              sql`SELECT * FROM batches WHERE product_id = ${itemInput.productId} AND is_active = true ORDER BY expiry_date ASC FOR UPDATE`,
            );
            const lockedRows = (lockedBatchResult.rows ?? []) as Record<string, unknown>[];

            const candidates = lockedRows.map((r) => ({
              id: String(r.id),
              batchNumber: String(r.batch_number),
              expiryDate: String(r.expiry_date).slice(0, 10),
              availableQuantity: Number(r.available_quantity),
              sellingPrice: Number(r.selling_price),
              mrp: Number(r.mrp),
              landedCost: Number(r.landed_cost),
              isActive: Boolean(r.is_active),
            }));

            const allocations = allocateBatchesFEFO(
              candidates,
              itemInput.quantity,
              todayIso,
              itemInput.batchId,
            );

            for (const alloc of allocations) {
              const unitPrice = itemInput.sellingPriceOverride ?? alloc.batch.sellingPrice;
              const calc = calculateSaleLine({
                quantity: alloc.quantity,
                sellingPrice: unitPrice,
                landedCost: alloc.batch.landedCost,
                itemDiscountPercent: itemInput.discountPercent,
                overallDiscountPercent: data.overallDiscountPercent,
                gstRate: Number(product.gstRate),
                billingMode: data.billingMode,
                isInterstate: data.isInterstate,
              });

              const newBatchQty = alloc.batch.availableQuantity - alloc.quantity;
              await tx
                .update(batches)
                .set({ availableQuantity: newBatchQty, updatedAt: new Date() })
                .where(eq(batches.id, alloc.batch.id));

              subtotalAmount = round2(subtotalAmount + calc.grossAmount);
              discountAmount = round2(discountAmount + calc.discountAmount);
              taxableAmount = round2(taxableAmount + calc.taxableAmount);
              cgstAmount = round2(cgstAmount + calc.cgstAmount);
              sgstAmount = round2(sgstAmount + calc.sgstAmount);
              igstAmount = round2(igstAmount + calc.igstAmount);
              totalAmount = round2(totalAmount + calc.totalAmount);
              totalCogs = round2(totalCogs + calc.cogs);

              preparedSaleItems.push({
                saleId: '',
                productId: product.id,
                batchId: alloc.batch.id,
                productName: product.name,
                batchNumber: alloc.batch.batchNumber,
                expiryDate: alloc.batch.expiryDate,
                hsnCode: product.hsnCode,
                quantity: alloc.quantity,
                mrp: alloc.batch.mrp.toFixed(2),
                sellingPrice: unitPrice.toFixed(2),
                landedCost: alloc.batch.landedCost.toFixed(2),
                discountPercent: itemInput.discountPercent.toFixed(2),
                discountAmount: calc.discountAmount.toFixed(2),
                gstRate: data.billingMode === 'GST' ? Number(product.gstRate).toFixed(2) : '0.00',
                taxableAmount: calc.taxableAmount.toFixed(2),
                cgstAmount: calc.cgstAmount.toFixed(2),
                sgstAmount: calc.sgstAmount.toFixed(2),
                igstAmount: calc.igstAmount.toFixed(2),
                totalAmount: calc.totalAmount.toFixed(2),
              });

              stockMovementsToInsert.push({
                productId: product.id,
                batchId: alloc.batch.id,
                movementType: 'SALE_OUTWARD',
                quantityChange: -alloc.quantity,
                balanceAfter: newBatchQty,
                referenceType: 'sale',
                notes: `Invoice ${invoiceNumber}`,
                createdBy: req.authUser?.id,
              });
            }
          }

          const paymentSum = round2(data.payments.reduce((s, p) => s + p.amount, 0));
          if (Math.abs(paymentSum - totalAmount) > 1.0) {
            throw new Error(
              `Payment total (₹${paymentSum.toFixed(2)}) does not match invoice total (₹${totalAmount.toFixed(2)})`,
            );
          }

          const creditAmount = round2(
            data.payments
              .filter((p) => p.mode === 'CREDIT')
              .reduce((s, p) => s + p.amount, 0),
          );
          const paidAmount = round2(totalAmount - creditAmount);

          if (creditAmount > 0 && !customerRecord) {
            throw new Error('Customer selection is required for Credit (Udhar) sales');
          }

          const [sale] = await tx
            .insert(sales)
            .values({
              idempotencyKey: data.idempotencyKey,
              invoiceNumber,
              billingMode: data.billingMode,
              isInterstate: data.isInterstate,
              customerId: customerRecord?.id ?? null,
              customerName,
              customerPhone,
              doctorName: data.doctorName,
              prescriptionNumber: data.prescriptionNumber,
              subtotalAmount: subtotalAmount.toFixed(2),
              discountAmount: discountAmount.toFixed(2),
              taxableAmount: taxableAmount.toFixed(2),
              cgstAmount: cgstAmount.toFixed(2),
              sgstAmount: sgstAmount.toFixed(2),
              igstAmount: igstAmount.toFixed(2),
              totalAmount: totalAmount.toFixed(2),
              paidAmount: paidAmount.toFixed(2),
              creditAmount: creditAmount.toFixed(2),
              costOfGoodsSold: totalCogs.toFixed(2),
              status: 'COMPLETED',
              notes: data.notes,
              storeSnapshot: store ?? {},
              createdBy: req.authUser?.id,
            })
            .returning();

          const insertedItems = await tx
            .insert(saleItems)
            .values(preparedSaleItems.map((si) => ({ ...si, saleId: sale.id })))
            .returning();

          await tx
            .insert(stockMovements)
            .values(stockMovementsToInsert.map((sm) => ({ ...sm, referenceId: sale.id })));

          const insertedPayments = await tx
            .insert(salePayments)
            .values(
              data.payments.map((p) => ({
                saleId: sale.id,
                customerId: customerRecord?.id ?? null,
                paymentMode: p.mode,
                amount: p.amount.toFixed(2),
                reference: p.reference ?? '',
                createdBy: req.authUser?.id,
              })),
            )
            .returning();

          for (const p of data.payments) {
            if (p.mode !== 'CREDIT') {
              await tx.insert(financialTransactions).values({
                txnType: 'SALE_COLLECTION',
                direction: 'INFLOW',
                paymentMode: p.mode,
                amount: p.amount.toFixed(2),
                referenceType: 'sale',
                referenceId: sale.id,
                description: `Sale ${invoiceNumber} (${customerName})`,
                createdBy: req.authUser?.id,
              });
            }
          }

          if (customerRecord && creditAmount > 0) {
            const newBalance = round2(Number(customerRecord.outstandingBalance) + creditAmount);
            await tx
              .update(customers)
              .set({ outstandingBalance: newBalance.toFixed(2), updatedAt: new Date() })
              .where(eq(customers.id, customerRecord.id));

            await tx.insert(customerLedger).values({
              customerId: customerRecord.id,
              entryType: 'CREDIT_SALE',
              referenceId: sale.id,
              description: `Credit sale ${invoiceNumber}`,
              debitAmount: creditAmount.toFixed(2),
              creditAmount: '0.00',
              balanceAfter: newBalance.toFixed(2),
              createdBy: req.authUser?.id,
            });
          }

          return { sale, items: insertedItems, payments: insertedPayments, deduplicated: false };
        });

        if (!created.deduplicated) {
          await recordAuditLog(db, {
            userId: req.authUser?.id,
            username: req.authUser?.username,
            action: 'SALE_CREATED',
            entityType: 'sale',
            entityId: created.sale.id,
            details: {
              invoiceNumber: created.sale.invoiceNumber,
              totalAmount: created.sale.totalAmount,
              billingMode: created.sale.billingMode,
            },
            ipAddress: req.ip,
          });

          hub.broadcast({
            type: 'sale:created',
            actorId: req.authUser?.id,
            entityId: created.sale.id,
            summary: `Invoice ${created.sale.invoiceNumber} (₹${created.sale.totalAmount})`,
          });
        }

        return reply.status(created.deduplicated ? 200 : 201).send(created);
      } catch (err) {
        return reply.status(400).send({ error: (err as Error).message });
      }
    },
  );

  app.post(
    '/api/sales/:id/cancel',
    { preHandler: requirePermission(db, 'billing:cancel') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const reason = ((req.body as { reason?: string })?.reason || 'Cancelled by user').trim();

      try {
        const updatedSale = await db.transaction(async (tx) => {
          const rows = await tx.select().from(sales).where(eq(sales.id, id)).limit(1);
          const sale = rows[0];
          if (!sale) throw new Error('Invoice not found');
          if (sale.status === 'CANCELLED') throw new Error('Invoice is already cancelled');

          const items = await tx.select().from(saleItems).where(eq(saleItems.saleId, id));
          for (const item of items) {
            const bRows = await tx
              .select()
              .from(batches)
              .where(eq(batches.id, item.batchId))
              .limit(1);
            const batch = bRows[0];
            if (batch) {
              const restoredQty = item.quantity - item.returnedQuantity;
              const newAvail = batch.availableQuantity + restoredQty;
              await tx
                .update(batches)
                .set({ availableQuantity: newAvail, updatedAt: new Date() })
                .where(eq(batches.id, batch.id));

              await tx.insert(stockMovements).values({
                productId: item.productId,
                batchId: item.batchId,
                movementType: 'SALE_CANCEL_REVERSAL',
                quantityChange: restoredQty,
                balanceAfter: newAvail,
                referenceType: 'sale',
                referenceId: sale.id,
                notes: `Cancelled ${sale.invoiceNumber}: ${reason}`,
                createdBy: req.authUser?.id,
              });
            }
          }

          if (sale.customerId && Number(sale.creditAmount) > 0) {
            const cRows = await tx
              .select()
              .from(customers)
              .where(eq(customers.id, sale.customerId))
              .limit(1);
            if (cRows[0]) {
              const newBal = round2(
                Number(cRows[0].outstandingBalance) - Number(sale.creditAmount),
              );
              await tx
                .update(customers)
                .set({ outstandingBalance: newBal.toFixed(2), updatedAt: new Date() })
                .where(eq(customers.id, cRows[0].id));

              await tx.insert(customerLedger).values({
                customerId: cRows[0].id,
                entryType: 'SALE_CANCELLED',
                referenceId: sale.id,
                description: `Cancelled ${sale.invoiceNumber}: ${reason}`,
                debitAmount: '0.00',
                creditAmount: Number(sale.creditAmount).toFixed(2),
                balanceAfter: newBal.toFixed(2),
                createdBy: req.authUser?.id,
              });
            }
          }

          const [upd] = await tx
            .update(sales)
            .set({ status: 'CANCELLED', cancelReason: reason })
            .where(eq(sales.id, id))
            .returning();

          return upd;
        });

        await recordAuditLog(db, {
          userId: req.authUser?.id,
          username: req.authUser?.username,
          action: 'SALE_CANCELLED',
          entityType: 'sale',
          entityId: id,
          details: { reason },
          ipAddress: req.ip,
        });

        hub.broadcast({
          type: 'sale:cancelled',
          actorId: req.authUser?.id,
          entityId: id,
          summary: `Invoice ${updatedSale.invoiceNumber} cancelled`,
        });

        return { sale: updatedSale };
      } catch (err) {
        return reply.status(400).send({ error: (err as Error).message });
      }
    },
  );

  app.post(
    '/api/sales-returns',
    { preHandler: requirePermission(db, 'billing:create') },
    async (req, reply) => {
      const parsed = salesReturnSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const { saleId, reason, refundMode, items } = parsed.data;

      try {
        const result = await db.transaction(async (tx) => {
          const sRows = await tx.select().from(sales).where(eq(sales.id, saleId)).limit(1);
          const sale = sRows[0];
          if (!sale) throw new Error('Original sale not found');
          if (sale.status === 'CANCELLED') throw new Error('Cannot return a cancelled invoice');

          const seqRows = await tx
            .update(invoiceSequences)
            .set({ lastNumber: sql`${invoiceSequences.lastNumber} + 1` })
            .where(eq(invoiceSequences.code, 'SALE_RETURN'))
            .returning();
          const returnNumber = `${seqRows[0]?.prefix ?? 'SR-'}${String(
            seqRows[0]?.lastNumber ?? Date.now(),
          ).padStart(5, '0')}`;

          let totalRefund = 0;
          const returnLines: {
            saleItemId: string;
            batchId: string;
            productId: string;
            quantity: number;
            condition: string;
            amount: number;
            newAvail: number;
          }[] = [];

          for (const line of items) {
            const siRows = await tx
              .select()
              .from(saleItems)
              .where(and(eq(saleItems.id, line.saleItemId), eq(saleItems.saleId, saleId)))
              .limit(1);
            const si = siRows[0];
            if (!si) throw new Error('Sale item not found');

            const eligible = si.quantity - si.returnedQuantity;
            if (line.quantity > eligible) {
              throw new Error(`Return qty ${line.quantity} exceeds eligible qty ${eligible}`);
            }

            const unitTotal = round2(Number(si.totalAmount) / si.quantity);
            const lineRefund = round2(unitTotal * line.quantity);
            totalRefund = round2(totalRefund + lineRefund);

            await tx
              .update(saleItems)
              .set({ returnedQuantity: si.returnedQuantity + line.quantity })
              .where(eq(saleItems.id, si.id));

            const bRows = await tx.select().from(batches).where(eq(batches.id, si.batchId)).limit(1);
            const batch = bRows[0];
            let newAvail = batch?.availableQuantity ?? 0;
            if (batch) {
              if (line.condition === 'RESELLABLE') {
                newAvail += line.quantity;
                await tx
                  .update(batches)
                  .set({ availableQuantity: newAvail, updatedAt: new Date() })
                  .where(eq(batches.id, batch.id));
              } else if (line.condition === 'DAMAGED') {
                await tx
                  .update(batches)
                  .set({
                    damagedQuantity: batch.damagedQuantity + line.quantity,
                    updatedAt: new Date(),
                  })
                  .where(eq(batches.id, batch.id));
              } else {
                await tx
                  .update(batches)
                  .set({
                    quarantineQuantity: batch.quarantineQuantity + line.quantity,
                    updatedAt: new Date(),
                  })
                  .where(eq(batches.id, batch.id));
              }
            }

            returnLines.push({
              saleItemId: si.id,
              batchId: si.batchId,
              productId: si.productId,
              quantity: line.quantity,
              condition: line.condition,
              amount: lineRefund,
              newAvail,
            });
          }

          const [sr] = await tx
            .insert(salesReturns)
            .values({
              returnNumber,
              saleId,
              customerId: sale.customerId,
              reason,
              refundMode,
              totalAmount: totalRefund.toFixed(2),
              createdBy: req.authUser?.id,
            })
            .returning();

          for (const rl of returnLines) {
            await tx.insert(salesReturnItems).values({
              salesReturnId: sr.id,
              saleItemId: rl.saleItemId,
              batchId: rl.batchId,
              quantity: rl.quantity,
              condition: rl.condition,
              amount: rl.amount.toFixed(2),
            });

            await tx.insert(stockMovements).values({
              productId: rl.productId,
              batchId: rl.batchId,
              movementType: `SALE_RETURN_${rl.condition}`,
              quantityChange: rl.condition === 'RESELLABLE' ? rl.quantity : 0,
              balanceAfter: rl.newAvail,
              referenceType: 'sales_return',
              referenceId: sr.id,
              notes: `Sales return ${returnNumber}: ${reason}`,
              createdBy: req.authUser?.id,
            });
          }

          if (refundMode === 'CREDIT_ADJUSTMENT' && sale.customerId) {
            const cRows = await tx
              .select()
              .from(customers)
              .where(eq(customers.id, sale.customerId))
              .limit(1);
            if (cRows[0]) {
              const newBal = round2(Number(cRows[0].outstandingBalance) - totalRefund);
              await tx
                .update(customers)
                .set({ outstandingBalance: newBal.toFixed(2), updatedAt: new Date() })
                .where(eq(customers.id, cRows[0].id));
              await tx.insert(customerLedger).values({
                customerId: cRows[0].id,
                entryType: 'SALE_RETURN',
                referenceId: sr.id,
                description: `Sales return ${returnNumber}`,
                debitAmount: '0.00',
                creditAmount: totalRefund.toFixed(2),
                balanceAfter: newBal.toFixed(2),
                createdBy: req.authUser?.id,
              });
            }
          } else {
            await tx.insert(financialTransactions).values({
              txnType: 'SALE_REFUND',
              direction: 'OUTFLOW',
              paymentMode: refundMode === 'UPI' ? 'UPI' : 'CASH',
              amount: totalRefund.toFixed(2),
              referenceType: 'sales_return',
              referenceId: sr.id,
              description: `Refund for ${sale.invoiceNumber} (${returnNumber})`,
              createdBy: req.authUser?.id,
            });
          }

          return sr;
        });

        hub.broadcast({
          type: 'sale:returned',
          actorId: req.authUser?.id,
          entityId: result.id,
          summary: `Sales return ${result.returnNumber} processed`,
        });

        return reply.status(201).send({ salesReturn: result });
      } catch (err) {
        return reply.status(400).send({ error: (err as Error).message });
      }
    },
  );
}

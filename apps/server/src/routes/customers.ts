import type { FastifyInstance } from 'fastify';
import { asc, desc, eq, ilike, or } from 'drizzle-orm';
import {
  customerLedger,
  customers,
  financialTransactions,
  salePayments,
  type AppDatabase,
} from '@gyan/database';
import { customerSchema, ledgerPaymentSchema } from '@gyan/validation';
import { round2 } from '@gyan/business-logic';
import { recordAuditLog, requireAuth, requirePermission } from '../lib/auth.js';
import type { RealtimeHub } from '../lib/realtime.js';

export async function registerCustomerRoutes(
  app: FastifyInstance,
  db: AppDatabase,
  hub: RealtimeHub,
): Promise<void> {
  app.get('/api/customers', { preHandler: requireAuth(db) }, async (req) => {
    const q = ((req.query as { q?: string })?.q || '').trim();
    const list = q
      ? await db
          .select()
          .from(customers)
          .where(or(ilike(customers.name, `%${q}%`), ilike(customers.mobile, `%${q}%`)))
          .orderBy(asc(customers.name))
          .limit(100)
      : await db.select().from(customers).orderBy(asc(customers.name)).limit(500);
    return { customers: list };
  });

  app.post(
    '/api/customers',
    { preHandler: requirePermission(db, 'customers:manage') },
    async (req, reply) => {
      const parsed = customerSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const data = parsed.data;
      const [created] = await db
        .insert(customers)
        .values({
          ...data,
          openingBalance: data.openingBalance.toFixed(2),
          creditLimit: data.creditLimit.toFixed(2),
          outstandingBalance: data.openingBalance.toFixed(2),
        })
        .returning();

      if (data.openingBalance !== 0) {
        await db.insert(customerLedger).values({
          customerId: created.id,
          entryType: 'OPENING_BALANCE',
          description: 'Opening balance',
          debitAmount: data.openingBalance > 0 ? data.openingBalance.toFixed(2) : '0.00',
          creditAmount: data.openingBalance < 0 ? Math.abs(data.openingBalance).toFixed(2) : '0.00',
          balanceAfter: data.openingBalance.toFixed(2),
          createdBy: req.authUser?.id,
        });
      }

      hub.broadcast({
        type: 'customer:updated',
        actorId: req.authUser?.id,
        entityId: created.id,
        summary: `Added customer ${created.name}`,
      });

      return reply.status(201).send({ customer: created });
    },
  );

  app.get('/api/customers/:id/ledger', { preHandler: requireAuth(db) }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const custRows = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
    if (!custRows[0]) return reply.status(404).send({ error: 'Customer not found' });

    const entries = await db
      .select()
      .from(customerLedger)
      .where(eq(customerLedger.customerId, id))
      .orderBy(desc(customerLedger.createdAt));

    return { customer: custRows[0], entries };
  });

  app.post(
    '/api/customers/:id/payments',
    { preHandler: requirePermission(db, 'customers:manage') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = ledgerPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const { amount, paymentMode, reference, notes } = parsed.data;

      try {
        const result = await db.transaction(async (tx) => {
          const rows = await tx.select().from(customers).where(eq(customers.id, id)).limit(1);
          const customer = rows[0];
          if (!customer) throw new Error('Customer not found');

          const newBalance = round2(Number(customer.outstandingBalance) - amount);
          await tx
            .update(customers)
            .set({ outstandingBalance: newBalance.toFixed(2), updatedAt: new Date() })
            .where(eq(customers.id, id));

          const [payment] = await tx
            .insert(salePayments)
            .values({
              customerId: id,
              paymentMode,
              amount: amount.toFixed(2),
              reference,
              createdBy: req.authUser?.id,
            })
            .returning();

          await tx.insert(customerLedger).values({
            customerId: id,
            entryType: 'PAYMENT_RECEIVED',
            referenceId: payment.id,
            description: notes || `Payment received via ${paymentMode}`,
            debitAmount: '0.00',
            creditAmount: amount.toFixed(2),
            balanceAfter: newBalance.toFixed(2),
            createdBy: req.authUser?.id,
          });

          await tx.insert(financialTransactions).values({
            txnType: 'CUSTOMER_RECEIPT',
            direction: 'INFLOW',
            paymentMode,
            amount: amount.toFixed(2),
            referenceType: 'customer_payment',
            referenceId: payment.id,
            description: `Receipt from ${customer.name}`,
            createdBy: req.authUser?.id,
          });

          return { payment, newBalance };
        });

        await recordAuditLog(db, {
          userId: req.authUser?.id,
          username: req.authUser?.username,
          action: 'CUSTOMER_PAYMENT_RECEIVED',
          entityType: 'customer',
          entityId: id,
          details: { amount, paymentMode },
          ipAddress: req.ip,
        });

        hub.broadcast({
          type: 'customer:updated',
          actorId: req.authUser?.id,
          entityId: id,
          summary: `Customer payment ₹${amount} received`,
        });

        return reply.status(201).send(result);
      } catch (err) {
        return reply.status(400).send({ error: (err as Error).message });
      }
    },
  );
}

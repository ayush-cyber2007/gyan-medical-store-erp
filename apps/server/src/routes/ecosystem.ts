import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import {
  branches,
  customerAccounts,
  customerFeedback,
  customerOrderItems,
  customerOrders,
  customerSupportTickets,
  customers,
  deliveryAssignments,
  documentVault,
  loyaltyAccounts,
  loyaltyTransactions,
  marketingCampaigns,
  products,
  sales,
  staffTasks,
  supplierPurchaseOrders,
  supplierQuotations,
  suppliers,
  type AppDatabase,
} from '@gyan/database';
import { round2 } from '@gyan/business-logic';
import { recordAuditLog, requireAuth, requirePermission } from '../lib/auth.js';

export async function registerEcosystemRoutes(
  app: FastifyInstance,
  db: AppDatabase,
): Promise<void> {
  // Ensure default Nanakmatta branch exists (multi-branch readiness without changing single-store workflow)
  await db
    .insert(branches)
    .values({
      code: 'NANAKMATTA-MAIN',
      name: 'GYAN MEDICAL STORE (Main)',
      address: 'Shop No. 51, Gurudwara Road, Nanakmatta, Uttarakhand, India',
      isDefault: true,
      isActive: true,
    })
    .onConflictDoNothing();

  // 1. Staff Order Review & Management
  app.get('/api/staff/orders', { preHandler: requireAuth(db) }, async () => {
    const orders = await db
      .select({
        id: customerOrders.id,
        orderNumber: customerOrders.orderNumber,
        customerId: customerOrders.customerId,
        customerName: customers.name,
        customerPhone: customers.mobile,
        fulfillmentType: customerOrders.fulfillmentType,
        deliveryAddress: customerOrders.deliveryAddress,
        requiresPrescriptionReview: customerOrders.requiresPrescriptionReview,
        status: customerOrders.status,
        estimatedTotal: customerOrders.estimatedTotal,
        reviewNotes: customerOrders.reviewNotes,
        createdAt: customerOrders.createdAt,
      })
      .from(customerOrders)
      .innerJoin(customers, eq(customerOrders.customerId, customers.id))
      .orderBy(desc(customerOrders.createdAt))
      .limit(100);
    return { orders };
  });

  app.get('/api/staff/orders/:id/items', { preHandler: requireAuth(db) }, async (req) => {
    const { id } = req.params as { id: string };
    const items = await db
      .select()
      .from(customerOrderItems)
      .where(eq(customerOrderItems.orderId, id));
    return { items };
  });

  app.post(
    '/api/staff/orders/:id/status',
    { preHandler: requirePermission(db, 'billing:create') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = req.body as { status?: string; reviewNotes?: string };
      if (!body?.status) return reply.status(400).send({ error: 'status is required' });

      const [existing] = await db
        .select()
        .from(customerOrders)
        .where(eq(customerOrders.id, id))
        .limit(1);
      if (!existing) return reply.status(404).send({ error: 'Order not found' });

      if (
        existing.requiresPrescriptionReview &&
        ['ACCEPTED', 'PREPARING', 'READY', 'COMPLETED'].includes(body.status) &&
        req.authUser?.role !== 'ADMIN' &&
        !req.authUser?.permissions.includes('schedule_drugs:dispense')
      ) {
        return reply.status(403).send({
          error:
            'Permission denied: schedule_drugs:dispense is required to approve prescription orders',
        });
      }

      const [updated] = await db
        .update(customerOrders)
        .set({
          status: body.status,
          reviewNotes: body.reviewNotes ?? existing.reviewNotes,
          reviewedBy: req.authUser?.id,
          updatedAt: new Date(),
        })
        .where(eq(customerOrders.id, id))
        .returning();

      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'ORDER_STATUS_UPDATED',
        entityType: 'customer_order',
        entityId: id,
        details: { status: body.status },
      });

      return { order: updated };
    },
  );

  // 2. Loyalty Points Award & Redemption (Immutable Ledger + Duplicate Prevention)
  app.post(
    '/api/loyalty/award',
    { preHandler: requirePermission(db, 'customers:manage') },
    async (req, reply) => {
      const body = req.body as {
        customerId?: string;
        points?: number;
        referenceKey?: string;
        description?: string;
      };
      if (!body?.customerId || !body?.points || body.points <= 0 || !body?.referenceKey) {
        return reply
          .status(400)
          .send({ error: 'customerId, positive points, and referenceKey are required' });
      }

      try {
        const result = await db.transaction(async (tx) => {
          const dup = await tx
            .select()
            .from(loyaltyTransactions)
            .where(eq(loyaltyTransactions.referenceKey, body.referenceKey!))
            .limit(1);
          if (dup[0]) {
            throw new Error('Duplicate reward credit prevented for this referenceKey');
          }

          let [acc] = await tx
            .select()
            .from(loyaltyAccounts)
            .where(eq(loyaltyAccounts.customerId, body.customerId!))
            .limit(1);
          if (!acc) {
            [acc] = await tx
              .insert(loyaltyAccounts)
              .values({
                customerId: body.customerId!,
                referralCode: `GYAN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
              })
              .returning();
          }

          const newBal = acc.pointsBalance + body.points!;
          const newLifetime = acc.lifetimePoints + body.points!;
          const tier = newLifetime >= 1000 ? 'GOLD' : newLifetime >= 300 ? 'PLATINUM' : 'SILVER';

          const [updated] = await tx
            .update(loyaltyAccounts)
            .set({ pointsBalance: newBal, lifetimePoints: newLifetime, tier, updatedAt: new Date() })
            .where(eq(loyaltyAccounts.id, acc.id))
            .returning();

          await tx.insert(loyaltyTransactions).values({
            loyaltyAccountId: acc.id,
            txnType: 'EARN',
            pointsChange: body.points!,
            referenceKey: body.referenceKey!,
            description: body.description || 'Purchase reward points',
            createdBy: req.authUser?.id,
          });

          return updated;
        });

        return reply.status(201).send({ account: result });
      } catch (err) {
        return reply.status(400).send({ error: (err as Error).message });
      }
    },
  );

  app.post(
    '/api/loyalty/redeem',
    { preHandler: requirePermission(db, 'customers:manage') },
    async (req, reply) => {
      const body = req.body as {
        customerId?: string;
        points?: number;
        referenceKey?: string;
        description?: string;
      };
      if (!body?.customerId || !body?.points || body.points <= 0 || !body?.referenceKey) {
        return reply
          .status(400)
          .send({ error: 'customerId, positive points, and referenceKey are required' });
      }

      try {
        const result = await db.transaction(async (tx) => {
          const [acc] = await tx
            .select()
            .from(loyaltyAccounts)
            .where(eq(loyaltyAccounts.customerId, body.customerId!))
            .limit(1);
          if (!acc || acc.pointsBalance < body.points!) {
            throw new Error('Insufficient loyalty points balance');
          }

          const newBal = acc.pointsBalance - body.points!;
          const [updated] = await tx
            .update(loyaltyAccounts)
            .set({ pointsBalance: newBal, updatedAt: new Date() })
            .where(eq(loyaltyAccounts.id, acc.id))
            .returning();

          await tx.insert(loyaltyTransactions).values({
            loyaltyAccountId: acc.id,
            txnType: 'REDEEM',
            pointsChange: -body.points!,
            referenceKey: body.referenceKey!,
            description: body.description || 'Points redeemed',
            createdBy: req.authUser?.id,
          });

          return updated;
        });
        return { account: result };
      } catch (err) {
        return reply.status(400).send({ error: (err as Error).message });
      }
    },
  );

  // 3. Support Tickets & Customer Feedback (Staff Desk)
  app.get('/api/staff/tickets', { preHandler: requireAuth(db) }, async () => {
    const tickets = await db
      .select({
        id: customerSupportTickets.id,
        ticketNumber: customerSupportTickets.ticketNumber,
        customerName: customers.name,
        customerMobile: customers.mobile,
        category: customerSupportTickets.category,
        subject: customerSupportTickets.subject,
        description: customerSupportTickets.description,
        priority: customerSupportTickets.priority,
        status: customerSupportTickets.status,
        resolution: customerSupportTickets.resolution,
        createdAt: customerSupportTickets.createdAt,
      })
      .from(customerSupportTickets)
      .innerJoin(customers, eq(customerSupportTickets.customerId, customers.id))
      .orderBy(desc(customerSupportTickets.createdAt))
      .limit(100);
    return { tickets };
  });

  app.post(
    '/api/staff/tickets/:id/resolve',
    { preHandler: requirePermission(db, 'customers:manage') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = req.body as { status?: string; resolution?: string };
      const [updated] = await db
        .update(customerSupportTickets)
        .set({
          status: body?.status || 'RESOLVED',
          resolution: body?.resolution || 'Resolved by store staff',
          assignedTo: req.authUser?.id,
          updatedAt: new Date(),
        })
        .where(eq(customerSupportTickets.id, id))
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Ticket not found' });
      return { ticket: updated };
    },
  );

  app.get('/api/staff/feedback', { preHandler: requireAuth(db) }, async () => {
    const list = await db
      .select()
      .from(customerFeedback)
      .orderBy(desc(customerFeedback.createdAt))
      .limit(100);
    return { feedback: list };
  });

  // 4. V4.0 Supplier Purchase Orders & Quotations
  app.get('/api/purchase-orders', { preHandler: requireAuth(db) }, async () => {
    const list = await db
      .select({
        id: supplierPurchaseOrders.id,
        poNumber: supplierPurchaseOrders.poNumber,
        supplierId: supplierPurchaseOrders.supplierId,
        supplierName: suppliers.companyName,
        status: supplierPurchaseOrders.status,
        itemsJson: supplierPurchaseOrders.itemsJson,
        expectedDeliveryDate: supplierPurchaseOrders.expectedDeliveryDate,
        notes: supplierPurchaseOrders.notes,
        createdAt: supplierPurchaseOrders.createdAt,
      })
      .from(supplierPurchaseOrders)
      .innerJoin(suppliers, eq(supplierPurchaseOrders.supplierId, suppliers.id))
      .orderBy(desc(supplierPurchaseOrders.createdAt));
    return { purchaseOrders: list };
  });

  app.post(
    '/api/purchase-orders',
    { preHandler: requirePermission(db, 'purchase:create') },
    async (req, reply) => {
      const body = req.body as {
        supplierId?: string;
        items?: unknown[];
        expectedDeliveryDate?: string;
        notes?: string;
      };
      if (!body?.supplierId || !body?.items || body.items.length === 0) {
        return reply.status(400).send({ error: 'supplierId and items are required' });
      }
      const [po] = await db
        .insert(supplierPurchaseOrders)
        .values({
          poNumber: `PO-${Date.now().toString().slice(-6)}`,
          supplierId: body.supplierId,
          itemsJson: body.items,
          expectedDeliveryDate: body.expectedDeliveryDate || '',
          notes: body.notes || '',
          createdBy: req.authUser?.id,
        })
        .returning();
      return reply.status(201).send({ purchaseOrder: po });
    },
  );

  app.get('/api/quotations', { preHandler: requireAuth(db) }, async () => {
    const list = await db
      .select({
        id: supplierQuotations.id,
        supplierName: suppliers.companyName,
        productName: products.name,
        quotedRate: supplierQuotations.quotedRate,
        freeQuantity: supplierQuotations.freeQuantity,
        discountPercent: supplierQuotations.discountPercent,
        expiryDate: supplierQuotations.expiryDate,
        createdAt: supplierQuotations.createdAt,
      })
      .from(supplierQuotations)
      .innerJoin(suppliers, eq(supplierQuotations.supplierId, suppliers.id))
      .innerJoin(products, eq(supplierQuotations.productId, products.id))
      .orderBy(desc(supplierQuotations.createdAt));
    return { quotations: list };
  });

  app.post(
    '/api/quotations',
    { preHandler: requirePermission(db, 'purchase:create') },
    async (req, reply) => {
      const body = req.body as {
        supplierId?: string;
        productId?: string;
        quotedRate?: number;
        freeQuantity?: number;
        discountPercent?: number;
        expiryDate?: string;
      };
      if (!body?.supplierId || !body?.productId || !body?.quotedRate) {
        return reply.status(400).send({ error: 'supplierId, productId, and quotedRate are required' });
      }
      const [q] = await db
        .insert(supplierQuotations)
        .values({
          supplierId: body.supplierId,
          productId: body.productId,
          quotedRate: Number(body.quotedRate).toFixed(2),
          freeQuantity: body.freeQuantity || 0,
          discountPercent: Number(body.discountPercent || 0).toFixed(2),
          expiryDate: body.expiryDate || '',
        })
        .returning();
      return reply.status(201).send({ quotation: q });
    },
  );

  // 5. V4.0 Delivery Management
  app.get('/api/deliveries', { preHandler: requireAuth(db) }, async () => {
    const list = await db
      .select()
      .from(deliveryAssignments)
      .orderBy(desc(deliveryAssignments.createdAt))
      .limit(100);
    return { deliveries: list };
  });

  app.post(
    '/api/deliveries',
    { preHandler: requirePermission(db, 'billing:create') },
    async (req, reply) => {
      const body = req.body as {
        orderId?: string;
        customerName?: string;
        customerPhone?: string;
        deliveryAddress?: string;
        codAmount?: number;
      };
      if (!body?.orderId || !body?.customerName || !body?.deliveryAddress) {
        return reply
          .status(400)
          .send({ error: 'orderId, customerName, and deliveryAddress are required' });
      }
      const [del] = await db
        .insert(deliveryAssignments)
        .values({
          orderId: body.orderId,
          assignedUserId: req.authUser?.id,
          customerName: body.customerName,
          customerPhone: body.customerPhone || '',
          deliveryAddress: body.deliveryAddress,
          codAmount: Number(body.codAmount || 0).toFixed(2),
        })
        .returning();
      return reply.status(201).send({ delivery: del });
    },
  );

  app.post(
    '/api/deliveries/:id/status',
    { preHandler: requireAuth(db) },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = req.body as { status?: string; codCollected?: boolean; proofNotes?: string };
      const [updated] = await db
        .update(deliveryAssignments)
        .set({
          status: body?.status || 'DELIVERED',
          codCollected: body?.codCollected ?? false,
          proofNotes: body?.proofNotes || '',
          updatedAt: new Date(),
        })
        .where(eq(deliveryAssignments.id, id))
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Delivery not found' });
      return { delivery: updated };
    },
  );

  // 6. Staff Tasks & Document Vault
  app.get('/api/tasks', { preHandler: requireAuth(db) }, async () => {
    const tasks = await db.select().from(staffTasks).orderBy(desc(staffTasks.createdAt)).limit(100);
    return { tasks };
  });

  app.post('/api/tasks', { preHandler: requireAuth(db) }, async (req, reply) => {
    const body = req.body as { title?: string; description?: string; dueDate?: string };
    if (!body?.title) return reply.status(400).send({ error: 'title is required' });
    const [task] = await db
      .insert(staffTasks)
      .values({
        title: body.title,
        description: body.description || '',
        dueDate: body.dueDate || '',
        createdBy: req.authUser?.id,
      })
      .returning();
    return reply.status(201).send({ task });
  });

  app.patch('/api/tasks/:id', { preHandler: requireAuth(db) }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as { status?: string };
    const [updated] = await db
      .update(staffTasks)
      .set({ status: body?.status || 'DONE' })
      .where(eq(staffTasks.id, id))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Task not found' });
    return { task: updated };
  });

  app.get(
    '/api/documents',
    { preHandler: requirePermission(db, 'reports:view') },
    async () => {
      const docs = await db
        .select({
          id: documentVault.id,
          title: documentVault.title,
          category: documentVault.category,
          referenceNumber: documentVault.referenceNumber,
          notes: documentVault.notes,
          createdAt: documentVault.createdAt,
        })
        .from(documentVault)
        .orderBy(desc(documentVault.createdAt));
      return { documents: docs };
    },
  );

  app.post(
    '/api/documents',
    { preHandler: requirePermission(db, 'settings:manage') },
    async (req, reply) => {
      const body = req.body as {
        title?: string;
        category?: string;
        referenceNumber?: string;
        fileDataUrl?: string;
        notes?: string;
      };
      if (!body?.title || !body?.category) {
        return reply.status(400).send({ error: 'title and category are required' });
      }
      const [doc] = await db
        .insert(documentVault)
        .values({
          title: body.title,
          category: body.category,
          referenceNumber: body.referenceNumber || '',
          fileDataUrl: body.fileDataUrl || 'text/plain;record',
          notes: body.notes || '',
          uploadedBy: req.authUser?.id,
        })
        .returning();
      return reply.status(201).send({ document: doc });
    },
  );

  // 7. Marketing Campaigns & Customer Analytics
  app.get('/api/marketing/campaigns', { preHandler: requireAuth(db) }, async () => {
    const list = await db
      .select()
      .from(marketingCampaigns)
      .orderBy(desc(marketingCampaigns.createdAt));
    return { campaigns: list };
  });

  app.post(
    '/api/marketing/campaigns',
    { preHandler: requirePermission(db, 'customers:manage') },
    async (req, reply) => {
      const body = req.body as { title?: string; segment?: string; messageTemplate?: string };
      if (!body?.title || !body?.messageTemplate) {
        return reply.status(400).send({ error: 'title and messageTemplate are required' });
      }
      const [c] = await db
        .insert(marketingCampaigns)
        .values({
          title: body.title,
          segment: body.segment || 'ALL',
          messageTemplate: body.messageTemplate,
          createdBy: req.authUser?.id,
        })
        .returning();
      return reply.status(201).send({ campaign: c });
    },
  );

  app.get(
    '/api/analytics/customers',
    { preHandler: requirePermission(db, 'reports:view') },
    async () => {
      const allCust = await db.select().from(customers);
      const registeredAccounts = await db.select().from(customerAccounts);
      const allSales = await db.select().from(sales).where(eq(sales.status, 'COMPLETED'));

      const salesByCustomer = new Map<string, { count: number; total: number }>();
      for (const s of allSales) {
        if (!s.customerId) continue;
        const cur = salesByCustomer.get(s.customerId) ?? { count: 0, total: 0 };
        cur.count += 1;
        cur.total = round2(cur.total + Number(s.totalAmount));
        salesByCustomer.set(s.customerId, cur);
      }

      const returningCustomers = Array.from(salesByCustomer.values()).filter((x) => x.count > 1).length;
      const totalCustomerSales = round2(
        Array.from(salesByCustomer.values()).reduce((s, x) => s + x.total, 0),
      );
      const totalCustomerOrders = Array.from(salesByCustomer.values()).reduce(
        (s, x) => s + x.count,
        0,
      );

      return {
        totalCustomers: allCust.length,
        registeredPortalCustomers: registeredAccounts.length,
        returningCustomers,
        repeatPurchaseRatePct:
          salesByCustomer.size > 0
            ? round2((returningCustomers / salesByCustomer.size) * 100)
            : 0,
        totalCustomerSales,
        averageOrderValue:
          totalCustomerOrders > 0 ? round2(totalCustomerSales / totalCustomerOrders) : 0,
      };
    },
  );
}

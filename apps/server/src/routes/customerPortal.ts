import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import QRCode from 'qrcode';
import { and, asc, desc, eq, gt, ilike, isNull, or } from 'drizzle-orm';
import {
  batches,
  customerAccounts,
  customerFavourites,
  customerFeedback,
  customerLedger,
  customerOrderItems,
  customerOrders,
  customerSessions,
  customerSupportTickets,
  customers,
  googleBusinessSettings,
  hashPassword,
  loyaltyAccounts,
  loyaltyTransactions,
  products,
  saleItems,
  sales,
  storeSettings,
  verifyPassword,
  type AppDatabase,
} from '@gyan/database';
import { hashSessionToken, recordAuditLog } from '../lib/auth.js';

interface CustomerAuthContext {
  accountId: string;
  customerId: string;
  mobile: string;
  name: string;
  digitalCardCode: string;
}

async function authenticateCustomer(
  db: AppDatabase,
  req: FastifyRequest,
): Promise<CustomerAuthContext | null> {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : undefined;
  const rawToken = bearer || req.cookies?.gms_cust_session;
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const rows = await db
    .select({
      accountId: customerAccounts.id,
      customerId: customerAccounts.customerId,
      mobile: customerAccounts.mobile,
      digitalCardCode: customerAccounts.digitalCardCode,
      isActive: customerAccounts.isActive,
      name: customers.name,
    })
    .from(customerSessions)
    .innerJoin(customerAccounts, eq(customerSessions.customerAccountId, customerAccounts.id))
    .innerJoin(customers, eq(customerAccounts.customerId, customers.id))
    .where(
      and(
        eq(customerSessions.tokenHash, tokenHash),
        isNull(customerSessions.revokedAt),
        gt(customerSessions.expiresAt, now),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row || !row.isActive) return null;
  return {
    accountId: row.accountId,
    customerId: row.customerId,
    mobile: row.mobile,
    name: row.name,
    digitalCardCode: row.digitalCardCode,
  };
}

function requireCustomerAuth(db: AppDatabase) {
  return async (
    req: FastifyRequest & { customerAuth?: CustomerAuthContext },
    reply: FastifyReply,
  ) => {
    const ctx = await authenticateCustomer(db, req);
    if (!ctx) {
      return reply.status(401).send({ error: 'Customer login required' });
    }
    req.customerAuth = ctx;
  };
}

export async function registerCustomerPortalRoutes(
  app: FastifyInstance,
  db: AppDatabase,
): Promise<void> {
  // 1. Public Store Info & Digital Catalogue (NO internal purchase rates/batches/suppliers)
  app.get('/api/public/store', async () => {
    const [st] = await db.select().from(storeSettings).limit(1);
    const [gb] = await db.select().from(googleBusinessSettings).limit(1);
    return {
      store: st
        ? {
            businessName: st.businessName,
            shopNumber: st.shopNumber,
            locality: st.locality,
            city: st.city,
            district: st.district,
            state: st.state,
            country: st.country,
            postalCode: st.postalCode,
            phone: st.phone,
            whatsapp: st.whatsapp,
            openingHours: st.openingHours,
          }
        : null,
      google: gb
        ? {
            mapsListingUrl: gb.mapsListingUrl,
            directionsUrl: gb.directionsUrl,
            reviewUrl: gb.reviewUrl,
            reviewQrDataUrl: gb.reviewQrDataUrl,
          }
        : null,
    };
  });

  app.get('/api/public/catalogue', async (req) => {
    const q = ((req.query as { q?: string; category?: string })?.q || '').trim();
    const category = ((req.query as { category?: string })?.category || '').trim();
    const todayIso = new Date().toISOString().slice(0, 10);

    const prods = q
      ? await db
          .select()
          .from(products)
          .where(
            and(
              eq(products.isActive, true),
              or(
                ilike(products.name, `%${q}%`),
                ilike(products.genericName, `%${q}%`),
                ilike(products.brand, `%${q}%`),
              ),
            ),
          )
          .orderBy(asc(products.name))
          .limit(100)
      : await db
          .select()
          .from(products)
          .where(eq(products.isActive, true))
          .orderBy(asc(products.name))
          .limit(200);

    const filtered = category ? prods.filter((p) => p.categoryName === category) : prods;
    const allBatches = await db.select().from(batches).where(eq(batches.isActive, true));
    const stockSet = new Set<string>();
    for (const b of allBatches) {
      if (b.availableQuantity > 0 && String(b.expiryDate).slice(0, 10) > todayIso) {
        stockSet.add(b.productId);
      }
    }

    return {
      catalogue: filtered.map((p) => ({
        id: p.id,
        name: p.name,
        genericName: p.genericName,
        brand: p.brand,
        manufacturerName: p.manufacturerName,
        categoryName: p.categoryName,
        dosageForm: p.dosageForm,
        strength: p.strength,
        packSize: p.packSize,
        mrp: p.mrp,
        prescriptionRequired: p.prescriptionRequired || p.scheduleType !== 'NONE',
        inStock: stockSet.has(p.id),
      })),
    };
  });

  // 2. Customer Registration & Login (Links to existing `customers` without duplicating!)
  app.post('/api/customer/auth/register', async (req, reply) => {
    const body = req.body as {
      name?: string;
      mobile?: string;
      password?: string;
      address?: string;
      email?: string;
      dateOfBirth?: string;
      whatsappConsent?: boolean;
      marketingConsent?: boolean;
    };

    const name = body?.name?.trim();
    const mobile = body?.mobile?.trim();
    const password = body?.password;
    if (!name || !mobile || !password || password.length < 6) {
      return reply
        .status(400)
        .send({ error: 'Name, mobile number, and password (min 6 chars) are required' });
    }

    const existingAcc = await db
      .select()
      .from(customerAccounts)
      .where(eq(customerAccounts.mobile, mobile))
      .limit(1);
    if (existingAcc[0]) {
      return reply.status(409).send({ error: 'Mobile number is already registered' });
    }

    const created = await db.transaction(async (tx) => {
      const existingCust = await tx
        .select()
        .from(customers)
        .where(eq(customers.mobile, mobile))
        .limit(1);

      let customer = existingCust[0];
      if (!customer) {
        [customer] = await tx
          .insert(customers)
          .values({
            name,
            mobile,
            whatsapp: mobile,
            email: body.email || '',
            address: body.address || '',
          })
          .returning();
      }

      const cardCode = `GMS-CARD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const [account] = await tx
        .insert(customerAccounts)
        .values({
          customerId: customer.id,
          mobile,
          passwordHash: hashPassword(password),
          digitalCardCode: cardCode,
          dateOfBirth: body.dateOfBirth || '',
          whatsappConsent: body.whatsappConsent ?? true,
          marketingConsent: body.marketingConsent ?? false,
        })
        .returning();

      const existingLoyalty = await tx
        .select()
        .from(loyaltyAccounts)
        .where(eq(loyaltyAccounts.customerId, customer.id))
        .limit(1);
      if (!existingLoyalty[0]) {
        await tx.insert(loyaltyAccounts).values({
          customerId: customer.id,
          referralCode: `GYAN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        });
      }

      return { customer, account };
    });

    const rawToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    await db.insert(customerSessions).values({
      customerAccountId: created.account.id,
      tokenHash: hashSessionToken(rawToken),
      expiresAt,
    });

    return reply.status(201).send({
      token: rawToken,
      customer: {
        id: created.customer.id,
        name: created.customer.name,
        mobile: created.account.mobile,
        digitalCardCode: created.account.digitalCardCode,
      },
    });
  });

  app.post('/api/customer/auth/login', async (req, reply) => {
    const body = req.body as { mobile?: string; password?: string };
    const mobile = body?.mobile?.trim();
    const password = body?.password;
    if (!mobile || !password) {
      return reply.status(400).send({ error: 'Mobile and password are required' });
    }

    const rows = await db
      .select({
        account: customerAccounts,
        customer: customers,
      })
      .from(customerAccounts)
      .innerJoin(customers, eq(customerAccounts.customerId, customers.id))
      .where(eq(customerAccounts.mobile, mobile))
      .limit(1);

    const row = rows[0];
    if (!row || !row.account.isActive || !verifyPassword(password, row.account.passwordHash)) {
      return reply.status(401).send({ error: 'Invalid mobile number or password' });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    await db.insert(customerSessions).values({
      customerAccountId: row.account.id,
      tokenHash: hashSessionToken(rawToken),
      expiresAt,
    });

    return {
      token: rawToken,
      customer: {
        id: row.customer.id,
        name: row.customer.name,
        mobile: row.account.mobile,
        digitalCardCode: row.account.digitalCardCode,
      },
    };
  });

  // 3. Isolated Customer Dashboard, Invoices, Orders, Loyalty, Support, Digital Card
  app.get(
    '/api/customer/me',
    { preHandler: requireCustomerAuth(db) },
    async (req: FastifyRequest & { customerAuth?: CustomerAuthContext }) => {
      const ctx = req.customerAuth!;
      const [cust] = await db.select().from(customers).where(eq(customers.id, ctx.customerId)).limit(1);
      const [loyalty] = await db
        .select()
        .from(loyaltyAccounts)
        .where(eq(loyaltyAccounts.customerId, ctx.customerId))
        .limit(1);

      const cardQrDataUrl = await QRCode.toDataURL(ctx.digitalCardCode, { margin: 1, width: 200 });

      return {
        profile: {
          id: cust.id,
          name: cust.name,
          mobile: cust.mobile,
          address: cust.address,
          outstandingBalance: cust.outstandingBalance,
          digitalCardCode: ctx.digitalCardCode,
          cardQrDataUrl,
        },
        loyalty: loyalty ?? null,
      };
    },
  );

  app.get(
    '/api/customer/invoices',
    { preHandler: requireCustomerAuth(db) },
    async (req: FastifyRequest & { customerAuth?: CustomerAuthContext }) => {
      const ctx = req.customerAuth!;
      const mySales = await db
        .select({
          id: sales.id,
          invoiceNumber: sales.invoiceNumber,
          billingMode: sales.billingMode,
          totalAmount: sales.totalAmount,
          paidAmount: sales.paidAmount,
          creditAmount: sales.creditAmount,
          status: sales.status,
          createdAt: sales.createdAt,
        })
        .from(sales)
        .where(eq(sales.customerId, ctx.customerId))
        .orderBy(desc(sales.createdAt))
        .limit(100);

      const ledger = await db
        .select()
        .from(customerLedger)
        .where(eq(customerLedger.customerId, ctx.customerId))
        .orderBy(desc(customerLedger.createdAt))
        .limit(100);

      return { invoices: mySales, ledger };
    },
  );

  app.get(
    '/api/customer/invoices/:id',
    { preHandler: requireCustomerAuth(db) },
    async (req: FastifyRequest & { customerAuth?: CustomerAuthContext }, reply) => {
      const ctx = req.customerAuth!;
      const { id } = req.params as { id: string };
      const [sale] = await db
        .select()
        .from(sales)
        .where(and(eq(sales.id, id), eq(sales.customerId, ctx.customerId)))
        .limit(1);
      if (!sale) return reply.status(404).send({ error: 'Invoice not found' });

      const items = await db
        .select({
          id: saleItems.id,
          productId: saleItems.productId,
          productName: saleItems.productName,
          quantity: saleItems.quantity,
          mrp: saleItems.mrp,
          sellingPrice: saleItems.sellingPrice,
          totalAmount: saleItems.totalAmount,
        })
        .from(saleItems)
        .where(eq(saleItems.saleId, sale.id));

      return { sale, items };
    },
  );

  app.get(
    '/api/customer/orders',
    { preHandler: requireCustomerAuth(db) },
    async (req: FastifyRequest & { customerAuth?: CustomerAuthContext }) => {
      const ctx = req.customerAuth!;
      const orders = await db
        .select()
        .from(customerOrders)
        .where(eq(customerOrders.customerId, ctx.customerId))
        .orderBy(desc(customerOrders.createdAt));
      return { orders };
    },
  );

  app.post(
    '/api/customer/orders',
    { preHandler: requireCustomerAuth(db) },
    async (req: FastifyRequest & { customerAuth?: CustomerAuthContext }, reply) => {
      const ctx = req.customerAuth!;
      const body = req.body as {
        fulfillmentType?: 'PICKUP' | 'DELIVERY';
        deliveryAddress?: string;
        instructions?: string;
        prescriptionDataUrl?: string;
        items?: { productId: string; quantity: number }[];
      };

      if (!body?.items || body.items.length === 0) {
        return reply.status(400).send({ error: 'Order must contain at least one item' });
      }

      try {
        const order = await db.transaction(async (tx) => {
          let requiresRx = false;
          let estimatedTotal = 0;
          const orderItemsToInsert: {
            productId: string;
            productName: string;
            quantity: number;
            mrp: string;
          }[] = [];

          for (const item of body.items!) {
            const [prod] = await tx
              .select()
              .from(products)
              .where(eq(products.id, item.productId))
              .limit(1);
            if (!prod || !prod.isActive) throw new Error('Product unavailable');
            if (prod.prescriptionRequired || prod.scheduleType !== 'NONE') {
              requiresRx = true;
            }
            estimatedTotal += Number(prod.mrp) * item.quantity;
            orderItemsToInsert.push({
              productId: prod.id,
              productName: prod.name,
              quantity: item.quantity,
              mrp: prod.mrp,
            });
          }

          if (requiresRx && !body.prescriptionDataUrl) {
            throw new Error(
              'One or more selected medicines require a prescription upload before submitting',
            );
          }

          const orderNumber = `ORD-${Date.now().toString().slice(-6)}`;
          const [createdOrder] = await tx
            .insert(customerOrders)
            .values({
              orderNumber,
              customerId: ctx.customerId,
              customerAccountId: ctx.accountId,
              fulfillmentType: body.fulfillmentType || 'PICKUP',
              deliveryAddress: body.deliveryAddress || '',
              instructions: body.instructions || '',
              prescriptionDataUrl: body.prescriptionDataUrl || '',
              requiresPrescriptionReview: requiresRx,
              status: requiresRx ? 'UNDER_REVIEW' : 'PENDING',
              estimatedTotal: estimatedTotal.toFixed(2),
            })
            .returning();

          await tx.insert(customerOrderItems).values(
            orderItemsToInsert.map((i) => ({ ...i, orderId: createdOrder.id })),
          );

          return createdOrder;
        });

        await recordAuditLog(db, {
          username: ctx.mobile,
          action: 'CUSTOMER_ORDER_SUBMITTED',
          entityType: 'customer_order',
          entityId: order.id,
          details: { orderNumber: order.orderNumber, requiresRx: order.requiresPrescriptionReview },
        });

        return reply.status(201).send({ order });
      } catch (err) {
        return reply.status(400).send({ error: (err as Error).message });
      }
    },
  );

  app.post(
    '/api/customer/orders/:id/cancel',
    { preHandler: requireCustomerAuth(db) },
    async (req: FastifyRequest & { customerAuth?: CustomerAuthContext }, reply) => {
      const ctx = req.customerAuth!;
      const { id } = req.params as { id: string };
      const [order] = await db
        .select()
        .from(customerOrders)
        .where(and(eq(customerOrders.id, id), eq(customerOrders.customerId, ctx.customerId)))
        .limit(1);
      if (!order) return reply.status(404).send({ error: 'Order not found' });
      if (!['PENDING', 'UNDER_REVIEW'].includes(order.status)) {
        return reply.status(400).send({ error: 'Order can no longer be cancelled' });
      }
      const [updated] = await db
        .update(customerOrders)
        .set({ status: 'CANCELLED', updatedAt: new Date() })
        .where(eq(customerOrders.id, id))
        .returning();
      return { order: updated };
    },
  );

  app.get(
    '/api/customer/loyalty',
    { preHandler: requireCustomerAuth(db) },
    async (req: FastifyRequest & { customerAuth?: CustomerAuthContext }) => {
      const ctx = req.customerAuth!;
      const [acc] = await db
        .select()
        .from(loyaltyAccounts)
        .where(eq(loyaltyAccounts.customerId, ctx.customerId))
        .limit(1);
      const txns = acc
        ? await db
            .select()
            .from(loyaltyTransactions)
            .where(eq(loyaltyTransactions.loyaltyAccountId, acc.id))
            .orderBy(desc(loyaltyTransactions.createdAt))
        : [];
      return { account: acc ?? null, transactions: txns };
    },
  );

  app.get(
    '/api/customer/tickets',
    { preHandler: requireCustomerAuth(db) },
    async (req: FastifyRequest & { customerAuth?: CustomerAuthContext }) => {
      const ctx = req.customerAuth!;
      const tickets = await db
        .select()
        .from(customerSupportTickets)
        .where(eq(customerSupportTickets.customerId, ctx.customerId))
        .orderBy(desc(customerSupportTickets.createdAt));
      return { tickets };
    },
  );

  app.post(
    '/api/customer/tickets',
    { preHandler: requireCustomerAuth(db) },
    async (req: FastifyRequest & { customerAuth?: CustomerAuthContext }, reply) => {
      const ctx = req.customerAuth!;
      const body = req.body as { category?: string; subject?: string; description?: string };
      if (!body?.subject || !body?.description) {
        return reply.status(400).send({ error: 'Subject and description are required' });
      }
      const [ticket] = await db
        .insert(customerSupportTickets)
        .values({
          ticketNumber: `TKT-${Date.now().toString().slice(-6)}`,
          customerId: ctx.customerId,
          category: body.category || 'General enquiry',
          subject: body.subject,
          description: body.description,
        })
        .returning();
      return reply.status(201).send({ ticket });
    },
  );

  app.post(
    '/api/customer/feedback',
    { preHandler: requireCustomerAuth(db) },
    async (req: FastifyRequest & { customerAuth?: CustomerAuthContext }, reply) => {
      const ctx = req.customerAuth!;
      const body = req.body as {
        overallRating?: number;
        billingRating?: number;
        cleanlinessRating?: number;
        staffRating?: number;
        comments?: string;
      };
      const [fb] = await db
        .insert(customerFeedback)
        .values({
          customerId: ctx.customerId,
          customerName: ctx.name,
          overallRating: Math.max(1, Math.min(5, Number(body?.overallRating || 5))),
          billingRating: Math.max(1, Math.min(5, Number(body?.billingRating || 5))),
          cleanlinessRating: Math.max(1, Math.min(5, Number(body?.cleanlinessRating || 5))),
          staffRating: Math.max(1, Math.min(5, Number(body?.staffRating || 5))),
          comments: body?.comments || '',
        })
        .returning();
      return reply.status(201).send({ feedback: fb });
    },
  );

  app.get(
    '/api/customer/favourites',
    { preHandler: requireCustomerAuth(db) },
    async (req: FastifyRequest & { customerAuth?: CustomerAuthContext }) => {
      const ctx = req.customerAuth!;
      const rows = await db
        .select({
          id: customerFavourites.id,
          productId: products.id,
          name: products.name,
          mrp: products.mrp,
        })
        .from(customerFavourites)
        .innerJoin(products, eq(customerFavourites.productId, products.id))
        .where(eq(customerFavourites.customerAccountId, ctx.accountId));
      return { favourites: rows };
    },
  );

  app.post(
    '/api/customer/favourites',
    { preHandler: requireCustomerAuth(db) },
    async (req: FastifyRequest & { customerAuth?: CustomerAuthContext }, reply) => {
      const ctx = req.customerAuth!;
      const body = req.body as { productId?: string };
      if (!body?.productId) return reply.status(400).send({ error: 'productId is required' });
      const [fav] = await db
        .insert(customerFavourites)
        .values({ customerAccountId: ctx.accountId, productId: body.productId })
        .returning();
      return reply.status(201).send({ favourite: fav });
    },
  );
}

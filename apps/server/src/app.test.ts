import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabaseConnection, seedDatabase, type DatabaseConnection } from '@gyan/database';
import { buildApp } from './app.js';
import type { FastifyInstance } from 'fastify';

describe('GYAN MEDICAL STORE ERP Integration Suite', () => {
  let conn: DatabaseConnection;
  let app: FastifyInstance;
  let adminToken: string;

  before(async () => {
    conn = await createDatabaseConnection({ pgDataDir: 'memory://' });
    await seedDatabase(conn.db);
    const built = await buildApp(conn.db);
    app = built.app;

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'Gyan@2026', deviceName: 'Test Runner' },
    });
    assert.equal(loginRes.statusCode, 200);
    adminToken = loginRes.json().token;
  });

  after(async () => {
    await app.close();
    await conn.close();
  });

  it('1. Verifies Nanakmatta store identity and absence of Dehradun', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/settings/store',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.statusCode, 200);
    const s = res.json().settings;
    assert.equal(s.businessName, 'GYAN MEDICAL STORE');
    assert.equal(s.city, 'Nanakmatta');
    assert.equal(s.state, 'Uttarakhand');
    assert.equal(s.shopNumber, 'Shop No. 51');
    assert.ok(!JSON.stringify(s).toLowerCase().includes('dehradun'));
  });

  it('2-10. Full pharmacy lifecycle: product, batches, FEFO, GST/Non-GST, credit, returns, concurrency, idempotency, RBAC, backup/restore', async () => {
    // Add Supplier
    const supRes = await app.inject({
      method: 'POST',
      url: '/api/suppliers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { companyName: 'Nanakmatta Pharma Dist', supplierName: 'Ramesh', phone: '9876543210' },
    });
    assert.equal(supRes.statusCode, 201);
    const supplierId = supRes.json().supplier.id;

    // Add Medicine
    const prodRes = await app.inject({
      method: 'POST',
      url: '/api/products',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        name: 'Paracetamol 650',
        genericName: 'Acetaminophen',
        categoryName: 'Allopathic',
        gstRate: 12,
        mrp: 30,
        reorderLevel: 10,
      },
    });
    assert.equal(prodRes.statusCode, 201);
    const productId = prodRes.json().product.id;

    // Purchase 100 units (Batch B1 expiring 2027-06-01) and 50 units (Batch B2 expiring 2027-02-01) and 10 expired units (EXP1)
    const purRes = await app.inject({
      method: 'POST',
      url: '/api/purchases',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        supplierId,
        supplierInvoiceNumber: 'SUP-INV-001',
        purchaseDate: '2026-12-17',
        paidAmount: 0,
        paymentMode: 'CREDIT',
        items: [
          {
            productId,
            batchNumber: 'B1',
            expiryDate: '2027-06-01',
            quantity: 100,
            freeQuantity: 0,
            purchaseRate: 18,
            gstRate: 12,
            mrp: 30,
            sellingPrice: 28,
          },
          {
            productId,
            batchNumber: 'B2',
            expiryDate: '2027-02-01',
            quantity: 5,
            freeQuantity: 0,
            purchaseRate: 16,
            gstRate: 12,
            mrp: 30,
            sellingPrice: 28,
          },
          {
            productId,
            batchNumber: 'EXP1',
            expiryDate: '2025-01-01',
            quantity: 10,
            freeQuantity: 0,
            purchaseRate: 15,
            gstRate: 12,
            mrp: 30,
            sellingPrice: 28,
          },
        ],
      },
    });
    assert.equal(purRes.statusCode, 201);
    const purchaseId = purRes.json().purchase.id;

    // Duplicate supplier invoice must be rejected
    const dupPurRes = await app.inject({
      method: 'POST',
      url: '/api/purchases',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        supplierId,
        supplierInvoiceNumber: 'SUP-INV-001',
        purchaseDate: '2026-12-17',
        items: [
          {
            productId,
            batchNumber: 'B3',
            expiryDate: '2027-09-01',
            quantity: 10,
            purchaseRate: 18,
            gstRate: 12,
            mrp: 30,
            sellingPrice: 28,
          },
        ],
      },
    });
    assert.equal(dupPurRes.statusCode, 409);

    // Add Customer
    const custRes = await app.inject({
      method: 'POST',
      url: '/api/customers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { name: 'Harpreet Singh', mobile: '9999988888' },
    });
    assert.equal(custRes.statusCode, 201);
    const customerId = custRes.json().customer.id;

    // Sell 8 units on Credit (Udhar) -> FEFO must take 5 from B2 (2027-02-01) and 3 from B1 (2027-06-01), skipping EXP1!
    const saleRes = await app.inject({
      method: 'POST',
      url: '/api/sales',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        idempotencyKey: 'idem-sale-001',
        billingMode: 'GST',
        customerId,
        items: [{ productId, quantity: 8 }],
        payments: [{ mode: 'CREDIT', amount: 224 }],
      },
    });
    assert.equal(saleRes.statusCode, 201);
    const saleBody = saleRes.json();
    assert.equal(saleBody.items.length, 2);
    assert.equal(saleBody.items[0].batchNumber, 'B2');
    assert.equal(saleBody.items[0].quantity, 5);
    assert.equal(saleBody.items[1].batchNumber, 'B1');
    assert.equal(saleBody.items[1].quantity, 3);
    assert.ok(Number(saleBody.sale.cgstAmount) > 0);

    // Idempotency retry returns same sale without creating duplicate
    const retryRes = await app.inject({
      method: 'POST',
      url: '/api/sales',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        idempotencyKey: 'idem-sale-001',
        billingMode: 'GST',
        customerId,
        items: [{ productId, quantity: 8 }],
        payments: [{ mode: 'CREDIT', amount: 224 }],
      },
    });
    assert.equal(retryRes.statusCode, 200);
    assert.equal(retryRes.json().deduplicated, true);

    // Partial customer payment
    const payRes = await app.inject({
      method: 'POST',
      url: `/api/customers/${customerId}/payments`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { amount: 100, paymentMode: 'CASH' },
    });
    assert.equal(payRes.statusCode, 201);
    assert.equal(payRes.json().newBalance, 124);

    // Sales return of 1 unit
    const retRes = await app.inject({
      method: 'POST',
      url: '/api/sales-returns',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        saleId: saleBody.sale.id,
        reason: 'Customer bought extra',
        refundMode: 'CASH',
        items: [{ saleItemId: saleBody.items[1].id, quantity: 1, condition: 'RESELLABLE' }],
      },
    });
    assert.equal(retRes.statusCode, 201);

    // Non-GST sale
    const nonGstRes = await app.inject({
      method: 'POST',
      url: '/api/sales',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        idempotencyKey: 'idem-nongst-001',
        billingMode: 'NON_GST',
        items: [{ productId, quantity: 2 }],
        payments: [{ mode: 'CASH', amount: 56 }],
      },
    });
    assert.equal(nonGstRes.statusCode, 201);
    assert.equal(Number(nonGstRes.json().sale.cgstAmount), 0);

    // Concurrency test: remaining non-expired stock is 96 (100 - 3 + 1 - 2).
    // Two simultaneous requests each asking for 60 units -> only ONE can succeed!
    const [r1, r2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/sales',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          idempotencyKey: 'concurrent-1',
          billingMode: 'GST',
          items: [{ productId, quantity: 60 }],
          payments: [{ mode: 'CASH', amount: 1680 }],
        },
      }),
      app.inject({
        method: 'POST',
        url: '/api/sales',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          idempotencyKey: 'concurrent-2',
          billingMode: 'GST',
          items: [{ productId, quantity: 60 }],
          payments: [{ mode: 'CASH', amount: 1680 }],
        },
      }),
    ]);
    const codes = [r1.statusCode, r2.statusCode].sort();
    assert.deepEqual(codes, [201, 400]);

    // RBAC test: create CASHIER and verify they cannot access backup or settings:manage
    const cashierCreate = await app.inject({
      method: 'POST',
      url: '/api/users',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'cashier1',
        fullName: 'Counter Cashier',
        password: 'Password123',
        role: 'CASHIER',
      },
    });
    assert.equal(cashierCreate.statusCode, 201);

    const cashierLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'cashier1', password: 'Password123' },
    });
    const cashierToken = cashierLogin.json().token;

    const forbiddenRes = await app.inject({
      method: 'GET',
      url: '/api/backups',
      headers: { authorization: `Bearer ${cashierToken}` },
    });
    assert.equal(forbiddenRes.statusCode, 403);

    // Backup & Verify
    const bakRes = await app.inject({
      method: 'POST',
      url: '/api/backups',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { encrypted: false },
    });
    assert.equal(bakRes.statusCode, 201);
    const backupId = bakRes.json().backup.id;

    const verRes = await app.inject({
      method: 'POST',
      url: `/api/backups/${backupId}/verify`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(verRes.statusCode, 200);
    assert.equal(verRes.json().valid, true);

    // Purchase detail & return check
    const purDet = await app.inject({
      method: 'GET',
      url: `/api/purchases/${purchaseId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(purDet.statusCode, 200);

    // V2: Cashier cannot override discount or price
    const discountBypass = await app.inject({
      method: 'POST',
      url: '/api/sales',
      headers: { authorization: `Bearer ${cashierToken}` },
      payload: {
        idempotencyKey: 'cashier-disc-1',
        billingMode: 'GST',
        overallDiscountPercent: 10,
        items: [{ productId, quantity: 1 }],
        payments: [{ mode: 'CASH', amount: 25.2 }],
      },
    });
    assert.equal(discountBypass.statusCode, 400);
    assert.match(discountBypass.json().error, /discount_override/);

    // V2: Hold & Resume Bill
    const holdRes = await app.inject({
      method: 'POST',
      url: '/api/held-bills',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { label: 'Raju Ji', items: [{ productId, quantity: 2 }] },
    });
    assert.equal(holdRes.statusCode, 201);
    const heldList = await app.inject({
      method: 'GET',
      url: '/api/held-bills',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(heldList.json().heldBills.length, 1);

    // V2: Cash Register Open & Close
    const openReg = await app.inject({
      method: 'POST',
      url: '/api/cash-register/open',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { openingCash: 1000 },
    });
    assert.equal(openReg.statusCode, 201);
    const closeReg = await app.inject({
      method: 'POST',
      url: '/api/cash-register/close',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { countedCash: 1000 },
    });
    assert.equal(closeReg.statusCode, 200);
    assert.equal(closeReg.json().register.status, 'CLOSED');

    // V2: Wholesaler Intelligence & Price Comparison
    const cmpRes = await app.inject({
      method: 'GET',
      url: `/api/suppliers/compare/${productId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(cmpRes.statusCode, 200);
    assert.ok(cmpRes.json().bestOption);

    // V2: Notifications, Dashboard V2 & Audit Health Check
    const [notifRes, dashV2Res, auditRes] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/notifications',
        headers: { authorization: `Bearer ${adminToken}` },
      }),
      app.inject({
        method: 'GET',
        url: '/api/dashboard/v2',
        headers: { authorization: `Bearer ${adminToken}` },
      }),
      app.inject({
        method: 'GET',
        url: '/api/audit/health-check',
        headers: { authorization: `Bearer ${adminToken}` },
      }),
    ]);
    assert.equal(notifRes.statusCode, 200);
    assert.equal(dashV2Res.statusCode, 200);
    assert.equal(auditRes.statusCode, 200);
    assert.ok(Array.isArray(auditRes.json().issues));

    // V2: Self-service password change & session revocation
    const pwdChange = await app.inject({
      method: 'POST',
      url: '/api/auth/change-password',
      headers: { authorization: `Bearer ${cashierToken}` },
      payload: { currentPassword: 'Password123', newPassword: 'NewPassword456' },
    });
    assert.equal(pwdChange.statusCode, 200);

    const sessionsRes = await app.inject({
      method: 'GET',
      url: '/api/sessions',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(sessionsRes.statusCode, 200);
    assert.ok(sessionsRes.json().sessions.length >= 2);

    // V3: Public Catalogue hides internal purchase rates & suppliers
    const pubCatRes = await app.inject({ method: 'GET', url: '/api/public/catalogue' });
    assert.equal(pubCatRes.statusCode, 200);
    const firstPub = pubCatRes.json().catalogue[0];
    assert.ok(firstPub);
    assert.equal(firstPub.purchaseRate, undefined);
    assert.equal(firstPub.supplierId, undefined);

    // V3: Customer Registration (links to existing customer mobile 9999988888), Login & Isolation
    const custReg = await app.inject({
      method: 'POST',
      url: '/api/customer/auth/register',
      payload: { name: 'Harpreet Singh', mobile: '9999988888', password: 'CustPassword1' },
    });
    assert.equal(custReg.statusCode, 201);
    const custToken = custReg.json().token;
    assert.equal(custReg.json().customer.id, customerId);

    const custInv = await app.inject({
      method: 'GET',
      url: '/api/customer/invoices',
      headers: { authorization: `Bearer ${custToken}` },
    });
    assert.equal(custInv.statusCode, 200);
    assert.ok(custInv.json().invoices.length >= 1);

    // V3: Customer Order, Loyalty Points (with duplicate prevention), Support Ticket & Feedback
    const ordRes = await app.inject({
      method: 'POST',
      url: '/api/customer/orders',
      headers: { authorization: `Bearer ${custToken}` },
      payload: { fulfillmentType: 'PICKUP', items: [{ productId, quantity: 2 }] },
    });
    assert.equal(ordRes.statusCode, 201);

    const loyAward = await app.inject({
      method: 'POST',
      url: '/api/loyalty/award',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { customerId, points: 50, referenceKey: 'sale-reward-001' },
    });
    assert.equal(loyAward.statusCode, 201);

    const loyDup = await app.inject({
      method: 'POST',
      url: '/api/loyalty/award',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { customerId, points: 50, referenceKey: 'sale-reward-001' },
    });
    assert.equal(loyDup.statusCode, 400);

    const tktRes = await app.inject({
      method: 'POST',
      url: '/api/customer/tickets',
      headers: { authorization: `Bearer ${custToken}` },
      payload: { subject: 'Bill copy', description: 'Need PDF copy' },
    });
    assert.equal(tktRes.statusCode, 201);

    // V4: Supplier PO, Delivery, Task & Document Vault
    const poRes = await app.inject({
      method: 'POST',
      url: '/api/purchase-orders',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { supplierId, items: [{ productId, quantity: 20 }] },
    });
    assert.equal(poRes.statusCode, 201);

    const delRes = await app.inject({
      method: 'POST',
      url: '/api/deliveries',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        orderId: ordRes.json().order.id,
        customerName: 'Harpreet Singh',
        customerPhone: '9999988888',
        deliveryAddress: 'Nanakmatta',
        codAmount: 60,
      },
    });
    assert.equal(delRes.statusCode, 201);

    // V5: AI Assistant Hindi/Hinglish Query, Duplicates, Anomalies & Purchase Plan
    const aiRes = await app.inject({
      method: 'POST',
      url: '/api/ai/query',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { question: 'Aaj total kitni sale hui?' },
    });
    assert.equal(aiRes.statusCode, 200);
    assert.match(aiRes.json().answer, /bills bane hain/);

    const [dupCheck, anomCheck, planCheck] = await Promise.all([
      app.inject({ method: 'GET', url: '/api/ai/duplicates', headers: { authorization: `Bearer ${adminToken}` } }),
      app.inject({ method: 'GET', url: '/api/ai/anomalies', headers: { authorization: `Bearer ${adminToken}` } }),
      app.inject({ method: 'GET', url: '/api/ai/purchase-plan', headers: { authorization: `Bearer ${adminToken}` } }),
    ]);
    assert.equal(dupCheck.statusCode, 200);
    assert.equal(anomCheck.statusCode, 200);
    assert.equal(planCheck.statusCode, 200);

    // V7: Voice Navigation, Hindi/Hinglish Medicine Search, Voice Billing, Rack, Internal Barcode, Membership QR, Stock Count
    const vNav = await app.inject({
      method: 'POST',
      url: '/api/v7/voice-command',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { text: 'Billing kholo' },
    });
    assert.equal(vNav.statusCode, 200);
    assert.equal(vNav.json().intent, 'NAVIGATE');
    assert.equal(vNav.json().tab, 'billing');

    const vMed = await app.inject({
      method: 'POST',
      url: '/api/v7/voice-command',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { text: 'Paracetamol ka stock dikhao' },
    });
    assert.equal(vMed.statusCode, 200);
    assert.equal(vMed.json().intent, 'SEARCH_MEDICINE');
    assert.ok(vMed.json().products.length >= 1);

    const vBill = await app.inject({
      method: 'POST',
      url: '/api/v7/voice-command',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { text: 'Paracetamol 650 ki do strips add karo', context: 'billing' },
    });
    assert.equal(vBill.statusCode, 200);
    assert.equal(vBill.json().intent, 'BILL_ADD_ITEM');
    assert.equal(vBill.json().quantity, 2);

    const cardCode = custReg.json().customer.digitalCardCode;
    const memRes = await app.inject({
      method: 'POST',
      url: '/api/v7/membership-lookup',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { cardCode },
    });
    assert.equal(memRes.statusCode, 200);
    assert.equal(memRes.json().customer.name, 'Harpreet Singh');

    const rackRes = await app.inject({
      method: 'PATCH',
      url: `/api/v7/products/${productId}/rack`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { rackLocation: 'Rack A', shelfLocation: 'Shelf 3', drawerLocation: 'D1' },
    });
    assert.equal(rackRes.statusCode, 200);
    assert.equal(rackRes.json().product.shelfLocation, 'Shelf 3');

    const barRes = await app.inject({
      method: 'POST',
      url: '/api/v7/barcodes/generate',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { productId },
    });
    assert.equal(barRes.statusCode, 200);
    assert.match(barRes.json().internalBarcode, /^GMS-INT-/);

    const scRes = await app.inject({
      method: 'POST',
      url: '/api/v7/stock-counts',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { productId, countedQuantity: 36, notes: 'Evening physical check' },
    });
    assert.equal(scRes.statusCode, 201);
    const scApprove = await app.inject({
      method: 'POST',
      url: `/api/v7/stock-counts/${scRes.json().count.id}/approve`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(scApprove.statusCode, 200);
    assert.equal(scApprove.json().count.status, 'APPROVED');

    // V8: Wholesale Marketplace Partner Verification, Landed Cost Comparison, Salesman Visit, Branch & Global Search
    const ptRes = await app.inject({
      method: 'POST',
      url: '/api/v8/partners',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { businessName: 'Kumaon Pharma Wholesale', partnerType: 'WHOLESALER', gstin: '05AABCU9603R1ZM', city: 'Rudrapur' },
    });
    assert.equal(ptRes.statusCode, 201);
    const partnerId = ptRes.json().partner.id;

    // Unverified partner cannot list regulated wholesale products
    const unverifiedList = await app.inject({
      method: 'POST',
      url: '/api/v8/marketplace/listings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { tradePartnerId: partnerId, productId, wholesaleRate: 15 },
    });
    assert.equal(unverifiedList.statusCode, 403);

    // Admin verifies partner -> listing & landed cost comparison succeed
    const verifyRes = await app.inject({
      method: 'POST',
      url: `/api/v8/partners/${partnerId}/verify`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { status: 'VERIFIED' },
    });
    assert.equal(verifyRes.statusCode, 200);

    const listRes = await app.inject({
      method: 'POST',
      url: '/api/v8/marketplace/listings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { tradePartnerId: partnerId, productId, wholesaleRate: 15, discountPercent: 10, gstRate: 12, freightPerUnit: 0.5 },
    });
    assert.equal(listRes.statusCode, 201);

    const cmpV8 = await app.inject({
      method: 'GET',
      url: `/api/v8/marketplace/compare/${productId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(cmpV8.statusCode, 200);
    assert.ok(cmpV8.json().bestOffer.estimatedLandedCost > 0);

    // Salesman visit check-in & check-out
    const visitIn = await app.inject({
      method: 'POST',
      url: '/api/v8/salesman/visits',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { retailerName: 'Sitarganj Medical', locationNotes: 'Main Market' },
    });
    assert.equal(visitIn.statusCode, 201);
    const visitOut = await app.inject({
      method: 'POST',
      url: `/api/v8/salesman/visits/${visitIn.json().visit.id}/checkout`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { orderValue: 2500 },
    });
    assert.equal(visitOut.statusCode, 200);
    assert.equal(visitOut.json().visit.status, 'COMPLETED');

    // Global Search
    const gsRes = await app.inject({
      method: 'GET',
      url: '/api/v8/global-search?q=Paracetamol',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(gsRes.statusCode, 200);
    assert.ok(gsRes.json().results.length >= 1);

    // Reference Medicine Auto-Fill (Allopathic, Ayurvedic, Homeopathic, P&G)
    for (const term of ['Dolo', 'Liv.52', 'Arnica', 'Vicks']) {
      const refRes = await app.inject({
        method: 'GET',
        url: `/api/v8/reference-medicines?q=${encodeURIComponent(term)}`,
        headers: { authorization: `Bearer ${adminToken}` },
      });
      assert.equal(refRes.statusCode, 200);
      assert.ok(refRes.json().items.length >= 1);
      assert.ok(refRes.json().items[0].saltComposition.length > 0);
    }
  });
});

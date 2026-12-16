import {
  pgTable,
  uuid,
  text,
  integer,
  numeric,
  boolean,
  timestamp,
  date,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

// 1. Users, Roles, Permissions & Sessions
export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull().default(''),
  defaultPermissions: jsonb('default_permissions').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const permissions = pgTable('permissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').notNull().default(''),
});

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  username: text('username').notNull().unique(),
  fullName: text('full_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('CASHIER'),
  customPermissions: jsonb('custom_permissions').$type<string[] | null>(),
  phone: text('phone').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const userSessions = pgTable(
  'user_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    deviceName: text('device_name').notNull().default('Unknown Device'),
    deviceType: text('device_type').notNull().default('unknown'),
    ipAddress: text('ip_address').notNull().default(''),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_user_sessions_user').on(t.userId)],
);

export const devices = pgTable('devices', {
  id: uuid('id').defaultRandom().primaryKey(),
  deviceName: text('device_name').notNull(),
  deviceType: text('device_type').notNull().default('unknown'),
  lastIp: text('last_ip').notNull().default(''),
  lastUserId: uuid('last_user_id').references(() => users.id),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 2. Store Profile & Google Business Integration
export const storeSettings = pgTable('store_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  businessName: text('business_name').notNull().default('GYAN MEDICAL STORE'),
  shopNumber: text('shop_number').notNull().default('Shop No. 51'),
  locality: text('locality').notNull().default('Gurudwara Road'),
  city: text('city').notNull().default('Nanakmatta'),
  district: text('district').notNull().default('Udham Singh Nagar'),
  state: text('state').notNull().default('Uttarakhand'),
  country: text('country').notNull().default('India'),
  postalCode: text('postal_code').notNull().default(''),
  phone: text('phone').notNull().default(''),
  whatsapp: text('whatsapp').notNull().default(''),
  email: text('email').notNull().default(''),
  gstin: text('gstin').notNull().default(''),
  drugLicence: text('drug_licence').notNull().default(''),
  openingHours: text('opening_hours').notNull().default(''),
  logoDataUrl: text('logo_data_url').notNull().default(''),
  upiId: text('upi_id').notNull().default(''),
  upiName: text('upi_name').notNull().default('GYAN MEDICAL STORE'),
  upiQrDataUrl: text('upi_qr_data_url').notNull().default(''),
  invoiceFooterMessage: text('invoice_footer_message')
    .notNull()
    .default('Thank you for choosing us!'),
  gstInvoicePrefix: text('gst_invoice_prefix').notNull().default('GMS-GST-'),
  nonGstInvoicePrefix: text('non_gst_invoice_prefix').notNull().default('GMS-'),
  defaultPrintFormat: text('default_print_format').notNull().default('80MM'),
  allowNegativeStock: boolean('allow_negative_stock').notNull().default(false),
  nearExpiryAlertDays: integer('near_expiry_alert_days').notNull().default(90),
  defaultBillingMode: text('default_billing_mode').notNull().default('GST'),
  simpleModeDefault: boolean('simple_mode_default').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const googleBusinessSettings = pgTable('google_business_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  profileName: text('profile_name').notNull().default('GYAN MEDICAL STORE'),
  mapsListingUrl: text('maps_listing_url').notNull().default(''),
  directionsUrl: text('directions_url').notNull().default(''),
  reviewUrl: text('review_url').notNull().default(''),
  websiteUrl: text('website_url').notNull().default(''),
  businessPhone: text('business_phone').notNull().default(''),
  placeId: text('place_id').notNull().default(''),
  locationIdentifier: text('location_identifier').notNull().default(''),
  profileStatus: text('profile_status').notNull().default('ACTIVE'),
  reviewQrDataUrl: text('review_qr_data_url').notNull().default(''),
  reviewReminderMessage: text('review_reminder_message')
    .notNull()
    .default(
      'Thank you for shopping at GYAN MEDICAL STORE!\n\nWe value your feedback.\n\nPlease share your experience by reviewing us on Google.\n\nYour feedback helps us serve you better.',
    ),
  showReviewQrOnInvoice: boolean('show_review_qr_on_invoice').notNull().default(true),
  oauthClientId: text('oauth_client_id').notNull().default(''),
  oauthClientSecret: text('oauth_client_secret').notNull().default(''),
  oauthConnected: boolean('oauth_connected').notNull().default(false),
  oauthAccountEmail: text('oauth_account_email').notNull().default(''),
  oauthAccessTokenEnc: text('oauth_access_token_enc').notNull().default(''),
  oauthRefreshTokenEnc: text('oauth_refresh_token_enc').notNull().default(''),
  oauthTokenExpiry: timestamp('oauth_token_expiry', { withTimezone: true }),
  lastCheckAt: timestamp('last_check_at', { withTimezone: true }),
  lastError: text('last_error').notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const applicationSettings = pgTable('application_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 3. Medicine Master & Catalog
export const categories = pgTable('categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const manufacturers = pgTable('manufacturers', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const productTaxProfiles = pgTable('product_tax_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  hsnCode: text('hsn_code').notNull().default('3004'),
  gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('12.00'),
});

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    genericName: text('generic_name').notNull().default(''),
    brand: text('brand').notNull().default(''),
    saltComposition: text('salt_composition').notNull().default(''),
    manufacturerId: uuid('manufacturer_id').references(() => manufacturers.id),
    manufacturerName: text('manufacturer_name').notNull().default(''),
    categoryId: uuid('category_id').references(() => categories.id),
    categoryName: text('category_name').notNull().default('Allopathic'),
    dosageForm: text('dosage_form').notNull().default('Tablet'),
    strength: text('strength').notNull().default(''),
    packSize: text('pack_size').notNull().default('10 Tabs'),
    unit: text('unit').notNull().default('Strip'),
    hsnCode: text('hsn_code').notNull().default('3004'),
    gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('12.00'),
    barcode: text('barcode').notNull().default(''),
    internalBarcode: text('internal_barcode').notNull().default(''),
    rackLocation: text('rack_location').notNull().default(''),
    shelfLocation: text('shelf_location').notNull().default(''),
    drawerLocation: text('drawer_location').notNull().default(''),
    minStock: integer('min_stock').notNull().default(10),
    maxStock: integer('max_stock').notNull().default(500),
    reorderLevel: integer('reorder_level').notNull().default(15),
    defaultDiscountPercent: numeric('default_discount_percent', { precision: 5, scale: 2 })
      .notNull()
      .default('0.00'),
    mrp: numeric('mrp', { precision: 12, scale: 2 }).notNull().default('0.00'),
    scheduleType: text('schedule_type').notNull().default('NONE'),
    prescriptionRequired: boolean('prescription_required').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_products_name').on(t.name),
    index('idx_products_generic').on(t.genericName),
    index('idx_products_barcode').on(t.barcode),
  ],
);

// 4. Suppliers & Purchases
export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyName: text('company_name').notNull(),
    supplierName: text('supplier_name').notNull(),
    contactPerson: text('contact_person').notNull().default(''),
    phone: text('phone').notNull().default(''),
    whatsapp: text('whatsapp').notNull().default(''),
    email: text('email').notNull().default(''),
    address: text('address').notNull().default(''),
    gstin: text('gstin').notNull().default(''),
    drugLicence: text('drug_licence').notNull().default(''),
    openingBalance: numeric('opening_balance', { precision: 14, scale: 2 }).notNull().default('0.00'),
    paymentTermsDays: integer('payment_terms_days').notNull().default(30),
    creditLimit: numeric('credit_limit', { precision: 14, scale: 2 }).notNull().default('0.00'),
    outstandingBalance: numeric('outstanding_balance', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_suppliers_company').on(t.companyName)],
);

export const purchases = pgTable(
  'purchases',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    purchaseNumber: text('purchase_number').notNull().unique(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id),
    supplierInvoiceNumber: text('supplier_invoice_number').notNull(),
    purchaseDate: date('purchase_date').notNull(),
    subtotalAmount: numeric('subtotal_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    additionalCharges: numeric('additional_charges', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    paidAmount: numeric('paid_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    balanceAmount: numeric('balance_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    paymentStatus: text('payment_status').notNull().default('UNPAID'),
    notes: text('notes').notNull().default(''),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_supplier_invoice').on(t.supplierId, t.supplierInvoiceNumber),
    index('idx_purchases_date').on(t.purchaseDate),
  ],
);

// 5. Batches (FEFO Inventory)
export const batches = pgTable(
  'batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    supplierId: uuid('supplier_id').references(() => suppliers.id),
    purchaseId: uuid('purchase_id').references(() => purchases.id),
    batchNumber: text('batch_number').notNull(),
    mfgDate: text('mfg_date').notNull().default(''),
    expiryDate: date('expiry_date').notNull(),
    receivedQuantity: integer('received_quantity').notNull().default(0),
    freeQuantity: integer('free_quantity').notNull().default(0),
    availableQuantity: integer('available_quantity').notNull().default(0),
    damagedQuantity: integer('damaged_quantity').notNull().default(0),
    quarantineQuantity: integer('quarantine_quantity').notNull().default(0),
    purchaseRate: numeric('purchase_rate', { precision: 12, scale: 2 }).notNull(),
    discountPercent: numeric('discount_percent', { precision: 5, scale: 2 })
      .notNull()
      .default('0.00'),
    gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('12.00'),
    landedCost: numeric('landed_cost', { precision: 12, scale: 2 }).notNull(),
    mrp: numeric('mrp', { precision: 12, scale: 2 }).notNull(),
    sellingPrice: numeric('selling_price', { precision: 12, scale: 2 }).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_batches_product_expiry').on(t.productId, t.expiryDate),
    index('idx_batches_expiry').on(t.expiryDate),
  ],
);

export const purchaseItems = pgTable('purchase_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  purchaseId: uuid('purchase_id')
    .notNull()
    .references(() => purchases.id, { onDelete: 'cascade' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  batchId: uuid('batch_id')
    .notNull()
    .references(() => batches.id),
  batchNumber: text('batch_number').notNull(),
  expiryDate: date('expiry_date').notNull(),
  quantity: integer('quantity').notNull(),
  freeQuantity: integer('free_quantity').notNull().default(0),
  returnedQuantity: integer('returned_quantity').notNull().default(0),
  purchaseRate: numeric('purchase_rate', { precision: 12, scale: 2 }).notNull(),
  discountPercent: numeric('discount_percent', { precision: 5, scale: 2 }).notNull().default('0.00'),
  gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('12.00'),
  taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
  mrp: numeric('mrp', { precision: 12, scale: 2 }).notNull(),
  sellingPrice: numeric('selling_price', { precision: 12, scale: 2 }).notNull(),
});

export const purchasePayments = pgTable('purchase_payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  supplierId: uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id),
  purchaseId: uuid('purchase_id').references(() => purchases.id),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  paymentMode: text('payment_mode').notNull(),
  reference: text('reference').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const supplierLedger = pgTable(
  'supplier_ledger',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id),
    entryType: text('entry_type').notNull(),
    referenceId: uuid('reference_id'),
    description: text('description').notNull(),
    debitAmount: numeric('debit_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    creditAmount: numeric('credit_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    balanceAfter: numeric('balance_after', { precision: 14, scale: 2 }).notNull(),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_supplier_ledger_supplier').on(t.supplierId)],
);

export const purchaseReturns = pgTable('purchase_returns', {
  id: uuid('id').defaultRandom().primaryKey(),
  returnNumber: text('return_number').notNull().unique(),
  purchaseId: uuid('purchase_id')
    .notNull()
    .references(() => purchases.id),
  supplierId: uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id),
  reason: text('reason').notNull(),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const purchaseReturnItems = pgTable('purchase_return_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  purchaseReturnId: uuid('purchase_return_id')
    .notNull()
    .references(() => purchaseReturns.id, { onDelete: 'cascade' }),
  purchaseItemId: uuid('purchase_item_id')
    .notNull()
    .references(() => purchaseItems.id),
  batchId: uuid('batch_id')
    .notNull()
    .references(() => batches.id),
  quantity: integer('quantity').notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
});

// 6. Customers & Sales (POS Billing)
export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    mobile: text('mobile').notNull().default(''),
    whatsapp: text('whatsapp').notNull().default(''),
    email: text('email').notNull().default(''),
    address: text('address').notNull().default(''),
    openingBalance: numeric('opening_balance', { precision: 14, scale: 2 }).notNull().default('0.00'),
    creditLimit: numeric('credit_limit', { precision: 14, scale: 2 }).notNull().default('5000.00'),
    outstandingBalance: numeric('outstanding_balance', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    notes: text('notes').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_customers_mobile').on(t.mobile)],
);

export const invoiceSequences = pgTable('invoice_sequences', {
  code: text('code').primaryKey(),
  prefix: text('prefix').notNull(),
  lastNumber: integer('last_number').notNull().default(0),
});

export const sales = pgTable(
  'sales',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    billingMode: text('billing_mode').notNull().default('GST'),
    isInterstate: boolean('is_interstate').notNull().default(false),
    customerId: uuid('customer_id').references(() => customers.id),
    customerName: text('customer_name').notNull().default('Walk-in Customer'),
    customerPhone: text('customer_phone').notNull().default(''),
    doctorName: text('doctor_name').notNull().default(''),
    prescriptionNumber: text('prescription_number').notNull().default(''),
    subtotalAmount: numeric('subtotal_amount', { precision: 14, scale: 2 }).notNull(),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    taxableAmount: numeric('taxable_amount', { precision: 14, scale: 2 }).notNull(),
    cgstAmount: numeric('cgst_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    sgstAmount: numeric('sgst_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    igstAmount: numeric('igst_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
    paidAmount: numeric('paid_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    creditAmount: numeric('credit_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    costOfGoodsSold: numeric('cost_of_goods_sold', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    status: text('status').notNull().default('COMPLETED'),
    cancelReason: text('cancel_reason').notNull().default(''),
    notes: text('notes').notNull().default(''),
    storeSnapshot: jsonb('store_snapshot').notNull().default({}),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_sales_created_at').on(t.createdAt),
    index('idx_sales_customer').on(t.customerId),
  ],
);

export const saleItems = pgTable('sale_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  saleId: uuid('sale_id')
    .notNull()
    .references(() => sales.id, { onDelete: 'cascade' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  batchId: uuid('batch_id')
    .notNull()
    .references(() => batches.id),
  productName: text('product_name').notNull(),
  batchNumber: text('batch_number').notNull(),
  expiryDate: date('expiry_date').notNull(),
  hsnCode: text('hsn_code').notNull().default('3004'),
  quantity: integer('quantity').notNull(),
  returnedQuantity: integer('returned_quantity').notNull().default(0),
  mrp: numeric('mrp', { precision: 12, scale: 2 }).notNull(),
  sellingPrice: numeric('selling_price', { precision: 12, scale: 2 }).notNull(),
  landedCost: numeric('landed_cost', { precision: 12, scale: 2 }).notNull(),
  discountPercent: numeric('discount_percent', { precision: 5, scale: 2 }).notNull().default('0.00'),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('0.00'),
  taxableAmount: numeric('taxable_amount', { precision: 12, scale: 2 }).notNull(),
  cgstAmount: numeric('cgst_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  sgstAmount: numeric('sgst_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  igstAmount: numeric('igst_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
});

export const salePayments = pgTable('sale_payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  saleId: uuid('sale_id').references(() => sales.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').references(() => customers.id),
  paymentMode: text('payment_mode').notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  reference: text('reference').notNull().default(''),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const customerLedger = pgTable(
  'customer_ledger',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    entryType: text('entry_type').notNull(),
    referenceId: uuid('reference_id'),
    description: text('description').notNull(),
    debitAmount: numeric('debit_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    creditAmount: numeric('credit_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    balanceAfter: numeric('balance_after', { precision: 14, scale: 2 }).notNull(),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_customer_ledger_customer').on(t.customerId)],
);

export const salesReturns = pgTable('sales_returns', {
  id: uuid('id').defaultRandom().primaryKey(),
  returnNumber: text('return_number').notNull().unique(),
  saleId: uuid('sale_id')
    .notNull()
    .references(() => sales.id),
  customerId: uuid('customer_id').references(() => customers.id),
  reason: text('reason').notNull(),
  refundMode: text('refund_mode').notNull().default('CASH'),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const salesReturnItems = pgTable('sales_return_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  salesReturnId: uuid('sales_return_id')
    .notNull()
    .references(() => salesReturns.id, { onDelete: 'cascade' }),
  saleItemId: uuid('sale_item_id')
    .notNull()
    .references(() => saleItems.id),
  batchId: uuid('batch_id')
    .notNull()
    .references(() => batches.id),
  quantity: integer('quantity').notNull(),
  condition: text('condition').notNull().default('RESELLABLE'),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
});

// 7. Stock Movements & Adjustments
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id),
    movementType: text('movement_type').notNull(),
    quantityChange: integer('quantity_change').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    referenceType: text('reference_type').notNull().default(''),
    referenceId: uuid('reference_id'),
    notes: text('notes').notNull().default(''),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_stock_movements_product').on(t.productId)],
);

export const stockAdjustments = pgTable('stock_adjustments', {
  id: uuid('id').defaultRandom().primaryKey(),
  batchId: uuid('batch_id')
    .notNull()
    .references(() => batches.id),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  adjustmentType: text('adjustment_type').notNull(),
  quantity: integer('quantity').notNull(),
  reason: text('reason').notNull(),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 8. Accounting, Expenses & Financial Transactions
export const expenseCategories = pgTable('expense_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
});

export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    category: text('category').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    paymentMode: text('payment_mode').notNull().default('CASH'),
    expenseDate: date('expense_date').notNull(),
    description: text('description').notNull(),
    reference: text('reference').notNull().default(''),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_expenses_date').on(t.expenseDate)],
);

export const financialTransactions = pgTable(
  'financial_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    txnType: text('txn_type').notNull(),
    direction: text('direction').notNull(), // INFLOW | OUTFLOW
    paymentMode: text('payment_mode').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    referenceType: text('reference_type').notNull().default(''),
    referenceId: uuid('reference_id'),
    description: text('description').notNull(),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_fin_txn_created').on(t.createdAt)],
);

// 9. Audit, Backups & Offline Sync
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id),
    username: text('username').notNull().default('system'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull().default(''),
    details: jsonb('details').notNull().default({}),
    ipAddress: text('ip_address').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_audit_created').on(t.createdAt)],
);

export const backups = pgTable('backups', {
  id: uuid('id').defaultRandom().primaryKey(),
  filename: text('filename').notNull(),
  filePath: text('file_path').notNull(),
  backupType: text('backup_type').notNull().default('MANUAL'),
  sizeBytes: integer('size_bytes').notNull().default(0),
  checksum: text('checksum').notNull().default(''),
  encrypted: boolean('encrypted').notNull().default(false),
  verified: boolean('verified').notNull().default(false),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const offlineOutbox = pgTable('offline_outbox', {
  id: uuid('id').defaultRandom().primaryKey(),
  deviceId: text('device_id').notNull(),
  operationType: text('operation_type').notNull(),
  payload: jsonb('payload').notNull(),
  status: text('status').notNull().default('PENDING'),
  errorMessage: text('error_message').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const syncConflicts = pgTable('sync_conflicts', {
  id: uuid('id').defaultRandom().primaryKey(),
  deviceId: text('device_id').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  clientPayload: jsonb('client_payload').notNull(),
  serverPayload: jsonb('server_payload').notNull(),
  resolution: text('resolution').notNull().default('PENDING'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 10. V2.0 Tables (Additive, Non-Destructive)
export const heldBills = pgTable('held_bills', {
  id: uuid('id').defaultRandom().primaryKey(),
  label: text('label').notNull(),
  customerId: uuid('customer_id').references(() => customers.id),
  walkInName: text('walk_in_name').notNull().default('Walk-in Customer'),
  walkInPhone: text('walk_in_phone').notNull().default(''),
  billingMode: text('billing_mode').notNull().default('GST'),
  overallDiscountPercent: numeric('overall_discount_percent', { precision: 5, scale: 2 })
    .notNull()
    .default('0.00'),
  itemsJson: jsonb('items_json').$type<unknown[]>().notNull().default([]),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const cashRegisters = pgTable('cash_registers', {
  id: uuid('id').defaultRandom().primaryKey(),
  registerDate: date('register_date').notNull(),
  openingCash: numeric('opening_cash', { precision: 14, scale: 2 }).notNull().default('0.00'),
  expectedCash: numeric('expected_cash', { precision: 14, scale: 2 }).notNull().default('0.00'),
  countedCash: numeric('counted_cash', { precision: 14, scale: 2 }),
  difference: numeric('difference', { precision: 14, scale: 2 }),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('OPEN'),
  openedBy: uuid('opened_by').references(() => users.id),
  closedBy: uuid('closed_by').references(() => users.id),
  openedAt: timestamp('opened_at', { withTimezone: true }).defaultNow().notNull(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
});

export const communicationLogs = pgTable('communication_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerId: uuid('customer_id').references(() => customers.id),
  recipientName: text('recipient_name').notNull().default(''),
  recipientPhone: text('recipient_phone').notNull().default(''),
  channel: text('channel').notNull().default('WHATSAPP_WA_ME'),
  templateType: text('template_type').notNull().default('GENERAL'),
  messagePreview: text('message_preview').notNull(),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 11. V3.0 - V6.0 Ecosystem Tables (Additive, Non-Destructive)
export const branches = pgTable('branches', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  address: text('address').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const customerAccounts = pgTable('customer_accounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'cascade' }),
  mobile: text('mobile').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  digitalCardCode: text('digital_card_code').notNull().unique(),
  dateOfBirth: text('date_of_birth').notNull().default(''),
  whatsappConsent: boolean('whatsapp_consent').notNull().default(true),
  marketingConsent: boolean('marketing_consent').notNull().default(false),
  deletionRequestedAt: timestamp('deletion_requested_at', { withTimezone: true }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const customerSessions = pgTable('customer_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerAccountId: uuid('customer_account_id')
    .notNull()
    .references(() => customerAccounts.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const customerFavourites = pgTable('customer_favourites', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerAccountId: uuid('customer_account_id')
    .notNull()
    .references(() => customerAccounts.id, { onDelete: 'cascade' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const customerOrders = pgTable('customer_orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id),
  customerAccountId: uuid('customer_account_id').references(() => customerAccounts.id),
  fulfillmentType: text('fulfillment_type').notNull().default('PICKUP'), // PICKUP | DELIVERY
  deliveryAddress: text('delivery_address').notNull().default(''),
  instructions: text('instructions').notNull().default(''),
  prescriptionDataUrl: text('prescription_data_url').notNull().default(''),
  requiresPrescriptionReview: boolean('requires_prescription_review').notNull().default(false),
  status: text('status').notNull().default('PENDING'),
  estimatedTotal: numeric('estimated_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
  reviewedBy: uuid('reviewed_by').references(() => users.id),
  reviewNotes: text('review_notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const customerOrderItems = pgTable('customer_order_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => customerOrders.id, { onDelete: 'cascade' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  productName: text('product_name').notNull(),
  quantity: integer('quantity').notNull(),
  mrp: numeric('mrp', { precision: 12, scale: 2 }).notNull(),
});

export const loyaltyAccounts = pgTable('loyalty_accounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerId: uuid('customer_id')
    .notNull()
    .unique()
    .references(() => customers.id, { onDelete: 'cascade' }),
  pointsBalance: integer('points_balance').notNull().default(0),
  lifetimePoints: integer('lifetime_points').notNull().default(0),
  tier: text('tier').notNull().default('SILVER'),
  referralCode: text('referral_code').notNull().unique(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const loyaltyTransactions = pgTable('loyalty_transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  loyaltyAccountId: uuid('loyalty_account_id')
    .notNull()
    .references(() => loyaltyAccounts.id, { onDelete: 'cascade' }),
  txnType: text('txn_type').notNull(), // EARN | REDEEM | ADJUST
  pointsChange: integer('points_change').notNull(),
  referenceKey: text('reference_key').notNull().unique(),
  description: text('description').notNull(),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const customerSupportTickets = pgTable('customer_support_tickets', {
  id: uuid('id').defaultRandom().primaryKey(),
  ticketNumber: text('ticket_number').notNull().unique(),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id),
  category: text('category').notNull(),
  subject: text('subject').notNull(),
  description: text('description').notNull(),
  priority: text('priority').notNull().default('NORMAL'),
  status: text('status').notNull().default('OPEN'),
  assignedTo: uuid('assigned_to').references(() => users.id),
  resolution: text('resolution').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const customerFeedback = pgTable('customer_feedback', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerId: uuid('customer_id').references(() => customers.id),
  customerName: text('customer_name').notNull().default('Customer'),
  overallRating: integer('overall_rating').notNull(),
  billingRating: integer('billing_rating').notNull().default(5),
  cleanlinessRating: integer('cleanliness_rating').notNull().default(5),
  staffRating: integer('staff_rating').notNull().default(5),
  comments: text('comments').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const marketingCampaigns = pgTable('marketing_campaigns', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  segment: text('segment').notNull().default('ALL'),
  messageTemplate: text('message_template').notNull(),
  status: text('status').notNull().default('DRAFT'),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// V4.0 Supplier Portal, Delivery & Tasks & Document Vault
export const supplierPurchaseOrders = pgTable('supplier_purchase_orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  poNumber: text('po_number').notNull().unique(),
  supplierId: uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id),
  status: text('status').notNull().default('REQUESTED'),
  itemsJson: jsonb('items_json').$type<unknown[]>().notNull().default([]),
  expectedDeliveryDate: text('expected_delivery_date').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const supplierQuotations = pgTable('supplier_quotations', {
  id: uuid('id').defaultRandom().primaryKey(),
  supplierId: uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  quotedRate: numeric('quoted_rate', { precision: 12, scale: 2 }).notNull(),
  freeQuantity: integer('free_quantity').notNull().default(0),
  discountPercent: numeric('discount_percent', { precision: 5, scale: 2 }).notNull().default('0.00'),
  expiryDate: text('expiry_date').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const deliveryAssignments = pgTable('delivery_assignments', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => customerOrders.id),
  assignedUserId: uuid('assigned_user_id').references(() => users.id),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  deliveryAddress: text('delivery_address').notNull(),
  status: text('status').notNull().default('PACKING'),
  codAmount: numeric('cod_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
  codCollected: boolean('cod_collected').notNull().default(false),
  proofNotes: text('proof_notes').notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const staffTasks = pgTable('staff_tasks', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  assignedTo: uuid('assigned_to').references(() => users.id),
  dueDate: text('due_date').notNull().default(''),
  status: text('status').notNull().default('PENDING'),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const documentVault = pgTable('document_vault', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  referenceNumber: text('reference_number').notNull().default(''),
  fileDataUrl: text('file_data_url').notNull(),
  notes: text('notes').notNull().default(''),
  uploadedBy: uuid('uploaded_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 12. V7.0 Stock Counting & Camera Audit
export const stockCountSessions = pgTable('stock_count_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  batchId: uuid('batch_id').references(() => batches.id),
  systemQuantity: integer('system_quantity').notNull(),
  countedQuantity: integer('counted_quantity').notNull(),
  discrepancy: integer('discrepancy').notNull(),
  status: text('status').notNull().default('PROPOSED'), // PROPOSED | APPROVED | REJECTED
  notes: text('notes').notNull().default(''),
  countedBy: uuid('counted_by').references(() => users.id),
  approvedBy: uuid('approved_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 13. V8.0 Pharmaceutical Trade Network Tables
export const tradePartners = pgTable('trade_partners', {
  id: uuid('id').defaultRandom().primaryKey(),
  businessName: text('business_name').notNull(),
  partnerType: text('partner_type').notNull().default('WHOLESALER'), // WHOLESALER | DISTRIBUTOR | MANUFACTURER | RETAILER
  gstin: text('gstin').notNull().default(''),
  drugLicence: text('drug_licence').notNull().default(''),
  phone: text('phone').notNull().default(''),
  city: text('city').notNull().default(''),
  verificationStatus: text('verification_status').notNull().default('PENDING'), // PENDING | VERIFIED | REJECTED
  verifiedBy: uuid('verified_by').references(() => users.id),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const wholesaleListings = pgTable('wholesale_listings', {
  id: uuid('id').defaultRandom().primaryKey(),
  tradePartnerId: uuid('trade_partner_id')
    .notNull()
    .references(() => tradePartners.id, { onDelete: 'cascade' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  packSize: text('pack_size').notNull().default('10 Tabs'),
  wholesaleRate: numeric('wholesale_rate', { precision: 12, scale: 2 }).notNull(),
  discountPercent: numeric('discount_percent', { precision: 5, scale: 2 }).notNull().default('0.00'),
  gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('12.00'),
  freightPerUnit: numeric('freight_per_unit', { precision: 12, scale: 2 }).notNull().default('0.00'),
  moq: integer('moq').notNull().default(1),
  availableQuantity: integer('available_quantity').notNull().default(0),
  deliveryDays: integer('delivery_days').notNull().default(2),
  batchNumber: text('batch_number').notNull().default(''),
  expiryDate: text('expiry_date').notNull().default(''),
  validUntil: text('valid_until').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const salesmanVisits = pgTable('salesman_visits', {
  id: uuid('id').defaultRandom().primaryKey(),
  salesmanUserId: uuid('salesman_user_id').references(() => users.id),
  retailerName: text('retailer_name').notNull(),
  retailerPhone: text('retailer_phone').notNull().default(''),
  locationNotes: text('location_notes').notNull().default(''),
  notes: text('notes').notNull().default(''),
  orderValue: numeric('order_value', { precision: 14, scale: 2 }).notNull().default('0.00'),
  status: text('status').notNull().default('CHECKED_IN'), // CHECKED_IN | COMPLETED
  checkInAt: timestamp('check_in_at', { withTimezone: true }).defaultNow().notNull(),
  checkOutAt: timestamp('check_out_at', { withTimezone: true }),
});

export const branchTransfers = pgTable('branch_transfers', {
  id: uuid('id').defaultRandom().primaryKey(),
  fromBranchId: uuid('from_branch_id')
    .notNull()
    .references(() => branches.id),
  toBranchId: uuid('to_branch_id')
    .notNull()
    .references(() => branches.id),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  quantity: integer('quantity').notNull(),
  status: text('status').notNull().default('REQUESTED'), // REQUESTED | APPROVED | REJECTED
  requestedBy: uuid('requested_by').references(() => users.id),
  approvedBy: uuid('approved_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

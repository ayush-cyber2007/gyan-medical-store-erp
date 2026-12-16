import { z } from 'zod';
import { MEDICINE_CATEGORIES, EXPENSE_CATEGORIES, USER_ROLES, PERMISSIONS } from '@gyan/shared';

export const loginSchema = z.object({
  username: z.string().trim().min(2).max(64),
  password: z.string().min(4).max(128),
  deviceName: z.string().trim().max(100).optional(),
  deviceType: z.enum(['desktop', 'laptop', 'tablet', 'mobile', 'unknown']).optional(),
});

export const createUserSchema = z.object({
  username: z.string().trim().min(2).max(64).regex(/^[a-zA-Z0-9._-]+$/),
  fullName: z.string().trim().min(2).max(120),
  password: z.string().min(6).max(128),
  role: z.enum(USER_ROLES),
  phone: z.string().trim().max(20).optional().default(''),
  permissions: z.array(z.enum(PERMISSIONS)).optional(),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  role: z.enum(USER_ROLES).optional(),
  phone: z.string().trim().max(20).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(6).max(128).optional(),
  permissions: z.array(z.enum(PERMISSIONS)).optional(),
});

export const storeProfileSchema = z.object({
  businessName: z.string().trim().min(2).max(150),
  shopNumber: z.string().trim().max(50).default('Shop No. 51'),
  locality: z.string().trim().max(150).default('Gurudwara Road'),
  city: z.string().trim().min(2).max(100).default('Nanakmatta'),
  district: z.string().trim().max(100).default('Udham Singh Nagar'),
  state: z.string().trim().min(2).max(100).default('Uttarakhand'),
  country: z.string().trim().min(2).max(100).default('India'),
  postalCode: z.string().trim().max(20).default(''),
  phone: z.string().trim().max(25).default(''),
  whatsapp: z.string().trim().max(25).default(''),
  email: z.string().trim().max(120).default(''),
  gstin: z.string().trim().max(20).default(''),
  drugLicence: z.string().trim().max(120).default(''),
  openingHours: z.string().trim().max(200).default(''),
  logoDataUrl: z.string().max(500000).default(''),
  upiId: z.string().trim().max(100).default(''),
  upiName: z.string().trim().max(100).default('GYAN MEDICAL STORE'),
  upiQrDataUrl: z.string().max(500000).default(''),
  invoiceFooterMessage: z.string().trim().max(300).default('Thank you for choosing us!'),
  gstInvoicePrefix: z.string().trim().min(1).max(15).default('GMS-GST-'),
  nonGstInvoicePrefix: z.string().trim().min(1).max(15).default('GMS-'),
  defaultPrintFormat: z.enum(['A4', '80MM', '58MM']).default('80MM'),
  allowNegativeStock: z.boolean().default(false),
  nearExpiryAlertDays: z.number().int().min(7).max(365).default(90),
  defaultBillingMode: z.enum(['GST', 'NON_GST']).default('GST'),
  simpleModeDefault: z.boolean().default(true),
});

export const googleBusinessConfigSchema = z.object({
  profileName: z.string().trim().max(150).default('GYAN MEDICAL STORE'),
  mapsListingUrl: z.string().trim().max(500).default(''),
  directionsUrl: z.string().trim().max(500).default(''),
  reviewUrl: z.string().trim().max(500).default(''),
  websiteUrl: z.string().trim().max(500).default(''),
  businessPhone: z.string().trim().max(30).default(''),
  placeId: z.string().trim().max(120).default(''),
  locationIdentifier: z.string().trim().max(120).default(''),
  profileStatus: z.enum(['ACTIVE', 'UNVERIFIED', 'PENDING', 'NOT_CONFIGURED']).default('ACTIVE'),
  reviewQrDataUrl: z.string().max(500000).default(''),
  reviewReminderMessage: z.string().trim().max(1000).default(''),
  showReviewQrOnInvoice: z.boolean().default(true),
  oauthClientId: z.string().trim().max(250).default(''),
  oauthClientSecret: z.string().trim().max(250).default(''),
});

export const productSchema = z.object({
  name: z.string().trim().min(1).max(200),
  genericName: z.string().trim().max(200).default(''),
  brand: z.string().trim().max(150).default(''),
  saltComposition: z.string().trim().max(300).default(''),
  manufacturerName: z.string().trim().max(150).default(''),
  categoryName: z.enum(MEDICINE_CATEGORIES).default('Allopathic'),
  dosageForm: z.string().trim().max(80).default('Tablet'),
  strength: z.string().trim().max(80).default(''),
  packSize: z.string().trim().max(80).default('10 Tabs'),
  unit: z.string().trim().max(30).default('Strip'),
  hsnCode: z.string().trim().max(20).default('3004'),
  gstRate: z.number().min(0).max(28).default(12),
  barcode: z.string().trim().max(80).default(''),
  rackLocation: z.string().trim().max(50).default(''),
  minStock: z.number().int().min(0).default(10),
  maxStock: z.number().int().min(0).default(500),
  reorderLevel: z.number().int().min(0).default(15),
  defaultDiscountPercent: z.number().min(0).max(100).default(0),
  mrp: z.number().min(0).default(0),
  scheduleType: z.enum(['NONE', 'H', 'H1', 'X']).default('NONE'),
  prescriptionRequired: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const supplierSchema = z.object({
  companyName: z.string().trim().min(1).max(200),
  supplierName: z.string().trim().min(1).max(150),
  contactPerson: z.string().trim().max(120).default(''),
  phone: z.string().trim().max(25).default(''),
  whatsapp: z.string().trim().max(25).default(''),
  email: z.string().trim().max(120).default(''),
  address: z.string().trim().max(400).default(''),
  gstin: z.string().trim().max(20).default(''),
  drugLicence: z.string().trim().max(120).default(''),
  openingBalance: z.number().default(0),
  paymentTermsDays: z.number().int().min(0).max(365).default(30),
  creditLimit: z.number().min(0).default(0),
});

export const customerSchema = z.object({
  name: z.string().trim().min(1).max(150),
  mobile: z.string().trim().max(25).default(''),
  whatsapp: z.string().trim().max(25).default(''),
  email: z.string().trim().max(120).default(''),
  address: z.string().trim().max(400).default(''),
  openingBalance: z.number().default(0),
  creditLimit: z.number().min(0).default(5000),
  notes: z.string().trim().max(500).default(''),
});

export const purchaseItemSchema = z.object({
  productId: z.string().uuid(),
  batchNumber: z.string().trim().min(1).max(80),
  mfgDate: z.string().optional().default(''),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expiry date must be YYYY-MM-DD'),
  quantity: z.number().int().positive(),
  freeQuantity: z.number().int().min(0).default(0),
  purchaseRate: z.number().min(0),
  discountPercent: z.number().min(0).max(100).default(0),
  gstRate: z.number().min(0).max(28).default(12),
  mrp: z.number().positive(),
  sellingPrice: z.number().positive(),
});

export const createPurchaseSchema = z.object({
  supplierId: z.string().uuid(),
  supplierInvoiceNumber: z.string().trim().min(1).max(80),
  purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  additionalCharges: z.number().min(0).default(0),
  paidAmount: z.number().min(0).default(0),
  paymentMode: z.enum(['CASH', 'UPI', 'BANK', 'CREDIT']).default('CREDIT'),
  notes: z.string().trim().max(500).default(''),
  items: z.array(purchaseItemSchema).min(1),
});

export const saleItemInputSchema = z.object({
  productId: z.string().uuid(),
  batchId: z.string().uuid().optional(),
  quantity: z.number().int().positive(),
  discountPercent: z.number().min(0).max(100).default(0),
  sellingPriceOverride: z.number().positive().optional(),
});

export const paymentSplitSchema = z.object({
  mode: z.enum(['CASH', 'UPI', 'CARD', 'BANK', 'CREDIT']),
  amount: z.number().positive(),
  reference: z.string().trim().max(120).optional().default(''),
});

export const createSaleSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(128),
  billingMode: z.enum(['GST', 'NON_GST']).default('GST'),
  isInterstate: z.boolean().default(false),
  customerId: z.string().uuid().optional().nullable(),
  walkInName: z.string().trim().max(120).optional().default('Walk-in Customer'),
  walkInPhone: z.string().trim().max(25).optional().default(''),
  overallDiscountPercent: z.number().min(0).max(100).default(0),
  doctorName: z.string().trim().max(120).optional().default(''),
  prescriptionNumber: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
  items: z.array(saleItemInputSchema).min(1),
  payments: z.array(paymentSplitSchema).min(1),
});

export const salesReturnSchema = z.object({
  saleId: z.string().uuid(),
  reason: z.string().trim().min(2).max(300),
  refundMode: z.enum(['CASH', 'UPI', 'CREDIT_ADJUSTMENT']).default('CASH'),
  items: z
    .array(
      z.object({
        saleItemId: z.string().uuid(),
        quantity: z.number().int().positive(),
        condition: z.enum(['RESELLABLE', 'DAMAGED', 'QUARANTINE']).default('RESELLABLE'),
      }),
    )
    .min(1),
});

export const purchaseReturnSchema = z.object({
  purchaseId: z.string().uuid(),
  reason: z.string().trim().min(2).max(300),
  items: z
    .array(
      z.object({
        purchaseItemId: z.string().uuid(),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

export const stockAdjustmentSchema = z.object({
  batchId: z.string().uuid(),
  adjustmentType: z.enum(['INCREASE', 'DECREASE', 'DAMAGED', 'QUARANTINE', 'EXPIRED']),
  quantity: z.number().int().positive(),
  reason: z.string().trim().min(2).max(300),
});

export const expenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.number().positive(),
  paymentMode: z.enum(['CASH', 'UPI', 'BANK']).default('CASH'),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().trim().min(1).max(300),
  reference: z.string().trim().max(120).optional().default(''),
});

export const ledgerPaymentSchema = z.object({
  amount: z.number().positive(),
  paymentMode: z.enum(['CASH', 'UPI', 'CARD', 'BANK']),
  reference: z.string().trim().max(120).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
});

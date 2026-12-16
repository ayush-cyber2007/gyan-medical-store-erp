export const DEFAULT_STORE_IDENTITY = {
  businessName: 'GYAN MEDICAL STORE',
  shopNumber: 'Shop No. 51',
  locality: 'Gurudwara Road',
  city: 'Nanakmatta',
  district: 'Udham Singh Nagar',
  state: 'Uttarakhand',
  country: 'India',
  postalCode: '',
  phone: '',
  whatsapp: '',
  email: '',
  gstin: '',
  drugLicence: '',
  openingHours: '',
  upiId: '',
  upiName: 'GYAN MEDICAL STORE',
  googleMapsUrl: '',
  googleReviewUrl: '',
  invoiceFooterMessage: 'Thank you for choosing us!',
  reviewReminderMessage:
    'Thank you for shopping at GYAN MEDICAL STORE!\n\nWe value your feedback.\n\nPlease share your experience by reviewing us on Google.\n\nYour feedback helps us serve you better.',
} as const;

export const MEDICINE_CATEGORIES = [
  'Allopathic',
  'Generic',
  'Ethical',
  'Ayurvedic',
  'Homeopathic',
  'Veterinary',
  'Surgical',
  'Cosmetics',
  'Personal care',
  'Medical equipment',
  'Healthcare products',
  'Other products',
] as const;

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Salary',
  'Electricity',
  'Transport',
  'Maintenance',
  'Internet',
  'Miscellaneous',
] as const;

export const USER_ROLES = ['ADMIN', 'MANAGER', 'CASHIER', 'STAFF'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const PERMISSIONS = [
  'dashboard:view',
  'billing:create',
  'billing:cancel',
  'billing:discount_override',
  'billing:non_gst',
  'inventory:view',
  'inventory:manage',
  'purchase:view',
  'purchase:create',
  'purchase:return',
  'customers:view',
  'customers:manage',
  'suppliers:view',
  'suppliers:manage',
  'accounting:view',
  'accounting:manage',
  'reports:view',
  'settings:manage',
  'google:manage',
  'users:manage',
  'backup:manage',
  'schedule_drugs:dispense',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, Permission[]> = {
  ADMIN: [...PERMISSIONS],
  MANAGER: [
    'dashboard:view',
    'billing:create',
    'billing:cancel',
    'billing:discount_override',
    'billing:non_gst',
    'inventory:view',
    'inventory:manage',
    'purchase:view',
    'purchase:create',
    'purchase:return',
    'customers:view',
    'customers:manage',
    'suppliers:view',
    'suppliers:manage',
    'accounting:view',
    'accounting:manage',
    'reports:view',
    'schedule_drugs:dispense',
  ],
  CASHIER: [
    'dashboard:view',
    'billing:create',
    'inventory:view',
    'customers:view',
    'customers:manage',
  ],
  STAFF: ['dashboard:view', 'inventory:view', 'customers:view'],
};

export type ConnectionStatus = 'connected' | 'reconnecting' | 'offline' | 'draft';

export interface SyncEvent {
  type:
    | 'sale:created'
    | 'sale:cancelled'
    | 'sale:returned'
    | 'purchase:created'
    | 'purchase:returned'
    | 'inventory:updated'
    | 'customer:updated'
    | 'supplier:updated'
    | 'expense:created'
    | 'settings:updated'
    | 'ping';
  timestamp: string;
  actorId?: string;
  entityId?: string;
  summary?: string;
}

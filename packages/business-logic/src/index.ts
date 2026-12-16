export interface BatchCandidate {
  id: string;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD
  availableQuantity: number;
  sellingPrice: number;
  mrp: number;
  landedCost: number;
  isActive: boolean;
}

export interface BatchAllocation {
  batch: BatchCandidate;
  quantity: number;
}

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function isBatchExpired(expiryDateIso: string, todayIso: string): boolean {
  return expiryDateIso <= todayIso;
}

export function allocateBatchesFEFO(
  candidates: BatchCandidate[],
  requestedQuantity: number,
  todayIso: string,
  preferredBatchId?: string,
): BatchAllocation[] {
  if (requestedQuantity <= 0) {
    throw new Error('Requested quantity must be positive');
  }

  const eligible = candidates
    .filter((b) => b.isActive && b.availableQuantity > 0 && !isBatchExpired(b.expiryDate, todayIso))
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  if (preferredBatchId) {
    const preferred = eligible.find((b) => b.id === preferredBatchId);
    if (!preferred) {
      const exactMatch = candidates.find((b) => b.id === preferredBatchId);
      if (exactMatch && isBatchExpired(exactMatch.expiryDate, todayIso)) {
        throw new Error(`Batch ${exactMatch.batchNumber} is expired and cannot be sold`);
      }
      throw new Error('Selected batch has insufficient or unavailable stock');
    }
    if (preferred.availableQuantity < requestedQuantity) {
      throw new Error(
        `Batch ${preferred.batchNumber} only has ${preferred.availableQuantity} units available`,
      );
    }
    return [{ batch: preferred, quantity: requestedQuantity }];
  }

  const allocations: BatchAllocation[] = [];
  let remaining = requestedQuantity;

  for (const batch of eligible) {
    if (remaining <= 0) break;
    const take = Math.min(batch.availableQuantity, remaining);
    allocations.push({ batch, quantity: take });
    remaining -= take;
  }

  if (remaining > 0) {
    const availableTotal = eligible.reduce((sum, b) => sum + b.availableQuantity, 0);
    throw new Error(
      `Insufficient non-expired stock. Requested: ${requestedQuantity}, Available: ${availableTotal}`,
    );
  }

  return allocations;
}

export interface SaleLineCalculationInput {
  quantity: number;
  sellingPrice: number;
  landedCost: number;
  itemDiscountPercent: number;
  overallDiscountPercent: number;
  gstRate: number;
  billingMode: 'GST' | 'NON_GST';
  isInterstate: boolean;
}

export interface SaleLineCalculationResult {
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  cogs: number;
}

/**
 * Pharmacy retail MRP/selling price in India is inclusive of GST.
 * In GST mode, taxable value is extracted from the discounted line total:
 * taxable = lineTotal / (1 + gstRate / 100), and GST = lineTotal - taxable.
 * In NON_GST mode, no GST breakdown is charged/shown on the receipt.
 */
export function calculateSaleLine(input: SaleLineCalculationInput): SaleLineCalculationResult {
  const grossAmount = round2(input.quantity * input.sellingPrice);
  const afterItemDisc = round2(grossAmount * (1 - input.itemDiscountPercent / 100));
  const netLineTotal = round2(afterItemDisc * (1 - input.overallDiscountPercent / 100));
  const discountAmount = round2(grossAmount - netLineTotal);
  const cogs = round2(input.quantity * input.landedCost);

  if (input.billingMode === 'NON_GST' || input.gstRate <= 0) {
    return {
      grossAmount,
      discountAmount,
      taxableAmount: netLineTotal,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      totalAmount: netLineTotal,
      cogs,
    };
  }

  const taxableAmount = round2(netLineTotal / (1 + input.gstRate / 100));
  const totalTax = round2(netLineTotal - taxableAmount);

  if (input.isInterstate) {
    return {
      grossAmount,
      discountAmount,
      taxableAmount,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: totalTax,
      totalAmount: netLineTotal,
      cogs,
    };
  }

  const cgstAmount = round2(totalTax / 2);
  const sgstAmount = round2(totalTax - cgstAmount);

  return {
    grossAmount,
    discountAmount,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    igstAmount: 0,
    totalAmount: netLineTotal,
    cogs,
  };
}

export function calculateLandedCost(params: {
  purchaseRate: number;
  discountPercent: number;
  gstRate: number;
  quantity: number;
  freeQuantity: number;
}): { unitLandedCost: number; taxAmount: number; totalAmount: number } {
  const gross = round2(params.purchaseRate * params.quantity);
  const discounted = round2(gross * (1 - params.discountPercent / 100));
  const taxAmount = round2(discounted * (params.gstRate / 100));
  const totalAmount = round2(discounted + taxAmount);
  const totalUnits = params.quantity + params.freeQuantity;
  const unitLandedCost = totalUnits > 0 ? round2(totalAmount / totalUnits) : 0;
  return { unitLandedCost, taxAmount, totalAmount };
}

export type ExpiryBucket =
  | 'EXPIRED'
  | 'UNDER_30'
  | 'UNDER_60'
  | 'UNDER_90'
  | 'UNDER_180'
  | 'SAFE';

export function classifyExpiryStatus(expiryDateIso: string, todayIso: string): ExpiryBucket {
  const exp = new Date(`${expiryDateIso}T00:00:00Z`).getTime();
  const today = new Date(`${todayIso}T00:00:00Z`).getTime();
  const diffDays = Math.floor((exp - today) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'EXPIRED';
  if (diffDays <= 30) return 'UNDER_30';
  if (diffDays <= 60) return 'UNDER_60';
  if (diffDays <= 90) return 'UNDER_90';
  if (diffDays <= 180) return 'UNDER_180';
  return 'SAFE';
}

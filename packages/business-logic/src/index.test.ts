import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateBatchesFEFO,
  calculateLandedCost,
  calculateSaleLine,
  classifyExpiryStatus,
} from './index.js';

describe('FEFO Batch Allocation', () => {
  it('picks earliest non-expired batch first and skips expired batches', () => {
    const batches = [
      {
        id: 'b-expired',
        batchNumber: 'EXP01',
        expiryDate: '2026-12-01',
        availableQuantity: 50,
        sellingPrice: 100,
        mrp: 110,
        landedCost: 70,
        isActive: true,
      },
      {
        id: 'b-later',
        batchNumber: 'LAT01',
        expiryDate: '2027-06-01',
        availableQuantity: 40,
        sellingPrice: 100,
        mrp: 110,
        landedCost: 72,
        isActive: true,
      },
      {
        id: 'b-soon',
        batchNumber: 'SOON01',
        expiryDate: '2027-02-01',
        availableQuantity: 10,
        sellingPrice: 100,
        mrp: 110,
        landedCost: 68,
        isActive: true,
      },
    ];

    const result = allocateBatchesFEFO(batches, 15, '2026-12-17');
    assert.equal(result.length, 2);
    assert.equal(result[0].batch.id, 'b-soon');
    assert.equal(result[0].quantity, 10);
    assert.equal(result[1].batch.id, 'b-later');
    assert.equal(result[1].quantity, 5);
  });

  it('blocks selling an explicitly selected expired batch', () => {
    const batches = [
      {
        id: 'b-expired',
        batchNumber: 'EXP01',
        expiryDate: '2026-12-10',
        availableQuantity: 20,
        sellingPrice: 50,
        mrp: 55,
        landedCost: 35,
        isActive: true,
      },
    ];
    assert.throws(
      () => allocateBatchesFEFO(batches, 1, '2026-12-17', 'b-expired'),
      /expired/,
    );
  });
});

describe('GST & Non-GST Sale Line Calculation', () => {
  it('computes CGST and SGST accurately for intrastate GST sale', () => {
    const res = calculateSaleLine({
      quantity: 2,
      sellingPrice: 56,
      landedCost: 40,
      itemDiscountPercent: 0,
      overallDiscountPercent: 0,
      gstRate: 12,
      billingMode: 'GST',
      isInterstate: false,
    });
    assert.equal(res.totalAmount, 112);
    assert.equal(res.taxableAmount, 100);
    assert.equal(res.cgstAmount, 6);
    assert.equal(res.sgstAmount, 6);
    assert.equal(res.igstAmount, 0);
    assert.equal(res.cogs, 80);
  });

  it('computes zero GST breakdown in NON_GST mode', () => {
    const res = calculateSaleLine({
      quantity: 2,
      sellingPrice: 50,
      landedCost: 35,
      itemDiscountPercent: 10,
      overallDiscountPercent: 0,
      gstRate: 12,
      billingMode: 'NON_GST',
      isInterstate: false,
    });
    assert.equal(res.totalAmount, 90);
    assert.equal(res.cgstAmount, 0);
    assert.equal(res.sgstAmount, 0);
    assert.equal(res.igstAmount, 0);
  });
});

describe('Landed Cost & Expiry Classification', () => {
  it('calculates landed cost accounting for free units', () => {
    const res = calculateLandedCost({
      purchaseRate: 100,
      discountPercent: 0,
      gstRate: 12,
      quantity: 10,
      freeQuantity: 2,
    });
    assert.equal(res.totalAmount, 1120);
    assert.equal(res.unitLandedCost, 93.33);
  });

  it('classifies expiry buckets correctly', () => {
    assert.equal(classifyExpiryStatus('2026-12-16', '2026-12-17'), 'EXPIRED');
    assert.equal(classifyExpiryStatus('2027-01-10', '2026-12-17'), 'UNDER_30');
    assert.equal(classifyExpiryStatus('2027-02-01', '2026-12-17'), 'UNDER_60');
    assert.equal(classifyExpiryStatus('2027-03-01', '2026-12-17'), 'UNDER_90');
    assert.equal(classifyExpiryStatus('2027-05-01', '2026-12-17'), 'UNDER_180');
    assert.equal(classifyExpiryStatus('2028-01-01', '2026-12-17'), 'SAFE');
  });
});

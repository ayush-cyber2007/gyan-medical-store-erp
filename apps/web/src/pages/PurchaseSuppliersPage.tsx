import React, { useEffect, useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';

export const PurchaseSuppliersPage: React.FC<{
  simpleMode: boolean;
  refreshTick: number;
}> = ({ simpleMode, refreshTick }) => {
  const [subTab, setSubTab] = useState<'new-purchase' | 'history' | 'suppliers' | 'compare'>('new-purchase');
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [supIntel, setSupIntel] = useState<any[]>([]);
  const [compareProdId, setCompareProdId] = useState('');
  const [compareData, setCompareData] = useState<{ comparisons: any[]; bestOption: any } | null>(null);
  const [purReturnModal, setPurReturnModal] = useState<{
    purchase: any;
    items: any[];
    quantities: Record<string, number>;
    reason: string;
  } | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // New purchase state
  const [supplierId, setSupplierId] = useState('');
  const [supplierInv, setSupplierInv] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [paidAmount, setPaidAmount] = useState(0);
  const [paymentMode, setPaymentMode] = useState<'CREDIT' | 'CASH' | 'UPI' | 'BANK'>('CREDIT');
  const [items, setItems] = useState<any[]>([]);

  // New supplier form
  const [supForm, setSupForm] = useState({
    companyName: '',
    supplierName: '',
    phone: '',
    gstin: '',
    address: '',
  });

  const loadAll = async () => {
    try {
      const [sRes, pRes, purRes, intRes] = await Promise.all([
        apiFetch<{ suppliers: any[] }>('/api/suppliers'),
        apiFetch<{ products: any[] }>('/api/products'),
        apiFetch<{ purchases: any[] }>('/api/purchases'),
        apiFetch<{ suppliers: any[] }>('/api/suppliers/intelligence'),
      ]);
      setSuppliers(sRes.suppliers);
      setProducts(pRes.products);
      setPurchases(purRes.purchases);
      setSupIntel(intRes.suppliers);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, [refreshTick]);

  useEffect(() => {
    const onInvoiceOcr = (ev: Event) => {
      const parsed = (ev as CustomEvent<any>).detail;
      setSubTab('new-purchase');
      if (parsed.invoiceNumber) setSupplierInv(parsed.invoiceNumber);
      if (parsed.invoiceDate && /^\d{4}-\d{2}-\d{2}$/.test(parsed.invoiceDate)) {
        setPurchaseDate(parsed.invoiceDate);
      }
      setNotice(
        `Invoice OCR extracted (Verify before saving!): Inv: ${
          parsed.invoiceNumber || 'Not detected'
        }, GSTIN: ${parsed.gstin || 'Not detected'}, Total: ${
          parsed.totalAmount !== null ? `₹${parsed.totalAmount}` : 'Not detected'
        }`,
      );
    };
    window.addEventListener('gms:scan-invoice-ocr', onInvoiceOcr);
    return () => window.removeEventListener('gms:scan-invoice-ocr', onInvoiceOcr);
  }, []);

  const addPurchaseLine = () => {
    if (products.length === 0) return;
    const first = products[0];
    setItems((prev) => [
      ...prev,
      {
        productId: first.id,
        batchNumber: '',
        expiryDate: '2027-12-31',
        quantity: 10,
        freeQuantity: 0,
        purchaseRate: 10,
        discountPercent: 0,
        gstRate: Number(first.gstRate || 12),
        mrp: Number(first.mrp || 15),
        sellingPrice: Number(first.mrp || 15),
      },
    ]);
  };

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ purchase: any }>('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId,
          supplierInvoiceNumber: supplierInv,
          purchaseDate,
          paidAmount,
          paymentMode,
          items,
        }),
      });
      setNotice(`Purchase ${res.purchase.purchaseNumber} saved and stock updated!`);
      setSupplierInv('');
      setItems([]);
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/suppliers', {
        method: 'POST',
        body: JSON.stringify(supForm),
      });
      setSupForm({ companyName: '', supplierName: '', phone: '', gstin: '', address: '' });
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handlePaySupplier = async (sup: any) => {
    const amtStr = window.prompt(`Enter payment amount for ${sup.companyName} (Due: ₹${sup.outstandingBalance})`);
    if (!amtStr) return;
    const amount = Number(amtStr);
    if (!amount || amount <= 0) return;
    try {
      await apiFetch(`/api/suppliers/${sup.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount, paymentMode: 'UPI' }),
      });
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      <h1 className="text-xl font-extrabold">
        {simpleMode ? 'Purchase & Suppliers (खरीद और सप्लायर)' : 'Purchase & Wholesalers'}
      </h1>

      {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{error}</div>}
      {notice && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-sm">{notice}</div>}

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'new-purchase', label: 'New Purchase Entry' },
          { id: 'history', label: 'Purchase History' },
          { id: 'suppliers', label: `Suppliers (${suppliers.length})` },
          { id: 'compare', label: 'Wholesaler Intelligence' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
              subTab === t.id
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'new-purchase' && (
        <form
          onSubmit={handleCreatePurchase}
          className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select
              required
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
            >
              <option value="">Select Supplier *</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.companyName}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Supplier Invoice No *"
              value={supplierInv}
              onChange={(e) => setSupplierInv(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
            />
            <input
              type="date"
              required
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
            />
            <div className="flex gap-2">
              <input
                type="number"
                placeholder="Paid ₹"
                value={paidAmount}
                onChange={(e) => setPaidAmount(Number(e.target.value) || 0)}
                className="w-28 px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as typeof paymentMode)}
                className="flex-1 px-2 py-2.5 rounded-xl border border-slate-300 bg-white dark:bg-slate-900 text-sm"
              >
                <option value="CREDIT">Credit</option>
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="BANK">Bank</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm">Purchase Items</span>
              <button
                type="button"
                onClick={addPurchaseLine}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold"
              >
                <Plus className="w-4 h-4" /> Add Item
              </button>
            </div>

            {items.map((it, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 items-center text-xs"
              >
                <select
                  value={it.productId}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, productId: e.target.value } : x)),
                    )
                  }
                  className="col-span-2 px-2 py-2 rounded-lg border border-slate-300 bg-white dark:bg-slate-800"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Batch *"
                  value={it.batchNumber}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, batchNumber: e.target.value } : x)),
                    )
                  }
                  className="px-2 py-2 rounded-lg border border-slate-300"
                />
                <input
                  type="date"
                  required
                  value={it.expiryDate}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, expiryDate: e.target.value } : x)),
                    )
                  }
                  className="px-2 py-2 rounded-lg border border-slate-300"
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Qty"
                  value={it.quantity}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x, i) =>
                        i === idx ? { ...x, quantity: Number(e.target.value) || 1 } : x,
                      ),
                    )
                  }
                  className="px-2 py-2 rounded-lg border border-slate-300"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Pur Rate"
                  value={it.purchaseRate}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x, i) =>
                        i === idx ? { ...x, purchaseRate: Number(e.target.value) || 0 } : x,
                      ),
                    )
                  }
                  className="px-2 py-2 rounded-lg border border-slate-300"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Sell Price"
                  value={it.sellingPrice}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x, i) =>
                        i === idx
                          ? {
                              ...x,
                              sellingPrice: Number(e.target.value) || 0,
                              mrp: Math.max(x.mrp, Number(e.target.value) || 0),
                            }
                          : x,
                      ),
                    )
                  }
                  className="px-2 py-2 rounded-lg border border-slate-300"
                />
                <button
                  type="button"
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-2 text-red-500 hover:bg-red-50 rounded-lg justify-self-end"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={items.length === 0}
            className="w-full py-3 rounded-xl bg-teal-700 text-white font-bold text-sm disabled:opacity-50"
          >
            Save Purchase & Add Stock
          </button>
        </form>
      )}

      {subTab === 'history' && (
        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-xs text-slate-500">
                <th className="py-2 pr-3">Pur No</th>
                <th className="py-2 pr-3">Supplier</th>
                <th className="py-2 pr-3">Inv No</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Total</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {purchases.map((p) => (
                <tr key={p.id}>
                  <td className="py-2 pr-3 font-bold">{p.purchaseNumber}</td>
                  <td className="py-2 pr-3">{p.supplierName}</td>
                  <td className="py-2 pr-3">{p.supplierInvoiceNumber}</td>
                  <td className="py-2 pr-3">{String(p.purchaseDate).slice(0, 10)}</td>
                  <td className="py-2 pr-3 font-semibold">{formatINR(p.totalAmount)}</td>
                  <td className="py-2 pr-3 text-xs font-bold">{p.paymentStatus}</td>
                  <td className="py-2 text-right">
                    <button
                      onClick={async () => {
                        const res = await apiFetch<{ purchase: any; items: any[] }>(`/api/purchases/${p.id}`);
                        const quantities: Record<string, number> = {};
                        for (const it of res.items) quantities[it.id] = 0;
                        setPurReturnModal({
                          purchase: res.purchase,
                          items: res.items,
                          quantities,
                          reason: 'Expired / Damaged return',
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-semibold hover:bg-amber-100"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Return
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'compare' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h2 className="font-bold text-base">Compare Wholesaler Purchase Prices</h2>
            <div className="flex flex-wrap gap-2">
              <select
                value={compareProdId}
                onChange={async (e) => {
                  const id = e.target.value;
                  setCompareProdId(id);
                  if (!id) {
                    setCompareData(null);
                    return;
                  }
                  const res = await apiFetch<{ comparisons: any[]; bestOption: any }>(
                    `/api/suppliers/compare/${id}`,
                  );
                  setCompareData(res);
                }}
                className="flex-1 min-w-[240px] px-3 py-2.5 rounded-xl border border-slate-300 bg-white dark:bg-slate-900 text-sm"
              >
                <option value="">Select medicine to compare suppliers...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {compareData && (
              <div className="space-y-2 text-xs">
                {compareData.bestOption && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                    Most Economical Non-Expired Option: <strong>{compareData.bestOption.companyName}</strong> at{' '}
                    {formatINR(compareData.bestOption.landedCost)}/unit (Exp:{' '}
                    {String(compareData.bestOption.expiryDate).slice(0, 10)})
                  </div>
                )}
                {compareData.comparisons.length === 0 ? (
                  <p className="text-slate-500">No purchase history for this medicine yet.</p>
                ) : (
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-1.5 pr-3">Supplier</th>
                        <th className="py-1.5 pr-3">Batch</th>
                        <th className="py-1.5 pr-3">Expiry</th>
                        <th className="py-1.5 pr-3">Rate</th>
                        <th className="py-1.5">Effective Landed Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {compareData.comparisons.map((c, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 pr-3 font-bold">{c.companyName}</td>
                          <td className="py-1.5 pr-3">{c.batchNumber}</td>
                          <td className="py-1.5 pr-3">
                            {String(c.expiryDate).slice(0, 10)} {c.isExpired ? '(EXPIRED)' : ''}
                          </td>
                          <td className="py-1.5 pr-3">{formatINR(c.purchaseRate)}</td>
                          <td className="py-1.5 font-bold">{formatINR(c.landedCost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
            <h2 className="font-bold text-base">Supplier Performance Summary</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {supIntel.map((s) => (
                <div key={s.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 space-y-1">
                  <div className="font-bold text-sm">{s.companyName}</div>
                  <div>Total Purchases: {s.purchaseCount} ({formatINR(s.totalPurchaseValue)})</div>
                  <div>Avg Order: {formatINR(s.averagePurchaseValue)} • Due: {formatINR(s.outstandingBalance)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {purReturnModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const itemsToReturn = Object.entries(purReturnModal.quantities)
                .filter(([, q]) => q > 0)
                .map(([purchaseItemId, quantity]) => ({ purchaseItemId, quantity }));
              if (itemsToReturn.length === 0) {
                setError('Enter return quantity for at least one item.');
                return;
              }
              try {
                await apiFetch('/api/purchase-returns', {
                  method: 'POST',
                  body: JSON.stringify({
                    purchaseId: purReturnModal.purchase.id,
                    reason: purReturnModal.reason,
                    items: itemsToReturn,
                  }),
                });
                setPurReturnModal(null);
                setNotice('Purchase return recorded and supplier ledger updated.');
                await loadAll();
              } catch (err) {
                setError((err as Error).message);
              }
            }}
            className="bg-white dark:bg-slate-800 rounded-2xl p-5 w-full max-w-lg space-y-3 shadow-xl"
          >
            <h3 className="font-extrabold text-base">
              Purchase Return — {purReturnModal.purchase.purchaseNumber}
            </h3>
            <div className="space-y-2 text-xs">
              {purReturnModal.items.map((it) => {
                const eligible = it.quantity + it.freeQuantity - it.returnedQuantity;
                return (
                  <div key={it.id} className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-900">
                    <div>
                      <div className="font-bold">{it.productName}</div>
                      <div className="text-slate-500">Batch {it.batchNumber} • Eligible: {eligible}</div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={eligible}
                      value={purReturnModal.quantities[it.id] ?? 0}
                      onChange={(e) =>
                        setPurReturnModal({
                          ...purReturnModal,
                          quantities: {
                            ...purReturnModal.quantities,
                            [it.id]: Math.max(0, Math.min(eligible, Number(e.target.value) || 0)),
                          },
                        })
                      }
                      className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-center font-bold"
                    />
                  </div>
                );
              })}
            </div>
            <input
              required
              value={purReturnModal.reason}
              onChange={(e) => setPurReturnModal({ ...purReturnModal, reason: e.target.value })}
              placeholder="Return Reason *"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPurReturnModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-bold"
              >
                Confirm Return
              </button>
            </div>
          </form>
        </div>
      )}

      {subTab === 'suppliers' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddSupplier}
            className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            <input
              required
              placeholder="Company Name *"
              value={supForm.companyName}
              onChange={(e) => setSupForm({ ...supForm, companyName: e.target.value })}
              className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <input
              required
              placeholder="Contact Person *"
              value={supForm.supplierName}
              onChange={(e) => setSupForm({ ...supForm, supplierName: e.target.value })}
              className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <input
              placeholder="Phone"
              value={supForm.phone}
              onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
              className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <input
              placeholder="GSTIN"
              value={supForm.gstin}
              onChange={(e) => setSupForm({ ...supForm, gstin: e.target.value })}
              className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <input
              placeholder="Address"
              value={supForm.address}
              onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
              className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-bold"
            >
              Add Supplier
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {suppliers.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-bold text-base">{s.companyName}</div>
                  <div className="text-xs text-slate-500">
                    {s.supplierName} • {s.phone || 'No phone'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">Balance Due</div>
                  <div className="font-extrabold text-amber-600">{formatINR(s.outstandingBalance)}</div>
                  <button
                    onClick={() => handlePaySupplier(s)}
                    className="mt-1 px-3 py-1 rounded-lg bg-teal-50 text-teal-700 text-xs font-bold hover:bg-teal-100"
                  >
                    Record Payment
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

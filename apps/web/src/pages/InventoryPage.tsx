import React, { useEffect, useState } from 'react';
import { MEDICINE_CATEGORIES } from '@gyan/shared';
import { AlertCircle, Pencil, Plus, Search, Wrench } from 'lucide-react';
import { apiFetch, formatINR, type ApiUser } from '../lib/api';

interface InventoryPageProps {
  user: ApiUser;
  simpleMode: boolean;
  refreshTick: number;
}

export const InventoryPage: React.FC<InventoryPageProps> = ({
  user,
  simpleMode,
  refreshTick,
}) => {
  const [subTab, setSubTab] = useState<'medicines' | 'expiry' | 'lowstock' | 'movements' | 'stockcount'>('medicines');
  const [stockCounts, setStockCounts] = useState<any[]>([]);
  const [countProdId, setCountProdId] = useState('');
  const [countQty, setCountQty] = useState(0);
  const [ocrBanner, setOcrBanner] = useState('');
  const [refSuggestions, setRefSuggestions] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<any[]>([]);
  const [expiryItems, setExpiryItems] = useState<any[]>([]);
  const [lowStock, setLowStock] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [adjBatch, setAdjBatch] = useState<any | null>(null);
  const [adjType, setAdjType] = useState<'INCREASE' | 'DECREASE' | 'DAMAGED' | 'QUARANTINE' | 'EXPIRED'>('DAMAGED');
  const [adjQty, setAdjQty] = useState(1);
  const [adjReason, setAdjReason] = useState('');
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    name: '',
    genericName: '',
    brand: '',
    saltComposition: '',
    manufacturerName: '',
    categoryName: 'Allopathic',
    packSize: '10 Tabs',
    unit: 'Strip',
    hsnCode: '3004',
    gstRate: 12,
    barcode: '',
    rackLocation: '',
    minStock: 10,
    reorderLevel: 15,
    maxStock: 500,
    mrp: 0,
    scheduleType: 'NONE',
    prescriptionRequired: false,
  });

  const canManage = user.role === 'ADMIN' || user.permissions.includes('inventory:manage');

  const loadAll = async () => {
    try {
      const [pRes, eRes, lRes, mRes, scRes] = await Promise.all([
        apiFetch<{ products: any[] }>(`/api/products?q=${encodeURIComponent(query)}`),
        apiFetch<{ items: any[] }>('/api/inventory/expiry'),
        apiFetch<{ alerts: any[] }>('/api/inventory/low-stock'),
        apiFetch<{ movements: any[] }>('/api/inventory/movements'),
        apiFetch<{ counts: any[] }>('/api/v7/stock-counts'),
      ]);
      setProducts(pRes.products);
      setExpiryItems(eRes.items);
      setLowStock(lRes.alerts);
      setMovements(mRes.movements);
      setStockCounts(scRes.counts);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, [refreshTick, query]);

  useEffect(() => {
    const onPackageOcr = (ev: Event) => {
      const parsed = (ev as CustomEvent<any>).detail;
      setShowAdd(true);
      setForm((prev) => ({
        ...prev,
        name: parsed.productName || prev.name,
        mrp: parsed.mrp ?? prev.mrp,
      }));
      setOcrBanner(
        `OCR Extracted (Verify before saving!): ${
          parsed.uncertainFields?.length
            ? `Uncertain fields: ${parsed.uncertainFields.join(', ')}`
            : 'Fields extracted'
        }`,
      );
    };
    window.addEventListener('gms:scan-package-ocr', onPackageOcr);
    return () => window.removeEventListener('gms:scan-package-ocr', onPackageOcr);
  }, []);

  const handleAddMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setShowAdd(false);
      setForm({
        ...form,
        name: '',
        genericName: '',
        saltComposition: '',
        barcode: '',
        rackLocation: '',
        mrp: 0,
      });
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjBatch) return;
    try {
      await apiFetch('/api/inventory/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          batchId: adjBatch.id,
          adjustmentType: adjType,
          quantity: adjQty,
          reason: adjReason || adjType,
        }),
      });
      setAdjBatch(null);
      setAdjReason('');
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold">
          {simpleMode ? 'Medicines & Stock (दवाई और स्टॉक)' : 'Inventory Management'}
        </h1>
        {canManage && (
          <button
            onClick={() => setShowAdd(!showAdd)}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-bold hover:bg-teal-800"
          >
            <Plus className="w-4 h-4" /> Add Medicine
          </button>
        )}
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{error}</div>}
      {ocrBanner && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
          {ocrBanner}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'medicines', label: 'All Medicines' },
          { id: 'expiry', label: `Expiry Alerts (${expiryItems.filter((i) => i.bucket !== 'SAFE').length})` },
          { id: 'lowstock', label: `Low Stock (${lowStock.length})` },
          { id: 'movements', label: 'Stock Ledger' },
          { id: 'stockcount', label: `Stock Count (${stockCounts.length})` },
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

      {showAdd && (
        <form
          onSubmit={handleAddMedicine}
          className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
        >
          <div className="relative">
            <input
              required
              placeholder="Medicine Name * (type to auto-fill salt & details)"
              value={form.name}
              onChange={async (e) => {
                const val = e.target.value;
                setForm({ ...form, name: val });
                if (val.trim().length >= 2) {
                  try {
                    const res = await apiFetch<{ items: any[] }>(
                      `/api/v8/reference-medicines?q=${encodeURIComponent(val)}`,
                    );
                    setRefSuggestions(res.items || []);
                  } catch {
                    setRefSuggestions([]);
                  }
                } else {
                  setRefSuggestions([]);
                }
              }}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
            />
            {refSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 shadow-xl z-40 divide-y divide-slate-100 dark:divide-slate-800">
                {refSuggestions.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setForm({
                        ...form,
                        name: s.name,
                        genericName: s.genericName || '',
                        saltComposition: s.saltComposition || '',
                        brand: s.brand || '',
                        manufacturerName: s.manufacturerName || '',
                        categoryName: s.categoryName || 'Allopathic',
                        packSize: s.packSize || '10 Tabs',
                        unit: s.unit || 'Strip',
                        gstRate: s.gstRate ?? 12,
                        scheduleType: s.scheduleType || 'NONE',
                        prescriptionRequired: (s.scheduleType || 'NONE') !== 'NONE',
                      });
                      setRefSuggestions([]);
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-teal-50 dark:hover:bg-slate-800 text-xs"
                  >
                    <div className="font-bold text-slate-900 dark:text-slate-100">
                      {s.name} <span className="text-teal-600">({s.categoryName})</span>
                    </div>
                    <div className="text-slate-500 truncate">
                      Salt: {s.saltComposition} • {s.manufacturerName || 'Global'}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
          <input
            placeholder="Salt Composition (Auto-filled)"
            value={form.saltComposition}
            onChange={(e) => setForm({ ...form, saltComposition: e.target.value })}
            className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
          />
          <input
            placeholder="Generic Name (Auto-filled)"
            value={form.genericName}
            onChange={(e) => setForm({ ...form, genericName: e.target.value })}
            className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
          />
          <input
            placeholder="HSN / SSN Code (Manual)"
            value={form.hsnCode}
            onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}
            className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
          />
          <select
            value={form.categoryName}
            onChange={(e) => setForm({ ...form, categoryName: e.target.value })}
            className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
          >
            {MEDICINE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            placeholder="Manufacturer"
            value={form.manufacturerName}
            onChange={(e) => setForm({ ...form, manufacturerName: e.target.value })}
            className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
          />
          <input
            placeholder="Barcode"
            value={form.barcode}
            onChange={(e) => setForm({ ...form, barcode: e.target.value })}
            className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
          />
          <input
            placeholder="Rack Location (e.g. R-12)"
            value={form.rackLocation}
            onChange={(e) => setForm({ ...form, rackLocation: e.target.value })}
            className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
          />
          <input
            type="number"
            placeholder="GST %"
            value={form.gstRate}
            onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) || 0 })}
            className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
          />
          <input
            type="number"
            placeholder="MRP ₹"
            value={form.mrp}
            onChange={(e) => setForm({ ...form, mrp: Number(e.target.value) || 0 })}
            className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
          />
          <select
            value={form.scheduleType}
            onChange={(e) =>
              setForm({
                ...form,
                scheduleType: e.target.value,
                prescriptionRequired: e.target.value !== 'NONE',
              })
            }
            className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="NONE">Normal OTC</option>
            <option value="H">Schedule H (Rx Required)</option>
            <option value="H1">Schedule H1 (Rx Required)</option>
            <option value="X">Schedule X (Restricted)</option>
          </select>
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-teal-700 text-white text-sm font-bold"
            >
              Save Medicine
            </button>
          </div>
        </form>
      )}

      {subTab === 'medicines' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-3" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search medicine name, salt, or barcode..."
              className="w-full pl-11 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {products.map((p) => (
              <div
                key={p.id}
                className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-base">{p.name}</div>
                    <div className="text-xs text-slate-500">
                      {p.genericName || p.categoryName} • Rack: {p.rackLocation || '-'} • GST {p.gstRate}%
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {canManage && (
                      <button
                        onClick={() =>
                          setEditingProduct({
                            ...p,
                            gstRate: Number(p.gstRate),
                            mrp: Number(p.mrp),
                          })
                        }
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200"
                        title="Edit medicine"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        p.availableStock > p.reorderLevel
                          ? 'bg-emerald-100 text-emerald-700'
                          : p.availableStock > 0
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-red-100 text-red-700'
                      }`}
                    >
                      Stock: {p.availableStock}
                    </span>
                  </div>
                </div>

                {(p.batches || []).length > 0 && (
                  <div className="text-xs space-y-1 pt-2 border-t border-slate-100 dark:border-slate-700">
                    {p.batches.map((b: any) => (
                      <div key={b.id} className="flex items-center justify-between gap-2">
                        <span>
                          Batch <strong>{b.batchNumber}</strong> • Exp: {String(b.expiryDate).slice(0, 10)} • Avail:{' '}
                          <strong>{b.availableQuantity}</strong>
                        </span>
                        <div className="flex items-center gap-2">
                          <span>MRP {formatINR(b.mrp)}</span>
                          {canManage && (
                            <button
                              onClick={() => setAdjBatch(b)}
                              className="p-1 rounded bg-slate-100 dark:bg-slate-700 hover:bg-slate-200"
                              title="Adjust stock"
                            >
                              <Wrench className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'expiry' && (
        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-xs text-slate-500">
                <th className="py-2 pr-3">Medicine</th>
                <th className="py-2 pr-3">Batch</th>
                <th className="py-2 pr-3">Expiry</th>
                <th className="py-2 pr-3">Qty</th>
                <th className="py-2 pr-3">Value</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {expiryItems.map((it) => (
                <tr key={it.batchId}>
                  <td className="py-2 pr-3 font-bold">{it.productName}</td>
                  <td className="py-2 pr-3">{it.batchNumber}</td>
                  <td className="py-2 pr-3">{String(it.expiryDate).slice(0, 10)}</td>
                  <td className="py-2 pr-3">{it.availableQuantity}</td>
                  <td className="py-2 pr-3">{formatINR(it.stockValue)}</td>
                  <td className="py-2">
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                        it.bucket === 'EXPIRED'
                          ? 'bg-red-100 text-red-700'
                          : it.bucket === 'SAFE'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {it.bucket}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'lowstock' && (
        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
          {lowStock.length === 0 ? (
            <div className="text-sm text-slate-500">All medicines are above reorder level.</div>
          ) : (
            lowStock.map((a) => (
              <div
                key={a.productId}
                className="flex items-center justify-between p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-sm"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  <div>
                    <div className="font-bold">{a.name}</div>
                    <div className="text-xs text-slate-500">
                      Available: {a.availableStock} • Reorder at: {a.reorderLevel}
                    </div>
                  </div>
                </div>
                <div className="text-right font-bold text-teal-700">
                  Order: {a.suggestedOrderQty}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'movements' && (
        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-xs text-slate-500">
                <th className="py-2 pr-3">Medicine</th>
                <th className="py-2 pr-3">Batch</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Change</th>
                <th className="py-2 pr-3">Balance</th>
                <th className="py-2">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {movements.map((m) => (
                <tr key={m.id}>
                  <td className="py-2 pr-3 font-semibold">{m.productName}</td>
                  <td className="py-2 pr-3 text-xs">{m.batchNumber}</td>
                  <td className="py-2 pr-3 text-xs">{m.movementType}</td>
                  <td
                    className={`py-2 pr-3 font-bold ${
                      m.quantityChange > 0 ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}
                  </td>
                  <td className="py-2 pr-3">{m.balanceAfter}</td>
                  <td className="py-2 text-xs text-slate-500">{m.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'stockcount' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!countProdId) return;
              await apiFetch('/api/v7/stock-counts', {
                method: 'POST',
                body: JSON.stringify({ productId: countProdId, countedQuantity: countQty }),
              });
              await loadAll();
            }}
            className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 flex flex-wrap gap-3 items-center"
          >
            <select
              required
              value={countProdId}
              onChange={(e) => setCountProdId(e.target.value)}
              className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-slate-900 text-sm"
            >
              <option value="">Select Medicine to Count *</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (System: {p.availableStock})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              required
              value={countQty}
              onChange={(e) => setCountQty(Number(e.target.value) || 0)}
              placeholder="Physical Count"
              className="w-36 px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-teal-700 text-white text-sm font-bold">
              Record Count
            </button>
          </form>

          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2 text-xs">
            {stockCounts.map((sc) => (
              <div key={sc.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between items-center">
                <div>
                  <div className="font-bold text-sm">{sc.productName}</div>
                  <div className="text-slate-500">
                    System: {sc.systemQuantity} • Physical: {sc.countedQuantity} • Diff:{' '}
                    <strong>{sc.discrepancy}</strong>
                  </div>
                </div>
                {sc.status === 'PROPOSED' && canManage ? (
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/v7/stock-counts/${sc.id}/approve`, { method: 'POST' });
                      await loadAll();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                  >
                    Approve Adjustment
                  </button>
                ) : (
                  <span className="font-bold text-teal-700">{sc.status}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch(`/api/products/${editingProduct.id}`, {
                  method: 'PUT',
                  body: JSON.stringify({
                    name: editingProduct.name,
                    genericName: editingProduct.genericName,
                    rackLocation: editingProduct.rackLocation,
                    gstRate: Number(editingProduct.gstRate),
                    mrp: Number(editingProduct.mrp),
                    reorderLevel: Number(editingProduct.reorderLevel),
                  }),
                });
                setEditingProduct(null);
                await loadAll();
              } catch (err) {
                setError((err as Error).message);
              }
            }}
            className="bg-white dark:bg-slate-800 rounded-2xl p-5 w-full max-w-md space-y-3 shadow-xl"
          >
            <h3 className="font-bold text-base">Edit Medicine</h3>
            <input
              required
              value={editingProduct.name}
              onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              placeholder="Medicine Name *"
            />
            <input
              value={editingProduct.genericName || ''}
              onChange={(e) =>
                setEditingProduct({ ...editingProduct, genericName: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              placeholder="Generic Name"
            />
            <div className="grid grid-cols-3 gap-2 text-sm">
              <input
                value={editingProduct.rackLocation || ''}
                onChange={(e) =>
                  setEditingProduct({ ...editingProduct, rackLocation: e.target.value })
                }
                className="px-3 py-2 rounded-xl border border-slate-300"
                placeholder="Rack"
              />
              <input
                type="number"
                value={editingProduct.gstRate}
                onChange={(e) =>
                  setEditingProduct({ ...editingProduct, gstRate: Number(e.target.value) || 0 })
                }
                className="px-3 py-2 rounded-xl border border-slate-300"
                placeholder="GST %"
              />
              <input
                type="number"
                value={editingProduct.mrp}
                onChange={(e) =>
                  setEditingProduct({ ...editingProduct, mrp: Number(e.target.value) || 0 })
                }
                className="px-3 py-2 rounded-xl border border-slate-300"
                placeholder="MRP"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-teal-700 text-white text-sm font-bold"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {adjBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleAdjust}
            className="bg-white dark:bg-slate-800 rounded-2xl p-5 w-full max-w-md space-y-3 shadow-xl"
          >
            <h3 className="font-bold text-base">Adjust Batch: {adjBatch.batchNumber}</h3>
            <select
              value={adjType}
              onChange={(e) => setAdjType(e.target.value as typeof adjType)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
            >
              <option value="INCREASE">Increase Stock</option>
              <option value="DECREASE">Decrease Stock</option>
              <option value="DAMAGED">Mark Damaged</option>
              <option value="QUARANTINE">Move to Quarantine</option>
              <option value="EXPIRED">Mark Expired</option>
            </select>
            <input
              type="number"
              min={1}
              required
              value={adjQty}
              onChange={(e) => setAdjQty(Number(e.target.value) || 1)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              placeholder="Quantity"
            />
            <input
              required
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              placeholder="Reason *"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjBatch(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-teal-700 text-white text-sm font-bold"
              >
                Save Adjustment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

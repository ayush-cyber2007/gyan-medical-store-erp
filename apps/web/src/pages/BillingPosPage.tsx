import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  apiFetch,
  clearOfflineDrafts,
  formatINR,
  getOfflineDrafts,
  saveOfflineDraft,
  type ApiUser,
} from '../lib/api';
import { InvoicePrintModal } from '../components/InvoicePrintModal';

interface CartLine {
  productId: string;
  name: string;
  batchId?: string;
  batchNumber?: string;
  sellingPrice: number;
  mrp: number;
  gstRate: number;
  availableStock: number;
  quantity: number;
  discountPercent: number;
  batches: any[];
}

interface BillingPosPageProps {
  user: ApiUser;
  simpleMode: boolean;
  storeSettings: Record<string, any> | null;
  googleSettings: Record<string, any> | null;
  refreshTick: number;
  onSaleCompleted: () => void;
}

export const BillingPosPage: React.FC<BillingPosPageProps> = ({
  user,
  simpleMode,
  storeSettings,
  googleSettings,
  refreshTick,
  onSaleCompleted,
}) => {
  const [query, setQuery] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [products, setProducts] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [recentSales, setRecentSales] = useState<any[]>([]);
  const [heldBills, setHeldBills] = useState<any[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [billingMode, setBillingMode] = useState<'GST' | 'NON_GST'>(
    (storeSettings?.defaultBillingMode as 'GST' | 'NON_GST') || 'GST',
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [walkInName, setWalkInName] = useState('Walk-in Customer');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [overallDiscount, setOverallDiscount] = useState(0);
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI' | 'CARD' | 'CREDIT' | 'SPLIT'>('CASH');
  const [splitCash, setSplitCash] = useState(0);
  const [splitUpi, setSplitUpi] = useState(0);
  const [splitCredit, setSplitCredit] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [printData, setPrintData] = useState<{
    sale: any;
    items: any[];
    payments: any[];
  } | null>(null);
  const [returnModal, setReturnModal] = useState<{
    sale: any;
    items: any[];
    quantities: Record<string, number>;
    condition: 'RESELLABLE' | 'DAMAGED' | 'QUARANTINE';
    refundMode: 'CASH' | 'UPI' | 'CREDIT_ADJUSTMENT';
    reason: string;
  } | null>(null);
  const [showQuickCust, setShowQuickCust] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustMob, setNewCustMob] = useState('');
  const [offlineDraftCount, setOfflineDraftCount] = useState(() => getOfflineDrafts().length);

  const searchRef = useRef<HTMLInputElement>(null);
  const idempotencyRef = useRef<string>(crypto.randomUUID());

  const canNonGst = user.role === 'ADMIN' || user.permissions.includes('billing:non_gst');

  const loadData = async () => {
    try {
      const [pRes, cRes, sRes, hRes] = await Promise.all([
        apiFetch<{ products: any[] }>('/api/products'),
        apiFetch<{ customers: any[] }>('/api/customers'),
        apiFetch<{ sales: any[] }>('/api/sales'),
        apiFetch<{ heldBills: any[] }>('/api/held-bills'),
      ]);
      setProducts(pRes.products);
      setCustomers(cRes.customers);
      setRecentSales(sRes.sales);
      setHeldBills(hRes.heldBills);
    } catch {
      // ignore when offline
    }
  };

  useEffect(() => {
    loadData();
  }, [refreshTick]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products.slice(0, 20);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.genericName.toLowerCase().includes(q) ||
          p.saltComposition.toLowerCase().includes(q) ||
          p.barcode.toLowerCase() === q ||
          (p.batches || []).some((b: any) => b.batchNumber.toLowerCase().includes(q)),
      )
      .slice(0, 25);
  }, [products, query]);

  const filteredSales = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    if (!q) return recentSales.slice(0, 15);
    return recentSales
      .filter(
        (s) =>
          s.invoiceNumber.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          (s.customerPhone || '').includes(q),
      )
      .slice(0, 25);
  }, [recentSales, invoiceSearch]);

  const addProductToCart = (prod: any) => {
    setError('');
    const todayIso = new Date().toISOString().slice(0, 10);
    const validBatches = (prod.batches || []).filter(
      (b: any) => b.availableQuantity > 0 && String(b.expiryDate).slice(0, 10) > todayIso,
    );
    if (validBatches.length === 0) {
      setError(`${prod.name} has no non-expired stock available.`);
      return;
    }
    const firstBatch = validBatches[0];
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.productId === prod.id);
      if (idx >= 0) {
        const copy = [...prev];
        if (copy[idx].quantity < prod.availableStock) {
          copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        }
        return copy;
      }
      return [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          batchId: firstBatch.id,
          batchNumber: firstBatch.batchNumber,
          sellingPrice: Number(firstBatch.sellingPrice),
          mrp: Number(firstBatch.mrp),
          gstRate: Number(prod.gstRate),
          availableStock: prod.availableStock,
          quantity: 1,
          discountPercent: Number(prod.defaultDiscountPercent || 0),
          batches: validBatches,
        },
      ];
    });
    setQuery('');
    searchRef.current?.focus();
  };

  const grandTotal = useMemo(() => {
    let sum = 0;
    for (const line of cart) {
      const afterItem = line.quantity * line.sellingPrice * (1 - line.discountPercent / 100);
      const afterOverall = afterItem * (1 - overallDiscount / 100);
      sum += afterOverall;
    }
    return Math.round(sum * 100) / 100;
  }, [cart, overallDiscount]);

  useEffect(() => {
    const onBarcode = async (ev: Event) => {
      const { code, qty } = (ev as CustomEvent<{ code: string; qty: number }>).detail;
      if (code.startsWith('GMS-CARD-')) {
        try {
          const res = await apiFetch<{ customer: any }>('/api/v7/membership-lookup', {
            method: 'POST',
            body: JSON.stringify({ cardCode: code }),
          });
          setSelectedCustomerId(res.customer.customerId);
          setNotice(`Membership card matched: ${res.customer.name}`);
        } catch (err) {
          setError((err as Error).message);
        }
        return;
      }
      const match = products.find(
        (p) =>
          p.barcode === code ||
          p.internalBarcode === code ||
          p.name.toLowerCase() === code.toLowerCase(),
      );
      if (match) {
        for (let i = 0; i < (qty || 1); i++) addProductToCart(match);
        setNotice(`Scanned & added ${match.name} (${qty || 1})`);
      } else {
        setQuery(code);
        setError(`No medicine found for barcode "${code}".`);
      }
    };

    const onVoiceBill = (ev: Event) => {
      const res = (ev as CustomEvent<any>).detail;
      if (res.intent === 'BILL_ADD_ITEM' && res.products?.[0]) {
        const prod = res.products[0];
        const qty = res.quantity || 1;
        for (let i = 0; i < qty; i++) addProductToCart(prod);
        setNotice(`Voice added ${prod.name} × ${qty}`);
      } else if (res.intent === 'BILL_ACTION') {
        if (res.action === 'SET_PAYMENT' && res.paymentMode) {
          setPaymentMode(res.paymentMode);
        } else if (res.action === 'READ_TOTAL' && 'speechSynthesis' in window) {
          window.speechSynthesis.speak(
            new SpeechSynthesisUtterance(`Bill total ${grandTotal} rupees hai.`),
          );
        } else if (res.action === 'HOLD_BILL') {
          handleHoldBill();
        }
      }
    };

    window.addEventListener('gms:scan-barcode', onBarcode);
    window.addEventListener('gms:voice-bill', onVoiceBill);
    return () => {
      window.removeEventListener('gms:scan-barcode', onBarcode);
      window.removeEventListener('gms:voice-bill', onVoiceBill);
    };
  }, [products, grandTotal]);

  const handleHoldBill = async () => {
    if (cart.length === 0) return;
    const label = window.prompt('Label for held bill (e.g., Customer name):') || undefined;
    try {
      await apiFetch('/api/held-bills', {
        method: 'POST',
        body: JSON.stringify({
          label,
          customerId: selectedCustomerId || null,
          walkInName,
          walkInPhone,
          billingMode,
          overallDiscountPercent: overallDiscount,
          items: cart,
        }),
      });
      setCart([]);
      setNotice('Bill placed on hold.');
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleResumeHeldBill = async (hb: any) => {
    setCart(hb.itemsJson || []);
    setSelectedCustomerId(hb.customerId || '');
    setWalkInName(hb.walkInName || 'Walk-in Customer');
    setWalkInPhone(hb.walkInPhone || '');
    setBillingMode((hb.billingMode as 'GST' | 'NON_GST') || 'GST');
    setOverallDiscount(Number(hb.overallDiscountPercent || 0));
    await apiFetch(`/api/held-bills/${hb.id}`, { method: 'DELETE' });
    await loadData();
  };

  const handleCompleteSale = async () => {
    if (cart.length === 0) {
      setError('Add at least one medicine to the bill.');
      return;
    }
    setError('');
    setNotice('');
    setSubmitting(true);

    const payments =
      paymentMode === 'SPLIT'
        ? [
            ...(splitCash > 0 ? [{ mode: 'CASH', amount: splitCash }] : []),
            ...(splitUpi > 0 ? [{ mode: 'UPI', amount: splitUpi }] : []),
            ...(splitCredit > 0 ? [{ mode: 'CREDIT', amount: splitCredit }] : []),
          ]
        : [{ mode: paymentMode, amount: grandTotal }];

    const payload = {
      idempotencyKey: idempotencyRef.current,
      billingMode,
      customerId: selectedCustomerId || null,
      walkInName,
      walkInPhone,
      overallDiscountPercent: overallDiscount,
      items: cart.map((c) => ({
        productId: c.productId,
        batchId: c.batchId,
        quantity: c.quantity,
        discountPercent: c.discountPercent,
      })),
      payments,
    };

    try {
      const res = await apiFetch<{ sale: any; items: any[]; payments: any[] }>('/api/sales', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setPrintData(res);
      setCart([]);
      setOverallDiscount(0);
      idempotencyRef.current = crypto.randomUUID();
      setNotice(`Bill ${res.sale.invoiceNumber} saved!`);
      await loadData();
      onSaleCompleted();
    } catch (err) {
      const msg = (err as Error).message;
      if (msg.includes('Failed to fetch') || !navigator.onLine) {
        saveOfflineDraft(payload);
        setOfflineDraftCount(getOfflineDrafts().length);
        setNotice('Server offline! Bill saved as a local draft. Finalize once reconnected.');
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    try {
      const res = await apiFetch<{ customer: any }>('/api/customers', {
        method: 'POST',
        body: JSON.stringify({ name: newCustName.trim(), mobile: newCustMob.trim() }),
      });
      setCustomers((prev) => [...prev, res.customer]);
      setSelectedCustomerId(res.customer.id);
      setNewCustName('');
      setNewCustMob('');
      setShowQuickCust(false);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleOpenInvoice = async (saleId: string) => {
    try {
      const res = await apiFetch<{ sale: any; items: any[]; payments: any[] }>(
        `/api/sales/${saleId}`,
      );
      setPrintData(res);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleOpenReturnModal = async (saleId: string) => {
    try {
      const res = await apiFetch<{ sale: any; items: any[] }>(`/api/sales/${saleId}`);
      const quantities: Record<string, number> = {};
      for (const it of res.items) {
        quantities[it.id] = 0;
      }
      setReturnModal({
        sale: res.sale,
        items: res.items,
        quantities,
        condition: 'RESELLABLE',
        refundMode: 'CASH',
        reason: 'Customer return',
      });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnModal) return;
    const itemsToReturn = Object.entries(returnModal.quantities)
      .filter(([, qty]) => qty > 0)
      .map(([saleItemId, quantity]) => ({
        saleItemId,
        quantity,
        condition: returnModal.condition,
      }));
    if (itemsToReturn.length === 0) {
      setError('Enter return quantity for at least one item.');
      return;
    }
    try {
      await apiFetch('/api/sales-returns', {
        method: 'POST',
        body: JSON.stringify({
          saleId: returnModal.sale.id,
          reason: returnModal.reason || 'Customer return',
          refundMode: returnModal.refundMode,
          items: itemsToReturn,
        }),
      });
      setReturnModal(null);
      setNotice('Sales return processed and stock/ledger updated.');
      await loadData();
      onSaleCompleted();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCancelInvoice = async (saleId: string) => {
    const reason = window.prompt('Reason to cancel this bill? (Stock will be restored)');
    if (!reason) return;
    try {
      await apiFetch(`/api/sales/${saleId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      await loadData();
      onSaleCompleted();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSyncOfflineDrafts = async () => {
    const drafts = getOfflineDrafts() as any[];
    if (drafts.length === 0) return;
    let synced = 0;
    for (const d of drafts) {
      try {
        await apiFetch('/api/sales', { method: 'POST', body: JSON.stringify(d) });
        synced += 1;
      } catch (err) {
        setError(`Draft sync stopped: ${(err as Error).message}`);
        return;
      }
    }
    clearOfflineDrafts();
    setOfflineDraftCount(0);
    setNotice(`Synced ${synced} offline draft bill(s) to server.`);
    await loadData();
    onSaleCompleted();
  };

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold">
            {simpleMode ? 'New Bill / POS (नया बिल)' : 'POS Billing 2.0'}
          </h1>
          <p className="text-xs text-slate-500">FEFO earliest-expiry batch selection • Hold &amp; Return enabled</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-slate-300 dark:border-slate-600 overflow-hidden text-xs font-bold">
            <button
              onClick={() => setBillingMode('GST')}
              className={`px-3 py-2 ${billingMode === 'GST' ? 'bg-teal-700 text-white' : 'bg-white dark:bg-slate-800'}`}
            >
              GST Bill
            </button>
            {canNonGst && (
              <button
                onClick={() => setBillingMode('NON_GST')}
                className={`px-3 py-2 ${billingMode === 'NON_GST' ? 'bg-amber-600 text-white' : 'bg-white dark:bg-slate-800'}`}
              >
                Non-GST
              </button>
            )}
          </div>
        </div>
      </div>

      {offlineDraftCount > 0 && (
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-sm flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>{offlineDraftCount}</strong> offline draft bill(s) saved locally.
          </span>
          <div className="flex gap-2">
            <button
              onClick={handleSyncOfflineDrafts}
              className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-bold"
            >
              Submit Drafts Now
            </button>
            <button
              onClick={() => {
                clearOfflineDrafts();
                setOfflineDraftCount(0);
              }}
              className="px-3 py-1.5 rounded-lg bg-white border border-blue-300 text-xs font-bold"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {heldBills.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-amber-800 dark:text-amber-200">Held Bills ({heldBills.length}):</span>
          {heldBills.map((hb) => (
            <button
              key={hb.id}
              onClick={() => handleResumeHeldBill(hb)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 font-bold"
            >
              <PlayCircle className="w-3.5 h-3.5 text-amber-600" /> {hb.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-medium">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Medicine Search & Quick Pick */}
        <div className="lg:col-span-5 space-y-3">
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-3.5" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && filteredProducts.length === 1) {
                  addProductToCart(filteredProducts[0]);
                }
              }}
              placeholder={
                simpleMode
                  ? 'Search medicine, salt, batch, or barcode (दवाई खोजें)...'
                  : 'Search medicine, generic, salt, batch, or barcode...'
              }
              className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-teal-500 outline-none"
            />
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700 max-h-[380px] overflow-y-auto">
            {filteredProducts.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                No medicines found. Add medicines in Stock or Purchase first.
              </div>
            ) : (
              filteredProducts.map((p) => (
                <button
                  key={p.id}
                  onClick={() => addProductToCart(p)}
                  className="w-full p-3 text-left hover:bg-teal-50 dark:hover:bg-slate-700/60 flex items-center justify-between gap-2 transition"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{p.name}</div>
                    <div className="text-xs text-slate-500 truncate">
                      {p.genericName || p.categoryName} • Rack: {p.rackLocation || '-'} • GST {p.gstRate}%
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold text-sm text-teal-700 dark:text-teal-400">
                      {formatINR(p.batches?.[0]?.sellingPrice ?? p.mrp)}
                    </div>
                    <div
                      className={`text-[11px] font-semibold ${
                        p.availableStock > 0 ? 'text-emerald-600' : 'text-red-500'
                      }`}
                    >
                      Stock: {p.availableStock}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right: Cart & Payment */}
        <div className="lg:col-span-7 space-y-3">
          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3 flex flex-wrap gap-2 items-center">
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="flex-1 min-w-[180px] px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
            >
              <option value="">Walk-in Customer (नकद ग्राहक)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.mobile ? `(${c.mobile})` : ''} — Udhar: ₹{c.outstandingBalance}
                </option>
              ))}
            </select>
            <button
              onClick={() => setShowQuickCust(!showQuickCust)}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold flex items-center gap-1.5 hover:bg-slate-200"
            >
              <UserPlus className="w-4 h-4" /> New Customer
            </button>
            {!selectedCustomerId && (
              <div className="w-full grid grid-cols-2 gap-2 pt-1">
                <input
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  placeholder="Customer Name (optional)"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
                <input
                  value={walkInPhone}
                  onChange={(e) => setWalkInPhone(e.target.value)}
                  placeholder="Mobile (for WhatsApp bill)"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
              </div>
            )}
            {showQuickCust && (
              <form onSubmit={handleQuickAddCustomer} className="w-full flex flex-wrap gap-2 pt-2 border-t border-slate-200">
                <input
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="Customer Name *"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <input
                  value={newCustMob}
                  onChange={(e) => setNewCustMob(e.target.value)}
                  placeholder="Mobile Number"
                  className="w-36 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold">
                  Save
                </button>
              </form>
            )}
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3 space-y-2">
            {cart.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">
                {simpleMode
                  ? 'Tap any medicine on the left to add it to the bill (बिल में जोड़ने के लिए दवाई चुनें)'
                  : 'Cart is empty. Select a medicine to begin billing.'}
              </div>
            ) : (
              cart.map((line, idx) => (
                <div
                  key={line.productId}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-[160px] flex-1">
                    <div className="font-bold text-sm">{line.name}</div>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <select
                        value={line.batchId}
                        onChange={(e) => {
                          const b = line.batches.find((x) => x.id === e.target.value);
                          if (!b) return;
                          setCart((prev) =>
                            prev.map((c, i) =>
                              i === idx
                                ? {
                                    ...c,
                                    batchId: b.id,
                                    batchNumber: b.batchNumber,
                                    sellingPrice: Number(b.sellingPrice),
                                  }
                                : c,
                            ),
                          );
                        }}
                        className="text-xs px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800"
                      >
                        {line.batches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.batchNumber} (Exp {String(b.expiryDate).slice(0, 7)}) • Avail: {b.availableQuantity}
                          </option>
                        ))}
                      </select>
                      <span className="text-xs font-semibold text-teal-700">
                        {formatINR(line.sellingPrice)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() =>
                        setCart((prev) =>
                          prev
                            .map((c, i) => (i === idx ? { ...c, quantity: c.quantity - 1 } : c))
                            .filter((c) => c.quantity > 0),
                        )
                      }
                      className="w-9 h-9 rounded-xl bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={line.availableStock}
                      value={line.quantity}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(line.availableStock, Number(e.target.value) || 1));
                        setCart((prev) => prev.map((c, i) => (i === idx ? { ...c, quantity: val } : c)));
                      }}
                      className="w-12 text-center py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-bold bg-white dark:bg-slate-800"
                    />
                    <button
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((c, i) =>
                            i === idx && c.quantity < c.availableStock
                              ? { ...c, quantity: c.quantity + 1 }
                              : c,
                          ),
                        )
                      }
                      className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center font-bold"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-2 text-red-500 hover:bg-red-50 rounded-lg ml-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}

            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold">Extra Discount %:</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={overallDiscount}
                    onChange={(e) => setOverallDiscount(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                    className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="text-right">
                  <span className="text-xs text-slate-500 block">Grand Total (कुल राशि)</span>
                  <span className="text-2xl font-extrabold text-teal-700 dark:text-teal-400">
                    {formatINR(grandTotal)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['CASH', 'UPI', 'CARD', 'CREDIT', 'SPLIT'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setPaymentMode(m)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border ${
                      paymentMode === m
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {m === 'CREDIT' ? 'CREDIT (UDHAR)' : m}
                  </button>
                ))}
              </div>

              {paymentMode === 'SPLIT' && (
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <label className="block mb-1 font-semibold">Cash</label>
                    <input
                      type="number"
                      value={splitCash}
                      onChange={(e) => setSplitCash(Number(e.target.value) || 0)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">UPI</label>
                    <input
                      type="number"
                      value={splitUpi}
                      onChange={(e) => setSplitUpi(Number(e.target.value) || 0)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">Credit (Udhar)</label>
                    <input
                      type="number"
                      value={splitCredit}
                      onChange={(e) => setSplitCredit(Number(e.target.value) || 0)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300"
                    />
                  </div>
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={handleHoldBill}
                  className="px-4 py-3.5 rounded-xl bg-amber-100 text-amber-800 font-bold text-sm disabled:opacity-50 flex items-center gap-1.5"
                >
                  <PauseCircle className="w-4 h-4" /> Hold
                </button>
                <button
                  disabled={submitting || cart.length === 0}
                  onClick={handleCompleteSale}
                  className="flex-1 py-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-extrabold text-base shadow-md transition"
                >
                  {submitting
                    ? 'Saving Bill...'
                    : simpleMode
                      ? `Save & Print Bill — ${formatINR(grandTotal)} (बिल सेव करें)`
                      : `Complete & Print Bill — ${formatINR(grandTotal)}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Invoices */}
      <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-base">
            {simpleMode ? 'Recent Bills (हाल के बिल)' : 'Recent Invoices'}
          </h2>
          <input
            value={invoiceSearch}
            onChange={(e) => setInvoiceSearch(e.target.value)}
            placeholder="Search invoice # or customer..."
            className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-xs w-60"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-xs text-slate-500">
                <th className="py-2 pr-3">Invoice</th>
                <th className="py-2 pr-3">Mode</th>
                <th className="py-2 pr-3">Customer</th>
                <th className="py-2 pr-3">Total</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {filteredSales.map((s) => (
                <tr key={s.id}>
                  <td className="py-2 pr-3 font-bold">{s.invoiceNumber}</td>
                  <td className="py-2 pr-3 text-xs">{s.billingMode}</td>
                  <td className="py-2 pr-3">{s.customerName}</td>
                  <td className="py-2 pr-3 font-semibold">{formatINR(s.totalAmount)}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                        s.status === 'COMPLETED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="py-2 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      onClick={() => handleOpenInvoice(s.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-semibold hover:bg-slate-200"
                    >
                      <Printer className="w-3.5 h-3.5" /> Print
                    </button>
                    {s.status === 'COMPLETED' && (
                      <button
                        onClick={() => handleOpenReturnModal(s.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-semibold hover:bg-amber-100"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Return
                      </button>
                    )}
                    {s.status === 'COMPLETED' &&
                      (user.role === 'ADMIN' || user.permissions.includes('billing:cancel')) && (
                        <button
                          onClick={() => handleCancelInvoice(s.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 text-red-600 text-xs font-semibold hover:bg-red-100"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Cancel
                        </button>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {printData && (
        <InvoicePrintModal
          sale={printData.sale}
          items={printData.items}
          payments={printData.payments}
          storeSettings={storeSettings}
          googleSettings={googleSettings}
          onClose={() => setPrintData(null)}
        />
      )}

      {returnModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSubmitReturn}
            className="bg-white dark:bg-slate-800 rounded-2xl p-5 w-full max-w-lg space-y-3 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <h3 className="font-extrabold text-base">
              Sales Return — {returnModal.sale.invoiceNumber}
            </h3>
            <div className="space-y-2 text-xs">
              {returnModal.items.map((it) => {
                const eligible = it.quantity - it.returnedQuantity;
                return (
                  <div key={it.id} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-900">
                    <div>
                      <div className="font-bold">{it.productName}</div>
                      <div className="text-slate-500">Batch {it.batchNumber} • Eligible: {eligible}</div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={eligible}
                      value={returnModal.quantities[it.id] ?? 0}
                      onChange={(e) =>
                        setReturnModal({
                          ...returnModal,
                          quantities: {
                            ...returnModal.quantities,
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
            <div className="grid grid-cols-2 gap-2 text-xs">
              <select
                value={returnModal.condition}
                onChange={(e) =>
                  setReturnModal({
                    ...returnModal,
                    condition: e.target.value as 'RESELLABLE' | 'DAMAGED' | 'QUARANTINE',
                  })
                }
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-slate-900"
              >
                <option value="RESELLABLE">Resellable (Restore Stock)</option>
                <option value="DAMAGED">Damaged</option>
                <option value="QUARANTINE">Quarantine</option>
              </select>
              <select
                value={returnModal.refundMode}
                onChange={(e) =>
                  setReturnModal({
                    ...returnModal,
                    refundMode: e.target.value as 'CASH' | 'UPI' | 'CREDIT_ADJUSTMENT',
                  })
                }
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-slate-900"
              >
                <option value="CASH">Cash Refund</option>
                <option value="UPI">UPI Refund</option>
                <option value="CREDIT_ADJUSTMENT">Adjust Customer Udhar</option>
              </select>
            </div>
            <input
              required
              value={returnModal.reason}
              onChange={(e) => setReturnModal({ ...returnModal, reason: e.target.value })}
              placeholder="Return Reason *"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReturnModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-bold"
              >
                Process Return
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

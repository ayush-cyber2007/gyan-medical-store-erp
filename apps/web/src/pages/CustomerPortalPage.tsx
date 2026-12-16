import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CreditCard,
  FileText,
  Heart,
  LogOut,
  MapPin,
  MessageSquare,
  Search,
  ShoppingBag,
  Star,
} from 'lucide-react';
import { formatINR } from '../lib/api';

const CUST_TOKEN_KEY = 'gms_customer_token';

async function custFetch<T = any>(path: string, options?: RequestInit): Promise<T> {
  const token = sessionStorage.getItem(CUST_TOKEN_KEY);
  const headers = new Headers(options?.headers);
  if (!headers.has('Content-Type') && options?.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error (${res.status})`);
  return data as T;
}

export const CustomerPortalPage: React.FC<{ onBackToStaffLogin: () => void }> = ({
  onBackToStaffLogin,
}) => {
  const [storeInfo, setStoreInfo] = useState<any>(null);
  const [catalogue, setCatalogue] = useState<any[]>([]);
  const [catSearch, setCatSearch] = useState('');
  const [custUser, setCustUser] = useState<any>(null);
  const [loyalty, setLoyalty] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [cart, setCart] = useState<{ productId: string; name: string; mrp: number; quantity: number; prescriptionRequired: boolean }[]>([]);
  const [rxDataUrl, setRxDataUrl] = useState('');
  const [fulfillment, setFulfillment] = useState<'PICKUP' | 'DELIVERY'>('PICKUP');
  const [deliveryAddr, setDeliveryAddr] = useState('');
  const [tab, setTab] = useState<'catalogue' | 'orders' | 'bills' | 'card' | 'support'>('catalogue');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [tktSubject, setTktSubject] = useState('');
  const [tktDesc, setTktDesc] = useState('');
  const [fbRating, setFbRating] = useState(5);
  const [fbComment, setFbComment] = useState('');

  const loadPublic = async () => {
    try {
      const [sRes, cRes] = await Promise.all([
        custFetch('/api/public/store'),
        custFetch(`/api/public/catalogue?q=${encodeURIComponent(catSearch)}`),
      ]);
      setStoreInfo(sRes);
      setCatalogue(cRes.catalogue || []);
    } catch {
      // ignore
    }
  };

  const loadPrivate = async () => {
    try {
      const [meRes, invRes, ordRes, tktRes] = await Promise.all([
        custFetch('/api/customer/me'),
        custFetch('/api/customer/invoices'),
        custFetch('/api/customer/orders'),
        custFetch('/api/customer/tickets'),
      ]);
      setCustUser(meRes.profile);
      setLoyalty(meRes.loyalty);
      setInvoices(invRes.invoices || []);
      setOrders(ordRes.orders || []);
      setTickets(tktRes.tickets || []);
    } catch {
      setCustUser(null);
    }
  };

  useEffect(() => {
    loadPublic();
  }, [catSearch]);

  useEffect(() => {
    if (sessionStorage.getItem(CUST_TOKEN_KEY)) {
      loadPrivate();
    }
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      const endpoint = authMode === 'login' ? '/api/customer/auth/login' : '/api/customer/auth/register';
      const res = await custFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(authMode === 'login' ? { mobile, password } : { name, mobile, password }),
      });
      sessionStorage.setItem(CUST_TOKEN_KEY, res.token);
      await loadPrivate();
    } catch (error) {
      setErr((error as Error).message);
    }
  };

  const handlePlaceOrder = async () => {
    setErr('');
    setMsg('');
    try {
      const res = await custFetch('/api/customer/orders', {
        method: 'POST',
        body: JSON.stringify({
          fulfillmentType: fulfillment,
          deliveryAddress: deliveryAddr,
          prescriptionDataUrl: rxDataUrl,
          items: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })),
        }),
      });
      setCart([]);
      setRxDataUrl('');
      setMsg(`Order ${res.order.orderNumber} submitted (${res.order.status})!`);
      await loadPrivate();
      setTab('orders');
    } catch (error) {
      setErr((error as Error).message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-12">
      <header className="bg-gradient-to-r from-slate-900 via-teal-900 to-emerald-800 text-white p-4 shadow-md">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold">
              {storeInfo?.store?.businessName || 'GYAN MEDICAL STORE'} — Customer Portal
            </h1>
            <p className="text-xs text-teal-100 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />
              Shop No. 51, Gurudwara Road, Nanakmatta, Uttarakhand, India
            </p>
          </div>
          <div className="flex items-center gap-2">
            {storeInfo?.google?.directionsUrl && (
              <a
                href={storeInfo.google.directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl bg-white/15 text-xs font-bold"
              >
                Directions
              </a>
            )}
            <button
              onClick={onBackToStaffLogin}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white text-slate-900 text-xs font-bold"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Staff ERP Login
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto p-4 space-y-4">
        {err && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{err}</div>}
        {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">{msg}</div>}

        {!custUser ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <form
              onSubmit={handleAuth}
              className="md:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm"
            >
              <div className="flex gap-2 border-b border-slate-100 pb-2">
                <button
                  type="button"
                  onClick={() => setAuthMode('login')}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold ${
                    authMode === 'login' ? 'bg-teal-700 text-white' : 'bg-slate-100'
                  }`}
                >
                  Customer Login
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('register')}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold ${
                    authMode === 'register' ? 'bg-teal-700 text-white' : 'bg-slate-100'
                  }`}
                >
                  New Registration
                </button>
              </div>
              {authMode === 'register' && (
                <input
                  required
                  placeholder="Full Name *"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              )}
              <input
                required
                placeholder="Mobile Number *"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <input
                required
                type="password"
                placeholder="Password (min 6 chars) *"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-teal-700 text-white font-bold text-sm"
              >
                {authMode === 'login' ? 'Login to My Account' : 'Create Customer Account'}
              </button>
            </form>

            <div className="md:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-bold text-base">Digital Medicine Catalogue</h2>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  value={catSearch}
                  onChange={(e) => setCatSearch(e.target.value)}
                  placeholder="Search medicine, brand, or generic name..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-sm">
                {catalogue.map((p) => (
                  <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold">{p.name}</div>
                      <div className="text-xs text-slate-500">
                        {p.genericName || p.categoryName} {p.prescriptionRequired ? '• Rx Required' : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold">{formatINR(p.mrp)}</div>
                      <span className={`text-[11px] font-bold ${p.inStock ? 'text-emerald-600' : 'text-red-500'}`}>
                        {p.inStock ? 'Available' : 'Enquire'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-extrabold text-lg">Namaste, {custUser.name}</div>
                <div className="text-xs text-slate-500">
                  Card ID: <strong>{custUser.digitalCardCode}</strong> • Udhar Balance:{' '}
                  <strong>{formatINR(custUser.outstandingBalance)}</strong> • Reward Points:{' '}
                  <strong>{loyalty?.pointsBalance ?? 0}</strong> ({loyalty?.tier ?? 'SILVER'})
                </div>
              </div>
              <button
                onClick={() => {
                  sessionStorage.removeItem(CUST_TOKEN_KEY);
                  setCustUser(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold"
              >
                <LogOut className="w-4 h-4" /> Logout
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { id: 'catalogue', label: 'Catalogue & Order', icon: <ShoppingBag className="w-4 h-4" /> },
                { id: 'orders', label: `My Orders (${orders.length})`, icon: <FileText className="w-4 h-4" /> },
                { id: 'bills', label: `My Bills (${invoices.length})`, icon: <FileText className="w-4 h-4" /> },
                { id: 'card', label: 'Digital Card & Rewards', icon: <CreditCard className="w-4 h-4" /> },
                { id: 'support', label: 'Support & Feedback', icon: <MessageSquare className="w-4 h-4" /> },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id as typeof tab)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border ${
                    tab === t.id ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-slate-300'
                  }`}
                >
                  {t.icon} {t.label}
                </button>
              ))}
            </div>

            {tab === 'catalogue' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      value={catSearch}
                      onChange={(e) => setCatSearch(e.target.value)}
                      placeholder="Search medicines..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto text-sm">
                    {catalogue.map((p) => (
                      <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold">{p.name}</div>
                          <div className="text-xs text-slate-500">
                            {p.genericName || p.categoryName} • MRP {formatINR(p.mrp)}
                            {p.prescriptionRequired ? ' • Rx Required' : ''}
                          </div>
                        </div>
                        <button
                          onClick={() =>
                            setCart((prev) => {
                              const idx = prev.findIndex((c) => c.productId === p.id);
                              if (idx >= 0) {
                                const copy = [...prev];
                                copy[idx].quantity += 1;
                                return copy;
                              }
                              return [
                                ...prev,
                                {
                                  productId: p.id,
                                  name: p.name,
                                  mrp: Number(p.mrp),
                                  quantity: 1,
                                  prescriptionRequired: p.prescriptionRequired,
                                },
                              ];
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-teal-700 text-white text-xs font-bold"
                        >
                          + Add
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <h3 className="font-bold text-base">Order / Reservation Request</h3>
                  {cart.length === 0 ? (
                    <p className="text-xs text-slate-500">Add medicines to request pickup or delivery.</p>
                  ) : (
                    <>
                      <div className="space-y-1.5 text-xs">
                        {cart.map((c) => (
                          <div key={c.productId} className="flex justify-between">
                            <span>
                              {c.name} × {c.quantity}
                            </span>
                            <strong>{formatINR(c.mrp * c.quantity)}</strong>
                          </div>
                        ))}
                      </div>
                      <select
                        value={fulfillment}
                        onChange={(e) => setFulfillment(e.target.value as 'PICKUP' | 'DELIVERY')}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      >
                        <option value="PICKUP">Store Pickup (Nanakmatta)</option>
                        <option value="DELIVERY">Home Delivery Request</option>
                      </select>
                      {fulfillment === 'DELIVERY' && (
                        <input
                          placeholder="Delivery Address *"
                          value={deliveryAddr}
                          onChange={(e) => setDeliveryAddr(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                      )}
                      {cart.some((c) => c.prescriptionRequired) && (
                        <div className="text-xs space-y-1">
                          <label className="font-bold text-amber-700 block">
                            Prescription Required (Upload Image/Ref):
                          </label>
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const reader = new FileReader();
                              reader.onload = () => setRxDataUrl(String(reader.result || ''));
                              reader.readAsDataURL(file);
                            }}
                            className="text-xs"
                          />
                        </div>
                      )}
                      <button
                        onClick={handlePlaceOrder}
                        className="w-full py-2.5 rounded-xl bg-teal-700 text-white text-sm font-bold"
                      >
                        Submit Order Request
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {tab === 'orders' && (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
                {orders.map((o) => (
                  <div key={o.id} className="p-3 rounded-xl bg-slate-50 flex flex-wrap justify-between items-center gap-2 text-xs">
                    <div>
                      <div className="font-bold text-sm">{o.orderNumber}</div>
                      <div className="text-slate-500">
                        {o.fulfillmentType} • Est: {formatINR(o.estimatedTotal)} •{' '}
                        {new Date(o.createdAt).toLocaleDateString('en-IN')}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-full bg-teal-100 text-teal-800 font-bold">
                        {o.status}
                      </span>
                      {['PENDING', 'UNDER_REVIEW'].includes(o.status) && (
                        <button
                          onClick={async () => {
                            await custFetch(`/api/customer/orders/${o.id}/cancel`, { method: 'POST' });
                            await loadPrivate();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-red-50 text-red-600 font-bold"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === 'bills' && (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
                {invoices.map((inv) => (
                  <div key={inv.id} className="p-3 rounded-xl bg-slate-50 flex justify-between text-xs">
                    <div>
                      <div className="font-bold text-sm">{inv.invoiceNumber}</div>
                      <div className="text-slate-500">{new Date(inv.createdAt).toLocaleDateString('en-IN')}</div>
                    </div>
                    <div className="text-right font-bold">{formatINR(inv.totalAmount)}</div>
                  </div>
                ))}
              </div>
            )}

            {tab === 'card' && (
              <div className="bg-gradient-to-br from-slate-900 to-teal-900 text-white rounded-2xl p-6 max-w-md space-y-4 shadow-lg">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-xs text-teal-200 font-bold">DIGITAL MEMBERSHIP CARD</div>
                    <div className="text-lg font-extrabold">GYAN MEDICAL STORE</div>
                    <div className="text-xs text-teal-100">Shop No. 51, Nanakmatta, Uttarakhand</div>
                  </div>
                  <Award className="w-8 h-8 text-amber-400" />
                </div>
                <div className="flex items-center gap-4">
                  {custUser.cardQrDataUrl && (
                    <img src={custUser.cardQrDataUrl} alt="Card QR" className="w-24 h-24 rounded-xl bg-white p-1" />
                  )}
                  <div className="text-sm space-y-1">
                    <div className="font-bold">{custUser.name}</div>
                    <div className="text-xs font-mono text-teal-200">{custUser.digitalCardCode}</div>
                    <div className="text-xs">
                      Tier: <strong>{loyalty?.tier ?? 'SILVER'}</strong> • Points:{' '}
                      <strong>{loyalty?.pointsBalance ?? 0}</strong>
                    </div>
                    {loyalty?.referralCode && (
                      <div className="text-xs text-amber-300">Referral: {loyalty.referralCode}</div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {tab === 'support' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await custFetch('/api/customer/tickets', {
                      method: 'POST',
                      body: JSON.stringify({ subject: tktSubject, description: tktDesc }),
                    });
                    setTktSubject('');
                    setTktDesc('');
                    await loadPrivate();
                  }}
                  className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
                >
                  <h3 className="font-bold text-sm">Raise Support Ticket</h3>
                  <input
                    required
                    placeholder="Subject *"
                    value={tktSubject}
                    onChange={(e) => setTktSubject(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  <textarea
                    required
                    rows={3}
                    placeholder="Describe your query..."
                    value={tktDesc}
                    onChange={(e) => setTktDesc(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold">
                    Submit Ticket
                  </button>
                  <div className="space-y-1.5 pt-2">
                    {tickets.map((t) => (
                      <div key={t.id} className="p-2 rounded-xl bg-slate-50 text-xs flex justify-between">
                        <span>
                          <strong>{t.ticketNumber}</strong>: {t.subject}
                        </span>
                        <span className="font-bold text-teal-700">{t.status}</span>
                      </div>
                    ))}
                  </div>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await custFetch('/api/customer/feedback', {
                      method: 'POST',
                      body: JSON.stringify({ overallRating: fbRating, comments: fbComment }),
                    });
                    setFbComment('');
                    setMsg('Thank you for your feedback!');
                  }}
                  className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
                >
                  <h3 className="font-bold text-sm flex items-center gap-1.5">
                    <Star className="w-4 h-4 text-amber-500" /> Store Service Feedback
                  </h3>
                  <select
                    value={fbRating}
                    onChange={(e) => setFbRating(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} Stars
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={3}
                    placeholder="Suggestions or feedback..."
                    value={fbComment}
                    onChange={(e) => setFbComment(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold">
                    Submit Feedback
                  </button>
                  {storeInfo?.google?.reviewUrl && (
                    <a
                      href={storeInfo.google.reviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-center py-2 rounded-xl bg-amber-400 text-slate-900 text-xs font-bold"
                    >
                      Review Us on Google
                    </a>
                  )}
                </form>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

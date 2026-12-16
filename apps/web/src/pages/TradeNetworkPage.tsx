import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Globe, MapPin, ShieldCheck, Store } from 'lucide-react';
import { apiFetch, formatINR, type ApiUser } from '../lib/api';

export const TradeNetworkPage: React.FC<{
  user: ApiUser;
  simpleMode: boolean;
  refreshTick: number;
}> = ({ user, simpleMode, refreshTick }) => {
  const [subTab, setSubTab] = useState<'marketplace' | 'salesman' | 'branches'>('marketplace');
  const [partners, setPartners] = useState<any[]>([]);
  const [listings, setListings] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [visits, setVisits] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [compareProdId, setCompareProdId] = useState('');
  const [compareOffers, setCompareOffers] = useState<any[]>([]);
  const [error, setError] = useState('');

  const [partnerForm, setPartnerForm] = useState({
    businessName: '',
    partnerType: 'WHOLESALER',
    gstin: '',
    drugLicence: '',
    city: '',
  });
  const [listingForm, setListingForm] = useState({
    tradePartnerId: '',
    productId: '',
    wholesaleRate: 0,
    discountPercent: 0,
    gstRate: 12,
    freightPerUnit: 0,
    moq: 10,
    availableQuantity: 100,
  });
  const [visitForm, setVisitForm] = useState({
    retailerName: '',
    retailerPhone: '',
    locationNotes: '',
    orderValue: 0,
  });
  const [branchForm, setBranchForm] = useState({ code: '', name: '', address: '' });

  const isAdmin = user.role === 'ADMIN';

  const loadAll = async () => {
    try {
      const [ptRes, lRes, pRes, vRes, bRes] = await Promise.all([
        apiFetch<{ partners: any[] }>('/api/v8/partners'),
        apiFetch<{ listings: any[] }>('/api/v8/marketplace/listings'),
        apiFetch<{ products: any[] }>('/api/products'),
        apiFetch<{ visits: any[] }>('/api/v8/salesman/visits'),
        apiFetch<{ branches: any[] }>('/api/v8/branches'),
      ]);
      setPartners(ptRes.partners || []);
      setListings(lRes.listings || []);
      setProducts(pRes.products || []);
      setVisits(vRes.visits || []);
      setBranches(bRes.branches || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, [refreshTick]);

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      <h1 className="text-xl font-extrabold flex items-center gap-2">
        <Globe className="w-5 h-5 text-teal-600" />
        {simpleMode
          ? 'Wholesale Trade Network & Branches (थोक व्यापार नेटवर्क)'
          : 'Pharmaceutical Trade Network V8.0'}
      </h1>

      {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{error}</div>}

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'marketplace', label: 'Wholesale Marketplace & Compare', icon: <Store className="w-4 h-4" /> },
          { id: 'salesman', label: `Salesman Field Force (${visits.length})`, icon: <MapPin className="w-4 h-4" /> },
          { id: 'branches', label: `Multi-Store Branches (${branches.length})`, icon: <Building2 className="w-4 h-4" /> },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border ${
              subTab === t.id
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {subTab === 'marketplace' && (
        <div className="space-y-4">
          {/* Landed Cost Comparison */}
          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h2 className="font-bold text-base">Multi-Wholesaler Total Landed Cost Comparison</h2>
            <select
              value={compareProdId}
              onChange={async (e) => {
                const id = e.target.value;
                setCompareProdId(id);
                if (!id) {
                  setCompareOffers([]);
                  return;
                }
                const res = await apiFetch<{ offers: any[] }>(`/api/v8/marketplace/compare/${id}`);
                setCompareOffers(res.offers || []);
              }}
              className="w-full max-w-md px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-slate-900 text-sm"
            >
              <option value="">Select medicine to compare verified offers...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {compareOffers.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-1.5 pr-3">Verified Supplier</th>
                      <th className="py-1.5 pr-3">Rate</th>
                      <th className="py-1.5 pr-3">Disc %</th>
                      <th className="py-1.5 pr-3">GST %</th>
                      <th className="py-1.5 pr-3">Freight</th>
                      <th className="py-1.5 pr-3">MOQ</th>
                      <th className="py-1.5">Total Landed Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {compareOffers.map((o, idx) => (
                      <tr key={o.id} className={idx === 0 ? 'bg-emerald-50/70' : ''}>
                        <td className="py-1.5 pr-3 font-bold">
                          {o.businessName} {idx === 0 ? '★ Best' : ''}
                        </td>
                        <td className="py-1.5 pr-3">{formatINR(o.wholesaleRate)}</td>
                        <td className="py-1.5 pr-3">{o.discountPercent}%</td>
                        <td className="py-1.5 pr-3">{o.gstRate}%</td>
                        <td className="py-1.5 pr-3">{formatINR(o.freightPerUnit)}</td>
                        <td className="py-1.5 pr-3">{o.moq}</td>
                        <td className="py-1.5 font-extrabold text-teal-700">
                          {formatINR(o.estimatedLandedCost)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Register & Verify Trade Partner */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError('');
                try {
                  await apiFetch('/api/v8/partners', {
                    method: 'POST',
                    body: JSON.stringify(partnerForm),
                  });
                  setPartnerForm({
                    businessName: '',
                    partnerType: 'WHOLESALER',
                    gstin: '',
                    drugLicence: '',
                    city: '',
                  });
                  await loadAll();
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
              className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2.5"
            >
              <h3 className="font-bold text-sm">Register Wholesale / Distributor Partner</h3>
              <input
                required
                placeholder="Business Name *"
                value={partnerForm.businessName}
                onChange={(e) => setPartnerForm({ ...partnerForm, businessName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={partnerForm.partnerType}
                  onChange={(e) => setPartnerForm({ ...partnerForm, partnerType: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="WHOLESALER">Wholesaler</option>
                  <option value="DISTRIBUTOR">Distributor</option>
                  <option value="MANUFACTURER">Manufacturer</option>
                  <option value="RETAILER">Retailer</option>
                </select>
                <input
                  placeholder="City"
                  value={partnerForm.city}
                  onChange={(e) => setPartnerForm({ ...partnerForm, city: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <input
                  placeholder="GSTIN"
                  value={partnerForm.gstin}
                  onChange={(e) => setPartnerForm({ ...partnerForm, gstin: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <input
                  placeholder="Drug Licence No"
                  value={partnerForm.drugLicence}
                  onChange={(e) => setPartnerForm({ ...partnerForm, drugLicence: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <button type="submit" className="px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold">
                Register Partner
              </button>

              <div className="space-y-1.5 pt-2">
                {partners.map((pt) => (
                  <div key={pt.id} className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between items-center text-xs">
                    <div>
                      <strong>{pt.businessName}</strong> ({pt.partnerType})
                      <div className="text-slate-500">GSTIN: {pt.gstin || '-'} • DL: {pt.drugLicence || '-'}</div>
                    </div>
                    {pt.verificationStatus === 'VERIFIED' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                        <ShieldCheck className="w-3.5 h-3.5" /> VERIFIED
                      </span>
                    ) : (
                      isAdmin && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/v8/partners/${pt.id}/verify`, {
                              method: 'POST',
                              body: JSON.stringify({ status: 'VERIFIED' }),
                            });
                            await loadAll();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                        >
                          Verify
                        </button>
                      )
                    )}
                  </div>
                ))}
              </div>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError('');
                try {
                  await apiFetch('/api/v8/marketplace/listings', {
                    method: 'POST',
                    body: JSON.stringify(listingForm),
                  });
                  await loadAll();
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
              className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2.5"
            >
              <h3 className="font-bold text-sm">Add Verified Wholesale Offer</h3>
              <select
                required
                value={listingForm.tradePartnerId}
                onChange={(e) => setListingForm({ ...listingForm, tradePartnerId: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-slate-900 text-xs"
              >
                <option value="">Select Verified Partner *</option>
                {partners
                  .filter((p) => p.verificationStatus === 'VERIFIED')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.businessName}
                    </option>
                  ))}
              </select>
              <select
                required
                value={listingForm.productId}
                onChange={(e) => setListingForm({ ...listingForm, productId: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-slate-900 text-xs"
              >
                <option value="">Select Medicine *</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <input
                  type="number"
                  step="0.01"
                  placeholder="Rate ₹"
                  value={listingForm.wholesaleRate || ''}
                  onChange={(e) =>
                    setListingForm({ ...listingForm, wholesaleRate: Number(e.target.value) || 0 })
                  }
                  className="px-3 py-2 rounded-xl border border-slate-300"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Freight/unit ₹"
                  value={listingForm.freightPerUnit || ''}
                  onChange={(e) =>
                    setListingForm({ ...listingForm, freightPerUnit: Number(e.target.value) || 0 })
                  }
                  className="px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <button type="submit" className="px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold">
                Publish Offer
              </button>
              <div className="text-xs text-slate-500 pt-1">
                Active Marketplace Listings: <strong>{listings.length}</strong>
              </div>
            </form>
          </div>
        </div>
      )}

      {subTab === 'salesman' && (
        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
          <h2 className="font-bold text-base">Field Force / Salesman Visits</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/v8/salesman/visits', {
                method: 'POST',
                body: JSON.stringify(visitForm),
              });
              setVisitForm({ retailerName: '', retailerPhone: '', locationNotes: '', orderValue: 0 });
              await loadAll();
            }}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2"
          >
            <input
              required
              placeholder="Retailer / Clinic Name *"
              value={visitForm.retailerName}
              onChange={(e) => setVisitForm({ ...visitForm, retailerName: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              placeholder="Phone"
              value={visitForm.retailerPhone}
              onChange={(e) => setVisitForm({ ...visitForm, retailerPhone: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              placeholder="Location / Notes"
              value={visitForm.locationNotes}
              onChange={(e) => setVisitForm({ ...visitForm, locationNotes: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold">
              Check-In Visit
            </button>
          </form>

          <div className="space-y-2 text-xs">
            {visits.map((v) => (
              <div key={v.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between items-center">
                <div>
                  <div className="font-bold">{v.retailerName} ({v.retailerPhone || '-'})</div>
                  <div className="text-slate-500">
                    {v.locationNotes} • Order: {formatINR(v.orderValue)} • {v.status}
                  </div>
                </div>
                {v.status === 'CHECKED_IN' && (
                  <button
                    onClick={async () => {
                      const val = window.prompt('Collected order value (₹):', '0');
                      await apiFetch(`/api/v8/salesman/visits/${v.id}/checkout`, {
                        method: 'POST',
                        body: JSON.stringify({ orderValue: Number(val || 0) }),
                      });
                      await loadAll();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                  >
                    Check-Out
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'branches' && (
        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
          <h2 className="font-bold text-base">Multi-Store / Branch Readiness</h2>
          <p className="text-xs text-slate-500">
            Single-store operation at Shop No. 51, Nanakmatta remains the default. Add branches only when expanding.
          </p>
          {isAdmin && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/v8/branches', {
                  method: 'POST',
                  body: JSON.stringify(branchForm),
                });
                setBranchForm({ code: '', name: '', address: '' });
                await loadAll();
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2"
            >
              <input
                required
                placeholder="Branch Code *"
                value={branchForm.code}
                onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                required
                placeholder="Branch Name *"
                value={branchForm.name}
                onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                required
                placeholder="Address *"
                value={branchForm.address}
                onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold">
                Add Branch
              </button>
            </form>
          )}
          <div className="space-y-2 text-xs">
            {branches.map((b) => (
              <div key={b.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between items-center">
                <div>
                  <div className="font-bold">
                    {b.name} ({b.code})
                  </div>
                  <div className="text-slate-500">{b.address}</div>
                </div>
                {b.isDefault && (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Primary Store
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

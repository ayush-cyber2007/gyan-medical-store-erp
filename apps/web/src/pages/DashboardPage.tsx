import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ExternalLink,
  HardDrive,
  IndianRupee,
  MapPin,
  Package,
  PlusCircle,
  ShieldCheck,
  ShoppingCart,
  Star,
  TrendingUp,
  Users,
} from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';

interface DashboardPageProps {
  simpleMode: boolean;
  onNavigate: (tab: string) => void;
  googleSettings: Record<string, any> | null;
  storeSettings: Record<string, any> | null;
  refreshTick: number;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  simpleMode,
  onNavigate,
  googleSettings,
  storeSettings,
  refreshTick,
}) => {
  const [data, setData] = useState<{
    kpis: Record<string, number>;
    dailySeries: { date: string; sales: number; profit: number }[];
  } | null>(null);
  const [v2, setV2] = useState<{
    comparisons: {
      todaySales: number;
      yesterdaySales: number;
      dayChangePct: number | null;
      thisWeekSales: number;
      lastWeekSales: number;
      weekChangePct: number | null;
    };
    fastMoving: { productId: string; name: string; soldQty: number }[];
    slowMoving: { productId: string; name: string; soldQty: number }[];
  } | null>(null);

  useEffect(() => {
    apiFetch<{ kpis: Record<string, number>; dailySeries: { date: string; sales: number; profit: number }[] }>(
      '/api/dashboard',
    )
      .then(setData)
      .catch(() => {});
    apiFetch<typeof v2>('/api/dashboard/v2')
      .then(setV2)
      .catch(() => {});
  }, [refreshTick]);

  const k = data?.kpis ?? {};
  const maxSale = Math.max(1, ...(data?.dailySeries ?? []).map((d) => d.sales));

  return (
    <div className="space-y-5">
      {/* Store Identity Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-teal-900 to-emerald-800 text-white p-4 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            {storeSettings?.businessName || 'GYAN MEDICAL STORE'}
          </h1>
          <p className="text-teal-100 text-xs sm:text-sm flex items-center gap-1.5 mt-0.5">
            <MapPin className="w-4 h-4 shrink-0" />
            {[
              storeSettings?.shopNumber || 'Shop No. 51',
              storeSettings?.locality || 'Gurudwara Road',
              storeSettings?.city || 'Nanakmatta',
              storeSettings?.state || 'Uttarakhand',
              storeSettings?.country || 'India',
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {googleSettings?.mapsListingUrl && (
            <a
              href={googleSettings.mapsListingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Google Listing
            </a>
          )}
          {googleSettings?.directionsUrl && (
            <a
              href={googleSettings.directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold"
            >
              <MapPin className="w-3.5 h-3.5" /> Directions
            </a>
          )}
          {googleSettings?.reviewUrl && (
            <a
              href={googleSettings.reviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 text-slate-900 hover:bg-amber-300 text-xs font-bold"
            >
              <Star className="w-3.5 h-3.5" /> Google Reviews
            </a>
          )}
        </div>
      </div>

      {/* Quick Action Command Center */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => onNavigate('billing')}
          className="flex items-center gap-3 p-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm text-left transition min-h-[72px]"
        >
          <ShoppingCart className="w-8 h-8 shrink-0" />
          <div>
            <div className="font-bold text-base">New Bill (F2)</div>
            {simpleMode && <div className="text-xs text-emerald-100">नया बिल बनाएं</div>}
          </div>
        </button>

        <button
          onClick={() => onNavigate('inventory')}
          className="flex items-center gap-3 p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 shadow-sm text-left transition min-h-[72px]"
        >
          <Package className="w-8 h-8 text-emerald-600 shrink-0" />
          <div>
            <div className="font-bold text-base">Stock &amp; Expiry</div>
            {simpleMode && <div className="text-xs text-slate-500">दवाई और एक्सपायरी</div>}
          </div>
        </button>

        <button
          onClick={() => onNavigate('purchase')}
          className="flex items-center gap-3 p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 shadow-sm text-left transition min-h-[72px]"
        >
          <PlusCircle className="w-8 h-8 text-indigo-600 shrink-0" />
          <div>
            <div className="font-bold text-base">New Purchase</div>
            {simpleMode && <div className="text-xs text-slate-500">खरीद / माल चढ़ाएं</div>}
          </div>
        </button>

        <button
          onClick={() => onNavigate('customers')}
          className="flex items-center gap-3 p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 shadow-sm text-left transition min-h-[72px]"
        >
          <Users className="w-8 h-8 text-amber-600 shrink-0" />
          <div>
            <div className="font-bold text-base">Customer Udhar</div>
            {simpleMode && <div className="text-xs text-slate-500">ग्राहकों से लेना है</div>}
          </div>
        </button>
      </div>

      {/* Secondary Quick Strip */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => onNavigate('reports')}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold hover:border-emerald-500"
        >
          <BarChart3 className="w-3.5 h-3.5 text-teal-600" />
          {simpleMode ? 'Reports & Cash (हिसाब)' : 'Reports & Cash'}
        </button>
        <button
          onClick={() => onNavigate('reports')}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold hover:border-emerald-500"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
          {simpleMode ? 'Audit Health Check (जांच)' : 'Audit Health'}
        </button>
        <button
          onClick={() => onNavigate('settings')}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold hover:border-emerald-500"
        >
          <HardDrive className="w-3.5 h-3.5 text-slate-600" />
          {simpleMode ? 'Backup Database (बैकअप)' : 'Backup Database'}
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard
          title={simpleMode ? "Today's Sales (आज की बिक्री)" : "Today's Sales"}
          value={formatINR(k.todaySales)}
          sub={`${k.todaySalesCount ?? 0} bills`}
          changePct={v2?.comparisons.dayChangePct ?? null}
          icon={<IndianRupee className="w-5 h-5 text-emerald-600" />}
        />
        <KpiCard
          title={simpleMode ? 'Cash + UPI (नकद + यूपीआई)' : 'Cash + UPI Today'}
          value={`${formatINR(k.cashCollection)} / ${formatINR(k.upiCollection)}`}
          sub={`Credit: ${formatINR(k.creditSales)}`}
          icon={<TrendingUp className="w-5 h-5 text-emerald-600" />}
        />
        <KpiCard
          title={simpleMode ? 'Customers Se Lena Hai (उधार)' : 'Customer Outstanding'}
          value={formatINR(k.customerOutstanding)}
          sub={`Wholesalers Ko Dena Hai: ${formatINR(k.supplierOutstanding)}`}
          icon={<Users className="w-5 h-5 text-amber-600" />}
        />
        <KpiCard
          title={simpleMode ? 'Total Stock Value (स्टॉक मूल्य)' : 'Total Stock Value'}
          value={formatINR(k.totalStockValue)}
          sub={`${k.totalProducts ?? 0} medicines`}
          changePct={v2?.comparisons.weekChangePct ?? null}
          icon={<Package className="w-5 h-5 text-indigo-600" />}
        />
      </div>

      {/* Alerts + 7-day Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
          <h2 className="font-bold text-base flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-500" />
            {simpleMode ? 'Important Alerts (ज़रूरी सूचना)' : 'Store Alerts'}
          </h2>
          <div className="space-y-2 text-sm">
            <button
              onClick={() => onNavigate('inventory')}
              className="w-full flex items-center justify-between p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 hover:bg-red-100"
            >
              <span>Expired Batches (एक्सपायर्ड)</span>
              <span className="font-extrabold">{k.expiredStockCount ?? 0}</span>
            </button>
            <button
              onClick={() => onNavigate('inventory')}
              className="w-full flex items-center justify-between p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100"
            >
              <span>Near Expiry &lt;90d (जल्द एक्सपायर)</span>
              <span className="font-extrabold">{k.nearExpiryCount ?? 0}</span>
            </button>
            <button
              onClick={() => onNavigate('inventory')}
              className="w-full flex items-center justify-between p-3 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-200 hover:bg-orange-100"
            >
              <span>Low Stock / Out of Stock (कम स्टॉक)</span>
              <span className="font-extrabold">
                {(k.lowStockCount ?? 0) + (k.outOfStockCount ?? 0)}
              </span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-base">
              {simpleMode ? 'Last 7 Days Sales (पिछले 7 दिन की बिक्री)' : '7-Day Sales Trend'}
            </h2>
            <span className="text-xs text-slate-500">
              Today Profit Est: {formatINR(k.todayGrossProfit)} | Week: {formatINR(v2?.comparisons.thisWeekSales ?? 0)}
            </span>
          </div>
          <div className="flex items-end gap-2 h-40 pt-4">
            {(data?.dailySeries ?? []).map((d) => {
              const pct = Math.max(6, Math.round((d.sales / maxSale) * 100));
              return (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[10px] font-semibold text-slate-500">
                    {d.sales > 0 ? `₹${Math.round(d.sales)}` : '0'}
                  </span>
                  <div
                    className="w-full max-w-[40px] rounded-t-lg bg-emerald-600 transition-all"
                    style={{ height: `${pct}%` }}
                    title={`${d.date}: ${formatINR(d.sales)}`}
                  />
                  <span className="text-[10px] text-slate-500">{d.date.slice(5)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Fast Moving vs Slow Moving Medicines */}
      {v2 && (v2.fastMoving.length > 0 || v2.slowMoving.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4">
            <h3 className="font-bold text-sm mb-2 text-emerald-700 dark:text-emerald-400">
              {simpleMode ? 'Fast-Moving Medicines (तेज़ बिकने वाली)' : 'Fast-Moving Medicines'}
            </h3>
            <div className="space-y-1.5 text-xs">
              {v2.fastMoving.map((m) => (
                <div key={m.productId} className="flex justify-between">
                  <span className="truncate">{m.name}</span>
                  <strong>{m.soldQty} sold</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4">
            <h3 className="font-bold text-sm mb-2 text-amber-700 dark:text-amber-400">
              {simpleMode ? 'Slow-Moving Medicines (धीमी बिकने वाली)' : 'Slow-Moving Medicines'}
            </h3>
            <div className="space-y-1.5 text-xs">
              {v2.slowMoving.map((m) => (
                <div key={m.productId} className="flex justify-between">
                  <span className="truncate">{m.name}</span>
                  <strong>{m.soldQty} sold</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const KpiCard: React.FC<{
  title: string;
  value: string;
  sub: string;
  changePct?: number | null;
  icon: React.ReactNode;
}> = ({ title, value, sub, changePct, icon }) => (
  <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 shadow-sm">
    <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
      <span>{title}</span>
      {icon}
    </div>
    <div className="text-lg sm:text-xl font-extrabold mt-1.5 truncate">{value}</div>
    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mt-0.5 gap-1">
      <span className="truncate">{sub}</span>
      {changePct !== null && changePct !== undefined && (
        <span
          className={`inline-flex items-center font-bold shrink-0 ${
            changePct >= 0 ? 'text-emerald-600' : 'text-red-500'
          }`}
        >
          {changePct >= 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
          {Math.abs(changePct)}%
        </span>
      )}
    </div>
  </div>
);

import React, { useEffect, useState } from 'react';
import { EXPENSE_CATEGORIES } from '@gyan/shared';
import { CheckCircle2, Download, Plus, ShieldCheck } from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';

export const FinanceReportsPage: React.FC<{
  simpleMode: boolean;
  refreshTick: number;
}> = ({ simpleMode, refreshTick }) => {
  const [subTab, setSubTab] = useState<'reports' | 'expenses' | 'cashbook' | 'register' | 'audit'>('reports');
  const [from, setFrom] = useState(
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
  );
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [report, setReport] = useState<any | null>(null);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [cashbook, setCashbook] = useState<{ summary: any; transactions: any[] } | null>(null);
  const [cashReg, setCashReg] = useState<any | null>(null);
  const [auditHealth, setAuditHealth] = useState<any | null>(null);
  const [openingInput, setOpeningInput] = useState(0);
  const [countedInput, setCountedInput] = useState(0);
  const [regError, setRegError] = useState('');

  const [expForm, setExpForm] = useState({
    category: 'Electricity',
    amount: 0,
    paymentMode: 'CASH',
    expenseDate: new Date().toISOString().slice(0, 10),
    description: '',
  });

  const loadAll = async () => {
    try {
      const [rRes, eRes, cRes, regRes, audRes] = await Promise.all([
        apiFetch(`/api/reports/summary?from=${from}&to=${to}`),
        apiFetch<{ expenses: any[] }>('/api/expenses'),
        apiFetch<{ summary: any; transactions: any[] }>('/api/accounting/cashbook'),
        apiFetch('/api/cash-register/status'),
        apiFetch('/api/audit/health-check'),
      ]);
      setReport(rRes);
      setExpenses(eRes.expenses);
      setCashbook(cRes);
      setCashReg(regRes);
      setAuditHealth(audRes);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, [refreshTick, from, to]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify(expForm),
      });
      setExpForm({ ...expForm, amount: 0, description: '' });
      await loadAll();
    } catch {
      // ignore
    }
  };

  const handleExportCsv = () => {
    if (!report) return;
    const rows = [
      ['Metric', 'Value'],
      ['From', from],
      ['To', to],
      ['Total Invoices', report.salesSummary.invoiceCount],
      ['Total Revenue', report.profitSummary.totalRevenue],
      ['Cost of Goods Sold', report.profitSummary.costOfGoodsSold],
      ['Gross Profit', report.profitSummary.grossProfit],
      ['Operating Expenses', report.profitSummary.operatingExpenses],
      ['Estimated Net Profit', report.profitSummary.estimatedNetProfit],
      ['CGST', report.salesSummary.totalCgst],
      ['SGST', report.salesSummary.totalSgst],
      ['IGST', report.salesSummary.totalIgst],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gyan-medical-report-${from}-to-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold">
          {simpleMode ? 'Reports, Expenses & Cashbook (हिसाब और खर्च)' : 'Finance & Reports'}
        </h1>
        <button
          onClick={handleExportCsv}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold"
        >
          <Download className="w-4 h-4" /> Export CSV
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'reports', label: 'Profit & Tax Reports' },
          { id: 'expenses', label: 'Expenses (खर्च)' },
          { id: 'cashbook', label: 'Cashbook (रोकड़ बही)' },
          { id: 'register', label: 'Cash Register (गल्ला)' },
          { id: 'audit', label: `Audit Health (${auditHealth?.issueCount ?? 0})` },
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

      {subTab === 'reports' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-800 p-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm">
            <span className="font-semibold text-xs">Date Range:</span>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
            <span>to</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
          </div>

          {report && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatBox label="Total Sales" value={formatINR(report.profitSummary.totalRevenue)} />
                <StatBox label="Gross Profit" value={formatINR(report.profitSummary.grossProfit)} />
                <StatBox label="Expenses" value={formatINR(report.profitSummary.operatingExpenses)} />
                <StatBox
                  label="Est. Net Profit"
                  value={formatINR(report.profitSummary.estimatedNetProfit)}
                  highlight
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2 text-sm">
                  <h2 className="font-bold">GST &amp; Billing Breakdown</h2>
                  <div className="flex justify-between">
                    <span>GST Bills:</span>
                    <strong>{report.salesSummary.gstSalesCount}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Non-GST Bills:</span>
                    <strong>{report.salesSummary.nonGstSalesCount}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>CGST Collected:</span>
                    <strong>{formatINR(report.salesSummary.totalCgst)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>SGST Collected:</span>
                    <strong>{formatINR(report.salesSummary.totalSgst)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Total Purchases:</span>
                    <strong>{formatINR(report.purchaseSummary.totalPurchases)}</strong>
                  </div>
                </div>

                <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2 text-sm">
                  <h2 className="font-bold">Top Selling Medicines</h2>
                  {report.topProducts.length === 0 ? (
                    <p className="text-xs text-slate-500">No sales in selected period.</p>
                  ) : (
                    report.topProducts.map((tp: any) => (
                      <div key={tp.name} className="flex justify-between text-xs">
                        <span>
                          {tp.name} ({tp.qty} units)
                        </span>
                        <strong>{formatINR(tp.revenue)}</strong>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {subTab === 'expenses' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddExpense}
            className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3"
          >
            <select
              value={expForm.category}
              onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white dark:bg-slate-900 text-sm"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="number"
              required
              min={1}
              placeholder="Amount ₹"
              value={expForm.amount || ''}
              onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) || 0 })}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <input
              type="date"
              required
              value={expForm.expenseDate}
              onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <input
              required
              placeholder="Description *"
              value={expForm.description}
              onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="submit"
              className="flex items-center justify-center gap-1 px-4 py-2 rounded-xl bg-teal-700 text-white text-sm font-bold"
            >
              <Plus className="w-4 h-4" /> Add Expense
            </button>
          </form>

          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
            {expenses.map((ex) => (
              <div key={ex.id} className="flex justify-between text-sm py-1.5 border-b border-slate-100 dark:border-slate-700">
                <div>
                  <span className="font-bold">{ex.category}</span> — {ex.description}
                  <div className="text-xs text-slate-500">
                    {String(ex.expenseDate).slice(0, 10)} • {ex.paymentMode}
                  </div>
                </div>
                <div className="font-extrabold text-red-600">{formatINR(ex.amount)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'cashbook' && cashbook && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <StatBox label="Cash Balance" value={formatINR(cashbook.summary.cashBalance)} />
            <StatBox label="UPI Net" value={formatINR(cashbook.summary.upiTotal)} />
            <StatBox label="Bank / Card Net" value={formatINR(cashbook.summary.bankTotal)} />
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Mode</th>
                  <th className="py-2 pr-3">Description</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cashbook.transactions.map((t) => (
                  <tr key={t.id}>
                    <td className="py-1.5 pr-3">{new Date(t.createdAt).toLocaleDateString('en-IN')}</td>
                    <td className="py-1.5 pr-3">{t.txnType}</td>
                    <td className="py-1.5 pr-3">{t.paymentMode}</td>
                    <td className="py-1.5 pr-3">{t.description}</td>
                    <td
                      className={`py-1.5 text-right font-bold ${
                        t.direction === 'INFLOW' ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {t.direction === 'INFLOW' ? '+' : '-'}
                      {formatINR(t.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'register' && cashReg && (
        <div className="space-y-4">
          {regError && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{regError}</div>}
          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h2 className="font-bold text-base">Daily Cash Register (गल्ला / दराज हिसाब)</h2>
            {!cashReg.currentRegister ? (
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="number"
                  value={openingInput}
                  onChange={(e) => setOpeningInput(Number(e.target.value) || 0)}
                  placeholder="Opening Cash ₹"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  onClick={async () => {
                    setRegError('');
                    try {
                      await apiFetch('/api/cash-register/open', {
                        method: 'POST',
                        body: JSON.stringify({ openingCash: openingInput }),
                      });
                      await loadAll();
                    } catch (err) {
                      setRegError((err as Error).message);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-teal-700 text-white text-sm font-bold"
                >
                  Open Cash Register
                </button>
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <StatBox label="Opening Cash" value={formatINR(cashReg.currentRegister.openingCash)} />
                  <StatBox label="Expected Cash Now" value={formatINR(cashReg.expectedCash)} highlight />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="number"
                    value={countedInput}
                    onChange={(e) => setCountedInput(Number(e.target.value) || 0)}
                    placeholder="Actual Counted Cash ₹"
                    className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  <button
                    onClick={async () => {
                      setRegError('');
                      try {
                        await apiFetch('/api/cash-register/close', {
                          method: 'POST',
                          body: JSON.stringify({ countedCash: countedInput }),
                        });
                        await loadAll();
                      } catch (err) {
                        setRegError((err as Error).message);
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-bold"
                  >
                    Close Register &amp; Reconcile
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'audit' && auditHealth && (
        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-teal-600" />
              Stock &amp; Financial Integrity Audit
            </h2>
            <span
              className={`text-xs px-2.5 py-1 rounded-full font-bold ${
                auditHealth.issueCount === 0
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-red-100 text-red-700'
              }`}
            >
              {auditHealth.status}
            </span>
          </div>
          {auditHealth.issues.length === 0 ? (
            <div className="p-4 rounded-xl bg-emerald-50 text-emerald-800 text-sm flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5" /> All stock batches, customer ledgers, and supplier ledgers are balanced and consistent.
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              {auditHealth.issues.map((iss: any, idx: number) => (
                <div key={idx} className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800">
                  <div className="font-bold">
                    [{iss.severity}] {iss.category} — {iss.record}
                  </div>
                  <div>{iss.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const StatBox: React.FC<{ label: string; value: string; highlight?: boolean }> = ({
  label,
  value,
  highlight,
}) => (
  <div
    className={`rounded-2xl p-4 border ${
      highlight
        ? 'bg-teal-700 text-white border-teal-700'
        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
    }`}
  >
    <div className={`text-xs ${highlight ? 'text-teal-100' : 'text-slate-500'}`}>{label}</div>
    <div className="text-lg font-extrabold mt-1">{value}</div>
  </div>
);

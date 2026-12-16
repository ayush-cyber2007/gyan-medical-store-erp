import React, { useEffect, useState } from 'react';
import { IndianRupee, MessageCircle, Plus } from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';

export const CustomersPage: React.FC<{
  simpleMode: boolean;
  refreshTick: number;
}> = ({ simpleMode, refreshTick }) => {
  const [customers, setCustomers] = useState<any[]>([]);
  const [selectedLedger, setSelectedLedger] = useState<{ customer: any; entries: any[] } | null>(null);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');

  const loadCustomers = async () => {
    try {
      const res = await apiFetch<{ customers: any[] }>('/api/customers');
      setCustomers(res.customers);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadCustomers();
  }, [refreshTick]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/customers', {
        method: 'POST',
        body: JSON.stringify({ name, mobile, whatsapp: mobile, address }),
      });
      setName('');
      setMobile('');
      setAddress('');
      await loadCustomers();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleReceivePayment = async (c: any) => {
    const val = window.prompt(`Receive Udhar payment from ${c.name} (Due: ₹${c.outstandingBalance})`);
    if (!val) return;
    const amount = Number(val);
    if (!amount || amount <= 0) return;
    try {
      await apiFetch(`/api/customers/${c.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount, paymentMode: 'CASH' }),
      });
      await loadCustomers();
      if (selectedLedger?.customer.id === c.id) {
        const res = await apiFetch<{ customer: any; entries: any[] }>(`/api/customers/${c.id}/ledger`);
        setSelectedLedger(res);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleWhatsAppReminder = (c: any) => {
    const phone = (c.whatsapp || c.mobile || '').replace(/\D/g, '');
    const prefix = phone.length === 10 ? `91${phone}` : phone;
    const msg = `Namaste ${c.name},\n\nReminder from *GYAN MEDICAL STORE* (Shop No. 51, Nanakmatta): Your pending balance is *${formatINR(
      c.outstandingBalance,
    )}*.\n\nThank you!`;
    window.open(
      prefix ? `https://wa.me/${prefix}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      <h1 className="text-xl font-extrabold">
        {simpleMode ? 'Customers & Udhar (ग्राहक और उधार)' : 'Customers & Credit Ledger'}
      </h1>

      {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{error}</div>}

      <form
        onSubmit={handleAdd}
        className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3"
      >
        <input
          required
          placeholder="Customer Name *"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
        />
        <input
          placeholder="Mobile / WhatsApp"
          value={mobile}
          onChange={(e) => setMobile(e.target.value)}
          className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
        />
        <input
          placeholder="Address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
        />
        <button
          type="submit"
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-bold"
        >
          <Plus className="w-4 h-4" /> Add Customer
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {customers.map((c) => (
          <div
            key={c.id}
            className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 flex flex-col justify-between gap-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-bold text-base">{c.name}</div>
                <div className="text-xs text-slate-500">
                  {c.mobile || 'No mobile'} {c.address ? `• ${c.address}` : ''}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-500">Udhar Balance</div>
                <div
                  className={`font-extrabold text-base ${
                    Number(c.outstandingBalance) > 0 ? 'text-amber-600' : 'text-emerald-600'
                  }`}
                >
                  {formatINR(c.outstandingBalance)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
              <button
                onClick={() => handleReceivePayment(c)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold"
              >
                <IndianRupee className="w-3.5 h-3.5" /> Receive Payment
              </button>
              <button
                onClick={async () => {
                  const res = await apiFetch<{ customer: any; entries: any[] }>(
                    `/api/customers/${c.id}/ledger`,
                  );
                  setSelectedLedger(res);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold"
              >
                View Ledger
              </button>
              {Number(c.outstandingBalance) > 0 && (
                <button
                  onClick={() => handleWhatsAppReminder(c)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Remind on WhatsApp
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {selectedLedger && (
        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Ledger: {selectedLedger.customer.name}</h2>
            <button
              onClick={() => setSelectedLedger(null)}
              className="text-xs text-slate-500 underline"
            >
              Close
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-1.5 pr-3">Date</th>
                  <th className="py-1.5 pr-3">Description</th>
                  <th className="py-1.5 pr-3">Debit (+)</th>
                  <th className="py-1.5 pr-3">Credit (-)</th>
                  <th className="py-1.5">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedLedger.entries.map((e) => (
                  <tr key={e.id}>
                    <td className="py-1.5 pr-3">{new Date(e.createdAt).toLocaleDateString('en-IN')}</td>
                    <td className="py-1.5 pr-3">{e.description}</td>
                    <td className="py-1.5 pr-3 text-red-600">{formatINR(e.debitAmount)}</td>
                    <td className="py-1.5 pr-3 text-emerald-600">{formatINR(e.creditAmount)}</td>
                    <td className="py-1.5 font-bold">{formatINR(e.balanceAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

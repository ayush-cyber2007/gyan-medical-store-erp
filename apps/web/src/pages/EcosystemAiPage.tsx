import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ClipboardList,
  FileArchive,
  Megaphone,
  Mic,
  Send,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';

export const EcosystemAiPage: React.FC<{
  simpleMode: boolean;
  refreshTick: number;
}> = ({ simpleMode, refreshTick }) => {
  const [subTab, setSubTab] = useState<'ai' | 'orders' | 'deliveries' | 'tasks' | 'vault'>('ai');
  const [question, setQuestion] = useState('');
  const [aiResponse, setAiResponse] = useState<{ question: string; answer: string; data: any } | null>(null);
  const [listening, setListening] = useState(false);
  const [purchasePlan, setPurchasePlan] = useState<any[]>([]);
  const [anomalies, setAnomalies] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [deliveries, setDeliveries] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [docs, setDocs] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [custAnalytics, setCustAnalytics] = useState<any>(null);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocCat, setNewDocCat] = useState('Licence');
  const [newCampTitle, setNewCampTitle] = useState('');
  const [newCampMsg, setNewCampMsg] = useState('');

  const loadAll = async () => {
    try {
      const [planRes, anomRes, ordRes, tktRes, delRes, tskRes, docRes, cmpRes, anaRes] =
        await Promise.all([
          apiFetch<{ recommendations: any[] }>('/api/ai/purchase-plan'),
          apiFetch<{ alerts: any[] }>('/api/ai/anomalies'),
          apiFetch<{ orders: any[] }>('/api/staff/orders'),
          apiFetch<{ tickets: any[] }>('/api/staff/tickets'),
          apiFetch<{ deliveries: any[] }>('/api/deliveries'),
          apiFetch<{ tasks: any[] }>('/api/tasks'),
          apiFetch<{ documents: any[] }>('/api/documents'),
          apiFetch<{ campaigns: any[] }>('/api/marketing/campaigns'),
          apiFetch('/api/analytics/customers'),
        ]);
      setPurchasePlan(planRes.recommendations || []);
      setAnomalies(anomRes.alerts || []);
      setOrders(ordRes.orders || []);
      setTickets(tktRes.tickets || []);
      setDeliveries(delRes.deliveries || []);
      setTasks(tskRes.tasks || []);
      setDocs(docRes.documents || []);
      setCampaigns(cmpRes.campaigns || []);
      setCustAnalytics(anaRes);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, [refreshTick]);

  const askAi = async (qText?: string) => {
    const q = (qText ?? question).trim();
    if (!q) return;
    try {
      const res = await apiFetch<{ question: string; answer: string; data: any }>('/api/ai/query', {
        method: 'POST',
        body: JSON.stringify({ question: q }),
      });
      setAiResponse(res);
      if ('speechSynthesis' in window && res.answer) {
        const utter = new SpeechSynthesisUtterance(res.answer);
        utter.lang = 'hi-IN';
        window.speechSynthesis.speak(utter);
      }
    } catch {
      // ignore
    }
  };

  const startVoiceInput = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      window.alert('Voice recognition is not supported in this browser. Please type your question.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'hi-IN';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setQuestion(transcript);
      setListening(false);
      if (transcript) askAi(transcript);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      <h1 className="text-xl font-extrabold">
        {simpleMode
          ? 'AI Assistant, Orders & Ecosystem (एआई और ऑनलाइन ऑर्डर)'
          : 'AI Intelligence & Digital Ecosystem'}
      </h1>

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'ai', label: 'AI Assistant & Voice', icon: <Bot className="w-4 h-4" /> },
          { id: 'orders', label: `Customer Orders (${orders.length})`, icon: <ShoppingBag className="w-4 h-4" /> },
          { id: 'deliveries', label: `Deliveries (${deliveries.length})`, icon: <Truck className="w-4 h-4" /> },
          { id: 'tasks', label: `Tasks & Tickets (${tickets.length})`, icon: <ClipboardList className="w-4 h-4" /> },
          { id: 'vault', label: 'Vault & Growth', icon: <FileArchive className="w-4 h-4" /> },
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

      {subTab === 'ai' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h2 className="font-bold text-base flex items-center gap-2">
              <Bot className="w-5 h-5 text-teal-600" />
              Ask AI in Hindi, Hinglish, or English
            </h2>
            <div className="flex gap-2">
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && askAi()}
                placeholder='e.g. "Aaj total kitni sale hui?" or "Is month ka gross profit?"'
                className="flex-1 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
              />
              <button
                type="button"
                onClick={startVoiceInput}
                className={`px-3 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1 ${
                  listening ? 'bg-red-600 text-white' : 'bg-slate-100 dark:bg-slate-700'
                }`}
              >
                <Mic className="w-4 h-4" /> {listening ? 'Listening...' : 'Voice'}
              </button>
              <button
                type="button"
                onClick={() => askAi()}
                className="px-4 py-2.5 rounded-xl bg-teal-700 text-white text-xs font-bold flex items-center gap-1"
              >
                <Send className="w-4 h-4" /> Ask
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {[
                'Aaj total kitni sale hui?',
                'Is month ka gross profit?',
                'Aaj kitna cash aur UPI receive hua?',
                'Kaun se products expiry ke kareeb hain?',
                'Reorder kya karna hai?',
              ].map((preset) => (
                <button
                  key={preset}
                  onClick={() => {
                    setQuestion(preset);
                    askAi(preset);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-teal-50 font-semibold"
                >
                  {preset}
                </button>
              ))}
            </div>
            {aiResponse && (
              <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 space-y-2">
                <div className="font-bold text-sm text-teal-900 dark:text-teal-200">
                  {aiResponse.answer}
                </div>
                {aiResponse.data && (
                  <pre className="text-[11px] bg-white/80 dark:bg-slate-900 p-2 rounded-lg overflow-x-auto max-h-48">
                    {JSON.stringify(aiResponse.data, null, 2)}
                  </pre>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
              <h3 className="font-bold text-sm">Smart Purchase Planning (Explainable)</h3>
              {purchasePlan.length === 0 ? (
                <p className="text-xs text-slate-500">No reorder suggestions right now.</p>
              ) : (
                purchasePlan.slice(0, 8).map((r) => (
                  <div key={r.productId} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs">
                    <div className="font-bold">
                      {r.name} — Suggest Order: {r.suggestedQty}
                    </div>
                    <div className="text-slate-500">{r.explanation}</div>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
              <h3 className="font-bold text-sm">AI Anomaly &amp; Error Alerts</h3>
              {anomalies.length === 0 ? (
                <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> No unusual discounts or cash discrepancies detected.
                </div>
              ) : (
                anomalies.map((a, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-amber-50 text-amber-800 text-xs">
                    <strong>[{a.severity}]</strong> {a.message}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'orders' && (
        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
          <h2 className="font-bold text-base">Customer Order &amp; Prescription Review Desk</h2>
          {orders.length === 0 ? (
            <p className="text-xs text-slate-500">No customer portal orders yet.</p>
          ) : (
            orders.map((o) => (
              <div key={o.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 flex flex-wrap justify-between items-center gap-2 text-xs">
                <div>
                  <div className="font-bold text-sm">
                    {o.orderNumber} — {o.customerName} ({o.customerPhone})
                  </div>
                  <div className="text-slate-500">
                    {o.fulfillmentType} • Est: {formatINR(o.estimatedTotal)}{' '}
                    {o.requiresPrescriptionReview ? '• Rx Verification Required' : ''}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 items-center">
                  <span className="px-2 py-1 rounded-full bg-teal-100 text-teal-800 font-bold">
                    {o.status}
                  </span>
                  {['ACCEPTED', 'READY', 'COMPLETED', 'REJECTED'].map((st) => (
                    <button
                      key={st}
                      onClick={async () => {
                        await apiFetch(`/api/staff/orders/${o.id}/status`, {
                          method: 'POST',
                          body: JSON.stringify({ status: st }),
                        });
                        await loadAll();
                      }}
                      className="px-2 py-1 rounded-lg bg-white border border-slate-300 font-bold hover:bg-slate-100"
                    >
                      {st}
                    </button>
                  ))}
                  {o.fulfillmentType === 'DELIVERY' && (
                    <button
                      onClick={async () => {
                        await apiFetch('/api/deliveries', {
                          method: 'POST',
                          body: JSON.stringify({
                            orderId: o.id,
                            customerName: o.customerName,
                            customerPhone: o.customerPhone,
                            deliveryAddress: o.deliveryAddress || 'Nanakmatta',
                            codAmount: Number(o.estimatedTotal),
                          }),
                        });
                        await loadAll();
                      }}
                      className="px-2 py-1 rounded-lg bg-indigo-600 text-white font-bold"
                    >
                      Assign Delivery
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'deliveries' && (
        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
          <h2 className="font-bold text-base">Delivery Management</h2>
          {deliveries.length === 0 ? (
            <p className="text-xs text-slate-500">No active deliveries.</p>
          ) : (
            deliveries.map((d) => (
              <div key={d.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 flex flex-wrap justify-between items-center gap-2 text-xs">
                <div>
                  <div className="font-bold">{d.customerName} ({d.customerPhone})</div>
                  <div className="text-slate-500">{d.deliveryAddress} • COD: {formatINR(d.codAmount)}</div>
                </div>
                <div className="flex gap-1.5 items-center">
                  <span className="px-2 py-1 rounded-full bg-indigo-100 text-indigo-800 font-bold">{d.status}</span>
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/deliveries/${d.id}/status`, {
                        method: 'POST',
                        body: JSON.stringify({ status: 'DELIVERED', codCollected: true }),
                      });
                      await loadAll();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                  >
                    Mark Delivered
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'tasks' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h2 className="font-bold text-base">Staff Tasks</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/tasks', {
                  method: 'POST',
                  body: JSON.stringify({ title: newTaskTitle }),
                });
                setNewTaskTitle('');
                await loadAll();
              }}
              className="flex gap-2"
            >
              <input
                required
                placeholder="New staff task..."
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <button type="submit" className="px-3 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold">
                Add
              </button>
            </form>
            <div className="space-y-1.5 text-xs">
              {tasks.map((t) => (
                <div key={t.id} className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between items-center">
                  <span className={t.status === 'DONE' ? 'line-through text-slate-400' : 'font-semibold'}>
                    {t.title}
                  </span>
                  {t.status !== 'DONE' && (
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/tasks/${t.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'DONE' }),
                        });
                        await loadAll();
                      }}
                      className="px-2 py-1 rounded bg-emerald-100 text-emerald-700 font-bold"
                    >
                      Done
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
            <h2 className="font-bold text-base">Customer Support Tickets</h2>
            {tickets.map((t) => (
              <div key={t.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between items-center text-xs">
                <div>
                  <div className="font-bold">{t.ticketNumber}: {t.subject}</div>
                  <div className="text-slate-500">{t.customerName} • {t.status}</div>
                </div>
                {t.status !== 'RESOLVED' && (
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/staff/tickets/${t.id}/resolve`, {
                        method: 'POST',
                        body: JSON.stringify({ status: 'RESOLVED', resolution: 'Resolved by store' }),
                      });
                      await loadAll();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-bold"
                  >
                    Resolve
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'vault' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h2 className="font-bold text-base">Digital Document Vault</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/documents', {
                  method: 'POST',
                  body: JSON.stringify({ title: newDocTitle, category: newDocCat }),
                });
                setNewDocTitle('');
                await loadAll();
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                required
                placeholder="Document Title (e.g. Drug Licence 2026)"
                value={newDocTitle}
                onChange={(e) => setNewDocTitle(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <select
                value={newDocCat}
                onChange={(e) => setNewDocCat(e.target.value)}
                className="px-2 py-2 rounded-xl border border-slate-300 text-xs"
              >
                <option value="Licence">Licence</option>
                <option value="Purchase Invoice">Purchase Invoice</option>
                <option value="Compliance">Compliance</option>
              </select>
              <button type="submit" className="px-3 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold">
                Save
              </button>
            </form>
            <div className="space-y-1.5 text-xs">
              {docs.map((d) => (
                <div key={d.id} className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between">
                  <strong>{d.title}</strong>
                  <span className="text-slate-500">{d.category}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h2 className="font-bold text-base flex items-center gap-1.5">
              <Megaphone className="w-4 h-4 text-teal-600" /> Growth &amp; Customer Analytics
            </h2>
            {custAnalytics && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900">
                  Registered Portal: <strong>{custAnalytics.registeredPortalCustomers}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900">
                  Repeat Rate: <strong>{custAnalytics.repeatPurchaseRatePct}%</strong>
                </div>
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/marketing/campaigns', {
                  method: 'POST',
                  body: JSON.stringify({ title: newCampTitle, messageTemplate: newCampMsg }),
                });
                setNewCampTitle('');
                setNewCampMsg('');
                await loadAll();
              }}
              className="space-y-2"
            >
              <input
                required
                placeholder="Campaign Title"
                value={newCampTitle}
                onChange={(e) => setNewCampTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                required
                placeholder="WhatsApp Message Draft"
                value={newCampMsg}
                onChange={(e) => setNewCampMsg(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <button type="submit" className="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold">
                Save Campaign Draft
              </button>
            </form>
            <div className="space-y-1 text-xs">
              {campaigns.map((c) => (
                <div key={c.id} className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between">
                  <strong>{c.title}</strong>
                  <span>{c.segment}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

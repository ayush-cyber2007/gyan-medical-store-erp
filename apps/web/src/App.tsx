import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  Globe,
  HelpCircle,
  Home,
  LogOut,
  Menu,
  Moon,
  Package,
  PlusCircle,
  Search,
  Settings,
  ShoppingCart,
  Sun,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { apiFetch, setStoredToken, type ApiUser } from './lib/api';
import { useRealtimeSync } from './lib/realtime';
import { DashboardPage } from './pages/DashboardPage';
import { BillingPosPage } from './pages/BillingPosPage';
import { InventoryPage } from './pages/InventoryPage';
import { PurchaseSuppliersPage } from './pages/PurchaseSuppliersPage';
import { CustomersPage } from './pages/CustomersPage';
import { FinanceReportsPage } from './pages/FinanceReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { CustomerPortalPage } from './pages/CustomerPortalPage';
import { EcosystemAiPage } from './pages/EcosystemAiPage';
import { TradeNetworkPage } from './pages/TradeNetworkPage';
import { CameraScannerModal } from './components/CameraScannerModal';
import { VoiceCommandBar } from './components/VoiceCommandBar';

type TabId =
  | 'home'
  | 'billing'
  | 'inventory'
  | 'purchase'
  | 'customers'
  | 'reports'
  | 'ecosystem'
  | 'trade'
  | 'settings';

export function App() {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [customerPortalMode, setCustomerPortalMode] = useState(
    () => window.location.pathname === '/portal',
  );
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [simpleMode, setSimpleMode] = useState(true);
  const [darkMode, setDarkMode] = useState(false);
  const [showMoreMobile, setShowMoreMobile] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [globalQ, setGlobalQ] = useState('');
  const [globalResults, setGlobalResults] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [refreshTick, setRefreshTick] = useState(0);
  const [storeSettings, setStoreSettings] = useState<Record<string, any> | null>(null);
  const [googleSettings, setGoogleSettings] = useState<Record<string, any> | null>(null);

  // Login form state
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const { status: connStatus, lastSync } = useRealtimeSync(() => {
    setRefreshTick((t) => t + 1);
  });

  const loadSettings = async () => {
    try {
      const [sRes, gRes, nRes] = await Promise.all([
        apiFetch<{ settings: any }>('/api/settings/store'),
        apiFetch<{ google: any }>('/api/settings/google'),
        apiFetch<{ notifications: any[] }>('/api/notifications'),
      ]);
      setStoreSettings(sRes.settings);
      setGoogleSettings(gRes.google);
      setNotifications(nRes.notifications);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    apiFetch<{ user: ApiUser }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        loadSettings();
      })
      .catch(() => setUser(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!user) return;
      if (e.key === 'F1') {
        e.preventDefault();
        setActiveTab('billing');
      } else if (e.key === 'F2') {
        e.preventDefault();
        setActiveTab('inventory');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const isMobile = window.innerWidth < 768;
      const isTablet = window.innerWidth >= 768 && window.innerWidth < 1024;
      const res = await apiFetch<{ token: string; user: ApiUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username,
          password,
          deviceName: navigator.platform || 'Browser',
          deviceType: isMobile ? 'mobile' : isTablet ? 'tablet' : 'desktop',
        }),
      });
      setStoredToken(res.token);
      setUser(res.user);
      await loadSettings();
    } catch (err) {
      setLoginError((err as Error).message);
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 font-semibold">
        Loading GYAN MEDICAL STORE ERP...
      </div>
    );
  }

  if (customerPortalMode) {
    return <CustomerPortalPage onBackToStaffLogin={() => setCustomerPortalMode(false)} />;
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-teal-800 via-teal-700 to-emerald-800 p-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 sm:p-8 space-y-5"
        >
          <div className="text-center space-y-1">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-teal-700 text-white flex items-center justify-center font-black text-2xl">
              +
            </div>
            <h1 className="text-xl font-extrabold text-slate-900">GYAN MEDICAL STORE</h1>
            <p className="text-xs text-slate-500">
              Shop No. 51, Gurudwara Road, Nanakmatta, Uttarakhand, India
            </p>
          </div>

          {loginError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              {loginError}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Username</label>
              <input
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 outline-none"
                placeholder="admin"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Password</label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 outline-none"
                placeholder="Enter password"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loggingIn}
            className="w-full py-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-extrabold text-sm shadow-md"
          >
            {loggingIn ? 'Signing in...' : 'Sign In (लॉगिन करें)'}
          </button>

          <button
            type="button"
            onClick={() => setCustomerPortalMode(true)}
            className="w-full py-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold text-xs"
          >
            Customer Portal &amp; Medicine Catalogue (ग्राहक पोर्टल) →
          </button>
        </form>
      </div>
    );
  }

  const navItems: { id: TabId; label: string; hindi: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Dashboard', hindi: 'होम', icon: <Home className="w-5 h-5" /> },
    { id: 'billing', label: 'Billing (F1)', hindi: 'बिल', icon: <ShoppingCart className="w-5 h-5" /> },
    { id: 'inventory', label: 'Stock (F2)', hindi: 'स्टॉक', icon: <Package className="w-5 h-5" /> },
    { id: 'purchase', label: 'Purchase', hindi: 'खरीद', icon: <PlusCircle className="w-5 h-5" /> },
    { id: 'customers', label: 'Customers', hindi: 'ग्राहक', icon: <Users className="w-5 h-5" /> },
    { id: 'reports', label: 'Reports', hindi: 'हिसाब', icon: <BarChart3 className="w-5 h-5" /> },
    { id: 'ecosystem', label: 'AI & Orders', hindi: 'एआई / ऑर्डर', icon: <Bot className="w-5 h-5" /> },
    { id: 'trade', label: 'Trade Network', hindi: 'थोक नेटवर्क', icon: <Globe className="w-5 h-5" /> },
    { id: 'settings', label: 'Settings', hindi: 'सेटिंग्स', icon: <Settings className="w-5 h-5" /> },
  ];

  const statusBadge = {
    connected: { color: 'bg-emerald-500', text: 'Connected' },
    reconnecting: { color: 'bg-amber-500', text: 'Reconnecting' },
    offline: { color: 'bg-red-500', text: 'Server Offline' },
    draft: { color: 'bg-blue-500', text: 'Offline Draft Saved' },
  }[connStatus];

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:flex flex-col w-60 bg-white dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 p-3 shrink-0">
        <div className="px-2 py-3 mb-2 border-b border-slate-100 dark:border-slate-700">
          <div className="font-black text-base text-teal-700 dark:text-teal-400">
            GYAN MEDICAL STORE
          </div>
          <div className="text-[11px] text-slate-500">Shop 51, Nanakmatta, UK</div>
        </div>

        <nav className="flex-1 space-y-1">
          {navItems.map((it) => (
            <button
              key={it.id}
              onClick={() => setActiveTab(it.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition ${
                activeTab === it.id
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {it.icon}
              <span>{simpleMode ? `${it.label} (${it.hindi})` : it.label}</span>
            </button>
          ))}
        </nav>

        <button
          onClick={handleLogout}
          className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
        >
          <LogOut className="w-4 h-4" /> Sign Out ({user.username})
        </button>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 bg-white/90 dark:bg-slate-800/90 backdrop-blur border-b border-slate-200 dark:border-slate-700 px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ${statusBadge.color}`} />
            <span className="text-xs font-bold flex items-center gap-1">
              <Wifi className="w-3.5 h-3.5" /> {statusBadge.text}
            </span>
            {lastSync && (
              <span className="hidden lg:inline text-[11px] text-slate-400">
                • Synced {lastSync.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
            <div className="relative hidden md:block ml-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                value={globalQ}
                onChange={async (e) => {
                  const val = e.target.value;
                  setGlobalQ(val);
                  if (val.trim().length >= 2) {
                    try {
                      const res = await apiFetch<{ results: any[] }>(
                        `/api/v8/global-search?q=${encodeURIComponent(val)}`,
                      );
                      setGlobalResults(res.results || []);
                    } catch {
                      setGlobalResults([]);
                    }
                  } else {
                    setGlobalResults([]);
                  }
                }}
                placeholder="Global search..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-xs w-44 focus:w-64 transition-all outline-none"
              />
              {globalResults.length > 0 && (
                <div className="absolute left-0 mt-1 w-72 max-h-64 overflow-y-auto rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 z-50">
                  {globalResults.map((r, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        setActiveTab(r.tab as TabId);
                        setGlobalQ('');
                        setGlobalResults([]);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-teal-50 dark:hover:bg-slate-700 text-xs flex justify-between"
                    >
                      <span className="font-bold truncate">{r.name}</span>
                      <span className="text-[10px] text-slate-400 shrink-0 ml-2">{r.type}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <VoiceCommandBar
              activeTab={activeTab}
              onNavigate={(t) => setActiveTab(t as TabId)}
              onOpenCamera={() => setShowScanner(true)}
              onVoiceBillAction={(res) => {
                setActiveTab('billing');
                setTimeout(() => {
                  window.dispatchEvent(new CustomEvent('gms:voice-bill', { detail: res }));
                }, 50);
              }}
            />
            <button
              onClick={() => setShowHelp(true)}
              className="p-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
              title="Help Center (मदद)"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
            <div className="relative">
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                className="relative p-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full bg-red-600 text-white text-[10px] font-bold">
                    {notifications.length}
                  </span>
                )}
              </button>
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 max-h-96 overflow-y-auto rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl p-3 space-y-2 z-50">
                  <div className="flex items-center justify-between font-bold text-xs">
                    <span>Store Notifications ({notifications.length})</span>
                    <button onClick={() => setShowNotifications(false)} className="text-slate-400">
                      Close
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <div className="text-xs text-slate-500 py-4 text-center">No alerts right now.</div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        onClick={() => {
                          setActiveTab(n.tab as TabId);
                          setShowNotifications(false);
                        }}
                        className="w-full text-left p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-teal-50 text-xs space-y-0.5"
                      >
                        <div className="font-bold text-slate-800 dark:text-slate-100">{n.title}</div>
                        <div className="text-slate-500">{n.message}</div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            <button
              onClick={() => setSimpleMode(!simpleMode)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                simpleMode
                  ? 'bg-teal-50 text-teal-800 border-teal-300'
                  : 'bg-slate-100 text-slate-700 border-slate-300'
              }`}
            >
              {simpleMode ? 'Simple: ON (हिंदी+Eng)' : 'Simple: OFF'}
            </button>
            <button
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 rounded-lg bg-slate-100 dark:bg-slate-700"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-5 max-w-7xl w-full mx-auto">
          {activeTab === 'home' && (
            <DashboardPage
              simpleMode={simpleMode}
              onNavigate={(t) => setActiveTab(t as TabId)}
              googleSettings={googleSettings}
              storeSettings={storeSettings}
              refreshTick={refreshTick}
            />
          )}
          {activeTab === 'billing' && (
            <BillingPosPage
              user={user}
              simpleMode={simpleMode}
              storeSettings={storeSettings}
              googleSettings={googleSettings}
              refreshTick={refreshTick}
              onSaleCompleted={() => setRefreshTick((t) => t + 1)}
            />
          )}
          {activeTab === 'inventory' && (
            <InventoryPage user={user} simpleMode={simpleMode} refreshTick={refreshTick} />
          )}
          {activeTab === 'purchase' && (
            <PurchaseSuppliersPage simpleMode={simpleMode} refreshTick={refreshTick} />
          )}
          {activeTab === 'customers' && (
            <CustomersPage simpleMode={simpleMode} refreshTick={refreshTick} />
          )}
          {activeTab === 'reports' && (
            <FinanceReportsPage simpleMode={simpleMode} refreshTick={refreshTick} />
          )}
          {activeTab === 'ecosystem' && (
            <EcosystemAiPage simpleMode={simpleMode} refreshTick={refreshTick} />
          )}
          {activeTab === 'trade' && (
            <TradeNetworkPage user={user} simpleMode={simpleMode} refreshTick={refreshTick} />
          )}
          {activeTab === 'settings' && (
            <SettingsPage user={user} simpleMode={simpleMode} onUpdated={loadSettings} />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print md:hidden fixed bottom-0 inset-x-0 z-40 bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 grid grid-cols-5 h-16">
        {[
          { id: 'home', label: 'Home', icon: <Home className="w-5 h-5" /> },
          { id: 'billing', label: 'Billing', icon: <ShoppingCart className="w-5 h-5" /> },
          { id: 'inventory', label: 'Stock', icon: <Package className="w-5 h-5" /> },
          { id: 'customers', label: 'Customers', icon: <Users className="w-5 h-5" /> },
        ].map((it) => (
          <button
            key={it.id}
            onClick={() => {
              setActiveTab(it.id as TabId);
              setShowMoreMobile(false);
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
              activeTab === it.id ? 'text-teal-700 dark:text-teal-400' : 'text-slate-500'
            }`}
          >
            {it.icon}
            <span>{it.label}</span>
          </button>
        ))}
        <button
          onClick={() => setShowMoreMobile(!showMoreMobile)}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold text-slate-500"
        >
          <Menu className="w-5 h-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {showMoreMobile && (
        <div className="no-print md:hidden fixed inset-0 z-50 bg-black/50 flex items-end">
          <div className="w-full bg-white dark:bg-slate-800 rounded-t-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-base">More Modules</span>
              <button onClick={() => setShowMoreMobile(false)} className="p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setActiveTab('purchase');
                  setShowMoreMobile(false);
                }}
                className="p-3 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold text-sm text-left"
              >
                Purchase & Suppliers
              </button>
              <button
                onClick={() => {
                  setActiveTab('reports');
                  setShowMoreMobile(false);
                }}
                className="p-3 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold text-sm text-left"
              >
                Reports & Expenses
              </button>
              <button
                onClick={() => {
                  setActiveTab('ecosystem');
                  setShowMoreMobile(false);
                }}
                className="p-3 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold text-sm text-left"
              >
                AI Assistant &amp; Orders
              </button>
              <button
                onClick={() => {
                  setActiveTab('trade');
                  setShowMoreMobile(false);
                }}
                className="p-3 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold text-sm text-left"
              >
                Wholesale Trade Network
              </button>
              <button
                onClick={() => {
                  setActiveTab('settings');
                  setShowMoreMobile(false);
                }}
                className="p-3 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold text-sm text-left"
              >
                Admin Settings & Google
              </button>
              <button
                onClick={handleLogout}
                className="p-3 rounded-xl bg-red-50 text-red-600 font-bold text-sm text-left"
              >
                Sign Out ({user.username})
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Guided Help Center Modal (Hindi + English) */}
      {showScanner && (
        <CameraScannerModal
          initialMode={
            activeTab === 'purchase'
              ? 'INVOICE_OCR'
              : activeTab === 'inventory'
                ? 'PACKAGE_OCR'
                : 'BARCODE'
          }
          onBarcodeDetected={(code, qty) => {
            setShowScanner(false);
            if (activeTab !== 'inventory') setActiveTab('billing');
            setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent('gms:scan-barcode', { detail: { code, qty: qty || 1 } }),
              );
            }, 50);
          }}
          onPackageOcrResult={(parsed) => {
            setShowScanner(false);
            setActiveTab('inventory');
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('gms:scan-package-ocr', { detail: parsed }));
            }, 50);
          }}
          onInvoiceOcrResult={(parsed) => {
            setShowScanner(false);
            setActiveTab('purchase');
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('gms:scan-invoice-ocr', { detail: parsed }));
            }, 50);
          }}
          onClose={() => setShowScanner(false)}
        />
      )}

      {showHelp && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl p-5 w-full max-w-xl max-h-[85vh] overflow-y-auto space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2">
              <h2 className="font-extrabold text-base">Help Center (सहायता केंद्र)</h2>
              <button onClick={() => setShowHelp(false)} className="p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900">
                <strong>1. नया बिल कैसे बनाएं (How to create a Bill):</strong> Billing (F1) खोलें → दवाई का नाम या बारकोड सर्च करें → दवाई पर टैप करें → Cash/UPI/Credit चुनें → Save &amp; Print Bill दबाएं।
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900">
                <strong>2. नया स्टॉक / खरीद कैसे चढ़ाएं (How to add Purchase):</strong> Purchase → New Purchase Entry → सप्लायर चुनें → दवाई, बैच, एक्सपायरी, मात्रा और रेट भरें → Save दबाएं। स्टॉक अपने आप जुड़ जाएगा।
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900">
                <strong>3. ग्राहक का उधार कैसे देखें (Customer Udhar):</strong> Customers टैब में हर ग्राहक का उधार दिखता है। Receive Payment से जमा करें या Remind on WhatsApp से रिमाइंडर भेजें।
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900">
                <strong>4. एक्सपायरी और कम स्टॉक (Expiry &amp; Low Stock):</strong> Stock (F2) → Expiry Alerts / Low Stock टैब देखें। एक्सपायर दवाई अपने आप बिकने से रुक जाती है।
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900">
                <strong>5. बैकअप कैसे लें (Database Backup):</strong> Settings → Backup &amp; Restore → Create Backup Now दबाएं।
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

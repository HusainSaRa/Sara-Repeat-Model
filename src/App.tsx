/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  FileBarChart2,
  FileSpreadsheet,
  KeyRound,
  Layers,
  LogOut,
  Menu,
  Ruler,
  ShoppingBag,
  Store,
  X,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { CredentialsPage } from './components/CredentialsPage';
import { GoogleSyncModal } from './components/GoogleSyncModal';
import { LoginCelebrationOverlay } from './components/LoginCelebrationOverlay';
import { LoginScreen } from './components/LoginScreen';
import { ModelOrderPage } from './components/ModelOrderPage';
import { ReportsPage } from './components/ReportsPage';
import { ShopPage } from './components/ShopPage';
import { SizePage } from './components/SizePage';
import type { AppDatabase, AuthUser, SyncSettings } from './types';

type PageKey = 'order' | 'reports' | 'credentials' | 'shop' | 'size';

const AUTH_STORAGE_KEY = 'sara_repeat_auth_user_v1';
const LOGIN_PHOTO_CACHE_KEY = 'sara_repeat_login_photo_v1';

const EMPTY_DB: AppDatabase = {
  credentials: [],
  shops: [],
  sizes: [],
  orders: [],
  settings: {
    googleScriptUrl: '',
    notifyPhone1: '',
    notifyPhone2: '',
    callmebotKey1: '',
    callmebotKey2: '',
    notifyEmail1: '',
    notifyEmail2: '',
    whatsappWebhookUrl: '',
    loginPhotoUrl: '',
    lastSyncAt: null,
    lastSyncStatus: 'idle',
    lastSyncMessage: '',
  },
};

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const saved = localStorage.getItem(AUTH_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as AuthUser) : null;
    } catch {
      return null;
    }
  });

  const [db, setDb] = useState<AppDatabase>(EMPTY_DB);
  const [loading, setLoading] = useState(true);
  const [activePage, setActivePage] = useState<PageKey>('order');
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [cachedLoginPhoto, setCachedLoginPhoto] = useState(() => {
    try {
      return localStorage.getItem(LOGIN_PHOTO_CACHE_KEY) || '';
    } catch {
      return '';
    }
  });

  const fetchState = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`/api/state?role=${encodeURIComponent(user.role)}`);
      if (res.ok) {
        const data = (await res.json()) as AppDatabase;
        setDb(data);
        if (typeof data.settings?.loginPhotoUrl === 'string') {
          setCachedLoginPhoto(data.settings.loginPhotoUrl);
          try {
            if (data.settings.loginPhotoUrl) {
              localStorage.setItem(LOGIN_PHOTO_CACHE_KEY, data.settings.loginPhotoUrl);
            } else {
              localStorage.removeItem(LOGIN_PHOTO_CACHE_KEY);
            }
          } catch {
            // ignore storage errors
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void fetchState();
  }, [fetchState]);

  // Enforce Store restriction: Store can access Model Order and view Reports only
  useEffect(() => {
    if (user?.role === 'STORE' && activePage !== 'order' && activePage !== 'reports') {
      setActivePage('order');
    }
  }, [user, activePage]);

  // Real-time SSE + polling fallback for live multi-PC sync (works on both Node & Vercel)
  useEffect(() => {
    if (!user) return;
    const es = new EventSource('/api/events');
    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.type === 'db_updated' || parsed.type === 'sync_status') {
          void fetchState();
        }
      } catch {
        // ignore heartbeat parse issues
      }
    };
    const pollTimer = setInterval(() => {
      if (!document.hidden) {
        void fetchState();
      }
    }, 15000);
    return () => {
      es.close();
      clearInterval(pollTimer);
    };
  }, [user, fetchState]);

  const handleLoginSuccess = (loggedInUser: AuthUser, photoFromLogin?: string) => {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(loggedInUser));
    if (photoFromLogin) {
      setCachedLoginPhoto(photoFromLogin);
    }
    setUser(loggedInUser);
    setActivePage('order');
    setShowWelcome(true);
  };

  const handleLogout = () => {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    setShowWelcome(false);
    setUser(null);
    setDb(EMPTY_DB);
  };

  const handleSaveSettings = async (next: Partial<SyncSettings>) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to save settings');
    }
    await fetchState();
  };

  if (!user) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

  const isAdmin = user.role === 'ADMIN';

  const navItems: {
    key: PageKey;
    label: string;
    icon: typeof ShoppingBag;
    activeClass: string;
    adminOnly?: boolean;
  }[] = [
    {
      key: 'order',
      label: 'Model Order',
      icon: ShoppingBag,
      activeClass: 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/30',
    },
    {
      key: 'reports',
      label: 'Reports',
      icon: FileBarChart2,
      activeClass: 'bg-gradient-to-r from-teal-500 to-emerald-500 text-white shadow-lg shadow-teal-500/30',
    },
    {
      key: 'credentials',
      label: 'Credentials',
      icon: KeyRound,
      activeClass: 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-lg shadow-amber-500/30',
      adminOnly: true,
    },
    {
      key: 'shop',
      label: 'Shop',
      icon: Store,
      activeClass: 'bg-gradient-to-r from-sky-500 to-blue-500 text-white shadow-lg shadow-sky-500/30',
      adminOnly: true,
    },
    {
      key: 'size',
      label: 'Size',
      icon: Ruler,
      activeClass: 'bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-lg shadow-rose-500/30',
      adminOnly: true,
    },
  ];

  const visibleNav = navItems.filter((item) => (item.adminOnly ? isAdmin : true));

  const pageLabels: Record<PageKey, string> = {
    order: 'Model Order',
    reports: 'Reports',
    credentials: 'Credentials',
    shop: 'Shop Master',
    size: 'Size Master',
  };

  return (
    <div className="min-h-screen flex bg-gradient-to-br from-indigo-100/90 via-sky-50 to-teal-100/80 text-slate-900">
      {/* Desktop Colorful Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-gradient-to-b from-indigo-950 via-violet-950 to-slate-950 text-white shrink-0 border-r border-indigo-800/40">
        <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shadow-md shrink-0">
            <Layers className="w-5 h-5 text-slate-950" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm tracking-tight text-white truncate">
              Sara Repeat Model
            </div>
            <div className="text-[11px] text-indigo-300 truncate">
              {user.role} &middot; {user.shop}
            </div>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1.5">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActivePage(item.key)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? item.activeClass
                    : 'text-indigo-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 text-emerald-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-300" />
              <span>Google Sheet Sync</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-rose-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out ({user.userId})</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-indigo-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-gradient-to-b from-indigo-950 via-violet-950 to-slate-950 text-white flex flex-col p-4 z-10">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <span className="font-display font-bold text-base">Sara Repeat Model</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-4 space-y-1.5">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActivePage(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold ${
                      active ? item.activeClass : 'text-indigo-200 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="pt-3 border-t border-white/10 space-y-2">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSyncModalOpen(true);
                  }}
                  className="w-full py-2.5 rounded-xl text-xs font-bold bg-emerald-500/20 text-emerald-200"
                >
                  Google Sheet Sync
                </button>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2.5 rounded-xl text-xs font-bold bg-rose-500/20 text-rose-200"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract (3-Zone Header) */}
        <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-indigo-200 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-indigo-100 text-indigo-900 hover:bg-indigo-200"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display font-bold text-base sm:text-lg text-indigo-950 whitespace-nowrap shrink-0">
              Sara Repeat Model Requirements
            </span>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs font-semibold text-indigo-900 whitespace-nowrap shrink-0">
            <span>{pageLabels[activePage]}</span>
            <span aria-hidden="true">&middot;</span>
            <span>User: {user.userId}</span>
            <span aria-hidden="true">&middot;</span>
            <span>Role: {user.role}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => setSyncModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>
                  {db.settings.googleScriptUrl ? 'Sheet Sync Active' : 'Connect Google Sheet'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-700 hover:to-pink-700 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {loading ? (
            <div className="rounded-2xl bg-white/80 border border-indigo-200 p-10 text-center text-indigo-900 font-semibold">
              Loading live workspace data...
            </div>
          ) : (
            <>
              {activePage === 'order' && (
                <ModelOrderPage
                  user={user}
                  shops={db.shops}
                  sizes={db.sizes}
                  orders={db.orders}
                  settings={db.settings}
                  onRefresh={fetchState}
                  onOpenReports={() => setActivePage('reports')}
                  onOpenSyncModal={() => setSyncModalOpen(true)}
                />
              )}

              {activePage === 'reports' && (
                <ReportsPage
                  user={user}
                  orders={db.orders}
                  shops={db.shops}
                  onRefresh={fetchState}
                />
              )}

              {activePage === 'credentials' && isAdmin && (
                <CredentialsPage
                  credentials={db.credentials}
                  shops={db.shops}
                  onRefresh={fetchState}
                />
              )}

              {activePage === 'shop' && isAdmin && (
                <ShopPage shops={db.shops} onRefresh={fetchState} />
              )}

              {activePage === 'size' && isAdmin && (
                <SizePage sizes={db.sizes} onRefresh={fetchState} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Google Sheet Sync & Notification Settings Modal */}
      {isAdmin && (
        <GoogleSyncModal
          isOpen={syncModalOpen}
          onClose={() => setSyncModalOpen(false)}
          settings={db.settings}
          onSaveSettings={handleSaveSettings}
          onRefreshState={fetchState}
        />
      )}

      {/* Full-Screen 3-Second Login Welcome Overlay */}
      <AnimatePresence>
        {showWelcome && (
          <LoginCelebrationOverlay
            user={user}
            onComplete={() => setShowWelcome(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

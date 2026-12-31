/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Database,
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
import { MasterPage } from './components/MasterPage';
import { ModelOrderPage } from './components/ModelOrderPage';
import { ReportsPage } from './components/ReportsPage';
import { ShopPage } from './components/ShopPage';
import { SizePage } from './components/SizePage';
import type { AppDatabase, AuthUser, SyncSettings } from './types';

type PageKey = 'order' | 'reports' | 'master' | 'credentials' | 'shop' | 'size';

const AUTH_STORAGE_KEY = 'sara_repeat_auth_user_v1';
const LOGIN_PHOTO_CACHE_KEY = 'sara_repeat_login_photo_v1';
const BG_PHOTO_CACHE_KEY = 'sara_repeat_bg_photo_v1';

const EMPTY_DB: AppDatabase = {
  credentials: [],
  shops: [],
  sizes: [],
  master: [],
  orders: [],
  settings: {
    googleScriptUrl: '',
    notifyEmail1: '',
    notifyEmail2: '',
    notifyEmail3: '',
    notifyEmail4: '',
    notifyEmail5: '',
    emailWebhookUrl: '',
    loginPhotoUrl: '',
    backgroundPhotoUrl: '',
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
  const [activePage, setActivePage] = useState<PageKey>(() =>
    user?.role === 'ADMIN' ? 'reports' : 'order'
  );
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [orderPromptTick, setOrderPromptTick] = useState(() =>
    user?.role === 'ADMIN' ? 0 : 1
  );
  const [cachedLoginPhoto, setCachedLoginPhoto] = useState(() => {
    try {
      return localStorage.getItem(LOGIN_PHOTO_CACHE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [cachedBgPhoto, setCachedBgPhoto] = useState(() => {
    try {
      return localStorage.getItem(BG_PHOTO_CACHE_KEY) || '';
    } catch {
      return '';
    }
  });

  const masterVersionRef = useRef('');

  const fetchState = useCallback(
    async (forceFresh = false) => {
      if (!user) {
        setLoading(false);
        return;
      }
      try {
        const freshParam = forceFresh ? '&fresh=1' : '';
        const mvParam = masterVersionRef.current
          ? `&masterVersion=${encodeURIComponent(masterVersionRef.current)}`
          : '';
        const res = await fetch(`/api/state?role=${encodeURIComponent(user.role)}${freshParam}${mvParam}`);
        if (res.ok) {
          const data = (await res.json()) as AppDatabase & {
            masterVersion?: string;
            masterUnchanged?: boolean;
          };
          if (typeof data.masterVersion === 'string') {
            masterVersionRef.current = data.masterVersion;
          }
          setDb((prev) => ({
            ...data,
            master: data.masterUnchanged ? prev.master : (data.master || []),
          }));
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
          if (typeof data.settings?.backgroundPhotoUrl === 'string') {
            setCachedBgPhoto(data.settings.backgroundPhotoUrl);
            try {
              if (data.settings.backgroundPhotoUrl) {
                localStorage.setItem(BG_PHOTO_CACHE_KEY, data.settings.backgroundPhotoUrl);
              } else {
                localStorage.removeItem(BG_PHOTO_CACHE_KEY);
              }
            } catch {
              // ignore storage errors
            }
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [user]
  );

  const refreshFreshState = useCallback(() => fetchState(true), [fetchState]);

  useEffect(() => {
    void fetchState(false);
  }, [fetchState]);

  // Enforce Store restriction: Store can access Model Order and view Reports only
  useEffect(() => {
    if (user?.role === 'STORE' && activePage !== 'order' && activePage !== 'reports') {
      setActivePage('order');
    }
  }, [user, activePage]);

  // Real-time SSE + 5s polling + instant tab-focus sync for multi-PC updates
  useEffect(() => {
    if (!user) return;
    const es = new EventSource('/api/events');
    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.type === 'db_updated' || parsed.type === 'sync_status') {
          void fetchState(true);
        }
      } catch {
        // ignore heartbeat parse issues
      }
    };
    const pollTimer = setInterval(() => {
      if (!document.hidden) {
        void fetchState(false);
      }
    }, 5000);
    const handleFocusSync = () => {
      if (!document.hidden) {
        void fetchState(true);
      }
    };
    window.addEventListener('focus', handleFocusSync);
    document.addEventListener('visibilitychange', handleFocusSync);
    return () => {
      es.close();
      clearInterval(pollTimer);
      window.removeEventListener('focus', handleFocusSync);
      document.removeEventListener('visibilitychange', handleFocusSync);
    };
  }, [user, fetchState]);

  const handleLoginSuccess = (loggedInUser: AuthUser, photoFromLogin?: string) => {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(loggedInUser));
    if (photoFromLogin) {
      setCachedLoginPhoto(photoFromLogin);
    }
    setUser(loggedInUser);
    if (loggedInUser.role === 'ADMIN') {
      setActivePage('reports');
    } else {
      setActivePage('order');
      setOrderPromptTick((t) => t + 1);
    }
    setShowWelcome(true);
  };

  const handleLogout = () => {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    masterVersionRef.current = '';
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
    await fetchState(true);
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
      activeClass: 'bg-gradient-to-r from-indigo-100 to-violet-100 text-indigo-900 border border-indigo-200 shadow-xs',
    },
    {
      key: 'reports',
      label: 'Reports',
      icon: FileBarChart2,
      activeClass: 'bg-gradient-to-r from-teal-100 to-emerald-100 text-teal-900 border border-teal-200 shadow-xs',
    },
    {
      key: 'master',
      label: 'Master',
      icon: Database,
      activeClass: 'bg-gradient-to-r from-purple-100 to-fuchsia-100 text-purple-900 border border-purple-200 shadow-xs',
      adminOnly: true,
    },
    {
      key: 'credentials',
      label: 'Credentials',
      icon: KeyRound,
      activeClass: 'bg-gradient-to-r from-amber-100 to-orange-100 text-amber-900 border border-amber-200 shadow-xs',
      adminOnly: true,
    },
    {
      key: 'shop',
      label: 'Shop',
      icon: Store,
      activeClass: 'bg-gradient-to-r from-sky-100 to-blue-100 text-sky-900 border border-sky-200 shadow-xs',
      adminOnly: true,
    },
    {
      key: 'size',
      label: 'Size',
      icon: Ruler,
      activeClass: 'bg-gradient-to-r from-rose-100 to-pink-100 text-rose-900 border border-rose-200 shadow-xs',
      adminOnly: true,
    },
  ];

  const visibleNav = navItems.filter((item) => (item.adminOnly ? isAdmin : true));

  const pageLabels: Record<PageKey, string> = {
    order: 'Model Order',
    reports: 'Reports',
    master: 'Master',
    credentials: 'Credentials',
    shop: 'Shop Master',
    size: 'Size Master',
  };

  return (
    <div className="min-h-screen flex bg-gradient-to-br from-indigo-50/30 via-white to-teal-50/30 text-slate-800">
      {/* Desktop Soft Pastel Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-gradient-to-b from-indigo-50/90 via-violet-50/60 to-indigo-50/90 text-indigo-900 shrink-0 border-r border-indigo-100">
        <div className="px-5 py-5 border-b border-indigo-100 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-100 to-orange-100 border border-amber-200 flex items-center justify-center shadow-xs shrink-0">
            <Layers className="w-5 h-5 text-amber-700" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm tracking-tight text-indigo-900 truncate">
              Sara Repeat Model
            </div>
            <div className="text-[11px] font-medium text-indigo-600 truncate">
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
                onClick={() => {
                  setActivePage(item.key);
                  if (item.key === 'order') {
                    setOrderPromptTick((t) => t + 1);
                  }
                }}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? item.activeClass
                    : 'text-indigo-700 hover:bg-white/80 hover:text-indigo-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-indigo-100 space-y-2.5">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>Google Sheet Sync</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out ({user.userId})</span>
          </button>
          <div className="pt-2.5 mt-1 border-t border-indigo-100/90 text-center leading-tight">
            <div className="text-[9px] font-semibold uppercase tracking-[0.18em] text-indigo-400">
              Designed &amp; Engineered by
            </div>
            <div className="mt-0.5 text-xs font-extrabold tracking-[0.14em] bg-gradient-to-r from-indigo-700 via-violet-600 to-purple-700 bg-clip-text text-transparent">
              HUSAIN
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-indigo-900/25 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-gradient-to-b from-indigo-50 via-violet-50/70 to-indigo-50 text-indigo-900 flex flex-col p-4 z-10 border-r border-indigo-100">
            <div className="flex items-center justify-between pb-4 border-b border-indigo-100">
              <span className="font-display font-bold text-base text-indigo-900">Sara Repeat Model</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/70 text-indigo-800"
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
                      if (item.key === 'order') {
                        setOrderPromptTick((t) => t + 1);
                      }
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold ${
                      active ? item.activeClass : 'text-indigo-700 hover:bg-white/80'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="pt-3 border-t border-indigo-100 space-y-2">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSyncModalOpen(true);
                  }}
                  className="w-full py-2.5 rounded-xl text-xs font-bold bg-emerald-50 border border-emerald-200 text-emerald-800"
                >
                  Google Sheet Sync
                </button>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2.5 rounded-xl text-xs font-bold bg-rose-50 border border-rose-200 text-rose-800"
              >
                Sign Out
              </button>
              <div className="pt-2.5 mt-1 border-t border-indigo-100/90 text-center leading-tight">
                <div className="text-[9px] font-semibold uppercase tracking-[0.18em] text-indigo-400">
                  Designed &amp; Engineered by
                </div>
                <div className="mt-0.5 text-xs font-extrabold tracking-[0.14em] bg-gradient-to-r from-indigo-700 via-violet-600 to-purple-700 bg-clip-text text-transparent">
                  HUSAIN
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        {(db.settings.backgroundPhotoUrl || cachedBgPhoto) && (
          <div
            aria-hidden="true"
            className="fixed inset-0 lg:left-64 flex items-center justify-center p-6 pointer-events-none select-none z-0 overflow-hidden"
          >
            <img
              src={db.settings.backgroundPhotoUrl || cachedBgPhoto}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setCachedBgPhoto('')}
              className="max-w-[85%] max-h-[82vh] w-auto h-auto object-contain rounded-2xl opacity-55 mix-blend-multiply"
            />
          </div>
        )}
        {/* Top Bar Contract (3-Zone Header) */}
        <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-indigo-100 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-indigo-50 text-indigo-800 hover:bg-indigo-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display font-bold text-base sm:text-lg text-indigo-900 whitespace-nowrap shrink-0">
              Sara Repeat Model Requirements
            </span>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs font-semibold text-indigo-700 whitespace-nowrap shrink-0">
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
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-emerald-900 bg-gradient-to-r from-emerald-100 to-teal-100 hover:from-emerald-200 hover:to-teal-200 border border-emerald-200 shadow-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  {db.settings.googleScriptUrl ? 'Sheet Sync Active' : 'Connect Google Sheet'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-rose-900 bg-gradient-to-r from-rose-100 to-pink-100 hover:from-rose-200 hover:to-pink-200 border border-rose-200 shadow-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 text-rose-700" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="relative z-10 flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {loading ? (
            <div className="rounded-2xl bg-white/80 border border-indigo-100 p-10 text-center text-indigo-800 font-semibold">
              Loading live workspace data...
            </div>
          ) : (
            <>
              {activePage === 'order' && (
                <ModelOrderPage
                  user={user}
                  shops={db.shops}
                  sizes={db.sizes}
                  master={db.master || []}
                  orders={db.orders}
                  settings={db.settings}
                  orderPromptTick={orderPromptTick}
                  suppressOrderPrompt={showWelcome}
                  onRefresh={refreshFreshState}
                  onOpenReports={() => setActivePage('reports')}
                  onOpenSyncModal={() => setSyncModalOpen(true)}
                />
              )}

              {activePage === 'reports' && (
                <ReportsPage
                  user={user}
                  orders={db.orders}
                  shops={db.shops}
                  onRefresh={refreshFreshState}
                />
              )}

              {activePage === 'master' && isAdmin && (
                <MasterPage master={db.master || []} onRefresh={refreshFreshState} />
              )}

              {activePage === 'credentials' && isAdmin && (
                <CredentialsPage
                  credentials={db.credentials}
                  shops={db.shops}
                  onRefresh={refreshFreshState}
                />
              )}

              {activePage === 'shop' && isAdmin && (
                <ShopPage shops={db.shops} onRefresh={refreshFreshState} />
              )}

              {activePage === 'size' && isAdmin && (
                <SizePage sizes={db.sizes} onRefresh={refreshFreshState} />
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
          onRefreshState={refreshFreshState}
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

import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Layers, User } from 'lucide-react';
import type { AuthUser } from '../types';

const LOGIN_PHOTO_CACHE_KEY = 'sara_repeat_login_photo_v1';
const BG_PHOTO_CACHE_KEY = 'sara_repeat_bg_photo_v1';

interface LoginScreenProps {
  onLoginSuccess: (user: AuthUser, loginPhotoUrl?: string) => void;
}

export function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [loginPhotoUrl, setLoginPhotoUrl] = useState(() => {
    try {
      return localStorage.getItem(LOGIN_PHOTO_CACHE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [backgroundPhotoUrl, setBackgroundPhotoUrl] = useState(() => {
    try {
      return localStorage.getItem(BG_PHOTO_CACHE_KEY) || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    fetch('/api/public-branding')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.loginPhotoUrl === 'string') {
          setLoginPhotoUrl(data.loginPhotoUrl);
          try {
            if (data.loginPhotoUrl) {
              localStorage.setItem(LOGIN_PHOTO_CACHE_KEY, data.loginPhotoUrl);
            } else {
              localStorage.removeItem(LOGIN_PHOTO_CACHE_KEY);
            }
          } catch {
            // ignore storage quota errors
          }
        }
        if (data && typeof data.backgroundPhotoUrl === 'string') {
          setBackgroundPhotoUrl(data.backgroundPhotoUrl);
          try {
            if (data.backgroundPhotoUrl) {
              localStorage.setItem(BG_PHOTO_CACHE_KEY, data.backgroundPhotoUrl);
            } else {
              localStorage.removeItem(BG_PHOTO_CACHE_KEY);
            }
          } catch {
            // ignore storage quota errors
          }
        }
      })
      .catch(() => {
        // fallback visual will render cleanly
      });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, password }),
      });
      const text = await res.text();
      let data: { ok?: boolean; error?: string; user?: AuthUser } = {};
      try {
        data = JSON.parse(text);
      } catch {
        const snippet = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
        setError(`Server error (HTTP ${res.status})${snippet ? `: ${snippet}` : '. Check API / environment setup.'}`);
        return;
      }
      if (!res.ok || !data.ok || !data.user) {
        setError(data.error || `Login failed (HTTP ${res.status})`);
        return;
      }
      onLoginSuccess(data.user, loginPhotoUrl);
    } catch (err) {
      setError(err instanceof Error ? `Connection error: ${err.message}` : 'Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative bg-gradient-to-br from-indigo-100 via-violet-100 to-teal-100 flex items-center justify-center p-4 sm:p-8 overflow-hidden">
      {backgroundPhotoUrl && (
        <div
          aria-hidden="true"
          className="fixed inset-0 flex items-center justify-center p-6 pointer-events-none select-none z-0 overflow-hidden"
        >
          <img
            src={backgroundPhotoUrl}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBackgroundPhotoUrl('')}
            className="max-w-[88%] max-h-[88vh] w-auto h-auto object-contain rounded-2xl opacity-50"
          />
        </div>
      )}
      <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden shadow-xl border border-indigo-200 bg-white/80 backdrop-blur-md">
        {/* Left Colorful Pastel Brand Showcase */}
        <div className="lg:col-span-6 p-8 sm:p-10 bg-gradient-to-br from-indigo-200 via-violet-200 to-fuchsia-200 text-indigo-950 flex flex-col justify-between gap-6">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/70 border border-indigo-300/70 flex items-center justify-center shrink-0 shadow-xs">
              <Layers className="w-6 h-6 text-indigo-700" />
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight text-balance">
              Sara Repeat Model Requirements
            </h1>
          </div>

          {/* Photo Frame (Custom uploaded store photo fits cleanly without cropping) */}
          <div className="w-full min-h-[240px] max-h-[380px] rounded-2xl overflow-hidden border-2 border-white/30 bg-white/95 shadow-xl p-2 flex items-center justify-center">
            {loginPhotoUrl ? (
              <img
                src={loginPhotoUrl}
                alt="Sara Repeat Model Requirements"
                referrerPolicy="no-referrer"
                onError={() => setLoginPhotoUrl('')}
                className="max-w-full max-h-[360px] w-auto h-auto object-contain rounded-xl"
              />
            ) : (
              <svg
                viewBox="0 0 480 300"
                className="w-full h-full"
                role="img"
                aria-label="Fashion showroom apparel display"
              >
                <defs>
                  <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#1e1b4b" />
                    <stop offset="50%" stopColor="#4c1d95" />
                    <stop offset="100%" stopColor="#0f766e" />
                  </linearGradient>
                  <linearGradient id="rackGlow" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#fbbf24" />
                    <stop offset="50%" stopColor="#f472b6" />
                    <stop offset="100%" stopColor="#38bdf8" />
                  </linearGradient>
                </defs>
                <rect width="480" height="300" fill="url(#bgGrad)" />
                <circle cx="95" cy="70" r="85" fill="#f472b6" opacity="0.16" />
                <circle cx="390" cy="220" r="105" fill="#38bdf8" opacity="0.16" />
                {/* Studio clothing rack */}
                <rect x="65" y="68" width="350" height="8" rx="4" fill="url(#rackGlow)" />
                <rect x="85" y="76" width="6" height="185" rx="3" fill="#e2e8f0" opacity="0.5" />
                <rect x="389" y="76" width="6" height="185" rx="3" fill="#e2e8f0" opacity="0.5" />
                {/* Garment 1 */}
                <path d="M135 88 L155 76 L175 88 L190 120 L172 126 L168 112 L168 215 L142 215 L142 112 L138 126 L120 120 Z" fill="#fbbf24" />
                {/* Garment 2 */}
                <path d="M215 88 L240 76 L265 88 L280 125 L262 130 L256 114 L264 228 L216 228 L224 114 L218 130 L200 125 Z" fill="#f472b6" />
                {/* Garment 3 */}
                <path d="M300 88 L322 76 L344 88 L360 122 L342 128 L336 112 L336 218 L308 218 L308 112 L302 128 L284 122 Z" fill="#38bdf8" />
                {/* Floor line */}
                <rect x="55" y="258" width="370" height="4" rx="2" fill="#ffffff" opacity="0.25" />
              </svg>
            )}
          </div>
        </div>

        {/* Right Clean Login Form (Default Starter Logins removed) */}
        <div className="lg:col-span-6 p-8 sm:p-10 bg-gradient-to-b from-white to-indigo-50/60 text-slate-900 flex flex-col justify-center">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-indigo-950">Sign in to Workspace</h2>
            <p className="text-sm text-slate-600 mt-1">
              Enter your assigned User ID and Password to continue.
            </p>
          </div>

          {error && (
            <div className="mb-5 rounded-xl bg-rose-100 border border-rose-300 px-4 py-3 text-sm font-medium text-rose-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-semibold text-indigo-950 mb-1.5">
                User ID
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-indigo-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="Enter User ID"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-indigo-200 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-indigo-950 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-indigo-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter Password"
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-indigo-200 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-indigo-700 p-1"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-5 rounded-xl font-bold text-indigo-950 bg-gradient-to-r from-indigo-200 via-violet-200 to-fuchsia-200 hover:from-indigo-300 hover:to-fuchsia-300 border border-indigo-300 shadow-sm transition-all disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  BellRing,
  Check,
  CloudUpload,
  Copy,
  DownloadCloud,
  FileSpreadsheet,
  ImagePlus,
  Phone,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { SyncSettings } from '../types';
import { GOOGLE_APPS_SCRIPT_CODE } from '../utils/appsScriptTemplate';

interface GoogleSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: SyncSettings;
  onSaveSettings: (next: Partial<SyncSettings>) => Promise<void>;
  onRefreshState: () => Promise<void>;
}

export function GoogleSyncModal({
  isOpen,
  onClose,
  settings,
  onSaveSettings,
  onRefreshState,
}: GoogleSyncModalProps) {
  const [googleScriptUrl, setGoogleScriptUrl] = useState(settings.googleScriptUrl || '');
  const [notifyPhone1, setNotifyPhone1] = useState(settings.notifyPhone1 || '');
  const [notifyPhone2, setNotifyPhone2] = useState(settings.notifyPhone2 || '');
  const [callmebotKey1, setCallmebotKey1] = useState(settings.callmebotKey1 || '');
  const [callmebotKey2, setCallmebotKey2] = useState(settings.callmebotKey2 || '');
  const [notifyEmail1, setNotifyEmail1] = useState(settings.notifyEmail1 || '');
  const [notifyEmail2, setNotifyEmail2] = useState(settings.notifyEmail2 || '');
  const [whatsappWebhookUrl, setWhatsappWebhookUrl] = useState(settings.whatsappWebhookUrl || '');
  const [loginPhotoUrl, setLoginPhotoUrl] = useState(settings.loginPhotoUrl || '');
  const [backgroundPhotoUrl, setBackgroundPhotoUrl] = useState(settings.backgroundPhotoUrl || '');
  const [copied, setCopied] = useState(false);
  const [showScriptCode, setShowScriptCode] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setGoogleScriptUrl(settings.googleScriptUrl || '');
      setNotifyPhone1(settings.notifyPhone1 || '');
      setNotifyPhone2(settings.notifyPhone2 || '');
      setCallmebotKey1(settings.callmebotKey1 || '');
      setCallmebotKey2(settings.callmebotKey2 || '');
      setNotifyEmail1(settings.notifyEmail1 || '');
      setNotifyEmail2(settings.notifyEmail2 || '');
      setWhatsappWebhookUrl(settings.whatsappWebhookUrl || '');
      setLoginPhotoUrl(settings.loginPhotoUrl || '');
      setBackgroundPhotoUrl(settings.backgroundPhotoUrl || '');
      setFeedback(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const handleCopyCode = async () => {
    await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_CODE);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const compressImageToDataUrl = (file: File, maxDim: number, onReady: (dataUrl: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / img.width, maxDim / img.height);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          let dataUrl = canvas.toDataURL('image/jpeg', 0.74);
          if (dataUrl.length > 46000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.52);
          }
          onReady(dataUrl);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    compressImageToDataUrl(file, 600, (url) => setLoginPhotoUrl(url));
  };

  const handleBackgroundPhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    compressImageToDataUrl(file, 850, (url) => setBackgroundPhotoUrl(url));
  };

  const buildPayload = (): Partial<SyncSettings> => ({
    googleScriptUrl: googleScriptUrl.trim(),
    notifyPhone1: notifyPhone1.trim(),
    notifyPhone2: notifyPhone2.trim(),
    callmebotKey1: callmebotKey1.trim(),
    callmebotKey2: callmebotKey2.trim(),
    notifyEmail1: notifyEmail1.trim(),
    notifyEmail2: notifyEmail2.trim(),
    whatsappWebhookUrl: whatsappWebhookUrl.trim(),
    loginPhotoUrl: loginPhotoUrl.trim(),
    backgroundPhotoUrl: backgroundPhotoUrl.trim(),
  });

  const handleSave = async () => {
    const trimmedUrl = googleScriptUrl.trim();
    if (trimmedUrl && !/^https:\/\/script\.google\.com\/.+/i.test(trimmedUrl)) {
      setFeedback({
        ok: false,
        text: 'Please paste the full Google Apps Script Web App URL starting with https://script.google.com/macros/s/.../exec',
      });
      return;
    }
    setBusyAction('save');
    setFeedback(null);
    try {
      await onSaveSettings(buildPayload());
      setFeedback({ ok: true, text: 'Settings saved and synced successfully.' });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to save settings',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleTest = async () => {
    setBusyAction('test');
    setFeedback(null);
    try {
      const res = await fetch('/api/sync/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: googleScriptUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({ ok: false, text: data.error || 'Connection test failed' });
      } else {
        setFeedback({
          ok: true,
          text: `Connected to Google Sheet "${data.spreadsheetName || 'Spreadsheet'}"!`,
        });
      }
    } catch {
      setFeedback({ ok: false, text: 'Could not connect to Google Script URL' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestNotification = async () => {
    setBusyAction('notifyTest');
    setFeedback(null);
    try {
      await onSaveSettings(buildPayload());
      const res = await fetch('/api/notifications/test', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({ ok: false, text: data.error || 'Direct notification test failed' });
      } else {
        setFeedback({
          ok: true,
          text: `Direct notification sent automatically to: ${(data.sentTo || []).join(', ')}`,
        });
      }
    } catch {
      setFeedback({ ok: false, text: 'Could not send test notification' });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePush = async () => {
    setBusyAction('push');
    setFeedback(null);
    try {
      await onSaveSettings(buildPayload());
      const res = await fetch('/api/sync/push', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({ ok: false, text: data.message || 'Push failed' });
      } else {
        setFeedback({ ok: true, text: data.message || 'All sheets pushed to Google Sheets!' });
        await onRefreshState();
      }
    } catch {
      setFeedback({ ok: false, text: 'Push to Google Sheet failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePull = async () => {
    setBusyAction('pull');
    setFeedback(null);
    try {
      await onSaveSettings(buildPayload());
      const res = await fetch('/api/sync/pull', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({ ok: false, text: data.error || 'Pull failed' });
      } else {
        setFeedback({ ok: true, text: data.message || 'Pulled latest records from Google Sheets!' });
        await onRefreshState();
      }
    } catch {
      setFeedback({ ok: false, text: 'Pull from Google Sheet failed' });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-indigo-900/25 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-gradient-to-b from-indigo-50/30 to-white rounded-2xl shadow-xl border border-indigo-200 overflow-hidden my-6">
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-100 via-violet-100 to-teal-100 text-indigo-900 border-b border-indigo-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            <div>
              <h3 className="font-bold text-lg text-indigo-900">Google Sheet Sync, Direct Alerts &amp; Login Photo</h3>
              <p className="text-xs text-indigo-700">
                Real-time two-way sync, automatic background WhatsApp/Email alerts &amp; custom Login image
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/60 text-indigo-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {feedback && (
            <div
              className={`rounded-xl px-4 py-3 text-sm font-medium border ${
                feedback.ok
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Google Apps Script URL */}
          <div className="rounded-xl bg-indigo-50/50 border border-indigo-200/70 p-4 space-y-3">
            <label className="block text-sm font-bold text-indigo-900">
              Google Apps Script Web App URL
            </label>
            <input
              type="url"
              value={googleScriptUrl}
              onChange={(e) => setGoogleScriptUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              className="w-full px-3.5 py-2.5 rounded-xl border border-indigo-200 bg-white text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300"
            />
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleTest}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'test' ? 'animate-spin' : ''}`} />
                <span>Test URL</span>
              </button>
              <button
                type="button"
                onClick={handlePush}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>Push All to Sheet</span>
              </button>
              <button
                type="button"
                onClick={handlePull}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold bg-violet-50 text-violet-800 border border-violet-200 hover:bg-violet-100 transition-colors cursor-pointer"
              >
                <DownloadCloud className="w-3.5 h-3.5" />
                <span>Pull from Sheet</span>
              </button>
            </div>
            {settings.lastSyncMessage && (
              <p className="text-xs text-indigo-700 font-medium">
                Last Sync: {settings.lastSyncMessage}
              </p>
            )}
          </div>

          {/* Direct Background Notifications (No manual WhatsApp popup) */}
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-950 font-bold text-sm">
                <Phone className="w-4 h-4 text-amber-600" />
                <span>Direct Background Order Notifications (2 Mobile Numbers)</span>
              </div>
              <button
                type="button"
                onClick={handleTestNotification}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-200 text-amber-950 border border-amber-300 hover:bg-amber-300 cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>Test Auto-Notification</span>
              </button>
            </div>

            <div className="rounded-lg bg-white/90 border border-amber-200 p-3 text-xs text-amber-950 space-y-2">
              <div>
                <strong>Option 1 — CallMeBot WhatsApp (100% Safe, No QR Scan):</strong> Apne mobile se WhatsApp par{' '}
                <span className="font-mono font-bold">+34 623 78 95 80</span> ko save karke bhejein:{' '}
                <span className="font-mono font-semibold">I allow callmebot to send me messages</span>. Jo{' '}
                <strong>API Key</strong> mile usse neeche daalein.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="https://wa.me/34623789580?text=I%20allow%20callmebot%20to%20send%20me%20messages"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-bold border border-emerald-300 transition-colors"
                >
                  WhatsApp Bot Activate Karein
                </a>
                <a
                  href="https://www.callmebot.com/blog/free-api-whatsapp-messages/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-semibold border border-amber-300 transition-colors"
                >
                  Latest CallMeBot Number Check Karein
                </a>
              </div>
              <div className="pt-1 border-t border-amber-200/70 text-amber-900">
                <strong>Option 2 — CallMeBot Telegram (Zero Wait / Never Full):</strong> Telegram par{' '}
                <a
                  href="https://t.me/CallMeBot_txtbot"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono font-bold underline text-sky-700"
                >
                  @CallMeBot_txtbot
                </a>{' '}
                ko <span className="font-mono font-semibold">/start</span> bhejein, phir neeche{' '}
                <strong>CallMeBot Key</strong> me apna Telegram <span className="font-mono font-semibold">@username</span>{' '}
                daal dein. (Signal ke liye <span className="font-mono">+34 603 21 25 97</span> par activate karke{' '}
                <span className="font-mono">signal:APIKEY</span> daalein.)
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-amber-900 mb-1">
                  Mobile Number 1 (e.g. 971524450923)
                </label>
                <input
                  type="tel"
                  value={notifyPhone1}
                  onChange={(e) => setNotifyPhone1(e.target.value)}
                  placeholder="971524450923"
                  className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-amber-900 mb-1">
                  CallMeBot Key #1 (API Key / @TelegramUser / signal:Key)
                </label>
                <input
                  type="text"
                  value={callmebotKey1}
                  onChange={(e) => setCallmebotKey1(e.target.value)}
                  placeholder="1234567 ya @username"
                  className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-amber-900 mb-1">
                  Mobile Number 2 (e.g. 971551272001)
                </label>
                <input
                  type="tel"
                  value={notifyPhone2}
                  onChange={(e) => setNotifyPhone2(e.target.value)}
                  placeholder="971551272001"
                  className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-amber-900 mb-1">
                  CallMeBot Key #2 (API Key / @TelegramUser / signal:Key)
                </label>
                <input
                  type="text"
                  value={callmebotKey2}
                  onChange={(e) => setCallmebotKey2(e.target.value)}
                  placeholder="7654321 ya @username2"
                  className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-amber-900 mb-1">
                  Optional Auto-Email #1 (via Google Script)
                </label>
                <input
                  type="email"
                  value={notifyEmail1}
                  onChange={(e) => setNotifyEmail1(e.target.value)}
                  placeholder="owner@saraplaza.net"
                  className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-amber-900 mb-1">
                  Optional Auto-Email #2 (via Google Script)
                </label>
                <input
                  type="email"
                  value={notifyEmail2}
                  onChange={(e) => setNotifyEmail2(e.target.value)}
                  placeholder="manager@saraplaza.net"
                  className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-amber-900 mb-1">
                Custom Webhook URL (Make.com / Gmail / Automation)
              </label>
              <input
                type="url"
                value={whatsappWebhookUrl}
                onChange={(e) => setWhatsappWebhookUrl(e.target.value)}
                placeholder="https://hook.eu1.make.com/..."
                className="w-full px-3.5 py-2 rounded-xl border border-amber-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Login Page Photo Upload */}
          <div className="rounded-xl bg-fuchsia-50 border border-fuchsia-200 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-fuchsia-950 font-bold text-sm">
                <ImagePlus className="w-4 h-4 text-fuchsia-600" />
                <span>Login Screen Showcase Photo</span>
              </div>
              {loginPhotoUrl && (
                <button
                  type="button"
                  onClick={() => setLoginPhotoUrl('')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:text-rose-900 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove Photo</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-fuchsia-200 hover:bg-fuchsia-300 border border-fuchsia-300 text-fuchsia-950 text-xs font-bold cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                <span>Upload Photo from PC</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
              <input
                type="text"
                value={loginPhotoUrl.startsWith('data:') ? 'Uploaded image ready (click Save Settings)' : loginPhotoUrl}
                onChange={(e) => setLoginPhotoUrl(e.target.value)}
                placeholder="Or paste Image URL..."
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-fuchsia-300 bg-white text-xs text-slate-900"
              />
            </div>
          </div>

          {/* Workspace Background Photo Upload */}
          <div className="rounded-xl bg-sky-50/80 border border-sky-200 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sky-950 font-bold text-sm">
                <ImagePlus className="w-4 h-4 text-sky-600" />
                <span>App Background Photo (Workspace Wallpaper)</span>
              </div>
              {backgroundPhotoUrl && (
                <button
                  type="button"
                  onClick={() => setBackgroundPhotoUrl('')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:text-rose-900 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove Background</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-200 hover:bg-sky-300 border border-sky-300 text-sky-950 text-xs font-bold cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                <span>Upload Background Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleBackgroundPhotoUpload}
                  className="hidden"
                />
              </label>
              <input
                type="text"
                value={backgroundPhotoUrl.startsWith('data:') ? 'Uploaded background ready (click Save Settings)' : backgroundPhotoUrl}
                onChange={(e) => setBackgroundPhotoUrl(e.target.value)}
                placeholder="Or paste Background Image URL..."
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-sky-300 bg-white text-xs text-slate-900"
              />
            </div>
            {backgroundPhotoUrl && (
              <div className="flex items-center gap-3 pt-1">
                <img
                  src={backgroundPhotoUrl}
                  alt="Background preview"
                  referrerPolicy="no-referrer"
                  className="w-20 h-12 rounded-lg object-contain border border-sky-300 bg-white p-0.5"
                />
                <span className="text-[11px] text-sky-900 font-medium">
                  Soft watermark mode me app ke peeche dikhega — Save Settings dabana na bhoolein.
                </span>
              </div>
            )}
          </div>

          {/* Setup Guide + Copy Script */}
          <div className="rounded-xl bg-teal-50/70 border border-teal-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-teal-950">
                Google Sheet Setup Guide (4 Quick Steps)
              </h4>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowScriptCode((v) => !v)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-teal-300 text-teal-900 hover:bg-teal-100 cursor-pointer"
                >
                  {showScriptCode ? 'Hide Code.gs' : 'View Code.gs'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-teal-200 text-teal-950 border border-teal-300 hover:bg-teal-300 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied Code.gs!' : 'Copy Code.gs'}</span>
                </button>
              </div>
            </div>

            <ol className="text-xs text-teal-900 space-y-1.5 list-decimal list-inside">
              <li>Open a new Google Sheet, click <strong>Extensions &rarr; Apps Script</strong>.</li>
              <li>Click <strong>Copy Code.gs</strong> above and paste it into the editor (replacing existing code), then Save.</li>
              <li>Click <strong>Deploy &rarr; New deployment &rarr; Web app</strong>. Set <strong>Execute as: Me</strong> and <strong>Who has access: Anyone</strong>.</li>
              <li>Copy the generated <strong>Web App URL</strong>, paste it above, and click <strong>Save Settings</strong>.</li>
            </ol>

            {showScriptCode && (
              <pre className="mt-3 p-3 rounded-xl bg-slate-900 text-emerald-300 text-xs font-mono overflow-x-auto max-h-56">
                {GOOGLE_APPS_SCRIPT_CODE}
              </pre>
            )}
          </div>
        </div>

        <div className="px-6 py-4 bg-indigo-50/50 border-t border-indigo-100 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-indigo-100/70 cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={busyAction !== null}
            className="px-5 py-2 rounded-xl text-sm font-bold text-indigo-900 bg-gradient-to-r from-indigo-100 to-violet-100 hover:from-indigo-200 hover:to-violet-200 border border-indigo-200 shadow-xs cursor-pointer"
          >
            {busyAction === 'save' ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>
    </div>
  );
}

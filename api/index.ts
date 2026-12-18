import express from 'express';
import fs from 'fs';
import path from 'path';

type UserRole = 'ADMIN' | 'STORE';
type RecordStatus = 'ACTIVE' | 'INACTIVE';

interface Credential {
  id: string;
  shop: string;
  userId: string;
  password: string;
  role: UserRole;
  status: RecordStatus;
}

interface Shop {
  id: string;
  shopName: string;
  shopPrefix: string;
  status: RecordStatus;
}

interface SizeGroup {
  id: string;
  sizeName: string;
  sizes: string[];
  status: RecordStatus;
}

interface SizeQty {
  size: string;
  qty: number;
}

interface OrderItem {
  id: string;
  modelNumber: string;
  imageUrl: string;
  colour: string;
  sizeName: string;
  sizeQtys: SizeQty[];
  totalQty: number;
}

interface Order {
  id: string;
  orderNumber: string;
  shopPrefix: string;
  date: string;
  orderQty: number;
  items: OrderItem[];
  receivedByAdmin: boolean;
  receivedAt: number | null;
  createdAt: number;
  createdBy: string;
}

interface SyncSettings {
  googleScriptUrl: string;
  notifyPhone1: string;
  notifyPhone2: string;
  callmebotKey1: string;
  callmebotKey2: string;
  notifyEmail1: string;
  notifyEmail2: string;
  whatsappWebhookUrl: string;
  loginPhotoUrl: string;
  backgroundPhotoUrl: string;
  lastSyncAt: number | null;
  lastSyncStatus: 'idle' | 'synced' | 'error';
  lastSyncMessage: string;
}

interface AppDatabase {
  credentials: Credential[];
  shops: Shop[];
  sizes: SizeGroup[];
  orders: Order[];
  settings: SyncSettings;
}

const APPAREL_ORDER: Record<string, number> = {
  XXXS: 1,
  '3XS': 1,
  XXS: 2,
  '2XS': 2,
  XS: 3,
  S: 4,
  M: 5,
  L: 6,
  XL: 7,
  XXL: 8,
  '2XL': 8,
  XXXL: 9,
  '3XL': 9,
  '4XL': 10,
  XXXXL: 10,
  '5XL': 11,
  '6XL': 12,
  '7XL': 13,
  '8XL': 14,
  FREE: 99,
  FS: 99,
};

function sortSizes(rawSizes: string[]): string[] {
  const cleaned = Array.from(
    new Set(
      rawSizes
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length > 0)
    )
  );

  return cleaned.sort((a, b) => {
    const aApparel = APPAREL_ORDER[a];
    const bApparel = APPAREL_ORDER[b];
    if (aApparel !== undefined && bApparel !== undefined) {
      return aApparel - bApparel;
    }
    if (aApparel !== undefined) return -1;
    if (bApparel !== undefined) return 1;

    const aNum = Number(a);
    const bNum = Number(b);
    const aIsNum = !Number.isNaN(aNum) && a !== '';
    const bIsNum = !Number.isNaN(bNum) && b !== '';

    if (aIsNum && bIsNum) {
      return aNum - bNum;
    }
    if (aIsNum) return -1;
    if (bIsNum) return 1;

    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  });
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = IS_SERVERLESS ? '/tmp' : path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'sara-repeat-db.json');

let memoryDb: AppDatabase | null = null;
let lastSheetHydrateAt = 0;

function getEffectiveScriptUrl(db: AppDatabase): string {
  return (db.settings.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim();
}

function getSeedData(): AppDatabase {
  const envUrl = (process.env.GOOGLE_SCRIPT_URL || '').trim();
  return {
    credentials: [
      {
        id: 'cred-admin-1',
        shop: 'ALL',
        userId: 'admin',
        password: '123',
        role: 'ADMIN',
        status: 'ACTIVE',
      },
      {
        id: 'cred-store-to',
        shop: 'TO',
        userId: 'store_to',
        password: '123',
        role: 'STORE',
        status: 'ACTIVE',
      },
    ],
    shops: [
      {
        id: 'shop-to',
        shopName: 'TO Store',
        shopPrefix: 'TO',
        status: 'ACTIVE',
      },
      {
        id: 'shop-sr',
        shopName: 'Sara Main',
        shopPrefix: 'SR',
        status: 'ACTIVE',
      },
    ],
    sizes: [
      {
        id: 'size-s-3xl',
        sizeName: 'S to 3XL',
        sizes: ['S', 'M', 'L', 'XL', '2XL', '3XL'],
        status: 'ACTIVE',
      },
      {
        id: 'size-1-5',
        sizeName: '1 to 5',
        sizes: ['1', '2', '3', '4', '5'],
        status: 'ACTIVE',
      },
      {
        id: 'size-54-60',
        sizeName: '54 to 60',
        sizes: ['54', '56', '58', '60'],
        status: 'ACTIVE',
      },
    ],
    orders: [],
    settings: {
      googleScriptUrl: envUrl,
      notifyPhone1: '',
      notifyPhone2: '',
      callmebotKey1: '',
      callmebotKey2: '',
      notifyEmail1: '',
      notifyEmail2: '',
      whatsappWebhookUrl: '',
      loginPhotoUrl: '',
      backgroundPhotoUrl: '',
      lastSyncAt: null,
      lastSyncStatus: 'idle',
      lastSyncMessage: envUrl
        ? 'Connected via GOOGLE_SCRIPT_URL environment variable.'
        : 'Not connected yet. Paste your Google Apps Script Web App URL to enable live sheet sync.',
    },
  };
}

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // fallback to memoryDb
  }
}

function saveDatabase(db: AppDatabase) {
  memoryDb = db;
  try {
    ensureDataDir();
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
  } catch {
    // keep in memory
  }
}

function loadDatabase(): AppDatabase {
  if (memoryDb) {
    return memoryDb;
  }

  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) {
    const seed = getSeedData();
    saveDatabase(seed);
    return seed;
  }

  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as AppDatabase;
    const envUrl = (process.env.GOOGLE_SCRIPT_URL || '').trim();
    const rawUrl = (parsed.settings?.googleScriptUrl || envUrl || '').trim();
    const safeScriptUrl = /^https?:\/\/.+/i.test(rawUrl) ? rawUrl : '';
    const db: AppDatabase = {
      credentials: parsed.credentials || [],
      shops: parsed.shops || [],
      sizes: parsed.sizes || [],
      orders: parsed.orders || [],
      settings: {
        ...getSeedData().settings,
        ...(parsed.settings || {}),
        googleScriptUrl: safeScriptUrl,
      },
    };
    memoryDb = db;
    return db;
  } catch {
    const seed = getSeedData();
    saveDatabase(seed);
    return seed;
  }
}

function cleanupExpiredOrders(db: AppDatabase): boolean {
  const now = Date.now();
  const initialCount = db.orders.length;
  db.orders = db.orders.filter((order) => {
    if (order.receivedByAdmin && order.receivedAt) {
      return now - order.receivedAt < SEVEN_DAYS_MS;
    }
    return true;
  });
  return db.orders.length !== initialCount;
}

async function syncToGoogleSheet(db: AppDatabase, reason: string): Promise<{ ok: boolean; message: string }> {
  const url = getEffectiveScriptUrl(db);
  if (!url) {
    return { ok: false, message: 'Google Script URL not configured' };
  }

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'syncAll', reason, data: db }),
      redirect: 'follow',
      signal: AbortSignal.timeout(10000),
    });

    const text = await response.text();
    let parsed: { ok?: boolean; error?: string } = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      if (response.ok) {
        parsed = { ok: true };
      } else {
        throw new Error(`HTTP ${response.status}: ${text.slice(0, 120)}`);
      }
    }

    if (parsed.ok === false) {
      throw new Error(parsed.error || 'Apps Script returned an error');
    }

    db.settings.lastSyncAt = Date.now();
    db.settings.lastSyncStatus = 'synced';
    db.settings.lastSyncMessage = `Synced (${reason}) at ${new Date().toLocaleTimeString()}`;
    saveDatabase(db);
    lastSheetHydrateAt = Date.now();
    return { ok: true, message: db.settings.lastSyncMessage };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    db.settings.lastSyncStatus = 'error';
    db.settings.lastSyncMessage = `Sync failed: ${msg}`;
    saveDatabase(db);
    return { ok: false, message: msg };
  }
}

function normalizeSheetDate(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return new Date().toLocaleDateString('en-CA');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (isoMatch) return isoMatch[1];
  const monthNames: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  };
  const jsDateMatch = s.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+(\d{4})\b/i);
  if (jsDateMatch) {
    const mm = monthNames[jsDateMatch[1].toLowerCase()];
    const dd = jsDateMatch[2].padStart(2, '0');
    return `${jsDateMatch[3]}-${mm}-${dd}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('en-CA');
  }
  return s;
}

function normalizeTimestamp(raw: unknown): number {
  if (typeof raw === 'number' && !Number.isNaN(raw) && raw > 0) return raw;
  const num = Number(raw);
  if (!Number.isNaN(num) && num > 0) return num;
  if (raw) {
    const parsed = Date.parse(String(raw));
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  return Date.now();
}

async function pullFromGoogleSheet(db: AppDatabase): Promise<{ ok: boolean; message: string }> {
  const url = getEffectiveScriptUrl(db);
  if (!url) {
    return { ok: false, message: 'Google Script URL not configured' };
  }

  try {
    const separator = url.includes('?') ? '&' : '?';
    const response = await fetch(`${url}${separator}action=getAll`, {
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
    const text = await response.text();
    const parsed = JSON.parse(text);
    if (!parsed.ok || !parsed.data) {
      throw new Error(parsed.error || 'Failed to pull data from Google Sheet');
    }

    const remote = parsed.data;
    if (Array.isArray(remote.credentials) && remote.credentials.length > 0) {
      db.credentials = remote.credentials;
    }
    if (Array.isArray(remote.shops) && remote.shops.length > 0) {
      db.shops = remote.shops;
    }
    if (Array.isArray(remote.sizes) && remote.sizes.length > 0) {
      db.sizes = remote.sizes.map((sz: SizeGroup) => ({
        ...sz,
        sizes: sortSizes(sz.sizes || []),
      }));
    }
    if (Array.isArray(remote.orders)) {
      db.orders = remote.orders.map((o: Order) => ({
        ...o,
        date: normalizeSheetDate(o.date),
        createdAt: normalizeTimestamp(o.createdAt),
        receivedAt: o.receivedAt ? normalizeTimestamp(o.receivedAt) : null,
      }));
      cleanupExpiredOrders(db);
    }
    if (remote.settings) {
      db.settings.notifyPhone1 = remote.settings.notifyPhone1 ?? db.settings.notifyPhone1;
      db.settings.notifyPhone2 = remote.settings.notifyPhone2 ?? db.settings.notifyPhone2;
      db.settings.notifyEmail1 = remote.settings.notifyEmail1 ?? db.settings.notifyEmail1;
      db.settings.notifyEmail2 = remote.settings.notifyEmail2 ?? db.settings.notifyEmail2;
      db.settings.whatsappWebhookUrl = remote.settings.whatsappWebhookUrl ?? db.settings.whatsappWebhookUrl;
      if (remote.settings.loginPhotoUrl) {
        db.settings.loginPhotoUrl = remote.settings.loginPhotoUrl;
      }
      if (remote.settings.backgroundPhotoUrl !== undefined) {
        db.settings.backgroundPhotoUrl = remote.settings.backgroundPhotoUrl;
      }
    }

    db.settings.lastSyncAt = Date.now();
    db.settings.lastSyncStatus = 'synced';
    db.settings.lastSyncMessage = `Pulled from Google Sheet at ${new Date().toLocaleTimeString()}`;
    saveDatabase(db);
    lastSheetHydrateAt = Date.now();
    return { ok: true, message: db.settings.lastSyncMessage };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    db.settings.lastSyncStatus = 'error';
    db.settings.lastSyncMessage = `Pull failed: ${msg}`;
    saveDatabase(db);
    return { ok: false, message: msg };
  }
}

async function ensureFreshDb(force = false): Promise<AppDatabase> {
  const db = loadDatabase();
  const url = getEffectiveScriptUrl(db);
  if (url) {
    const age = Date.now() - lastSheetHydrateAt;
    if (force || lastSheetHydrateAt === 0 || age > 4000) {
      await pullFromGoogleSheet(db);
    }
  }
  return db;
}

async function persistAndSync(db: AppDatabase, reason: string) {
  saveDatabase(db);
  await syncToGoogleSheet(db, reason);
}

function formatOrderNotificationText(order: Order): string {
  const modelsText = order.items
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.modelNumber} | Colour: ${item.colour} | ${item.sizeQtys
          .filter((s) => s.qty > 0)
          .map((s) => `${s.size}:${s.qty}`)
          .join(', ')} (Total: ${item.totalQty})`
    )
    .join('\n');
  return `Sara Repeat Model Order\nOrder No: ${order.orderNumber}\nShop: ${order.shopPrefix}\nDate: ${order.date}\nTotal Qty: ${order.orderQty}\n\n${modelsText}`;
}

async function dispatchDirectTextNotification(
  db: AppDatabase,
  summary: string,
  order?: Order
): Promise<{ autoSentTargets: string[]; errors: string[] }> {
  const autoSentTargets: string[] = [];
  const errors: string[] = [];

  const pairs = [
    { phone: db.settings.notifyPhone1?.trim(), key: db.settings.callmebotKey1?.trim() },
    { phone: db.settings.notifyPhone2?.trim(), key: db.settings.callmebotKey2?.trim() },
  ];

  for (const pair of pairs) {
    if (!pair.key) continue;
    const keyVal = pair.key;
    const cleanPhone = pair.phone ? pair.phone.replace(/[^0-9]/g, '') : '';
    const phoneWithPlus = cleanPhone ? `+${cleanPhone}` : '';

    try {
      let url = '';
      let targetLabel = '';

      if (keyVal.startsWith('@')) {
        url = `https://api.callmebot.com/text.php?user=${encodeURIComponent(keyVal)}&text=${encodeURIComponent(summary)}`;
        targetLabel = `Telegram CallMeBot (${keyVal})`;
      } else if (/^tg:/i.test(keyVal)) {
        const tgUser = keyVal.slice(3).trim();
        const normalizedUser = tgUser.startsWith('@') ? tgUser : `@${tgUser}`;
        url = `https://api.callmebot.com/text.php?user=${encodeURIComponent(normalizedUser)}&text=${encodeURIComponent(summary)}`;
        targetLabel = `Telegram CallMeBot (${normalizedUser})`;
      } else if (/^signal:/i.test(keyVal)) {
        if (!phoneWithPlus) {
          errors.push('CallMeBot Signal: Mobile Number missing');
          continue;
        }
        const sigKey = keyVal.slice(7).trim();
        url = `https://api.callmebot.com/signal/send.php?phone=${encodeURIComponent(phoneWithPlus)}&apikey=${encodeURIComponent(sigKey)}&text=${encodeURIComponent(summary)}`;
        targetLabel = `Signal CallMeBot (${pair.phone})`;
      } else if (/^fb:/i.test(keyVal)) {
        const fbKey = keyVal.slice(3).trim();
        url = `https://api.callmebot.com/facebook/send.php?apikey=${encodeURIComponent(fbKey)}&text=${encodeURIComponent(summary)}`;
        targetLabel = 'Messenger CallMeBot';
      } else {
        if (!phoneWithPlus) {
          errors.push('CallMeBot WhatsApp: Mobile Number missing');
          continue;
        }
        url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(phoneWithPlus)}&text=${encodeURIComponent(summary)}&apikey=${encodeURIComponent(keyVal)}`;
        targetLabel = `WhatsApp CallMeBot (${pair.phone})`;
      }

      const resp = await fetch(url, { signal: AbortSignal.timeout(6000) });
      const bodyText = await resp.text();
      const plain = bodyText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const isCallMeBotError =
        !resp.ok ||
        /^\s*error\b|apikey is invalid|not authorized|phone number is not|user not found|bot is full/i.test(
          plain
        );

      if (!isCallMeBotError) {
        autoSentTargets.push(targetLabel);
      } else {
        errors.push(`${targetLabel}: ${plain.slice(0, 140) || `HTTP ${resp.status}`}`);
      }
    } catch (err) {
      errors.push(`CallMeBot (${pair.phone || keyVal}): ${err instanceof Error ? err.message : 'failed'}`);
    }
  }

  const phones = pairs.map((p) => p.phone).filter((p): p is string => Boolean(p));
  const webhook = db.settings.whatsappWebhookUrl?.trim();
  if (webhook && phones.length > 0) {
    if (/green-?api\.com/i.test(webhook)) {
      for (const phone of phones) {
        const cleanPhone = phone.replace(/[^0-9]/g, '');
        try {
          const resp = await fetch(webhook, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chatId: `${cleanPhone}@c.us`,
              message: summary,
            }),
            signal: AbortSignal.timeout(6000),
          });
          if (resp.ok) {
            autoSentTargets.push(`WhatsApp (${phone})`);
          } else {
            errors.push(`Green-API ${phone}: HTTP ${resp.status}`);
          }
        } catch (err) {
          errors.push(`Green-API ${phone}: ${err instanceof Error ? err.message : 'failed'}`);
        }
      }
    } else {
      try {
        const resp = await fetch(webhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phones,
            orderNumber: order?.orderNumber || 'TEST',
            shopPrefix: order?.shopPrefix || 'TEST',
            date: order?.date || new Date().toISOString().slice(0, 10),
            orderQty: order?.orderQty || 0,
            message: summary,
            order: order || null,
          }),
          signal: AbortSignal.timeout(6000),
        });
        if (resp.ok) {
          autoSentTargets.push(...phones.map((p) => `Webhook (${p})`));
        } else {
          errors.push(`Webhook HTTP ${resp.status}`);
        }
      } catch (err) {
        errors.push(`Webhook: ${err instanceof Error ? err.message : 'failed'}`);
      }
    }
  }

  const emails = [db.settings.notifyEmail1?.trim(), db.settings.notifyEmail2?.trim()].filter(
    (e): e is string => Boolean(e)
  );
  const scriptUrl = getEffectiveScriptUrl(db);
  if (scriptUrl && emails.length > 0) {
    if (!order) {
      try {
        const resp = await fetch(scriptUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'testEmail', emails }),
          redirect: 'follow',
          signal: AbortSignal.timeout(8000),
        });
        const text = await resp.text();
        const parsed = JSON.parse(text) as { ok?: boolean; error?: string };
        if (parsed.ok) {
          autoSentTargets.push(...emails.map((e) => `Email (${e})`));
        } else {
          errors.push(`Google Script Email: ${parsed.error || 'failed'}`);
        }
      } catch (err) {
        errors.push(`Google Script Email: ${err instanceof Error ? err.message : 'failed'}`);
      }
    } else {
      autoSentTargets.push(...emails.map((e) => `Email (${e})`));
    }
  }

  return { autoSentTargets, errors };
}

function generateNextOrderNumber(orders: Order[], shopPrefix: string): string {
  const prefix = shopPrefix.trim().toUpperCase();
  const matching = orders.filter((o) => o.shopPrefix.toUpperCase() === prefix);
  let maxSerial = 0;
  for (const order of matching) {
    const parts = order.orderNumber.split('-');
    const num = Number(parts[parts.length - 1]);
    if (!Number.isNaN(num) && num > maxSerial) {
      maxSerial = num;
    }
  }
  const next = maxSerial + 1;
  return `${prefix}-${String(next).padStart(3, '0')}`;
}

function wrap(
  fn: (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<void> | void
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

const app = express();

app.use((req, _res, next) => {
  const rawUrl = req.url || '/';
  const parsed = new URL(rawUrl, 'http://localhost');
  const rewrittenPath = parsed.searchParams.get('__path');
  if (rewrittenPath) {
    parsed.searchParams.delete('__path');
    const qs = parsed.searchParams.toString();
    req.url = qs ? `${rewrittenPath}?${qs}` : rewrittenPath;
  }
  next();
});

app.use(express.json({ limit: '5mb' }));

app.use((req, _res, next) => {
  if (typeof req.body === 'string') {
    try {
      req.body = JSON.parse(req.body);
    } catch {
      req.body = {};
    }
  } else if (!req.body || typeof req.body !== 'object') {
    req.body = {};
  }
  next();
});

app.get('/api/events', (_req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: Date.now() })}\n\n`);
  res.end();
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    serverless: IS_SERVERLESS,
    hasEnvScriptUrl: Boolean((process.env.GOOGLE_SCRIPT_URL || '').trim()),
    nodeVersion: process.version,
  });
});

app.get(
  '/api/public-branding',
  wrap(async (_req, res) => {
    const db = await ensureFreshDb();
    res.json({
      loginPhotoUrl: db.settings.loginPhotoUrl || '',
      backgroundPhotoUrl: db.settings.backgroundPhotoUrl || '',
    });
  })
);

app.post(
  '/api/auth/login',
  wrap(async (req, res) => {
    const { userId, password } = (req.body || {}) as { userId?: string; password?: string };
    const db = await ensureFreshDb();
    const matched = db.credentials.find(
      (c) =>
        c.userId.trim().toLowerCase() === String(userId || '').trim().toLowerCase() &&
        c.password === String(password || '')
    );

    if (!matched) {
      res.status(401).json({ ok: false, error: 'Invalid User ID or Password' });
      return;
    }
    if (matched.status !== 'ACTIVE') {
      res.status(403).json({ ok: false, error: 'This account is currently INACTIVE. Contact Admin.' });
      return;
    }

    res.json({
      ok: true,
      user: {
        id: matched.id,
        userId: matched.userId,
        shop: matched.shop,
        role: matched.role,
      },
    });
  })
);

app.get(
  '/api/state',
  wrap(async (req, res) => {
    const forceFresh = String(req.query.fresh || '') === '1';
    const db = await ensureFreshDb(forceFresh);
    if (cleanupExpiredOrders(db)) {
      await persistAndSync(db, '7-day auto-cleanup');
    }
    const role = String(req.query.role || 'STORE').toUpperCase();
    if (role !== 'ADMIN') {
      res.json({
        credentials: [],
        shops: db.shops,
        sizes: db.sizes,
        orders: db.orders,
        settings: {
          ...db.settings,
          googleScriptUrl: getEffectiveScriptUrl(db) ? 'configured' : '',
        },
      });
      return;
    }
    res.json(db);
  })
);

app.get(
  '/api/orders/next-number',
  wrap(async (req, res) => {
    const prefix = String(req.query.prefix || '').trim().toUpperCase();
    const db = await ensureFreshDb();
    const nextNumber = prefix ? generateNextOrderNumber(db.orders, prefix) : '';
    res.json({ orderNumber: nextNumber });
  })
);

app.post(
  '/api/credentials',
  wrap(async (req, res) => {
    const body = (req.body || {}) as Partial<Credential>;
    const db = await ensureFreshDb(false);
    const userId = String(body.userId || '').trim();
    const password = String(body.password || '').trim();
    if (!userId || !password) {
      res.status(400).json({ error: 'User ID and Password are required' });
      return;
    }
    if (db.credentials.some((c) => c.userId.toLowerCase() === userId.toLowerCase())) {
      res.status(400).json({ error: 'User ID already exists' });
      return;
    }
    const created: Credential = {
      id: `cred-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shop: String(body.shop || 'ALL').trim().toUpperCase(),
      userId,
      password,
      role: body.role === 'ADMIN' ? 'ADMIN' : 'STORE',
      status: body.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    };
    db.credentials.push(created);
    await persistAndSync(db, 'Add Credential');
    res.json(created);
  })
);

app.put(
  '/api/credentials/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const body = (req.body || {}) as Partial<Credential>;
    const db = await ensureFreshDb(false);
    const idx = db.credentials.findIndex((c) => c.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Credential not found' });
      return;
    }
    const existing = db.credentials[idx];
    db.credentials[idx] = {
      ...existing,
      shop: body.shop !== undefined ? String(body.shop).trim().toUpperCase() : existing.shop,
      userId: body.userId !== undefined ? String(body.userId).trim() : existing.userId,
      password: body.password !== undefined ? String(body.password) : existing.password,
      role: body.role === 'ADMIN' || body.role === 'STORE' ? body.role : existing.role,
      status: body.status === 'ACTIVE' || body.status === 'INACTIVE' ? body.status : existing.status,
    };
    await persistAndSync(db, 'Update Credential');
    res.json(db.credentials[idx]);
  })
);

app.delete(
  '/api/credentials/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const db = await ensureFreshDb(false);
    db.credentials = db.credentials.filter((c) => c.id !== id);
    await persistAndSync(db, 'Delete Credential');
    res.json({ ok: true });
  })
);

app.post(
  '/api/shops',
  wrap(async (req, res) => {
    const body = (req.body || {}) as Partial<Shop>;
    const db = await ensureFreshDb(false);
    const shopName = String(body.shopName || '').trim();
    const shopPrefix = String(body.shopPrefix || '').trim().toUpperCase();
    if (!shopName || !shopPrefix) {
      res.status(400).json({ error: 'Shop Name and Shop Prefix are required' });
      return;
    }
    if (db.shops.some((s) => s.shopPrefix.toUpperCase() === shopPrefix)) {
      res.status(400).json({ error: `Shop Prefix "${shopPrefix}" already exists` });
      return;
    }
    const created: Shop = {
      id: `shop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shopName,
      shopPrefix,
      status: body.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    };
    db.shops.push(created);
    await persistAndSync(db, 'Add Shop');
    res.json(created);
  })
);

app.put(
  '/api/shops/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const body = (req.body || {}) as Partial<Shop>;
    const db = await ensureFreshDb(false);
    const idx = db.shops.findIndex((s) => s.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Shop not found' });
      return;
    }
    const existing = db.shops[idx];
    db.shops[idx] = {
      ...existing,
      shopName: body.shopName !== undefined ? String(body.shopName).trim() : existing.shopName,
      shopPrefix: body.shopPrefix !== undefined ? String(body.shopPrefix).trim().toUpperCase() : existing.shopPrefix,
      status: body.status === 'ACTIVE' || body.status === 'INACTIVE' ? body.status : existing.status,
    };
    await persistAndSync(db, 'Update Shop');
    res.json(db.shops[idx]);
  })
);

app.delete(
  '/api/shops/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const db = await ensureFreshDb(false);
    db.shops = db.shops.filter((s) => s.id !== id);
    await persistAndSync(db, 'Delete Shop');
    res.json({ ok: true });
  })
);

app.post(
  '/api/sizes',
  wrap(async (req, res) => {
    const body = (req.body || {}) as Partial<SizeGroup>;
    const db = await ensureFreshDb(false);
    const sizeName = String(body.sizeName || '').trim();
    const sorted = sortSizes(Array.isArray(body.sizes) ? body.sizes : []);
    if (!sizeName || sorted.length === 0) {
      res.status(400).json({ error: 'Size Name and at least one Size are required' });
      return;
    }
    const created: SizeGroup = {
      id: `size-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sizeName,
      sizes: sorted,
      status: body.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    };
    db.sizes.push(created);
    await persistAndSync(db, 'Add Size Group');
    res.json(created);
  })
);

app.put(
  '/api/sizes/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const body = (req.body || {}) as Partial<SizeGroup>;
    const db = await ensureFreshDb(false);
    const idx = db.sizes.findIndex((s) => s.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Size Group not found' });
      return;
    }
    const existing = db.sizes[idx];
    db.sizes[idx] = {
      ...existing,
      sizeName: body.sizeName !== undefined ? String(body.sizeName).trim() : existing.sizeName,
      sizes: Array.isArray(body.sizes) ? sortSizes(body.sizes) : existing.sizes,
      status: body.status === 'ACTIVE' || body.status === 'INACTIVE' ? body.status : existing.status,
    };
    await persistAndSync(db, 'Update Size Group');
    res.json(db.sizes[idx]);
  })
);

app.delete(
  '/api/sizes/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const db = await ensureFreshDb(false);
    db.sizes = db.sizes.filter((s) => s.id !== id);
    await persistAndSync(db, 'Delete Size Group');
    res.json({ ok: true });
  })
);

app.post(
  '/api/orders',
  wrap(async (req, res) => {
    const body = (req.body || {}) as Partial<Order>;
    const db = await ensureFreshDb(false);
    const shopPrefix = String(body.shopPrefix || '').trim().toUpperCase();
    const items = Array.isArray(body.items) ? body.items : [];
    if (!shopPrefix || items.length === 0) {
      res.status(400).json({ error: 'Shop Prefix and at least one Model Item are required' });
      return;
    }

    const orderNumber = generateNextOrderNumber(db.orders, shopPrefix);
    const orderQty = items.reduce((acc, item) => acc + Number(item.totalQty || 0), 0);

    const created: Order = {
      id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderNumber,
      shopPrefix,
      date: normalizeSheetDate(body.date),
      orderQty,
      items,
      receivedByAdmin: false,
      receivedAt: null,
      createdAt: Date.now(),
      createdBy: String(body.createdBy || 'admin'),
    };

    db.orders.unshift(created);
    const [, notifyResult] = await Promise.all([
      persistAndSync(db, `Order ${created.orderNumber}`),
      dispatchDirectTextNotification(db, formatOrderNotificationText(created), created),
    ]);

    res.json({
      order: created,
      notifyPhones: [db.settings.notifyPhone1, db.settings.notifyPhone2].filter(Boolean),
      autoSentTargets: notifyResult.autoSentTargets,
      notifyErrors: notifyResult.errors,
    });
  })
);

app.patch(
  '/api/orders/:id/receive',
  wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const { received } = (req.body || {}) as { received?: boolean };
    const db = await ensureFreshDb(false);
    const idx = db.orders.findIndex((o) => o.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const nextReceived = received !== undefined ? Boolean(received) : !db.orders[idx].receivedByAdmin;
    db.orders[idx] = {
      ...db.orders[idx],
      receivedByAdmin: nextReceived,
      receivedAt: nextReceived ? Date.now() : null,
    };
    await persistAndSync(db, `Mark Received ${db.orders[idx].orderNumber}`);
    res.json(db.orders[idx]);
  })
);

app.delete(
  '/api/orders/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const db = await ensureFreshDb(false);
    db.orders = db.orders.filter((o) => o.id !== id);
    await persistAndSync(db, 'Delete Order');
    res.json({ ok: true });
  })
);

app.put(
  '/api/settings',
  wrap(async (req, res) => {
    const body = (req.body || {}) as Partial<AppDatabase['settings']>;
    const db = await ensureFreshDb(false);
    if (body.googleScriptUrl !== undefined) {
      const nextUrl = String(body.googleScriptUrl).trim();
      if (nextUrl && !/^https:\/\/script\.google\.com\/.+/i.test(nextUrl)) {
        res.status(400).json({
          error: 'Invalid Web App URL. Paste the full URL starting with https://script.google.com/macros/s/.../exec',
        });
        return;
      }
    }
    db.settings = {
      ...db.settings,
      googleScriptUrl: body.googleScriptUrl !== undefined ? String(body.googleScriptUrl).trim() : db.settings.googleScriptUrl,
      notifyPhone1: body.notifyPhone1 !== undefined ? String(body.notifyPhone1).trim() : db.settings.notifyPhone1,
      notifyPhone2: body.notifyPhone2 !== undefined ? String(body.notifyPhone2).trim() : db.settings.notifyPhone2,
      callmebotKey1: body.callmebotKey1 !== undefined ? String(body.callmebotKey1).trim() : db.settings.callmebotKey1,
      callmebotKey2: body.callmebotKey2 !== undefined ? String(body.callmebotKey2).trim() : db.settings.callmebotKey2,
      notifyEmail1: body.notifyEmail1 !== undefined ? String(body.notifyEmail1).trim() : db.settings.notifyEmail1,
      notifyEmail2: body.notifyEmail2 !== undefined ? String(body.notifyEmail2).trim() : db.settings.notifyEmail2,
      whatsappWebhookUrl: body.whatsappWebhookUrl !== undefined ? String(body.whatsappWebhookUrl).trim() : db.settings.whatsappWebhookUrl,
      loginPhotoUrl: body.loginPhotoUrl !== undefined ? String(body.loginPhotoUrl).trim() : db.settings.loginPhotoUrl,
      backgroundPhotoUrl: body.backgroundPhotoUrl !== undefined ? String(body.backgroundPhotoUrl).trim() : db.settings.backgroundPhotoUrl,
    };
    saveDatabase(db);
    if (getEffectiveScriptUrl(db)) {
      await syncToGoogleSheet(db, 'Settings Updated');
    }
    res.json(db.settings);
  })
);

app.post(
  '/api/notifications/test',
  wrap(async (_req, res) => {
    const db = await ensureFreshDb();
    const result = await dispatchDirectTextNotification(
      db,
      'Test Notification from Sara Repeat Model Requirements: Direct background alerts are working!'
    );
    if (result.autoSentTargets.length === 0) {
      res.status(400).json({
        ok: false,
        error:
          result.errors.join('; ') ||
          'Add Auto-Email IDs + Google Script URL (or CallMeBot API Key / Webhook URL) first.',
      });
      return;
    }
    res.json({ ok: true, sentTo: result.autoSentTargets, errors: result.errors });
  })
);

app.post(
  '/api/sync/test',
  wrap(async (req, res) => {
    const { url } = (req.body || {}) as { url?: string };
    const targetUrl = String(url || '').trim();
    if (!targetUrl) {
      res.status(400).json({ ok: false, error: 'Please paste a Google Apps Script Web App URL' });
      return;
    }
    const separator = targetUrl.includes('?') ? '&' : '?';
    const response = await fetch(`${targetUrl}${separator}action=ping`, { redirect: 'follow' });
    const text = await response.text();
    const parsed = JSON.parse(text);
    if (!parsed.ok) {
      res.status(400).json({ ok: false, error: parsed.error || 'Script returned error' });
      return;
    }
    res.json(parsed);
  })
);

app.post(
  '/api/sync/push',
  wrap(async (_req, res) => {
    const db = loadDatabase();
    const result = await syncToGoogleSheet(db, 'Manual Push');
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  })
);

app.post(
  '/api/sync/pull',
  wrap(async (_req, res) => {
    const db = loadDatabase();
    const result = await pullFromGoogleSheet(db);
    if (!result.ok) {
      res.status(500).json({ ok: false, error: result.message });
      return;
    }
    res.json(result);
  })
);

app.use('/api', (req, res) => {
  res.status(404).json({
    ok: false,
    error: `API route not found: ${req.method} ${req.originalUrl || req.url}`,
  });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const message = err instanceof Error ? err.message : String(err);
  res.status(500).json({ ok: false, error: `Server error: ${message}` });
});

export default app;

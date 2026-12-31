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

type OrderType = 'REPEAT' | 'NEW';

interface OrderItem {
  id: string;
  itemType?: OrderType;
  modelNumber: string;
  imageUrl: string;
  colour: string;
  sizeName: string;
  sizeQtys: SizeQty[];
  totalQty: number;
  category?: string;
  brand?: string;
  fabric?: string;
  modelCount?: number;
  qtyPerSize?: number;
  qtyPerModel?: number;
  note?: string;
}

interface Order {
  id: string;
  orderType?: OrderType;
  orderNumber: string;
  shopPrefix: string;
  date: string;
  orderQty: number;
  items: OrderItem[];
  receivedByAdmin: boolean;
  receivedAt: number | null;
  goodsReceived?: boolean;
  goodsReceivedAt?: number | null;
  goodsReceivedDate?: string | null;
  goodsReceivedBy?: string | null;
  createdAt: number;
  createdBy: string;
}

interface SyncSettings {
  googleScriptUrl: string;
  notifyEmail1: string;
  notifyEmail2: string;
  notifyEmail3: string;
  notifyEmail4: string;
  notifyEmail5: string;
  emailWebhookUrl: string;
  loginPhotoUrl: string;
  backgroundPhotoUrl: string;
  lastSyncAt: number | null;
  lastSyncStatus: 'idle' | 'synced' | 'error';
  lastSyncMessage: string;
}

interface MasterItem {
  id: string;
  category: string;
  model: string;
  colour: string;
  size: string;
}

interface AppDatabase {
  credentials: Credential[];
  shops: Shop[];
  sizes: SizeGroup[];
  master: MasterItem[];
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
    master: [],
    orders: [],
    settings: {
      googleScriptUrl: envUrl,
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
    fs.writeFileSync(DB_FILE, JSON.stringify(db), 'utf-8');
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
      master: Array.isArray(parsed.master) ? parsed.master : [],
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

function cleanupExpiredOrders(_db: AppDatabase): boolean {
  // Orders are now permanent once received by Admin — no 7-day auto-deletion.
  return false;
}

async function syncToGoogleSheet(
  db: AppDatabase,
  reason: string,
  action: 'syncAll' | 'syncSettings' | 'syncMaster' = 'syncAll'
): Promise<{ ok: boolean; message: string }> {
  const url = getEffectiveScriptUrl(db);
  if (!url) {
    return { ok: false, message: 'Google Script URL not configured' };
  }

  try {
    const payload =
      action === 'syncMaster'
        ? {
            action: 'syncMaster',
            reason,
            mode: 'replace',
            startIndex: 0,
            rows: (db.master || []).map((m) => [m.category, m.model, m.colour, m.size]),
          }
        : {
            action,
            reason,
            data: { ...db, master: [] },
          };

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: AbortSignal.timeout(action === 'syncMaster' ? 25000 : 12000),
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

async function syncMasterToGoogleSheet(
  db: AppDatabase,
  reason: string
): Promise<{ ok: boolean; message: string }> {
  const url = getEffectiveScriptUrl(db);
  if (!url) {
    return { ok: false, message: 'Google Script URL not configured (saved in app only).' };
  }
  const rows = (db.master || []).map((m) => [m.category, m.model, m.colour, m.size]);
  const CHUNK_SIZE = 3500;
  try {
    if (rows.length === 0) {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'syncMaster', reason, mode: 'replace', startIndex: 0, rows: [] }),
        redirect: 'follow',
        signal: AbortSignal.timeout(20000),
      });
      const text = await resp.text();
      const parsed = JSON.parse(text) as { ok?: boolean; error?: string };
      if (parsed.ok === false) throw new Error(parsed.error || 'Apps Script returned an error');
    } else {
      for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
        const chunk = rows.slice(i, i + CHUNK_SIZE);
        const mode = i === 0 ? 'replace' : 'append';
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'syncMaster', reason, mode, startIndex: i, rows: chunk }),
          redirect: 'follow',
          signal: AbortSignal.timeout(25000),
        });
        const text = await resp.text();
        let parsed: { ok?: boolean; error?: string } = {};
        try {
          parsed = JSON.parse(text);
        } catch {
          if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${text.slice(0, 120)}`);
          parsed = { ok: true };
        }
        if (parsed.ok === false) throw new Error(parsed.error || 'Apps Script returned an error');
      }
    }

    db.settings.lastSyncAt = Date.now();
    db.settings.lastSyncStatus = 'synced';
    db.settings.lastSyncMessage = `Synced Master (${rows.length} rows) at ${new Date().toLocaleTimeString()}`;
    saveDatabase(db);
    lastSheetHydrateAt = Date.now();
    return { ok: true, message: db.settings.lastSyncMessage };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    db.settings.lastSyncStatus = 'error';
    db.settings.lastSyncMessage = `Master sync warning: ${msg}`;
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

async function pullFromGoogleSheet(
  db: AppDatabase,
  options?: { skipMaster?: boolean }
): Promise<{ ok: boolean; message: string }> {
  const url = getEffectiveScriptUrl(db);
  if (!url) {
    return { ok: false, message: 'Google Script URL not configured' };
  }

  try {
    const separator = url.includes('?') ? '&' : '?';
    const skipParam = options?.skipMaster ? '&skipMaster=1' : '';
    const response = await fetch(`${url}${separator}action=getAll${skipParam}`, {
      redirect: 'follow',
      signal: AbortSignal.timeout(options?.skipMaster ? 8000 : 20000),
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
    if (Array.isArray(remote.master)) {
      db.master = remote.master
        .map((m: Partial<MasterItem>, idx: number) => ({
          id: String(m.id || `master-${Date.now()}-${idx}`),
          category: String(m.category || '').trim(),
          model: String(m.model || '').trim().toUpperCase(),
          colour: String(m.colour || '').trim().toUpperCase(),
          size: String(m.size || '').trim().toUpperCase(),
        }))
        .filter((m: MasterItem) => m.model.length > 0);
    }
    if (Array.isArray(remote.orders)) {
      db.orders = remote.orders.map((o: Order) => ({
        ...o,
        date: normalizeSheetDate(o.date),
        createdAt: normalizeTimestamp(o.createdAt),
        receivedAt: o.receivedAt ? normalizeTimestamp(o.receivedAt) : null,
        goodsReceived: Boolean(o.goodsReceived),
        goodsReceivedAt: o.goodsReceivedAt ? normalizeTimestamp(o.goodsReceivedAt) : null,
        goodsReceivedDate: o.goodsReceivedDate ? normalizeSheetDate(o.goodsReceivedDate) : null,
        goodsReceivedBy: o.goodsReceivedBy ? String(o.goodsReceivedBy) : null,
      }));
      cleanupExpiredOrders(db);
    }
    if (remote.settings) {
      db.settings.notifyEmail1 = remote.settings.notifyEmail1 ?? db.settings.notifyEmail1;
      db.settings.notifyEmail2 = remote.settings.notifyEmail2 ?? db.settings.notifyEmail2;
      db.settings.notifyEmail3 = remote.settings.notifyEmail3 ?? db.settings.notifyEmail3;
      db.settings.notifyEmail4 = remote.settings.notifyEmail4 ?? db.settings.notifyEmail4;
      db.settings.notifyEmail5 = remote.settings.notifyEmail5 ?? db.settings.notifyEmail5;
      db.settings.emailWebhookUrl =
        remote.settings.emailWebhookUrl ??
        (remote.settings as unknown as Record<string, string>).whatsappWebhookUrl ??
        db.settings.emailWebhookUrl;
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

async function ensureFreshDb(
  force = false,
  options?: { skipMaster?: boolean }
): Promise<AppDatabase> {
  const db = loadDatabase();
  const url = getEffectiveScriptUrl(db);
  if (url) {
    const age = Date.now() - lastSheetHydrateAt;
    if (force || lastSheetHydrateAt === 0 || age > 20000) {
      await pullFromGoogleSheet(db, options);
    }
  }
  return db;
}

async function persistAndSync(db: AppDatabase, reason: string) {
  saveDatabase(db);
  await syncToGoogleSheet(db, reason);
}

function formatOrderNotificationText(order: Order, shopName?: string): string {
  const isNewOrder = order.orderType === 'NEW';
  const fullShop = shopName && shopName.trim() ? shopName.trim() : order.shopPrefix;
  const shopLine =
    fullShop.toUpperCase() !== order.shopPrefix.toUpperCase()
      ? `${fullShop} (${order.shopPrefix})`
      : order.shopPrefix;
  const modelsText = order.items
    .map((item, idx) => {
      const sizeStr = item.sizeQtys
        .filter((s) => s.qty > 0)
        .map((s) => `${s.size}: ${s.qty}`)
        .join('  |  ');
      if (item.itemType === 'NEW' || isNewOrder) {
        const qtyPerModelVal =
          item.qtyPerModel !== undefined && item.qtyPerModel > 0
            ? item.qtyPerModel
            : item.qtyPerSize !== undefined && item.qtyPerSize > 0
              ? item.qtyPerSize
              : Math.round(item.totalQty / Math.max(1, item.modelCount || 1));
        const lines = [
          `${idx + 1}. NEW MODEL`,
          `Category: ${item.category || '-'}`,
          `Brand: ${item.brand || '-'}`,
          `Total No. of Model Order: ${item.modelCount || 1}`,
          `Qty Per Model: ${qtyPerModelVal}`,
        ];
        if (item.note && item.note.trim()) {
          lines.push(`Note: ${item.note.trim()}`);
        }
        lines.push(`Item Total: ${item.totalQty}`);
        return lines.join('\n');
      }
      return [
        `${idx + 1}. ${item.modelNumber || '-'}`,
        `Colour: ${item.colour || '-'}`,
        `Size Group: ${item.sizeName || '-'}`,
        '',
        `Sizes: ${sizeStr}`,
        `Item Total: ${item.totalQty}`,
      ].join('\n');
    })
    .join('\n\n------------------------\n\n');
  const title = isNewOrder ? 'Sara New Model Order' : 'Sara Repeat Model Order';
  return `${title}\nOrder Summary & Size Breakdown\n${shopLine}\n\nOrder No: ${order.orderNumber}\nShop: ${order.shopPrefix}\nDate: ${order.date}\nTotal Qty: ${order.orderQty}\n\n${modelsText}\n\nThanks,\nRegards from ${order.shopPrefix}\nPlease approve our order and dispatch it as soon as possible.`;
}

async function dispatchDirectTextNotification(
  db: AppDatabase,
  summary: string,
  order?: Order
): Promise<{ autoSentTargets: string[]; errors: string[] }> {
  const autoSentTargets: string[] = [];
  const errors: string[] = [];

  const emails = [
    db.settings.notifyEmail1?.trim(),
    db.settings.notifyEmail2?.trim(),
    db.settings.notifyEmail3?.trim(),
    db.settings.notifyEmail4?.trim(),
    db.settings.notifyEmail5?.trim(),
  ].filter((e): e is string => Boolean(e));

  const webhook = db.settings.emailWebhookUrl?.trim();
  if (webhook) {
    try {
      const resp = await fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emails,
          subject: order
            ? `${order.orderType === 'NEW' ? 'Sara New Model Order' : 'Sara Repeat Model Order'}: ${order.orderNumber} (${order.shopPrefix}) - Qty ${order.orderQty}`
            : 'Test Notification from Sara Repeat Model Requirements',
          orderNumber: order?.orderNumber || 'TEST',
          shopPrefix: order?.shopPrefix || 'TEST',
          date: order?.date || new Date().toISOString().slice(0, 10),
          orderQty: order?.orderQty || 0,
          text: summary,
          message: summary,
          order: order || null,
        }),
        signal: AbortSignal.timeout(6000),
      });
      if (resp.ok) {
        autoSentTargets.push(
          emails.length > 0 ? `Email Webhook (${emails.join(', ')})` : 'Email Webhook'
        );
      } else {
        errors.push(`Webhook HTTP ${resp.status}`);
      }
    } catch (err) {
      errors.push(`Webhook: ${err instanceof Error ? err.message : 'failed'}`);
    }
  }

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

app.use(express.json({ limit: '25mb' }));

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
    const db = await ensureFreshDb(false, { skipMaster: true });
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
    const cleanUserId = String(userId || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    const findMatch = (list: Credential[]) =>
      list.find((c) => c.userId.trim().toLowerCase() === cleanUserId && c.password === cleanPass);

    const db = loadDatabase();
    let matched = findMatch(db.credentials || []);
    if (!matched && getEffectiveScriptUrl(db)) {
      await pullFromGoogleSheet(db, { skipMaster: true });
      matched = findMatch(db.credentials || []);
    }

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
    const masterList = db.master || [];
    const masterVersion = `${masterList.length}:${masterList[0]?.id || ''}:${masterList[masterList.length - 1]?.id || ''}`;
    const clientMasterVersion = String(req.query.masterVersion || '');
    const masterUnchanged = Boolean(clientMasterVersion) && clientMasterVersion === masterVersion;
    const role = String(req.query.role || 'STORE').toUpperCase();
    if (role !== 'ADMIN') {
      res.json({
        credentials: [],
        shops: db.shops,
        sizes: db.sizes,
        ...(masterUnchanged ? { masterUnchanged: true } : { master: masterList }),
        masterVersion,
        orders: db.orders,
        settings: {
          ...db.settings,
          googleScriptUrl: getEffectiveScriptUrl(db) ? 'configured' : '',
        },
      });
      return;
    }
    res.json({
      ...db,
      ...(masterUnchanged ? { master: undefined, masterUnchanged: true } : { master: masterList }),
      masterVersion,
    });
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
  '/api/master/import',
  wrap(async (req, res) => {
    const body = (req.body || {}) as {
      items?: Array<Partial<MasterItem>>;
      rows?: Array<[string?, string?, string?, string?]>;
      mode?: 'replace' | 'append';
      sync?: boolean;
    };
    const mode = body.mode === 'append' ? 'append' : 'replace';
    const shouldSync = body.sync !== false;
    const now = Date.now();

    let cleaned: MasterItem[] = [];
    if (Array.isArray(body.rows)) {
      cleaned = body.rows
        .map((r, idx) => ({
          id: `mst-${now}-${mode === 'append' ? 'a' : 'r'}-${idx}`,
          category: String(r?.[0] || '').trim(),
          model: String(r?.[1] || '').trim().toUpperCase(),
          colour: String(r?.[2] || '').trim().toUpperCase(),
          size: String(r?.[3] || '').trim().toUpperCase(),
        }))
        .filter((item) => item.model.length > 0);
    } else if (Array.isArray(body.items)) {
      cleaned = body.items
        .map((item, idx) => ({
          id: `mst-${now}-${mode === 'append' ? 'a' : 'r'}-${idx}`,
          category: String(item.category || '').trim(),
          model: String(item.model || '').trim().toUpperCase(),
          colour: String(item.colour || '').trim().toUpperCase(),
          size: String(item.size || '').trim().toUpperCase(),
        }))
        .filter((item) => item.model.length > 0);
    }

    if (cleaned.length === 0) {
      res.status(400).json({ ok: false, error: 'No valid rows found (Model column is required).' });
      return;
    }

    const db = await ensureFreshDb(false);
    if (mode === 'append') {
      if (!Array.isArray(db.master)) db.master = [];
      db.master.push(...cleaned);
    } else {
      db.master = cleaned;
    }

    if (shouldSync) {
      saveDatabase(db);
      let syncOk = true;
      let syncMessage = 'Saved in app.';
      if (getEffectiveScriptUrl(db)) {
        const syncRes = await syncMasterToGoogleSheet(db, 'Import Master');
        syncOk = syncRes.ok;
        syncMessage = syncRes.message;
      }
      res.json({ ok: true, count: cleaned.length, total: db.master.length, syncOk, syncMessage });
    } else {
      memoryDb = db;
      res.json({ ok: true, count: cleaned.length, total: db.master.length, syncOk: true, syncMessage: 'Chunk buffered' });
    }
  })
);

app.post(
  '/api/master',
  wrap(async (req, res) => {
    const body = (req.body || {}) as Partial<MasterItem>;
    const model = String(body.model || '').trim().toUpperCase();
    if (!model) {
      res.status(400).json({ error: 'Model is required' });
      return;
    }
    const db = await ensureFreshDb(false);
    const created: MasterItem = {
      id: `mst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: String(body.category || '').trim(),
      model,
      colour: String(body.colour || '').trim().toUpperCase(),
      size: String(body.size || '').trim().toUpperCase(),
    };
    if (!Array.isArray(db.master)) db.master = [];
    db.master.unshift(created);
    saveDatabase(db);
    if (getEffectiveScriptUrl(db)) {
      await syncMasterToGoogleSheet(db, 'Add Master Item');
    }
    res.json(created);
  })
);

app.put(
  '/api/master/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const body = (req.body || {}) as Partial<MasterItem>;
    const db = await ensureFreshDb(false);
    if (!Array.isArray(db.master)) db.master = [];
    const idx = db.master.findIndex((m) => m.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Master row not found' });
      return;
    }
    const existing = db.master[idx];
    const nextModel = body.model !== undefined ? String(body.model).trim().toUpperCase() : existing.model;
    if (!nextModel) {
      res.status(400).json({ error: 'Model is required' });
      return;
    }
    db.master[idx] = {
      ...existing,
      category: body.category !== undefined ? String(body.category).trim() : existing.category,
      model: nextModel,
      colour: body.colour !== undefined ? String(body.colour).trim().toUpperCase() : existing.colour,
      size: body.size !== undefined ? String(body.size).trim().toUpperCase() : existing.size,
    };
    saveDatabase(db);
    if (getEffectiveScriptUrl(db)) {
      await syncMasterToGoogleSheet(db, 'Update Master Item');
    }
    res.json(db.master[idx]);
  })
);

app.delete(
  '/api/master/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const db = await ensureFreshDb(false);
    db.master = (db.master || []).filter((m) => m.id !== id);
    saveDatabase(db);
    if (getEffectiveScriptUrl(db)) {
      await syncMasterToGoogleSheet(db, 'Delete Master Item');
    }
    res.json({ ok: true });
  })
);

app.delete(
  '/api/master',
  wrap(async (_req, res) => {
    const db = await ensureFreshDb(false);
    db.master = [];
    saveDatabase(db);
    if (getEffectiveScriptUrl(db)) {
      await syncMasterToGoogleSheet(db, 'Clear Master');
    }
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

    const rawOrderType = String(body.orderType || '').toUpperCase();
    const detectedOrderType =
      rawOrderType === 'NEW'
        ? 'NEW'
        : items.length > 0 && items.every((i) => i.itemType === 'NEW')
          ? 'NEW'
          : 'REPEAT';

    const created: Order = {
      id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderType: detectedOrderType,
      orderNumber,
      shopPrefix,
      date: normalizeSheetDate(body.date),
      orderQty,
      items,
      receivedByAdmin: false,
      receivedAt: null,
      goodsReceived: false,
      goodsReceivedAt: null,
      goodsReceivedDate: null,
      goodsReceivedBy: null,
      createdAt: Date.now(),
      createdBy: String(body.createdBy || 'admin'),
    };

    db.orders.unshift(created);
    const matchedShop = db.shops.find(
      (s) => s.shopPrefix.trim().toUpperCase() === created.shopPrefix.trim().toUpperCase()
    );
    const [, notifyResult] = await Promise.all([
      persistAndSync(db, `Order ${created.orderNumber}`),
      dispatchDirectTextNotification(
        db,
        formatOrderNotificationText(created, matchedShop?.shopName),
        created
      ),
    ]);

    res.json({
      order: created,
      notifyEmails: [
        db.settings.notifyEmail1,
        db.settings.notifyEmail2,
        db.settings.notifyEmail3,
        db.settings.notifyEmail4,
        db.settings.notifyEmail5,
      ].filter(Boolean),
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
    const prev = db.orders[idx];
    db.orders[idx] = {
      ...prev,
      receivedByAdmin: nextReceived,
      receivedAt: nextReceived ? Date.now() : null,
      goodsReceived: nextReceived ? Boolean(prev.goodsReceived) : false,
      goodsReceivedAt: nextReceived ? (prev.goodsReceivedAt || null) : null,
      goodsReceivedDate: nextReceived ? (prev.goodsReceivedDate || null) : null,
      goodsReceivedBy: nextReceived ? (prev.goodsReceivedBy || null) : null,
    };
    await persistAndSync(db, `Mark Received ${db.orders[idx].orderNumber}`);
    res.json(db.orders[idx]);
  })
);

app.patch(
  '/api/orders/:id/goods-received',
  wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const { goodsReceived, updatedBy } = (req.body || {}) as {
      goodsReceived?: boolean;
      updatedBy?: string;
    };
    const db = await ensureFreshDb(false);
    const idx = db.orders.findIndex((o) => o.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const order = db.orders[idx];
    const nextGoodsReceived = Boolean(goodsReceived);
    if (nextGoodsReceived && !order.receivedByAdmin) {
      res.status(400).json({
        error: 'Goods Received is locked until Admin marks this order as Received.',
      });
      return;
    }
    const cleanUpdatedBy = String(updatedBy || '').trim().toLowerCase();
    const matchedUser = cleanUpdatedBy
      ? db.credentials.find(
          (c) => c.userId.trim().toLowerCase() === cleanUpdatedBy && c.status === 'ACTIVE'
        )
      : undefined;
    if (matchedUser && matchedUser.role !== 'ADMIN') {
      const userShop = (matchedUser.shop || '').trim().toUpperCase();
      if (userShop !== 'ALL' && userShop !== order.shopPrefix.trim().toUpperCase()) {
        res.status(403).json({
          error: 'This order does not belong to your shop. Only your own shop or Admin can update Goods Received.',
        });
        return;
      }
    }
    if (!nextGoodsReceived && order.goodsReceived) {
      if (matchedUser?.role !== 'ADMIN') {
        res.status(403).json({
          error: 'Once marked Received, only Admin can reset Goods Received back to Pending.',
        });
        return;
      }
    }
    const now = Date.now();
    const todayDate = new Date(now).toLocaleDateString('en-CA');
    db.orders[idx] = {
      ...order,
      goodsReceived: nextGoodsReceived,
      goodsReceivedAt: nextGoodsReceived ? now : null,
      goodsReceivedDate: nextGoodsReceived ? todayDate : null,
      goodsReceivedBy: nextGoodsReceived ? String(updatedBy || order.shopPrefix || 'store') : null,
    };
    await persistAndSync(
      db,
      `Goods Received ${nextGoodsReceived ? 'YES' : 'PENDING'} ${db.orders[idx].orderNumber}`
    );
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
    const prevUrl = db.settings.googleScriptUrl;
    if (body.googleScriptUrl !== undefined) {
      const nextUrl = String(body.googleScriptUrl).trim();
      if (nextUrl && !/^https:\/\/script\.google\.com\/.+/i.test(nextUrl)) {
        res.status(400).json({
          error: 'Invalid Web App URL. Paste the full URL starting with https://script.google.com/macros/s/.../exec',
        });
        return;
      }
      db.settings.googleScriptUrl = nextUrl;
    }

    if (db.settings.googleScriptUrl && (db.settings.googleScriptUrl !== prevUrl || lastSheetHydrateAt === 0)) {
      await pullFromGoogleSheet(db);
    }

    db.settings = {
      ...db.settings,
      googleScriptUrl: body.googleScriptUrl !== undefined ? String(body.googleScriptUrl).trim() : db.settings.googleScriptUrl,
      notifyEmail1: body.notifyEmail1 !== undefined ? String(body.notifyEmail1).trim() : db.settings.notifyEmail1,
      notifyEmail2: body.notifyEmail2 !== undefined ? String(body.notifyEmail2).trim() : db.settings.notifyEmail2,
      notifyEmail3: body.notifyEmail3 !== undefined ? String(body.notifyEmail3).trim() : db.settings.notifyEmail3,
      notifyEmail4: body.notifyEmail4 !== undefined ? String(body.notifyEmail4).trim() : db.settings.notifyEmail4,
      notifyEmail5: body.notifyEmail5 !== undefined ? String(body.notifyEmail5).trim() : db.settings.notifyEmail5,
      emailWebhookUrl: body.emailWebhookUrl !== undefined ? String(body.emailWebhookUrl).trim() : db.settings.emailWebhookUrl,
      loginPhotoUrl: body.loginPhotoUrl !== undefined ? String(body.loginPhotoUrl).trim() : db.settings.loginPhotoUrl,
      backgroundPhotoUrl: body.backgroundPhotoUrl !== undefined ? String(body.backgroundPhotoUrl).trim() : db.settings.backgroundPhotoUrl,
    };
    saveDatabase(db);
    if (getEffectiveScriptUrl(db)) {
      await syncToGoogleSheet(db, 'Settings Updated', 'syncSettings');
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
      'Test Notification from Sara Repeat Model Requirements: Auto-Email alerts are working!'
    );
    if (result.autoSentTargets.length === 0) {
      res.status(400).json({
        ok: false,
        error:
          result.errors.join('; ') ||
          'Add up to 5 Auto-Email IDs + Google Script URL (or Email Webhook URL) first.',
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
    const url = getEffectiveScriptUrl(db);
    if (url && db.orders.length === 0) {
      try {
        const sep = url.includes('?') ? '&' : '?';
        const checkResp = await fetch(`${url}${sep}action=getAll`, { redirect: 'follow', signal: AbortSignal.timeout(6000) });
        const checkParsed = JSON.parse(await checkResp.text());
        if (checkParsed?.ok && Array.isArray(checkParsed.data?.orders) && checkParsed.data.orders.length > 0) {
          res.status(400).json({
            ok: false,
            message: 'Google Sheet already has existing orders. Click "Pull from Sheet" first so your sheet data is not overwritten!',
          });
          return;
        }
      } catch {
        // continue if check fails
      }
    }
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

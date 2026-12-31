export type UserRole = 'ADMIN' | 'STORE';
export type RecordStatus = 'ACTIVE' | 'INACTIVE';

export interface Credential {
  id: string;
  shop: string;
  userId: string;
  password: string;
  role: UserRole;
  status: RecordStatus;
}

export interface Shop {
  id: string;
  shopName: string;
  shopPrefix: string;
  status: RecordStatus;
}

export interface SizeGroup {
  id: string;
  sizeName: string;
  sizes: string[];
  status: RecordStatus;
}

export interface SizeQty {
  size: string;
  qty: number;
}

export type OrderType = 'REPEAT' | 'NEW';

export interface OrderItem {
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

export interface Order {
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

export interface SyncSettings {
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

export interface MasterItem {
  id: string;
  category: string;
  model: string;
  colour: string;
  size: string;
}

export interface AppDatabase {
  credentials: Credential[];
  shops: Shop[];
  sizes: SizeGroup[];
  master: MasterItem[];
  orders: Order[];
  settings: SyncSettings;
}

export interface AuthUser {
  id: string;
  userId: string;
  shop: string;
  role: UserRole;
}

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileBarChart2,
  Lock,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AuthUser, Order, Shop } from '../types';
import { ModelImage } from './ModelImage';

interface ReportsPageProps {
  user: AuthUser;
  orders: Order[];
  shops: Shop[];
  onRefresh: () => Promise<void>;
}

function formatOrderDate(rawDate?: string | null): string {
  const s = String(rawDate || '').trim();
  if (!s) return '-';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (isoMatch) return isoMatch[1];
  const months: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  };
  const jsDateMatch = s.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+(\d{4})\b/i);
  if (jsDateMatch) {
    const mm = months[jsDateMatch[1].toLowerCase()];
    const dd = jsDateMatch[2].padStart(2, '0');
    return `${jsDateMatch[3]}-${mm}-${dd}`;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleDateString('en-CA');
  }
  return s;
}

function formatOrderTime(createdAt?: number | null): string {
  if (!createdAt || Number.isNaN(createdAt)) return '';
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
}

function getGoodsReceivedLabel(order: Order): string {
  if (!order.receivedByAdmin) return 'Locked';
  return order.goodsReceived ? 'Received' : 'Pending';
}

export function ReportsPage({ user, orders, shops, onRefresh }: ReportsPageProps) {
  const isAdmin = user.role === 'ADMIN';

  const [search, setSearch] = useState('');
  const [filterShop, setFilterShop] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'PENDING' | 'RECEIVED'>('ALL');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState('');
  const [wrongShopOrder, setWrongShopOrder] = useState<Order | null>(null);

  const userShopUpper = (user.shop || '').trim().toUpperCase();
  const canEditOrderShop = (order: Order) =>
    isAdmin || userShopUpper === 'ALL' || userShopUpper === order.shopPrefix.trim().toUpperCase();

  useEffect(() => {
    if (!wrongShopOrder) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setWrongShopOrder(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wrongShopOrder]);

  const handleManualRefresh = async () => {
    if (!isAdmin) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (filterShop !== 'ALL' && o.shopPrefix !== filterShop) return false;
      if (filterStatus === 'PENDING' && o.receivedByAdmin) return false;
      if (filterStatus === 'RECEIVED' && !o.receivedByAdmin) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matchesOrder = o.orderNumber.toLowerCase().includes(q) || o.shopPrefix.toLowerCase().includes(q);
        const matchesModel = o.items.some(
          (item) =>
            item.modelNumber.toLowerCase().includes(q) ||
            item.colour.toLowerCase().includes(q) ||
            (item.category || '').toLowerCase().includes(q) ||
            (item.brand || '').toLowerCase().includes(q) ||
            (item.fabric || '').toLowerCase().includes(q) ||
            (item.note || '').toLowerCase().includes(q)
        );
        if (!matchesOrder && !matchesModel) return false;
      }
      return true;
    });
  }, [orders, filterShop, filterStatus, search]);

  const totalUnits = useMemo(
    () => filteredOrders.reduce((sum, o) => sum + o.orderQty, 0),
    [filteredOrders]
  );

  const handleToggleReceived = async (order: Order) => {
    if (!isAdmin) return;
    setBusyId(order.id);
    try {
      await fetch(`/api/orders/${order.id}/receive`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ received: !order.receivedByAdmin }),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleChangeGoodsReceived = async (order: Order, nextGoodsReceived: boolean) => {
    if (!order.receivedByAdmin) return;
    if (!canEditOrderShop(order)) {
      setWrongShopOrder(order);
      return;
    }
    if (!nextGoodsReceived && order.goodsReceived && !isAdmin) return;
    setActionError('');
    setBusyId(order.id);
    try {
      const res = await fetch(`/api/orders/${order.id}/goods-received`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goodsReceived: nextGoodsReceived,
          updatedBy: user.userId,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (
          res.status === 403 &&
          data.error &&
          data.error.toLowerCase().includes('not belong to your shop')
        ) {
          setWrongShopOrder(order);
          return;
        }
        setActionError(data.error || 'Could not update Goods Received status.');
        return;
      }
      await onRefresh();
    } catch {
      setActionError('Network error while updating Goods Received status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOrder = async (order: Order) => {
    if (!isAdmin) return;
    setBusyId(order.id);
    try {
      await fetch(`/api/orders/${order.id}`, { method: 'DELETE' });
      if (selectedOrder?.id === order.id) setSelectedOrder(null);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const exportSingleOrderCsv = (order: Order) => {
    const rows: string[][] = [
      ['Order Number', 'Order Type', 'Shop Prefix', 'Date', 'Time', 'Model Number', 'Category', 'Brand', 'Total No. of Model Order', 'Qty Per Model', 'Note', 'Colour', 'Size Name', 'Size', 'Qty', 'Item Total', 'Order Qty', 'Admin Received', 'Goods Received', 'Goods Received Date'],
    ];
    const goodsStatus = getGoodsReceivedLabel(order);
    const goodsDate = order.goodsReceived && order.goodsReceivedDate
      ? formatOrderDate(order.goodsReceivedDate)
      : '';
    const cleanDate = formatOrderDate(order.date);
    const cleanTime = formatOrderTime(order.createdAt);
    const orderTypeLabel = order.orderType || 'REPEAT';
    for (const item of order.items) {
      const qpm = item.qtyPerModel || item.qtyPerSize || '';
      const activeSizes = (item.sizeQtys || []).filter((sq) => sq.qty > 0);
      if (activeSizes.length > 0) {
        for (const sq of activeSizes) {
          rows.push([
            order.orderNumber,
            item.itemType || orderTypeLabel,
            order.shopPrefix,
            cleanDate,
            cleanTime,
            item.modelNumber,
            item.category || '',
            item.brand || '',
            item.modelCount ? String(item.modelCount) : '',
            qpm ? String(qpm) : '',
            item.note || '',
            item.colour,
            item.sizeName,
            sq.size,
            String(sq.qty),
            String(item.totalQty),
            String(order.orderQty),
            order.receivedByAdmin ? 'YES' : 'NO',
            goodsStatus,
            goodsDate,
          ]);
        }
      } else {
        rows.push([
          order.orderNumber,
          item.itemType || orderTypeLabel,
          order.shopPrefix,
          cleanDate,
          cleanTime,
          item.modelNumber,
          item.category || '',
          item.brand || '',
          item.modelCount ? String(item.modelCount) : '',
          qpm ? String(qpm) : '',
          item.note || '',
          item.colour,
          item.sizeName,
          '',
          '',
          String(item.totalQty),
          String(order.orderQty),
          order.receivedByAdmin ? 'YES' : 'NO',
          goodsStatus,
          goodsDate,
        ]);
      }
    }
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${order.orderNumber}_report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportAllCsv = () => {
    const rows: string[][] = [
      ['Order Number', 'Order Type', 'Shop Prefix', 'Date', 'Time', 'Models', 'Order Qty', 'Admin Received', 'Goods Received', 'Goods Received Date'],
    ];
    for (const order of filteredOrders) {
      rows.push([
        order.orderNumber,
        order.orderType || 'REPEAT',
        order.shopPrefix,
        formatOrderDate(order.date),
        formatOrderTime(order.createdAt),
        order.items
          .map((i) =>
            i.itemType === 'NEW'
              ? `${i.category || i.modelNumber}(${i.brand || '-'}:${i.totalQty})`
              : `${i.modelNumber}(${i.colour}:${i.totalQty})`
          )
          .join('; '),
        String(order.orderQty),
        order.receivedByAdmin ? 'YES' : 'NO',
        getGoodsReceivedLabel(order),
        order.goodsReceived && order.goodsReceivedDate ? formatOrderDate(order.goodsReceivedDate) : '',
      ]);
    }
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sara_repeat_orders_${new Date().toLocaleDateString('en-CA')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Soft Pastel Teal-Emerald Header */}
      <div className="rounded-2xl bg-gradient-to-r from-teal-100 via-emerald-100 to-cyan-100 p-6 text-teal-900 border border-teal-200/70 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white/80 border border-teal-200/60 flex items-center justify-center">
            <FileBarChart2 className="w-6 h-6 text-teal-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-teal-900">Repeat Model Reports</h1>
            <p className="text-sm text-teal-700">
              {isAdmin
                ? 'Admin View: Orders stay permanently once received. Only Admin can reset a Received order back to Pending.'
                : 'Store View: Once marked Received, the line locks with date. Contact Admin if it needs to be reset to Pending.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="bg-white/80 border border-teal-200/70 rounded-xl px-4 py-2 text-sm font-semibold tabular-nums text-teal-900">
            Orders: {filteredOrders.length} &middot; Total Qty: {totalUnits}
          </div>
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            disabled={!isAdmin || refreshing}
            title={!isAdmin ? 'Sync Now is enabled for Admin only' : 'Sync latest orders'}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/85 hover:bg-white border border-teal-200 text-teal-900 font-bold text-xs shadow-xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Syncing...' : 'Sync Now'}</span>
          </button>
          <button
            type="button"
            onClick={exportAllCsv}
            disabled={filteredOrders.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-200 text-amber-900 font-bold text-xs shadow-xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export All CSV</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm font-semibold text-rose-800 flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError('')}
            className="p-1 rounded hover:bg-rose-100 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="rounded-2xl bg-gradient-to-br from-teal-50/50 via-white/80 to-white/80 backdrop-blur-[2px] border border-teal-200/60 p-4 shadow-xs flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-teal-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Order Number or Model Number..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-teal-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-300"
          />
        </div>

        <select
          value={filterShop}
          onChange={(e) => setFilterShop(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-teal-200 bg-white text-sm font-semibold text-teal-900 focus:outline-none focus:ring-2 focus:ring-teal-300"
        >
          <option value="ALL">All Shops</option>
          {shops.map((s) => (
            <option key={s.id} value={s.shopPrefix}>
              {s.shopPrefix} — {s.shopName}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 p-1 bg-teal-50/70 border border-teal-200/60 rounded-xl">
          {(['ALL', 'PENDING', 'RECEIVED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                filterStatus === st
                  ? 'bg-teal-100 text-teal-900 shadow-xs'
                  : 'text-teal-700 hover:bg-teal-100/50'
              }`}
            >
              {st === 'ALL' ? 'All' : st === 'PENDING' ? 'Pending' : 'Received'}
            </button>
          ))}
        </div>
      </div>

      {/* Reports Table */}
      <div className="rounded-2xl bg-white/80 backdrop-blur-[2px] border border-teal-200/60 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-teal-50/70 to-emerald-50/70 text-teal-900 text-xs font-bold uppercase tracking-wider border-b border-teal-200/60">
                <th className="py-3.5 px-4">Order Number</th>
                <th className="py-3.5 px-4">Shop Prefix</th>
                <th className="py-3.5 px-4">Date &amp; Time</th>
                <th className="py-3.5 px-4 text-right">Order Qty</th>
                <th className="py-3.5 px-4">Admin Received</th>
                <th className="py-3.5 px-4">Goods Received</th>
                <th className="py-3.5 px-4">Goods Received Date</th>
                <th className="py-3.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-teal-100/70 text-sm">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    No repeat model orders found.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => {
                  const cleanDate = formatOrderDate(order.date);
                  const cleanTime = formatOrderTime(order.createdAt);
                  const isUnlocked = order.receivedByAdmin;
                  const isGoodsReceived = isUnlocked && Boolean(order.goodsReceived);
                  const rowHighlightClass = isGoodsReceived
                    ? 'bg-emerald-50/90 hover:bg-emerald-100/80 transition-colors'
                    : isUnlocked
                      ? 'bg-rose-50/90 hover:bg-rose-100/80 transition-colors'
                      : 'hover:bg-teal-50/40 transition-colors';
                  const goodsDateDisplay =
                    isGoodsReceived && order.goodsReceivedDate
                      ? formatOrderDate(order.goodsReceivedDate)
                      : '-';
                  const goodsTimeDisplay =
                    isGoodsReceived && order.goodsReceivedAt
                      ? formatOrderTime(order.goodsReceivedAt)
                      : '';
                  return (
                    <tr key={order.id} className={rowHighlightClass}>
                      <td className="py-3.5 px-4 font-mono font-bold text-indigo-900">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{order.orderNumber}</span>
                          {order.orderType === 'NEW' && (
                            <span className="text-[10px] font-sans font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-200">
                              NEW
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-teal-700">
                        {order.shopPrefix}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums">
                        <div className="font-semibold text-slate-700">{cleanDate}</div>
                        {cleanTime && (
                          <div className="text-[11px] text-slate-500">{cleanTime}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-800 tabular-nums">
                        {order.orderQty}
                      </td>
                      <td className="py-3.5 px-4">
                        {isAdmin ? (
                          <button
                            type="button"
                            disabled={busyId === order.id}
                            onClick={() => void handleToggleReceived(order)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                              order.receivedByAdmin
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                            }`}
                          >
                            {order.receivedByAdmin ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Received</span>
                              </>
                            ) : (
                              <>
                                <Clock className="w-3.5 h-3.5" />
                                <span>Mark Received</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                              order.receivedByAdmin ? 'text-emerald-700' : 'text-amber-600'
                            }`}
                          >
                            {order.receivedByAdmin ? 'Received' : 'Pending'}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        {!isUnlocked ? (
                          <span
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-500 text-xs font-bold cursor-not-allowed"
                            title="Locked until Admin marks this order as Received"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>Locked</span>
                          </span>
                        ) : isGoodsReceived && !isAdmin ? (
                          <span
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold cursor-not-allowed"
                            title="Locked after Received — only Admin can reset back to Pending"
                          >
                            <Lock className="w-3.5 h-3.5 text-emerald-700" />
                            <span>Received</span>
                          </span>
                        ) : (
                          <select
                            disabled={busyId === order.id}
                            value={isGoodsReceived ? 'RECEIVED' : 'PENDING'}
                            onChange={(e) =>
                              void handleChangeGoodsReceived(order, e.target.value === 'RECEIVED')
                            }
                            title={
                              isGoodsReceived && isAdmin
                                ? 'Admin can switch back to Pending to unlock this row for the shop'
                                : 'Mark Received once goods arrive (locks row for shop)'
                            }
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border focus:outline-none focus:ring-2 cursor-pointer disabled:opacity-60 ${
                              isGoodsReceived
                                ? 'bg-emerald-100 text-emerald-900 border-emerald-300 focus:ring-emerald-300'
                                : 'bg-rose-100 text-rose-900 border-rose-300 focus:ring-rose-300'
                            }`}
                          >
                            <option value="PENDING">Pending</option>
                            <option value="RECEIVED">Received</option>
                          </select>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs font-bold tabular-nums">
                        {isGoodsReceived ? (
                          <div>
                            <div className="text-emerald-800">{goodsDateDisplay}</div>
                            {goodsTimeDisplay && (
                              <div className="text-[11px] font-medium text-emerald-700">
                                {goodsTimeDisplay}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold cursor-pointer"
                            title="View Order Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => exportSingleOrderCsv(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-50 text-teal-700 hover:bg-teal-100 text-xs font-bold cursor-pointer"
                            title="Export CSV"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Export</span>
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              disabled={busyId === order.id}
                              onClick={() => void handleDeleteOrder(order)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-bold cursor-pointer"
                              title="Delete Order"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* VIEW ORDER DETAILS MODAL */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-indigo-900/25 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white rounded-2xl shadow-xl border border-teal-200 overflow-hidden my-6">
            <div className="px-6 py-4 bg-gradient-to-r from-teal-100 via-emerald-100 to-indigo-100 text-teal-900 border-b border-teal-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg font-mono">{selectedOrder.orderNumber}</h3>
                <p className="text-xs text-teal-800">
                  Shop: {selectedOrder.shopPrefix} &middot; Date: {formatOrderDate(selectedOrder.date)}
                  {formatOrderTime(selectedOrder.createdAt) ? ` (${formatOrderTime(selectedOrder.createdAt)})` : ''} &middot; Total Qty: {selectedOrder.orderQty} &middot; Goods:{' '}
                  {getGoodsReceivedLabel(selectedOrder)}
                  {selectedOrder.goodsReceived && selectedOrder.goodsReceivedDate
                    ? ` (${formatOrderDate(selectedOrder.goodsReceivedDate)})`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/85 hover:bg-white border border-teal-200 text-teal-900 text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportSingleOrderCsv(selectedOrder)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-200 text-amber-900 text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="p-1.5 rounded-lg hover:bg-white/60 text-teal-900 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto bg-indigo-50/40">
              {selectedOrder.items.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="rounded-xl border border-indigo-200 bg-white overflow-hidden grid grid-cols-1 md:grid-cols-12 shadow-sm"
                >
                  <div className="md:col-span-4 bg-indigo-50/40 p-3 flex items-center justify-center border-b md:border-b-0 md:border-r border-indigo-100">
                    {item.itemType === 'NEW' ? (
                      <div className="w-full h-48 rounded-lg border border-emerald-200 bg-gradient-to-br from-emerald-50 via-teal-50 to-cyan-50 flex flex-col items-center justify-center gap-2 text-emerald-800 p-4 text-center">
                        <Sparkles className="w-10 h-10 text-emerald-600" />
                        <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-lg bg-white/90 border border-emerald-200">
                          New Model Order
                        </span>
                        {item.brand && (
                          <span className="font-mono font-bold text-base text-emerald-950">
                            {item.brand}
                          </span>
                        )}
                      </div>
                    ) : (
                      <ModelImage
                        modelNumber={item.modelNumber}
                        imageUrl={item.imageUrl}
                        className="w-full h-48 rounded-lg"
                      />
                    )}
                  </div>
                  <div className="md:col-span-8 p-4 flex flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-indigo-100">
                        <div>
                          <div className="text-xs font-bold text-indigo-700 uppercase">
                            {item.itemType === 'NEW' ? `New Model #${idx + 1}` : `Model #${idx + 1}`}
                          </div>
                          <div className="text-lg font-mono font-bold text-indigo-950">
                            {item.itemType === 'NEW' ? (item.category || item.modelNumber) : item.modelNumber}
                          </div>
                        </div>
                        {item.itemType !== 'NEW' && (
                          <div className="text-right">
                            <div className="text-xs font-semibold text-slate-500">
                              Colour: <span className="font-bold text-slate-900">{item.colour}</span>
                            </div>
                            <div className="text-xs font-semibold text-slate-500">
                              Size Group: <span className="font-bold text-indigo-900">{item.sizeName}</span>
                            </div>
                          </div>
                        )}
                      </div>

                      {item.itemType === 'NEW' ? (
                        <div className="mt-3 space-y-2.5">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-2.5">
                              <div className="text-[11px] font-bold uppercase text-teal-700">Category</div>
                              <div className="font-bold text-sm text-slate-900 mt-0.5">{item.category || '-'}</div>
                            </div>
                            <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-2.5">
                              <div className="text-[11px] font-bold uppercase text-indigo-700">Brand</div>
                              <div className="font-bold text-sm text-slate-900 mt-0.5">{item.brand || '-'}</div>
                            </div>
                            <div className="rounded-lg border border-purple-200 bg-purple-50/60 p-2.5">
                              <div className="text-[11px] font-bold uppercase text-purple-700">Total No. of Model Order</div>
                              <div className="font-mono font-bold text-base text-slate-900 mt-0.5">{item.modelCount || 1}</div>
                            </div>
                            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5">
                              <div className="text-[11px] font-bold uppercase text-emerald-700">Qty Per Model</div>
                              <div className="font-mono font-bold text-base text-slate-900 mt-0.5">
                                {item.qtyPerModel || item.qtyPerSize || Math.round(item.totalQty / Math.max(1, item.modelCount || 1))}
                              </div>
                            </div>
                          </div>
                          {item.note && (
                            <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-2.5 text-xs">
                              <span className="font-bold uppercase text-amber-800 mr-1.5">Note:</span>
                              <span className="font-medium text-slate-800">{item.note}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="mt-3 grid grid-cols-3 sm:grid-cols-6 gap-2">
                          {item.sizeQtys.map((sq) => (
                            <div
                              key={sq.size}
                              className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-2 text-center"
                            >
                              <div className="text-xs font-bold text-indigo-900">{sq.size}</div>
                              <div className="font-mono font-bold text-base text-slate-950 tabular-nums">
                                {sq.qty}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-indigo-100 flex items-center justify-between text-sm font-bold">
                      <span className="text-slate-600">Model Total Quantity</span>
                      <span className="font-mono text-lg text-teal-700 tabular-nums">
                        {item.totalQty}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* WRONG SHOP POPUP MODAL (Closes on Esc -> returns to Reports) */}
      {wrongShopOrder && (() => {
        const popup = (
          <div
            className="fixed inset-0 z-[110] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setWrongShopOrder(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-white border-2 border-rose-200 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 bg-gradient-to-r from-rose-100 via-amber-50 to-rose-50 border-b border-rose-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-rose-900">Access Restricted</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setWrongShopOrder(null)}
                  className="p-1.5 rounded-lg hover:bg-white/70 text-rose-800 cursor-pointer"
                  aria-label="Close popup"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 text-center space-y-3">
                <p className="text-lg font-extrabold text-rose-800">
                  This order does not belong to your shop!
                </p>
                <p className="text-sm font-medium text-slate-600 leading-relaxed">
                  Order{' '}
                  <strong className="font-mono text-indigo-900">
                    {wrongShopOrder.orderNumber}
                  </strong>{' '}
                  (<strong className="font-mono text-teal-700">{wrongShopOrder.shopPrefix}</strong>)
                  was not changed. You can only mark Goods Received for orders from your own shop (
                  <strong className="font-mono text-indigo-900">{userShopUpper || '-'}</strong>).
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    autoFocus
                    onClick={() => setWrongShopOrder(null)}
                    className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-rose-100 to-amber-100 hover:from-rose-200 hover:to-amber-200 border border-rose-200 text-rose-900 font-bold text-sm cursor-pointer shadow-xs"
                  >
                    <span>OK — Back to Reports (Esc)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(popup, document.body) : popup;
      })()}
    </div>
  );
}

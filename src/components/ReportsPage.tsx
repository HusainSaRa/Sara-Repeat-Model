import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileBarChart2,
  Printer,
  Search,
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

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function computeDaysLeft(order: Order): { label: string; tone: 'pending' | 'safe' | 'warn' | 'urgent' } {
  if (!order.receivedByAdmin || !order.receivedAt) {
    return { label: 'Pending Receipt', tone: 'pending' };
  }
  const remainingMs = SEVEN_DAYS_MS - (Date.now() - order.receivedAt);
  if (remainingMs <= 0) {
    return { label: 'Deleting...', tone: 'urgent' };
  }
  const days = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
  if (days <= 2) {
    return { label: `${days} day${days === 1 ? '' : 's'} left`, tone: 'urgent' };
  }
  if (days <= 4) {
    return { label: `${days} days left`, tone: 'warn' };
  }
  return { label: `${days} days left`, tone: 'safe' };
}

export function ReportsPage({ user, orders, shops, onRefresh }: ReportsPageProps) {
  const isAdmin = user.role === 'ADMIN';

  const [search, setSearch] = useState('');
  const [filterShop, setFilterShop] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'PENDING' | 'RECEIVED'>('ALL');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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
            item.colour.toLowerCase().includes(q)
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
      ['Order Number', 'Shop Prefix', 'Date', 'Model Number', 'Colour', 'Size Name', 'Size', 'Qty', 'Item Total', 'Order Qty', 'Admin Received', 'Days Left'],
    ];
    const daysInfo = computeDaysLeft(order).label;
    for (const item of order.items) {
      for (const sq of item.sizeQtys) {
        if (sq.qty > 0) {
          rows.push([
            order.orderNumber,
            order.shopPrefix,
            order.date,
            item.modelNumber,
            item.colour,
            item.sizeName,
            sq.size,
            String(sq.qty),
            String(item.totalQty),
            String(order.orderQty),
            order.receivedByAdmin ? 'YES' : 'NO',
            daysInfo,
          ]);
        }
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
      ['Order Number', 'Shop Prefix', 'Date', 'Models', 'Order Qty', 'Admin Received', 'Days Left'],
    ];
    for (const order of filteredOrders) {
      rows.push([
        order.orderNumber,
        order.shopPrefix,
        order.date,
        order.items.map((i) => `${i.modelNumber}(${i.colour}:${i.totalQty})`).join('; '),
        String(order.orderQty),
        order.receivedByAdmin ? 'YES' : 'NO',
        computeDaysLeft(order).label,
      ]);
    }
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sara_repeat_orders_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Vibrant Teal-Emerald Header */}
      <div className="rounded-2xl bg-gradient-to-r from-teal-600 via-emerald-600 to-cyan-600 p-6 text-white shadow-lg shadow-teal-500/20 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
            <FileBarChart2 className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Repeat Model Reports</h1>
            <p className="text-sm text-teal-50">
              {isAdmin
                ? 'Admin View: Inspect, Export, Mark Received (auto-deletes 7 days after received), or Delete orders.'
                : 'Store View: View and export live repeat model order reports.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="bg-white/20 rounded-xl px-4 py-2 text-sm font-semibold tabular-nums">
            Orders: {filteredOrders.length} &middot; Total Qty: {totalUnits}
          </div>
          <button
            type="button"
            onClick={exportAllCsv}
            disabled={filteredOrders.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-sm disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export All CSV</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl bg-gradient-to-br from-teal-50 via-emerald-50/60 to-white border border-teal-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-teal-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Order Number or Model Number..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-teal-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        <select
          value={filterShop}
          onChange={(e) => setFilterShop(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-teal-300 bg-white text-sm font-semibold text-teal-950 focus:outline-none focus:ring-2 focus:ring-teal-500"
        >
          <option value="ALL">All Shops</option>
          {shops.map((s) => (
            <option key={s.id} value={s.shopPrefix}>
              {s.shopPrefix} — {s.shopName}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 p-1 bg-teal-100/80 rounded-xl">
          {(['ALL', 'PENDING', 'RECEIVED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                filterStatus === st
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-teal-900 hover:bg-teal-200/70'
              }`}
            >
              {st === 'ALL' ? 'All' : st === 'PENDING' ? 'Pending' : 'Received'}
            </button>
          ))}
        </div>
      </div>

      {/* Reports Table */}
      <div className="rounded-2xl bg-white/95 border border-teal-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-teal-100 to-emerald-100 text-teal-950 text-xs font-bold uppercase tracking-wider border-b border-teal-200">
                <th className="py-3.5 px-4">Order Number</th>
                <th className="py-3.5 px-4">Shop Prefix</th>
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4 text-right">Order Qty</th>
                <th className="py-3.5 px-4">Admin Received</th>
                <th className="py-3.5 px-4">Days Left</th>
                <th className="py-3.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-teal-100 text-sm">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    No repeat model orders found.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => {
                  const days = computeDaysLeft(order);
                  return (
                    <tr key={order.id} className="hover:bg-teal-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-indigo-950">
                        {order.orderNumber}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-teal-800">
                        {order.shopPrefix}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-700 tabular-nums">
                        {order.date}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">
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
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-amber-100 text-amber-900 hover:bg-amber-200'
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
                              order.receivedByAdmin ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {order.receivedByAdmin ? 'Received' : 'Pending'}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs font-bold tabular-nums">
                        <span
                          className={
                            days.tone === 'urgent'
                              ? 'text-rose-700'
                              : days.tone === 'warn'
                              ? 'text-amber-700'
                              : days.tone === 'safe'
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                          }
                        >
                          {days.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-100 text-indigo-800 hover:bg-indigo-200 text-xs font-bold cursor-pointer"
                            title="View Order Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => exportSingleOrderCsv(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-100 text-teal-800 hover:bg-teal-200 text-xs font-bold cursor-pointer"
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
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-100 text-rose-800 hover:bg-rose-200 text-xs font-bold cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-indigo-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-teal-300 overflow-hidden my-6">
            <div className="px-6 py-4 bg-gradient-to-r from-teal-700 via-emerald-700 to-indigo-700 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg font-mono">{selectedOrder.orderNumber}</h3>
                <p className="text-xs text-teal-100">
                  Shop: {selectedOrder.shopPrefix} &middot; Date: {selectedOrder.date} &middot; Total Qty: {selectedOrder.orderQty} &middot; {computeDaysLeft(selectedOrder).label}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportSingleOrderCsv(selectedOrder)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 hover:bg-amber-300 text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="p-1.5 rounded-lg hover:bg-white/20 cursor-pointer"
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
                    <ModelImage
                      modelNumber={item.modelNumber}
                      imageUrl={item.imageUrl}
                      className="w-full h-48 rounded-lg"
                    />
                  </div>
                  <div className="md:col-span-8 p-4 flex flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-indigo-100">
                        <div>
                          <div className="text-xs font-bold text-indigo-700 uppercase">
                            Model #{idx + 1}
                          </div>
                          <div className="text-lg font-mono font-bold text-indigo-950">
                            {item.modelNumber}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-xs font-semibold text-slate-500">
                            Colour: <span className="font-bold text-slate-900">{item.colour}</span>
                          </div>
                          <div className="text-xs font-semibold text-slate-500">
                            Size Group: <span className="font-bold text-indigo-900">{item.sizeName}</span>
                          </div>
                        </div>
                      </div>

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
    </div>
  );
}

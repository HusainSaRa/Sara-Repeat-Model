import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  PackagePlus,
  Phone,
  Plus,
  Send,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type { AuthUser, Order, OrderItem, Shop, SizeGroup, SizeQty, SyncSettings } from '../types';
import { buildModelImageUrl, sortSizes } from '../utils/sizeSort';
import { ModelImage } from './ModelImage';

interface ModelOrderPageProps {
  user: AuthUser;
  shops: Shop[];
  sizes: SizeGroup[];
  orders: Order[];
  settings: SyncSettings;
  onRefresh: () => Promise<void>;
  onOpenReports: () => void;
  onOpenSyncModal: () => void;
}

export function ModelOrderPage({
  user,
  shops,
  sizes,
  orders,
  settings,
  onRefresh,
  onOpenReports,
  onOpenSyncModal,
}: ModelOrderPageProps) {
  const activeShops = useMemo(() => shops.filter((s) => s.status === 'ACTIVE'), [shops]);
  const activeSizes = useMemo(() => sizes.filter((s) => s.status === 'ACTIVE'), [sizes]);

  const isStoreAssignedShop = user.role === 'STORE' && user.shop !== 'ALL' && user.shop.trim() !== '';

  const [shopPrefix, setShopPrefix] = useState<string>(() => {
    if (isStoreAssignedShop) return user.shop.toUpperCase();
    const toShop = activeShops.find((s) => s.shopPrefix === 'TO');
    return toShop?.shopPrefix || activeShops[0]?.shopPrefix || 'TO';
  });

  useEffect(() => {
    if (isStoreAssignedShop) {
      setShopPrefix(user.shop.toUpperCase());
      return;
    }
    if (activeShops.length > 0 && !activeShops.some((s) => s.shopPrefix === shopPrefix)) {
      const toShop = activeShops.find((s) => s.shopPrefix === 'TO');
      setShopPrefix(toShop?.shopPrefix || activeShops[0].shopPrefix);
    }
  }, [activeShops, shopPrefix, isStoreAssignedShop, user.shop]);

  const [orderDate, setOrderDate] = useState<string>(() => new Date().toLocaleDateString('en-CA'));
  const [modelInput, setModelInput] = useState('');
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [pageError, setPageError] = useState('');
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    order: Order;
    phones: string[];
    autoSentTargets: string[];
    notifyErrors: string[];
  } | null>(null);

  // Popup state
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupModel, setPopupModel] = useState('');
  const [popupColour, setPopupColour] = useState('');
  const [popupSizeName, setPopupSizeName] = useState('');
  const [popupSizeQtys, setPopupSizeQtys] = useState<SizeQty[]>([]);
  const [quickFillQty, setQuickFillQty] = useState('');
  const [popupError, setPopupError] = useState('');

  const addModelInputRef = useRef<HTMLInputElement>(null);
  const colourInputRef = useRef<HTMLInputElement>(null);

  // Auto-generate shop-wise Order Number e.g. TO-001
  const nextOrderNumber = useMemo(() => {
    const prefix = shopPrefix.trim().toUpperCase();
    if (!prefix) return '';
    const matching = orders.filter((o) => o.shopPrefix.toUpperCase() === prefix);
    let maxSerial = 0;
    for (const o of matching) {
      const parts = o.orderNumber.split('-');
      const num = Number(parts[parts.length - 1]);
      if (!Number.isNaN(num) && num > maxSerial) {
        maxSerial = num;
      }
    }
    return `${prefix}-${String(maxSerial + 1).padStart(3, '0')}`;
  }, [orders, shopPrefix]);

  const popupTotal = useMemo(
    () => popupSizeQtys.reduce((sum, r) => sum + (Number(r.qty) || 0), 0),
    [popupSizeQtys]
  );

  const grandOrderQty = useMemo(
    () => orderItems.reduce((sum, item) => sum + item.totalQty, 0),
    [orderItems]
  );

  const loadSizeTemplate = useCallback(
    (selectedName: string) => {
      setPopupSizeName(selectedName);
      const found = activeSizes.find((s) => s.sizeName === selectedName);
      if (!found) {
        setPopupSizeQtys([]);
        return;
      }
      const sorted = sortSizes(found.sizes);
      setPopupSizeQtys(sorted.map((sz) => ({ size: sz, qty: 0 })));
    },
    [activeSizes]
  );

  const openModelPopup = useCallback(
    (rawModel: string) => {
      const clean = rawModel.trim().toUpperCase();
      if (!clean) {
        setPageError('Please type a Model Number first, then press Tab.');
        return;
      }
      setPageError('');
      setPopupError('');
      setPopupModel(clean);
      setPopupColour('');
      setQuickFillQty('');

      // Default to first active size set if available
      if (activeSizes.length > 0) {
        const first = activeSizes[0];
        setPopupSizeName(first.sizeName);
        setPopupSizeQtys(sortSizes(first.sizes).map((sz) => ({ size: sz, qty: 0 })));
      } else {
        setPopupSizeName('');
        setPopupSizeQtys([]);
      }

      setPopupOpen(true);
      setTimeout(() => {
        colourInputRef.current?.focus();
      }, 60);
    },
    [activeSizes]
  );

  const handleAddModelKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab' && modelInput.trim().length > 0) {
      e.preventDefault();
      openModelPopup(modelInput);
    } else if (e.key === 'Enter' && modelInput.trim().length > 0) {
      e.preventDefault();
      openModelPopup(modelInput);
    }
  };

  const buildCurrentPopupItem = (): OrderItem | null => {
    if (!popupModel) return null;
    if (!popupColour.trim()) {
      setPopupError('Please enter Colour before adding.');
      colourInputRef.current?.focus();
      return null;
    }
    if (!popupSizeName || popupSizeQtys.length === 0) {
      setPopupError('Please select a Size Name.');
      return null;
    }
    if (popupTotal <= 0) {
      setPopupError('Please enter Qty greater than 0 for at least one size.');
      return null;
    }

    return {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      modelNumber: popupModel,
      imageUrl: buildModelImageUrl(popupModel),
      colour: popupColour.trim().toUpperCase(),
      sizeName: popupSizeName,
      sizeQtys: popupSizeQtys.map((r) => ({ size: r.size, qty: Number(r.qty) || 0 })),
      totalQty: popupTotal,
    };
  };

  // ADD (F2): adds model item to order and returns focus straight back to ADD MODEL input
  const handlePopupAddF2 = useCallback(() => {
    const newItem = buildCurrentPopupItem();
    if (!newItem) return;

    setOrderItems((prev) => [...prev, newItem]);
    setPopupOpen(false);
    setModelInput('');
    setPopupError('');
    setTimeout(() => {
      addModelInputRef.current?.focus();
    }, 50);
  }, [popupModel, popupColour, popupSizeName, popupSizeQtys, popupTotal]);

  const submitFullOrder = useCallback(
    async (itemsToSubmit: OrderItem[]) => {
      if (itemsToSubmit.length === 0) {
        setPageError('Please add at least one Model item before submitting.');
        return;
      }
      setSubmittingOrder(true);
      setPageError('');
      try {
        const res = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shopPrefix,
            date: orderDate,
            items: itemsToSubmit,
            createdBy: user.userId,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setPageError(data.error || 'Failed to submit order');
          return;
        }
        setOrderItems([]);
        setPopupOpen(false);
        setModelInput('');
        setSubmittedReceipt({
          order: data.order,
          phones: data.notifyPhones || [],
          autoSentTargets: data.autoSentTargets || [],
          notifyErrors: data.notifyErrors || [],
        });
        await onRefresh();
      } catch {
        setPageError('Network error while submitting order');
      } finally {
        setSubmittingOrder(false);
      }
    },
    [shopPrefix, orderDate, user.userId, onRefresh]
  );

  // SUBMIT (F5) from inside popup
  const handlePopupSubmitF5 = useCallback(() => {
    const hasPopupContent = popupTotal > 0 || popupColour.trim().length > 0;
    let finalItems = [...orderItems];

    if (hasPopupContent) {
      const currentItem = buildCurrentPopupItem();
      if (!currentItem) return;
      finalItems = [...finalItems, currentItem];
    }

    if (finalItems.length === 0) {
      setPopupError('Please fill Colour and Size Qty before submitting.');
      return;
    }
    void submitFullOrder(finalItems);
  }, [orderItems, popupTotal, popupColour, submitFullOrder, popupModel, popupSizeName, popupSizeQtys]);

  // Global keyboard shortcuts for F2 and F5 inside popup/order screen
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'F2' && popupOpen) {
        e.preventDefault();
        handlePopupAddF2();
      } else if (e.key === 'F5') {
        e.preventDefault();
        if (popupOpen) {
          handlePopupSubmitF5();
        } else if (orderItems.length > 0 && !submittingOrder) {
          void submitFullOrder(orderItems);
        }
      } else if (e.key === 'Escape' && popupOpen) {
        setPopupOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popupOpen, handlePopupAddF2, handlePopupSubmitF5, orderItems, submittingOrder, submitFullOrder]);

  const applyQuickFill = () => {
    const val = Math.max(0, Number(quickFillQty) || 0);
    setPopupSizeQtys((prev) => prev.map((r) => ({ ...r, qty: val })));
  };

  const configuredPhones = [settings.notifyPhone1, settings.notifyPhone2].filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Soft Pastel Indigo-Violet Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-200 via-violet-200 to-purple-200 p-6 text-indigo-950 border border-indigo-300/70 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white/70 border border-indigo-300/60 flex items-center justify-center">
            <ShoppingBag className="w-6 h-6 text-indigo-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-indigo-950">Model Order Entry</h1>
            <p className="text-sm text-indigo-800">
              Select Shop Prefix, type Model Number &amp; press <kbd className="px-1.5 py-0.5 bg-white/80 border border-indigo-300 rounded text-xs font-mono text-indigo-950">Tab</kbd> to open the live preview &amp; size matrix.
            </p>
          </div>
        </div>

        {user.role === 'ADMIN' ? (
          <button
            type="button"
            onClick={onOpenSyncModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/70 hover:bg-white border border-indigo-300 text-indigo-950 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Phone className="w-3.5 h-3.5 text-indigo-700" />
            <span>
              {configuredPhones.length > 0
                ? `Notify: ${configuredPhones.join(' , ')}`
                : 'Set 2 Notification Numbers'}
            </span>
          </button>
        ) : configuredPhones.length > 0 ? (
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/70 border border-indigo-300 text-indigo-950 text-xs font-semibold">
            <Phone className="w-3.5 h-3.5 text-indigo-700" />
            <span>Notify: {configuredPhones.join(' , ')}</span>
          </div>
        ) : null}
      </div>

      {/* Post-Submit Direct Notification Confirmation Panel */}
      {submittedReceipt && (
        <div className="rounded-2xl bg-gradient-to-r from-emerald-100 via-teal-100 to-cyan-100 p-5 text-emerald-950 border border-emerald-300 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-lg text-emerald-950">
                Order {submittedReceipt.order.orderNumber} Saved &amp; Synced!
              </h3>
              <p className="text-sm text-emerald-900">
                Shop: {submittedReceipt.order.shopPrefix} &middot; Total Qty:{' '}
                <span className="font-mono font-bold">{submittedReceipt.order.orderQty}</span> &middot; Saved to Reports &amp; Google Sheet.
              </p>
              {submittedReceipt.autoSentTargets.length > 0 ? (
                <p className="mt-1 text-xs font-bold text-teal-900">
                  Direct Notification Sent Automatically to: {submittedReceipt.autoSentTargets.join(', ')}
                </p>
              ) : (
                <p className="mt-1 text-xs text-emerald-800">
                  {submittedReceipt.phones.length > 0
                    ? `Numbers saved (${submittedReceipt.phones.join(', ')}). Direct auto-WhatsApp bhejne ke liye Admin Settings me CallMeBot API Key ya Webhook set karein.`
                    : 'Direct alert ke liye Admin Settings me 2 Mobile Numbers + CallMeBot API Key set karein.'}
                </p>
              )}
              {submittedReceipt.notifyErrors.length > 0 && (
                <p className="mt-1 text-xs text-rose-700 font-semibold">
                  Alert warning: {submittedReceipt.notifyErrors.join('; ')}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenReports}
              className="px-4 py-2 rounded-xl bg-amber-200 hover:bg-amber-300 border border-amber-300 text-amber-950 font-bold text-xs cursor-pointer"
            >
              View in Reports
            </button>
            <button
              type="button"
              onClick={() => setSubmittedReceipt(null)}
              className="p-2 rounded-xl bg-white/70 hover:bg-white text-emerald-900 border border-emerald-200 cursor-pointer"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {pageError && (
        <div className="rounded-xl bg-rose-100 border border-rose-300 px-4 py-3 text-sm font-semibold text-rose-900">
          {pageError}
        </div>
      )}

      {/* Order Header Controls: Shop Prefix, Date, Auto Order Number */}
      <div className="rounded-2xl bg-gradient-to-br from-indigo-50/60 via-white/80 to-sky-50/60 backdrop-blur-[2px] border border-indigo-200/80 p-5 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-indigo-900 mb-1.5">
              Shop Prefix
            </label>
            <select
              value={shopPrefix}
              disabled={isStoreAssignedShop}
              onChange={(e) => setShopPrefix(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-indigo-200 bg-white text-sm font-bold text-indigo-950 focus:outline-none focus:ring-2 focus:ring-indigo-400 disabled:bg-indigo-50 disabled:cursor-not-allowed"
            >
              {activeShops.length === 0 ? (
                <option value={shopPrefix}>{shopPrefix}</option>
              ) : (
                activeShops.map((s) => (
                  <option key={s.id} value={s.shopPrefix}>
                    {s.shopPrefix} — {s.shopName}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-indigo-900 mb-1.5">
              Date
            </label>
            <input
              type="date"
              value={orderDate}
              onChange={(e) => setOrderDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-indigo-200 bg-white text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-indigo-900 mb-1.5">
              Order Number (Auto Shop-Wise)
            </label>
            <div className="w-full px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-100 to-violet-100 border border-indigo-200 text-indigo-950 font-mono font-bold text-base tracking-wider tabular-nums">
              {nextOrderNumber || 'SELECT SHOP'}
            </div>
          </div>
        </div>

        {/* ADD MODEL Field */}
        <div className="mt-5 pt-5 border-t border-indigo-200/70">
          <label className="block text-xs font-bold uppercase tracking-wider text-indigo-950 mb-1.5">
            Add Model (Type Model Number &amp; Press Tab)
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <PackagePlus className="w-5 h-5 text-indigo-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={addModelInputRef}
                type="text"
                value={modelInput}
                onChange={(e) => setModelInput(e.target.value.toUpperCase())}
                onKeyDown={handleAddModelKeyDown}
                placeholder="Type Model Number (e.g. HRT-115TSV) and press Tab..."
                className="w-full pl-11 pr-4 py-3 rounded-xl border-2 border-indigo-300 bg-white text-base font-mono font-bold text-indigo-950 placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-violet-400"
              />
            </div>
            <button
              type="button"
              onClick={() => openModelPopup(modelInput)}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-bold text-sm text-indigo-950 bg-gradient-to-r from-indigo-200 to-fuchsia-200 hover:from-indigo-300 hover:to-fuchsia-300 border border-indigo-300 shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Open Model Popup</span>
            </button>
          </div>
        </div>
      </div>

      {/* Current Order Cart Table */}
      <div className="rounded-2xl bg-white/80 backdrop-blur-[2px] border border-indigo-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-50/70 to-violet-50/70 border-b border-indigo-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ClipboardList className="w-5 h-5 text-indigo-700" />
            <h2 className="font-bold text-indigo-950">
              Order Items ({orderItems.length})
            </h2>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-sm font-bold text-indigo-950 tabular-nums">
              Grand Total Qty:{' '}
              <span className="font-mono text-lg text-violet-700">{grandOrderQty}</span>
            </div>
            <button
              type="button"
              disabled={orderItems.length === 0 || submittingOrder}
              onClick={() => void submitFullOrder(orderItems)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-emerald-950 bg-gradient-to-r from-emerald-200 to-teal-200 hover:from-emerald-300 hover:to-teal-300 border border-emerald-300 shadow-xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              <span>{submittingOrder ? 'Submitting...' : 'Submit Order (F5)'}</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-indigo-50/80 text-indigo-950 text-xs font-bold uppercase tracking-wider border-b border-indigo-200">
                <th className="py-3 px-4">S.No</th>
                <th className="py-3 px-4">Image</th>
                <th className="py-3 px-4">Model Number</th>
                <th className="py-3 px-4">Colour</th>
                <th className="py-3 px-4">Size Name</th>
                <th className="py-3 px-4">Size Breakdown</th>
                <th className="py-3 px-4 text-right">Qty</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-indigo-100 text-sm">
              {orderItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    No models added to this order yet. Type a Model Number above and press{' '}
                    <span className="font-mono font-bold text-indigo-700">Tab</span> to add items.
                  </td>
                </tr>
              ) : (
                orderItems.map((item, idx) => (
                  <tr key={item.id} className="hover:bg-indigo-50/60 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-700">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-4">
                      <ModelImage
                        modelNumber={item.modelNumber}
                        imageUrl={item.imageUrl}
                        compact
                        className="w-12 h-12 rounded-lg border border-indigo-200"
                      />
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-indigo-950">
                      {item.modelNumber}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{item.colour}</td>
                    <td className="py-3 px-4 text-slate-700 font-medium">{item.sizeName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-800">
                      {item.sizeQtys
                        .filter((s) => s.qty > 0)
                        .map((s) => `${s.size}:${s.qty}`)
                        .join('  |  ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-indigo-900 tabular-nums">
                      {item.totalQty}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setOrderItems((prev) => prev.filter((x) => x.id !== item.id))
                        }
                        className="p-2 rounded-lg bg-rose-100 text-rose-700 hover:bg-rose-200 cursor-pointer"
                        title="Remove Model"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODEL POPUP MODAL (Matching Attached Photo Layout) */}
      {popupOpen && (
        <div className="fixed inset-0 z-50 bg-indigo-900/35 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-indigo-300 overflow-hidden my-6">
            {/* Popup Top Bar */}
            <div className="px-5 py-3.5 bg-gradient-to-r from-indigo-200 via-violet-200 to-fuchsia-200 text-indigo-950 border-b border-indigo-300 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-mono font-bold text-lg tracking-wide bg-white/80 px-3 py-1 rounded-lg border border-indigo-200">
                  {popupModel}
                </span>
                <span className="text-xs text-indigo-900">
                  Order: <strong className="font-mono text-indigo-950">{nextOrderNumber}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPopupOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/60 text-indigo-900 cursor-pointer"
                aria-label="Close popup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {popupError && (
              <div className="mx-5 mt-4 rounded-xl bg-rose-100 border border-rose-300 px-4 py-2.5 text-xs font-bold text-rose-900">
                {popupError}
              </div>
            )}

            {/* Main Grid matching screenshot: Left IMAGE | Right Spreadsheet Table */}
            <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
              {/* Left IMAGE Panel */}
              <div className="md:col-span-5 flex flex-col rounded-xl border-2 border-indigo-200 bg-indigo-50/40 overflow-hidden">
                <div className="px-3 py-2 bg-indigo-100 border-b border-indigo-200 text-center text-xs font-bold text-rose-600 tracking-wider">
                  IMAGE — {popupModel}
                </div>
                <div className="flex-1 min-h-[280px] flex items-center justify-center p-3 bg-white">
                  <ModelImage
                    modelNumber={popupModel}
                    className="w-full h-72 rounded-lg"
                  />
                </div>
                <div className="px-3 py-2 bg-indigo-50 border-t border-indigo-200 text-[11px] font-mono text-indigo-800 truncate text-center">
                  {buildModelImageUrl(popupModel)}
                </div>
              </div>

              {/* Right Structured Entry Grid */}
              <div className="md:col-span-7 flex flex-col border-2 border-indigo-300 rounded-xl overflow-hidden bg-white">
                {/* COLOUR Row */}
                <div className="grid grid-cols-12 border-b border-indigo-200 bg-amber-50/70">
                  <div className="col-span-5 px-4 py-2.5 font-bold text-xs uppercase tracking-wider text-indigo-950 border-r border-indigo-200 flex items-center">
                    COLOUR
                  </div>
                  <div className="col-span-7 p-1.5">
                    <input
                      ref={colourInputRef}
                      type="text"
                      value={popupColour}
                      onChange={(e) => setPopupColour(e.target.value)}
                      placeholder="MANUALLY TYPE COLOUR"
                      className="w-full px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-sm font-bold uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                {/* SIZE NAME Row */}
                <div className="grid grid-cols-12 border-b border-indigo-200 bg-sky-50/70">
                  <div className="col-span-5 px-4 py-2.5 font-bold text-xs uppercase tracking-wider text-indigo-950 border-r border-indigo-200 flex items-center">
                    SIZE NAME
                  </div>
                  <div className="col-span-7 p-1.5">
                    <select
                      value={popupSizeName}
                      onChange={(e) => loadSizeTemplate(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-sky-300 bg-white text-sm font-bold text-indigo-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="">SELECT SIZE NAME</option>
                      {activeSizes.map((sz) => (
                        <option key={sz.id} value={sz.sizeName}>
                          {sz.sizeName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Quick Fill Strip */}
                <div className="px-4 py-2 bg-indigo-50 border-b border-indigo-200 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-indigo-900">Quick Fill All Sizes:</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      value={quickFillQty}
                      onChange={(e) => setQuickFillQty(e.target.value)}
                      placeholder="Qty"
                      className="w-16 px-2 py-1 rounded border border-indigo-300 bg-white text-center font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={applyQuickFill}
                      className="px-2.5 py-1 rounded bg-indigo-200 text-indigo-950 font-semibold hover:bg-indigo-300 cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                </div>

                {/* SIZE | QTY Table Header */}
                <div className="grid grid-cols-12 bg-gradient-to-r from-indigo-100 to-violet-100 text-indigo-950 border-b border-indigo-200 text-xs font-bold uppercase tracking-wider">
                  <div className="col-span-6 py-2 px-4 text-center border-r border-indigo-200">
                    SIZE
                  </div>
                  <div className="col-span-6 py-2 px-4 text-center">QTY</div>
                </div>

                {/* Sorted Size Rows */}
                <div className="divide-y divide-indigo-100 max-h-60 overflow-y-auto">
                  {popupSizeQtys.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500">
                      Select a Size Name above to populate sorted size rows.
                    </div>
                  ) : (
                    popupSizeQtys.map((row, idx) => (
                      <div
                        key={row.size}
                        className="grid grid-cols-12 items-center hover:bg-indigo-50/70"
                      >
                        <div className="col-span-6 py-2 px-4 text-center font-mono font-bold text-sm text-indigo-950 border-r border-indigo-100">
                          {row.size}
                        </div>
                        <div className="col-span-6 p-1.5 flex justify-center">
                          <input
                            type="number"
                            min={0}
                            value={row.qty === 0 ? '' : row.qty}
                            placeholder="0"
                            onChange={(e) => {
                              const nextVal = Math.max(0, Number(e.target.value) || 0);
                              setPopupSizeQtys((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, qty: nextVal } : item
                                )
                              );
                            }}
                            className="w-24 px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50/40 text-center font-mono font-bold text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* TOTAL Row */}
                <div className="grid grid-cols-12 bg-gradient-to-r from-amber-50 to-orange-50 border-t-2 border-indigo-200 font-bold text-indigo-950 mt-auto">
                  <div className="col-span-6 py-2.5 px-4 text-center border-r border-indigo-200">
                    TOTAL
                  </div>
                  <div className="col-span-6 py-2.5 px-4 text-center font-mono text-lg text-indigo-950 tabular-nums">
                    {popupTotal}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Action Bar: ADD F2 | SUBMIT F5 */}
            <div className="px-5 py-4 bg-indigo-50/70 border-t border-indigo-200 grid grid-cols-2 gap-4">
              <button
                type="button"
                onClick={handlePopupAddF2}
                className="py-3 px-6 rounded-xl font-bold text-sm text-indigo-950 bg-gradient-to-r from-indigo-200 to-blue-200 hover:from-indigo-300 hover:to-blue-300 border border-indigo-300 shadow-xs cursor-pointer flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>ADD (F2)</span>
              </button>
              <button
                type="button"
                disabled={submittingOrder}
                onClick={handlePopupSubmitF5}
                className="py-3 px-6 rounded-xl font-bold text-sm text-emerald-950 bg-gradient-to-r from-emerald-200 to-teal-200 hover:from-emerald-300 hover:to-teal-300 border border-emerald-300 shadow-xs cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>{submittingOrder ? 'SUBMITTING...' : 'SUBMIT (F5)'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

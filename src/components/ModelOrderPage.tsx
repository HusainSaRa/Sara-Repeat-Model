import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Mail,
  PackagePlus,
  Plus,
  Send,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  MasterItem,
  Order,
  OrderItem,
  Shop,
  SizeGroup,
  SizeQty,
  SyncSettings,
} from '../types';
import { buildModelImageUrl, sortSizes } from '../utils/sizeSort';
import { ModelImage } from './ModelImage';

interface ModelOrderPageProps {
  user: AuthUser;
  shops: Shop[];
  sizes: SizeGroup[];
  master: MasterItem[];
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
  master,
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
    emails: string[];
    autoSentTargets: string[];
    notifyErrors: string[];
  } | null>(null);

  // Popup state
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupModel, setPopupModel] = useState('');
  const [popupCategory, setPopupCategory] = useState('');
  const [popupColour, setPopupColour] = useState('');
  const [popupSelectedColours, setPopupSelectedColours] = useState<string[]>([]);
  const [popupMasterColours, setPopupMasterColours] = useState<string[]>([]);
  const [popupSizeName, setPopupSizeName] = useState('');
  const [popupMasterSizeLabel, setPopupMasterSizeLabel] = useState('');
  const [popupSizeQtys, setPopupSizeQtys] = useState<SizeQty[]>([]);
  const [quickFillQty, setQuickFillQty] = useState('');
  const [popupError, setPopupError] = useState('');
  const [popupSavedNotice, setPopupSavedNotice] = useState('');

  const addModelInputRef = useRef<HTMLInputElement>(null);
  const colourInputRef = useRef<HTMLInputElement>(null);
  const firstQtyInputRef = useRef<HTMLInputElement>(null);

  // O(1) index of Master rows by uppercase Model Number for instant lookup even on 90k+ Excel sheets
  const masterByModel = useMemo(() => {
    const map = new Map<string, MasterItem[]>();
    for (const row of master) {
      const key = row.model.trim().toUpperCase();
      if (!key) continue;
      let list = map.get(key);
      if (!list) {
        list = [];
        map.set(key, list);
      }
      list.push(row);
    }
    return map;
  }, [master]);

  // Extract unique sorted sizes for one or multiple selected colours of a model from Master
  const resolveMasterSizesForColours = useCallback(
    (modelCode: string, selectedColours: string[]): { sizeName: string; sizeList: string[] } | null => {
      const cleanModel = modelCode.trim().toUpperCase();
      const upperColours = new Set(
        selectedColours.map((c) => c.trim().toUpperCase()).filter(Boolean)
      );
      const modelRows = masterByModel.get(cleanModel) || [];
      const matches =
        upperColours.size > 0
          ? modelRows.filter((m) => upperColours.has(m.colour.trim().toUpperCase()))
          : modelRows;
      if (matches.length === 0) return null;

      const collected: string[] = [];
      let matchedGroupName = '';

      for (const row of matches) {
        const raw = row.size.trim();
        if (!raw) continue;
        const sizeGroupMatch = activeSizes.find(
          (sg) => sg.sizeName.trim().toUpperCase() === raw.toUpperCase()
        );
        if (sizeGroupMatch) {
          collected.push(...sizeGroupMatch.sizes);
          if (!matchedGroupName) matchedGroupName = sizeGroupMatch.sizeName;
        } else if (/[,;|/]/.test(raw)) {
          collected.push(
            ...raw
              .split(/[,;|/]+/)
              .map((s) => s.trim())
              .filter(Boolean)
          );
        } else {
          collected.push(raw);
        }
      }

      const sorted = sortSizes(collected);
      if (sorted.length === 0) return null;

      if (!matchedGroupName || upperColours.size > 1) {
        const exactGroup = activeSizes.find((sg) => {
          const gs = sortSizes(sg.sizes);
          return gs.length === sorted.length && gs.every((val, i) => val === sorted[i]);
        });
        if (exactGroup) {
          matchedGroupName = exactGroup.sizeName;
        } else {
          matchedGroupName =
            sorted.length === 1
              ? `MASTER (${sorted[0]})`
              : `MASTER (${sorted[0]} to ${sorted[sorted.length - 1]})`;
        }
      }

      return { sizeName: matchedGroupName, sizeList: sorted };
    },
    [masterByModel, activeSizes]
  );

  // Colours already added to the current order cart for the currently open popup model
  const alreadyAddedColoursForModel = useMemo(() => {
    const cleanModel = popupModel.trim().toUpperCase();
    if (!cleanModel) return new Set<string>();
    return new Set(
      orderItems
        .filter((item) => item.modelNumber.trim().toUpperCase() === cleanModel)
        .map((item) => item.colour.trim().toUpperCase())
    );
  }, [orderItems, popupModel]);

  // Live preview match badge while typing Model Number
  const typedModelMatch = useMemo(() => {
    const clean = modelInput.trim().toUpperCase();
    if (!clean) return null;
    const rows = masterByModel.get(clean) || [];
    if (rows.length === 0) return null;
    const colours = Array.from(
      new Set(rows.map((r) => r.colour.trim().toUpperCase()).filter(Boolean))
    );
    const category = rows.find((r) => r.category.trim())?.category.trim() || '';
    return { count: rows.length, colours, category };
  }, [modelInput, masterByModel]);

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

  // Effective colours that will receive the entered quantities
  const activePopupColours = useMemo(() => {
    if (popupSelectedColours.length > 0) {
      return popupSelectedColours;
    }
    return popupColour
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean);
  }, [popupSelectedColours, popupColour]);

  const popupGrandTotal = popupTotal * Math.max(1, activePopupColours.length);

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

  const applyMasterColourSelection = useCallback(
    (modelCode: string, nextColours: string[], focusQty = false) => {
      const uniqueNext = Array.from(
        new Set(nextColours.map((c) => c.trim().toUpperCase()).filter(Boolean))
      );
      setPopupSelectedColours(uniqueNext);
      setPopupColour(uniqueNext.join(', '));
      setPopupError('');
      setPopupSavedNotice('');

      if (uniqueNext.length === 0) {
        setPopupSizeName('');
        setPopupMasterSizeLabel('');
        setPopupSizeQtys([]);
        return;
      }

      const resolved = resolveMasterSizesForColours(modelCode, uniqueNext);
      if (resolved) {
        setPopupSizeName(resolved.sizeName);
        const isExistingGroup = activeSizes.some((sg) => sg.sizeName === resolved.sizeName);
        setPopupMasterSizeLabel(isExistingGroup ? '' : resolved.sizeName);
        // Preserve already typed qty values for matching sizes when toggling multiple colours
        setPopupSizeQtys((prev) => {
          const qtyMap = new Map<string, number>();
          for (const row of prev) {
            qtyMap.set(row.size, row.qty);
          }
          return resolved.sizeList.map((sz) => ({ size: sz, qty: qtyMap.get(sz) ?? 0 }));
        });
        if (focusQty && uniqueNext.length === 1) {
          setTimeout(() => {
            firstQtyInputRef.current?.focus();
          }, 40);
        }
      }
    },
    [resolveMasterSizesForColours, activeSizes]
  );

  const toggleMasterColour = useCallback(
    (col: string) => {
      const upper = col.trim().toUpperCase();
      const exists = popupSelectedColours.includes(upper);
      const next = exists
        ? popupSelectedColours.filter((c) => c !== upper)
        : [...popupSelectedColours, upper];
      applyMasterColourSelection(popupModel, next, !exists && next.length === 1);
    },
    [popupSelectedColours, popupModel, applyMasterColourSelection]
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
      setPopupSavedNotice('');
      setPopupModel(clean);
      setQuickFillQty('');
      setPopupMasterSizeLabel('');

      const masterRows = masterByModel.get(clean) || [];
      const uniqueColours = Array.from(
        new Set(masterRows.map((m) => m.colour.trim().toUpperCase()).filter(Boolean))
      );
      const foundCategory = masterRows.find((m) => m.category.trim())?.category.trim() || '';

      setPopupCategory(foundCategory);
      setPopupMasterColours(uniqueColours);

      if (masterRows.length > 0) {
        if (uniqueColours.length === 1) {
          const singleCol = uniqueColours[0];
          setPopupSelectedColours([singleCol]);
          setPopupColour(singleCol);
          const resolved = resolveMasterSizesForColours(clean, [singleCol]);
          if (resolved) {
            setPopupSizeName(resolved.sizeName);
            const isExistingGroup = activeSizes.some((sg) => sg.sizeName === resolved.sizeName);
            setPopupMasterSizeLabel(isExistingGroup ? '' : resolved.sizeName);
            setPopupSizeQtys(resolved.sizeList.map((sz) => ({ size: sz, qty: 0 })));
          } else if (activeSizes.length > 0) {
            setPopupSizeName(activeSizes[0].sizeName);
            setPopupSizeQtys(sortSizes(activeSizes[0].sizes).map((sz) => ({ size: sz, qty: 0 })));
          } else {
            setPopupSizeName('');
            setPopupSizeQtys([]);
          }
          setPopupOpen(true);
          setTimeout(() => {
            firstQtyInputRef.current?.focus();
          }, 60);
          return;
        }

        if (uniqueColours.length > 1) {
          // Show all available colours clearly; user can select 1 or multiple colours
          setPopupSelectedColours([]);
          setPopupColour('');
          setPopupSizeName('');
          setPopupSizeQtys([]);
          setPopupOpen(true);
          return;
        }

        // Master row exists without colour specified -> still auto-load sizes
        setPopupSelectedColours([]);
        setPopupColour('');
        const resolved = resolveMasterSizesForColours(clean, []);
        if (resolved) {
          setPopupSizeName(resolved.sizeName);
          const isExistingGroup = activeSizes.some((sg) => sg.sizeName === resolved.sizeName);
          setPopupMasterSizeLabel(isExistingGroup ? '' : resolved.sizeName);
          setPopupSizeQtys(resolved.sizeList.map((sz) => ({ size: sz, qty: 0 })));
        }
        setPopupOpen(true);
        setTimeout(() => {
          colourInputRef.current?.focus();
        }, 60);
        return;
      }

      // Not in Master: default manual entry flow
      setPopupSelectedColours([]);
      setPopupColour('');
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
    [activeSizes, masterByModel, resolveMasterSizesForColours]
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

  const buildCurrentPopupItems = useCallback((): OrderItem[] | null => {
    if (!popupModel) return null;
    const coloursToSave = activePopupColours;
    if (coloursToSave.length === 0) {
      setPopupError('Please select or type at least one Colour before adding.');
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

    const baseTs = Date.now();
    return coloursToSave.map((col, idx) => ({
      id: `item-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      modelNumber: popupModel,
      imageUrl: buildModelImageUrl(popupModel),
      colour: col,
      sizeName: popupSizeName,
      sizeQtys: popupSizeQtys.map((r) => ({ size: r.size, qty: Number(r.qty) || 0 })),
      totalQty: popupTotal,
    }));
  }, [popupModel, activePopupColours, popupSizeName, popupSizeQtys, popupTotal]);

  // ADD COLOUR (F1): saves selected colour(s) and keeps popup open on the SAME model for next colour
  const handlePopupAddColourF1 = useCallback(() => {
    const newItems = buildCurrentPopupItems();
    if (!newItems || newItems.length === 0) return;

    setOrderItems((prev) => [...prev, ...newItems]);
    setPopupError('');
    setQuickFillQty('');
    const savedNames = newItems.map((i) => i.colour).join(', ');
    const savedQty = newItems.reduce((sum, i) => sum + i.totalQty, 0);
    setPopupSavedNotice(`Saved ${savedNames} (${savedQty} pcs) — select or type the next colour.`);

    setPopupSelectedColours([]);
    setPopupColour('');
    if (popupMasterColours.length > 1) {
      setPopupSizeName('');
      setPopupMasterSizeLabel('');
      setPopupSizeQtys([]);
    } else {
      setPopupSizeQtys((prev) => prev.map((r) => ({ ...r, qty: 0 })));
    }

    setTimeout(() => {
      colourInputRef.current?.focus();
    }, 50);
  }, [buildCurrentPopupItems, popupMasterColours.length]);

  // ADD (F2): adds model item(s) to order and returns focus straight back to ADD MODEL input
  const handlePopupAddF2 = useCallback(() => {
    const newItems = buildCurrentPopupItems();
    if (!newItems || newItems.length === 0) return;

    setOrderItems((prev) => [...prev, ...newItems]);
    setPopupOpen(false);
    setModelInput('');
    setPopupSelectedColours([]);
    setPopupColour('');
    setPopupSavedNotice('');
    setPopupError('');
    setTimeout(() => {
      addModelInputRef.current?.focus();
    }, 50);
  }, [buildCurrentPopupItems]);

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
        setPopupSelectedColours([]);
        setPopupSavedNotice('');
        setSubmittedReceipt({
          order: data.order,
          emails: data.notifyEmails || [],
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
    const hasPopupContent = popupTotal > 0 || activePopupColours.length > 0;
    let finalItems = [...orderItems];

    if (hasPopupContent) {
      const currentItems = buildCurrentPopupItems();
      if (!currentItems) return;
      finalItems = [...finalItems, ...currentItems];
    }

    if (finalItems.length === 0) {
      setPopupError('Please fill Colour and Size Qty before submitting.');
      return;
    }
    void submitFullOrder(finalItems);
  }, [orderItems, popupTotal, activePopupColours.length, buildCurrentPopupItems, submitFullOrder]);

  // Global keyboard shortcuts for F1, F2, and F5 inside popup/order screen
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'F1' && popupOpen) {
        e.preventDefault();
        handlePopupAddColourF1();
      } else if (e.key === 'F2' && popupOpen) {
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
  }, [
    popupOpen,
    handlePopupAddColourF1,
    handlePopupAddF2,
    handlePopupSubmitF5,
    orderItems,
    submittingOrder,
    submitFullOrder,
  ]);

  const applyQuickFill = () => {
    const val = Math.max(0, Number(quickFillQty) || 0);
    setPopupSizeQtys((prev) => prev.map((r) => ({ ...r, qty: val })));
  };

  const configuredEmails = [
    settings.notifyEmail1,
    settings.notifyEmail2,
    settings.notifyEmail3,
    settings.notifyEmail4,
    settings.notifyEmail5,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Soft Pastel Indigo-Violet Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-100 via-violet-100 to-purple-100 p-6 text-indigo-900 border border-indigo-200/70 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white/80 border border-indigo-200/60 flex items-center justify-center">
            <ShoppingBag className="w-6 h-6 text-indigo-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-indigo-900">Model Order Entry</h1>
            <p className="text-sm text-indigo-700">
              Select Shop Prefix, type Model Number &amp; press <kbd className="px-1.5 py-0.5 bg-white/85 border border-indigo-200 rounded text-xs font-mono text-indigo-900">Tab</kbd> to open the live preview &amp; size matrix.
            </p>
          </div>
        </div>

        {user.role === 'ADMIN' ? (
          <button
            type="button"
            onClick={onOpenSyncModal}
            title={configuredEmails.join(', ')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/80 hover:bg-white border border-indigo-200 text-indigo-900 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5 text-indigo-600" />
            <span>
              {configuredEmails.length > 0
                ? `Auto-Email (${configuredEmails.length}/5): ${configuredEmails[0]}${configuredEmails.length > 1 ? ` +${configuredEmails.length - 1}` : ''}`
                : 'Set 5 Notification Emails'}
            </span>
          </button>
        ) : configuredEmails.length > 0 ? (
          <div
            title={configuredEmails.join(', ')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/80 border border-indigo-200 text-indigo-900 text-xs font-semibold"
          >
            <Mail className="w-3.5 h-3.5 text-indigo-600" />
            <span>
              Auto-Email ({configuredEmails.length}/5): {configuredEmails[0]}
              {configuredEmails.length > 1 ? ` +${configuredEmails.length - 1}` : ''}
            </span>
          </div>
        ) : null}
      </div>

      {/* Post-Submit Direct Email Notification Confirmation Panel */}
      {submittedReceipt && (
        <div className="rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 p-5 text-emerald-900 border border-emerald-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-lg text-emerald-900">
                Order {submittedReceipt.order.orderNumber} Saved &amp; Synced!
              </h3>
              <p className="text-sm text-emerald-800">
                Shop: {submittedReceipt.order.shopPrefix} &middot; Total Qty:{' '}
                <span className="font-mono font-bold">{submittedReceipt.order.orderQty}</span> &middot; Saved to Reports &amp; Google Sheet.
              </p>
              {submittedReceipt.autoSentTargets.length > 0 ? (
                <p className="mt-1 text-xs font-bold text-teal-800">
                  Email Notification Sent Automatically to: {submittedReceipt.autoSentTargets.join(', ')}
                </p>
              ) : (
                <p className="mt-1 text-xs text-emerald-700">
                  {submittedReceipt.emails.length > 0
                    ? `Emails saved (${submittedReceipt.emails.join(', ')}). Auto-Email bhejne ke liye Admin Settings me Google Script URL ya Email Webhook set karein.`
                    : 'Auto-Email alert ke liye Admin Settings me up to 5 Email IDs set karein.'}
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
              className="px-4 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-200 text-amber-900 font-bold text-xs cursor-pointer"
            >
              View in Reports
            </button>
            <button
              type="button"
              onClick={() => setSubmittedReceipt(null)}
              className="p-2 rounded-xl bg-white/80 hover:bg-white text-emerald-800 border border-emerald-200 cursor-pointer"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {pageError && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm font-semibold text-rose-800">
          {pageError}
        </div>
      )}

      {/* Order Header Controls: Shop Prefix, Date, Auto Order Number */}
      <div className="rounded-2xl bg-gradient-to-br from-indigo-50/50 via-white/80 to-sky-50/50 backdrop-blur-[2px] border border-indigo-200/60 p-5 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-indigo-800 mb-1.5">
              Shop Prefix
            </label>
            <select
              value={shopPrefix}
              disabled={isStoreAssignedShop}
              onChange={(e) => setShopPrefix(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-indigo-200 bg-white text-sm font-bold text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-300 disabled:bg-indigo-50 disabled:cursor-not-allowed"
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
            <label className="block text-xs font-bold uppercase tracking-wider text-indigo-800 mb-1.5">
              Date
            </label>
            <input
              type="date"
              value={orderDate}
              onChange={(e) => setOrderDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-indigo-200 bg-white text-sm font-mono font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-indigo-800 mb-1.5">
              Order Number (Auto Shop-Wise)
            </label>
            <div className="w-full px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-50 to-violet-50 border border-indigo-200 text-indigo-900 font-mono font-bold text-base tracking-wider tabular-nums">
              {nextOrderNumber || 'SELECT SHOP'}
            </div>
          </div>
        </div>

        {/* ADD MODEL Field */}
        <div className="mt-5 pt-5 border-t border-indigo-100">
          <label className="block text-xs font-bold uppercase tracking-wider text-indigo-900 mb-1.5">
            Add Model (Type Model Number &amp; Press Tab)
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <PackagePlus className="w-5 h-5 text-indigo-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={addModelInputRef}
                type="text"
                value={modelInput}
                onChange={(e) => setModelInput(e.target.value.toUpperCase())}
                onKeyDown={handleAddModelKeyDown}
                placeholder="Type Model Number (e.g. HRT-115TSV) and press Tab..."
                className="w-full pl-11 pr-4 py-3 rounded-xl border-2 border-indigo-200 bg-white text-base font-mono font-bold text-indigo-900 placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-violet-300"
              />
            </div>
            <button
              type="button"
              onClick={() => openModelPopup(modelInput)}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-bold text-sm text-indigo-900 bg-gradient-to-r from-indigo-100 to-fuchsia-100 hover:from-indigo-200 hover:to-fuchsia-200 border border-indigo-200 shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Open Model Popup</span>
            </button>
          </div>
          {typedModelMatch && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-purple-900">
              <span className="px-2.5 py-0.5 rounded-lg bg-purple-100 border border-purple-200">
                Master Match{typedModelMatch.category ? ` · ${typedModelMatch.category}` : ''}
              </span>
              {typedModelMatch.colours.length > 0 && (
                <span className="text-purple-800">
                  {typedModelMatch.colours.length} Colour{typedModelMatch.colours.length > 1 ? 's' : ''}:{' '}
                  <strong className="font-mono">{typedModelMatch.colours.join(', ')}</strong>
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Current Order Cart Table */}
      <div className="rounded-2xl bg-white/80 backdrop-blur-[2px] border border-indigo-200/60 shadow-xs overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-50/60 to-violet-50/60 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ClipboardList className="w-5 h-5 text-indigo-600" />
            <h2 className="font-bold text-indigo-900">
              Order Items ({orderItems.length})
            </h2>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-sm font-bold text-indigo-900 tabular-nums">
              Grand Total Qty:{' '}
              <span className="font-mono text-lg text-violet-600">{grandOrderQty}</span>
            </div>
            <button
              type="button"
              disabled={orderItems.length === 0 || submittingOrder}
              onClick={() => void submitFullOrder(orderItems)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-emerald-900 bg-gradient-to-r from-emerald-100 to-teal-100 hover:from-emerald-200 hover:to-teal-200 border border-emerald-200 shadow-xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              <span>{submittingOrder ? 'Submitting...' : 'Submit Order (F5)'}</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-indigo-50/60 text-indigo-900 text-xs font-bold uppercase tracking-wider border-b border-indigo-100">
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
            <tbody className="divide-y divide-indigo-100/70 text-sm">
              {orderItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    No models added to this order yet. Type a Model Number above and press{' '}
                    <span className="font-mono font-bold text-indigo-600">Tab</span> to add items.
                  </td>
                </tr>
              ) : (
                orderItems.map((item, idx) => (
                  <tr key={item.id} className="hover:bg-indigo-50/50 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-600">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-4">
                      <ModelImage
                        modelNumber={item.modelNumber}
                        imageUrl={item.imageUrl}
                        compact
                        className="w-12 h-12 rounded-lg border border-indigo-100"
                      />
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-indigo-900">
                      {item.modelNumber}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-800">{item.colour}</td>
                    <td className="py-3 px-4 text-slate-600 font-medium">{item.sizeName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">
                      {item.sizeQtys
                        .filter((s) => s.qty > 0)
                        .map((s) => `${s.size}:${s.qty}`)
                        .join('  |  ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-indigo-800 tabular-nums">
                      {item.totalQty}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setOrderItems((prev) => prev.filter((x) => x.id !== item.id))
                        }
                        className="p-2 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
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

      {/* AUTO-FIT FULL-SCREEN MODEL POPUP MODAL (zero scroll for sizes) */}
      {popupOpen && (() => {
        const sizeCount = popupSizeQtys.length;
        const sizeColsClass =
          sizeCount > 20
            ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
            : sizeCount > 12
              ? 'grid-cols-2 sm:grid-cols-3'
              : sizeCount > 6
                ? 'grid-cols-2'
                : 'grid-cols-1';
        const isMultiColSizes = sizeCount > 6;
        const isUltraCompact = sizeCount > 16;
        const hasManyColours = popupMasterColours.length > 8;
        const useWideLayout = sizeCount > 12 || hasManyColours;
        const modalWidthClass = useWideLayout
          ? 'max-w-[97vw]'
          : sizeCount > 6
            ? 'max-w-6xl'
            : 'max-w-5xl';
        const imgColSpan = useWideLayout ? 'lg:col-span-4' : 'lg:col-span-5';
        const tableColSpan = useWideLayout ? 'lg:col-span-8' : 'lg:col-span-7';

        const popupContent = (
        <div className="fixed inset-0 z-[100] bg-gradient-to-br from-indigo-50 via-violet-50 to-purple-50 flex items-center justify-center p-2 sm:p-3 overflow-hidden">
          <div className={`w-full ${modalWidthClass} max-h-[97dvh] bg-white rounded-2xl shadow-2xl border border-indigo-200 flex flex-col overflow-hidden`}>
            {/* Pinned Popup Top Bar */}
            <div className="shrink-0 px-4 sm:px-5 py-2.5 sm:py-3 bg-gradient-to-r from-indigo-100 via-violet-100 to-fuchsia-100 text-indigo-900 border-b border-indigo-200 flex items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono font-bold text-lg sm:text-xl tracking-wide bg-white/90 px-3.5 py-1 rounded-xl border border-indigo-200 shadow-xs">
                  {popupModel}
                </span>
                {popupCategory && (
                  <span className="text-xs sm:text-sm font-bold px-2.5 py-1 rounded-xl bg-purple-100 text-purple-900 border border-purple-200">
                    {popupCategory}
                  </span>
                )}
                <span className="text-xs sm:text-sm font-medium text-indigo-800">
                  Order: <strong className="font-mono text-indigo-900">{nextOrderNumber}</strong>
                </span>
                {sizeCount > 0 && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-white/80 text-indigo-800 border border-indigo-200">
                    {sizeCount} {sizeCount === 1 ? 'Size' : 'Sizes'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPopupOpen(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/85 hover:bg-white border border-indigo-200 text-indigo-900 text-xs font-bold cursor-pointer shrink-0"
                aria-label="Close popup"
              >
                <X className="w-4 h-4" />
                <span>Close (Esc)</span>
              </button>
            </div>

            {popupSavedNotice && (
              <div className="shrink-0 mx-4 mt-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-1.5 text-xs sm:text-sm font-bold text-emerald-900 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{popupSavedNotice}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPopupSavedNotice('')}
                  className="p-0.5 rounded hover:bg-emerald-100 cursor-pointer"
                  aria-label="Dismiss"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {popupError && (
              <div className="shrink-0 mx-4 mt-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-1.5 text-xs sm:text-sm font-bold text-rose-800">
                {popupError}
              </div>
            )}

            {/* Auto-Fitted Main Grid: Left IMAGE | Right Adaptive Entry Table */}
            <div className="p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch min-h-0 flex-1 overflow-y-auto">
              {/* Left IMAGE Panel */}
              <div className={`${imgColSpan} flex flex-col rounded-2xl border border-indigo-200 bg-indigo-50/30 overflow-hidden min-h-0`}>
                <div className="shrink-0 px-3 py-1.5 bg-indigo-50 border-b border-indigo-100 text-center text-xs font-bold text-rose-600 tracking-wider">
                  IMAGE — {popupModel}
                </div>
                <div className="flex-1 min-h-[160px] flex items-center justify-center p-2.5 bg-white overflow-hidden">
                  <ModelImage
                    modelNumber={popupModel}
                    className="w-full h-full max-h-[58vh] rounded-xl object-contain"
                  />
                </div>
                <div className="shrink-0 px-3 py-1.5 bg-indigo-50 border-t border-indigo-200 text-[11px] font-mono text-indigo-800 truncate text-center">
                  {buildModelImageUrl(popupModel)}
                </div>
              </div>

              {/* Right Structured Entry Grid */}
              <div className={`${tableColSpan} flex flex-col border border-indigo-200 rounded-2xl overflow-hidden bg-white min-h-0`}>
                {/* COLOUR Section (full-width compact layout so even 22+ colours leave full room for SIZE & QTY) */}
                <div className="shrink-0 border-b border-indigo-100 bg-amber-50/50 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-xs uppercase tracking-wider text-indigo-900">
                        COLOUR
                      </span>
                      {popupMasterColours.length > 0 && (
                        <span className="text-[11px] font-semibold text-purple-700">
                          {popupMasterColours.length === 1
                            ? 'Single colour auto-selected'
                            : `${popupMasterColours.length} colours — select one or multiple`}
                        </span>
                      )}
                      {activePopupColours.length > 1 && (
                        <span className="text-[11px] font-bold text-indigo-800 bg-indigo-100 border border-indigo-200 rounded-md px-2 py-0.5">
                          {activePopupColours.length} selected · same qty for all
                        </span>
                      )}
                    </div>
                    {popupMasterColours.length > 1 && (
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            applyMasterColourSelection(popupModel, popupMasterColours, false)
                          }
                          className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
                        >
                          Select All
                        </button>
                        {popupSelectedColours.length > 0 && (
                          <button
                            type="button"
                            onClick={() => applyMasterColourSelection(popupModel, [], false)}
                            className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {popupMasterColours.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-0.5">
                      {popupMasterColours.map((col) => {
                        const isSelected = popupSelectedColours.includes(col);
                        const isAlreadyAdded = alreadyAddedColoursForModel.has(col);
                        return (
                          <button
                            key={col}
                            type="button"
                            onClick={() => toggleMasterColour(col)}
                            className={`inline-flex items-center gap-1 rounded-md font-bold uppercase border transition-all cursor-pointer ${
                              hasManyColours ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs'
                            } ${
                              isSelected
                                ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                                : isAlreadyAdded
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                  : 'bg-white text-indigo-900 border-amber-300 hover:bg-amber-100'
                            }`}
                            title={
                              isAlreadyAdded
                                ? `${col} already added for ${popupModel}`
                                : `Click to toggle ${col}`
                            }
                          >
                            {isSelected && <Check className="w-3 h-3 shrink-0" />}
                            <span>{col}</span>
                            {!isSelected && isAlreadyAdded && (
                              <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <input
                    ref={colourInputRef}
                    type="text"
                    value={popupColour}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPopupColour(val);
                      setPopupSavedNotice('');
                      const parts = val
                        .split(',')
                        .map((c) => c.trim().toUpperCase())
                        .filter(Boolean);
                      const matched = parts.filter((c) => popupMasterColours.includes(c));
                      if (matched.length > 0) {
                        setPopupSelectedColours(matched);
                        const resolved = resolveMasterSizesForColours(popupModel, matched);
                        if (resolved) {
                          setPopupSizeName(resolved.sizeName);
                          const isExistingGroup = activeSizes.some(
                            (sg) => sg.sizeName === resolved.sizeName
                          );
                          setPopupMasterSizeLabel(isExistingGroup ? '' : resolved.sizeName);
                          setPopupSizeQtys((prev) => {
                            const qtyMap = new Map<string, number>();
                            for (const row of prev) qtyMap.set(row.size, row.qty);
                            return resolved.sizeList.map((sz) => ({
                              size: sz,
                              qty: qtyMap.get(sz) ?? 0,
                            }));
                          });
                        }
                      } else {
                        setPopupSelectedColours([]);
                      }
                    }}
                    placeholder={
                      popupMasterColours.length > 0
                        ? 'Click colour(s) above or type (comma for multi)'
                        : 'TYPE COLOUR (comma for multi)'
                    }
                    className="w-full px-3 py-1 rounded-lg border border-amber-200 bg-white text-xs sm:text-sm font-bold uppercase text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                  />
                </div>

                {/* SIZE NAME Row */}
                <div className="shrink-0 grid grid-cols-12 border-b border-indigo-100 bg-sky-50/50">
                  <div className="col-span-4 px-3 py-2 font-bold text-xs uppercase tracking-wider text-indigo-900 border-r border-indigo-100 flex items-center">
                    SIZE NAME
                  </div>
                  <div className="col-span-8 p-1.5">
                    <select
                      value={popupSizeName}
                      onChange={(e) => {
                        setPopupMasterSizeLabel('');
                        loadSizeTemplate(e.target.value);
                      }}
                      className="w-full px-3 py-1 rounded-lg border border-sky-200 bg-white text-sm font-bold text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                    >
                      <option value="">SELECT SIZE NAME</option>
                      {popupMasterSizeLabel && (
                        <option value={popupMasterSizeLabel}>{popupMasterSizeLabel}</option>
                      )}
                      {activeSizes.map((sz) => (
                        <option key={sz.id} value={sz.sizeName}>
                          {sz.sizeName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Quick Fill Strip */}
                <div className="shrink-0 px-3.5 py-1.5 bg-indigo-50/60 border-b border-indigo-100 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-indigo-800">Quick Fill All Sizes:</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      value={quickFillQty}
                      onChange={(e) => setQuickFillQty(e.target.value)}
                      placeholder="Qty"
                      className="w-16 px-2 py-0.5 rounded border border-indigo-200 bg-white text-center font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={applyQuickFill}
                      className="px-2.5 py-0.5 rounded bg-indigo-100 text-indigo-900 font-semibold hover:bg-indigo-200 cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                </div>

                {/* SIZE | QTY Table Header */}
                {!isMultiColSizes && (
                  <div className="shrink-0 grid grid-cols-12 bg-gradient-to-r from-indigo-50 to-violet-50 text-indigo-900 border-b border-indigo-100 text-xs font-bold uppercase tracking-wider">
                    <div className="col-span-6 py-1.5 px-4 text-center border-r border-indigo-100">
                      SIZE
                    </div>
                    <div className="col-span-6 py-1.5 px-4 text-center">QTY</div>
                  </div>
                )}

                {/* Adaptive Auto-Fit Size Rows (zero scroll — multi-column automatically when many sizes) */}
                <div className="flex-1 min-h-0 flex flex-col justify-center">
                  {popupSizeQtys.length === 0 ? (
                    <div className="py-8 text-center text-sm font-medium text-slate-500 px-6">
                      {popupMasterColours.length > 1 && !popupColour
                        ? 'Click one or more colours above to load their sizes below.'
                        : 'Select a Size Name above to populate sorted size rows.'}
                    </div>
                  ) : isMultiColSizes ? (
                    <div className={`grid ${sizeColsClass} gap-2 p-2.5`}>
                      {popupSizeQtys.map((row, idx) => (
                        <div
                          key={row.size}
                          className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/25 px-2.5 py-1.5 hover:bg-indigo-50/70"
                        >
                          <span className={`font-mono font-bold text-indigo-900 ${isUltraCompact ? 'text-xs' : 'text-sm'}`}>
                            {row.size}
                          </span>
                          <input
                            ref={idx === 0 ? firstQtyInputRef : undefined}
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
                            className={`${isUltraCompact ? 'w-14 py-0.5 text-xs' : 'w-16 py-1 text-sm'} px-1.5 rounded-lg border border-indigo-200 bg-white text-center font-mono font-bold text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-300`}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="divide-y divide-indigo-100/70">
                      {popupSizeQtys.map((row, idx) => (
                        <div
                          key={row.size}
                          className="grid grid-cols-12 items-center hover:bg-indigo-50/50"
                        >
                          <div className="col-span-6 py-2 px-4 text-center font-mono font-bold text-base text-indigo-900 border-r border-indigo-100">
                            {row.size}
                          </div>
                          <div className="col-span-6 p-1.5 flex justify-center">
                            <input
                              ref={idx === 0 ? firstQtyInputRef : undefined}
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
                              className="w-28 px-3 py-1 rounded-lg border border-indigo-200 bg-indigo-50/30 text-center font-mono font-bold text-base text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:bg-white"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* TOTAL Row */}
                <div className="shrink-0 grid grid-cols-12 bg-gradient-to-r from-amber-50/70 to-orange-50/70 border-t border-indigo-200 font-bold text-indigo-900 mt-auto">
                  <div className="col-span-6 py-2 px-4 text-center border-r border-indigo-100 text-xs sm:text-sm flex items-center justify-center">
                    {activePopupColours.length > 1
                      ? `TOTAL (${activePopupColours.length} Colours × ${popupTotal})`
                      : 'TOTAL'}
                  </div>
                  <div className="col-span-6 py-2 px-4 text-center font-mono text-lg sm:text-xl text-indigo-900 tabular-nums">
                    {popupGrandTotal}
                  </div>
                </div>
              </div>
            </div>

            {/* Pinned Bottom Action Bar: ADD COLOUR (F1) | ADD (F2) | SUBMIT (F5) */}
            <div className="shrink-0 px-4 sm:px-5 py-3 bg-indigo-50/70 border-t border-indigo-200 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={handlePopupAddColourF1}
                className="py-2.5 px-4 rounded-xl font-bold text-sm text-amber-900 bg-gradient-to-r from-amber-100 to-orange-100 hover:from-amber-200 hover:to-orange-200 border border-amber-200 shadow-xs cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>ADD COLOUR (F1)</span>
              </button>
              <button
                type="button"
                onClick={handlePopupAddF2}
                className="py-2.5 px-4 rounded-xl font-bold text-sm text-indigo-900 bg-gradient-to-r from-indigo-100 to-blue-100 hover:from-indigo-200 hover:to-blue-200 border border-indigo-200 shadow-xs cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>ADD (F2)</span>
              </button>
              <button
                type="button"
                disabled={submittingOrder}
                onClick={handlePopupSubmitF5}
                className="py-2.5 px-4 rounded-xl font-bold text-sm text-emerald-900 bg-gradient-to-r from-emerald-100 to-teal-100 hover:from-emerald-200 hover:to-teal-200 border border-emerald-200 shadow-xs cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>{submittingOrder ? 'SUBMITTING...' : 'SUBMIT (F5)'}</span>
              </button>
            </div>
          </div>
        </div>
        );
        return typeof document !== 'undefined' ? createPortal(popupContent, document.body) : popupContent;
      })()}
    </div>
  );
}

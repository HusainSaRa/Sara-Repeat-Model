import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Database,
  Download,
  Edit2,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import type { MasterItem } from '../types';
import { sortSizes } from '../utils/sizeSort';

interface MasterPageProps {
  master: MasterItem[];
  onRefresh: () => Promise<void>;
}

interface PendingImport {
  fileName: string;
  items: Omit<MasterItem, 'id'>[];
  rawRowCount: number;
  skippedRows: number;
}

const PAGE_SIZE = 100;
const UPLOAD_CHUNK_SIZE = 2500;

function normalizeHeader(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findHeaderKey(keys: string[], candidates: string[]): string | null {
  for (const key of keys) {
    const norm = normalizeHeader(key);
    if (candidates.includes(norm)) return key;
  }
  for (const key of keys) {
    const norm = normalizeHeader(key);
    if (candidates.some((c) => norm.includes(c))) return key;
  }
  return null;
}

export function MasterPage({ master, onRefresh }: MasterPageProps) {
  const [category, setCategory] = useState('');
  const [model, setModel] = useState('');
  const [colour, setColour] = useState('');
  const [size, setSize] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);

  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const row of master) {
      if (row.category.trim()) set.add(row.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [master]);

  const uniqueModelCount = useMemo(() => {
    const set = new Set<string>();
    for (const row of master) {
      if (row.model.trim()) set.add(row.model.trim().toUpperCase());
    }
    return set.size;
  }, [master]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return master.filter((row) => {
      if (categoryFilter && row.category.trim() !== categoryFilter) return false;
      if (!q) return true;
      return (
        row.category.toLowerCase().includes(q) ||
        row.model.toLowerCase().includes(q) ||
        row.colour.toLowerCase().includes(q) ||
        row.size.toLowerCase().includes(q)
      );
    });
  }, [master, search, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleRows = useMemo(
    () => filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredRows, safePage]
  );

  const resetForm = () => {
    setCategory('');
    setModel('');
    setColour('');
    setSize('');
    setEditingId(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanModel = model.trim().toUpperCase();
    if (!cleanModel) {
      setFeedback({ ok: false, text: 'Model is required.' });
      return;
    }
    setSubmitting(true);
    try {
      const endpoint = editingId ? `/api/master/${editingId}` : '/api/master';
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: category.trim(),
          model: cleanModel,
          colour: colour.trim().toUpperCase(),
          size: size.trim().toUpperCase(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data.error || 'Failed to save Master row.' });
        return;
      }
      setFeedback({
        ok: true,
        text: editingId ? `Updated ${cleanModel} in Master.` : `Added ${cleanModel} to Master.`,
      });
      resetForm();
      await onRefresh();
    } catch {
      setFeedback({ ok: false, text: 'Network error while saving Master row.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (row: MasterItem) => {
    setEditingId(row.id);
    setCategory(row.category);
    setModel(row.model);
    setColour(row.colour);
    setSize(row.size);
    setFeedback(null);
  };

  const handleDelete = async (row: MasterItem) => {
    setFeedback(null);
    try {
      const res = await fetch(`/api/master/${row.id}`, { method: 'DELETE' });
      if (!res.ok) {
        setFeedback({ ok: false, text: 'Failed to delete row.' });
        return;
      }
      if (editingId === row.id) resetForm();
      await onRefresh();
    } catch {
      setFeedback({ ok: false, text: 'Network error while deleting row.' });
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setConfirmClear(false);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setFeedback({ ok: false, text: 'Excel file has no sheets.' });
        return;
      }
      const sheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      if (rawRows.length === 0) {
        setFeedback({ ok: false, text: 'Selected Excel file is empty.' });
        return;
      }

      const sampleKeys = Object.keys(rawRows[0]);
      const catKey = findHeaderKey(sampleKeys, ['category', 'cat', 'dept', 'department', 'group']);
      const modelKey = findHeaderKey(sampleKeys, [
        'model',
        'modelno',
        'modelnumber',
        'style',
        'styleno',
        'item',
        'itemcode',
        'code',
        'sku',
      ]);
      const colourKey = findHeaderKey(sampleKeys, ['colour', 'color', 'col', 'shade']);
      const sizeKey = findHeaderKey(sampleKeys, ['size', 'sizes', 'sizegroup', 'sizename']);

      if (!modelKey) {
        setFeedback({
          ok: false,
          text: 'Could not find a MODEL column. Make sure your Excel has headers: CATEGORY, MODEL, COLOUR, SIZE.',
        });
        return;
      }

      // Group duplicate (CATEGORY, MODEL, COLOUR) rows and merge unique sorted sizes so 90k+ rows import fast without losing any data
      const grouped = new Map<
        string,
        { category: string; model: string; colour: string; sizeSet: Set<string> }
      >();
      let skippedRows = 0;

      for (let i = 0; i < rawRows.length; i += 1) {
        const row = rawRows[i];
        const mdl = String(row[modelKey] ?? '').trim().toUpperCase();
        if (!mdl) {
          skippedRows += 1;
          continue;
        }
        const cat = catKey ? String(row[catKey] ?? '').trim() : '';
        const col = colourKey ? String(row[colourKey] ?? '').trim().toUpperCase() : '';
        const rawSz = sizeKey ? String(row[sizeKey] ?? '').trim().toUpperCase() : '';

        const groupKey = `${cat.toUpperCase()}|||${mdl}|||${col}`;
        let entry = grouped.get(groupKey);
        if (!entry) {
          entry = { category: cat, model: mdl, colour: col, sizeSet: new Set<string>() };
          grouped.set(groupKey, entry);
        }
        if (rawSz) {
          if (/[,;|/]/.test(rawSz)) {
            const parts = rawSz.split(/[,;|/]+/);
            for (const p of parts) {
              const clean = p.trim();
              if (clean) entry.sizeSet.add(clean);
            }
          } else {
            entry.sizeSet.add(rawSz);
          }
        }
      }

      if (grouped.size === 0) {
        setFeedback({
          ok: false,
          text: 'Could not find valid rows. Make sure your Excel has columns: CATEGORY, MODEL, COLOUR, SIZE.',
        });
        return;
      }

      const parsedItems: Omit<MasterItem, 'id'>[] = [];
      for (const entry of grouped.values()) {
        const sortedSz = entry.sizeSet.size > 0 ? sortSizes(Array.from(entry.sizeSet)).join(', ') : '';
        parsedItems.push({
          category: entry.category,
          model: entry.model,
          colour: entry.colour,
          size: sortedSz,
        });
      }

      setPendingImport({
        fileName: file.name,
        items: parsedItems,
        rawRowCount: rawRows.length,
        skippedRows,
      });
    } catch {
      setFeedback({ ok: false, text: 'Failed to read Excel file. Please upload a valid .xlsx, .xls, or .csv file.' });
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    setImporting(true);
    setImportProgress('');
    setFeedback(null);
    try {
      const tuples = pendingImport.items.map((item) => [
        item.category,
        item.model,
        item.colour,
        item.size,
      ]);

      const totalChunks = Math.max(1, Math.ceil(tuples.length / UPLOAD_CHUNK_SIZE));
      let lastData: { ok?: boolean; total?: number; syncOk?: boolean; syncMessage?: string; error?: string } = {};

      for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx += 1) {
        const start = chunkIdx * UPLOAD_CHUNK_SIZE;
        const slice = tuples.slice(start, start + UPLOAD_CHUNK_SIZE);
        const isFirst = chunkIdx === 0;
        const isLast = chunkIdx === totalChunks - 1;

        setImportProgress(
          totalChunks > 1
            ? `Uploading ${chunkIdx + 1}/${totalChunks} (${Math.min(start + slice.length, tuples.length)} / ${tuples.length})...`
            : `Importing ${tuples.length} rows...`
        );

        const res = await fetch('/api/master/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: isFirst ? 'replace' : 'append',
            sync: isLast,
            rows: slice,
          }),
        });

        const rawText = await res.text();
        let data: typeof lastData = {};
        try {
          data = JSON.parse(rawText);
        } catch {
          throw new Error(`Server returned HTTP ${res.status}: ${rawText.slice(0, 120) || 'Empty response'}`);
        }

        if (!res.ok || !data.ok) {
          throw new Error(data.error || `Import failed (HTTP ${res.status})`);
        }
        lastData = data;
      }

      const groupedNote =
        pendingImport.rawRowCount > pendingImport.items.length
          ? ` (from ${pendingImport.rawRowCount} Excel rows, grouped by Model + Colour with all sizes preserved)`
          : '';
      const syncNote =
        lastData.syncOk === false && lastData.syncMessage
          ? ` — Note: saved in app, Google Sheet sync warning: ${lastData.syncMessage}`
          : '';

      setFeedback({
        ok: true,
        text: `Previous Master data removed and ${lastData.total ?? pendingImport.items.length} rows imported from "${pendingImport.fileName}"${groupedNote}.${syncNote}`,
      });
      setPendingImport(null);
      setPage(1);
      setCategoryFilter('');
      setSearch('');
      resetForm();
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error while importing Master Excel.';
      setFeedback({ ok: false, text: msg });
    } finally {
      setImporting(false);
      setImportProgress('');
    }
  };

  const handleExportExcel = () => {
    const exportRows = master.map((row) => ({
      CATEGORY: row.category,
      MODEL: row.model,
      COLOUR: row.colour,
      SIZE: row.size,
    }));
    const sheet = XLSX.utils.json_to_sheet(
      exportRows.length > 0
        ? exportRows
        : [{ CATEGORY: '', MODEL: '', COLOUR: '', SIZE: '' }]
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Master');
    const dateStr = new Date().toLocaleDateString('en-CA');
    XLSX.writeFile(wb, `Master_Data_${dateStr}.xlsx`);
  };

  const handleDownloadTemplate = () => {
    const sampleRows = [
      { CATEGORY: 'ABAYA', MODEL: 'SP-3742', COLOUR: 'BLACK', SIZE: '52' },
      { CATEGORY: 'ABAYA', MODEL: 'SP-3742', COLOUR: 'BLACK', SIZE: '54' },
      { CATEGORY: 'ABAYA', MODEL: 'SP-3742', COLOUR: 'BLACK', SIZE: '56' },
      { CATEGORY: 'ABAYA', MODEL: 'SP-3742', COLOUR: 'BEIGE', SIZE: '54' },
      { CATEGORY: 'ABAYA', MODEL: 'SP-3742', COLOUR: 'BEIGE', SIZE: '56' },
      { CATEGORY: 'ABAYA', MODEL: 'SP-3742', COLOUR: 'MAROON', SIZE: '52, 54, 56, 58' },
    ];
    const sheet = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Master');
    XLSX.writeFile(wb, 'Master_Template.xlsx');
  };

  const handleClearAll = async () => {
    setClearing(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/master', { method: 'DELETE' });
      if (!res.ok) {
        setFeedback({ ok: false, text: 'Failed to clear Master data.' });
        return;
      }
      setConfirmClear(false);
      setPage(1);
      resetForm();
      setFeedback({ ok: true, text: 'All Master data cleared.' });
      await onRefresh();
    } catch {
      setFeedback({ ok: false, text: 'Network error while clearing Master data.' });
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-violet-100 via-purple-100 to-fuchsia-100 p-6 text-purple-900 border border-purple-200/70 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white/80 border border-purple-200/60 flex items-center justify-center">
            <Database className="w-6 h-6 text-purple-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-purple-900">Master</h1>
            <p className="text-sm text-purple-800">
              Import Excel with Category, Model, Colour &amp; Size — Model Order auto-fetches colours &amp; sizes from here.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold tabular-nums text-purple-900">
          <div className="bg-white/80 border border-purple-200/70 rounded-xl px-3.5 py-2">
            Rows: <span className="font-mono font-bold">{master.length}</span>
          </div>
          <div className="bg-white/80 border border-purple-200/70 rounded-xl px-3.5 py-2">
            Models: <span className="font-mono font-bold">{uniqueModelCount}</span>
          </div>
          <div className="bg-white/80 border border-purple-200/70 rounded-xl px-3.5 py-2">
            Categories: <span className="font-mono font-bold">{categories.length}</span>
          </div>
        </div>
      </div>

      {/* Excel Import / Export Toolbar */}
      <div className="rounded-2xl bg-white/85 backdrop-blur-[2px] border border-purple-200/70 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-emerald-900 bg-gradient-to-r from-emerald-100 to-teal-100 hover:from-emerald-200 hover:to-teal-200 border border-emerald-200 shadow-xs cursor-pointer"
          >
            <Upload className="w-4 h-4 text-emerald-700" />
            <span>Import Excel (Replace Old)</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-sky-900 bg-gradient-to-r from-sky-100 to-blue-100 hover:from-sky-200 hover:to-blue-200 border border-sky-200 shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4 text-sky-700" />
            <span>Export Excel</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-purple-900 bg-purple-50 hover:bg-purple-100 border border-purple-200 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-purple-700" />
            <span>Sample Format</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {master.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All</span>
            </button>
          )}
          {confirmClear && (
            <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5">
              <span className="text-xs font-semibold text-rose-900">Delete all {master.length} rows?</span>
              <button
                type="button"
                disabled={clearing}
                onClick={() => void handleClearAll()}
                className="px-2.5 py-1 rounded-lg bg-rose-200 hover:bg-rose-300 text-rose-950 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {clearing ? 'Clearing...' : 'Yes, Clear'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-1 rounded-lg bg-white text-slate-700 text-xs font-semibold border border-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium border flex items-center justify-between gap-3 ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
            aria-label="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pending Excel Import Confirmation Preview */}
      {pendingImport && (
        <div className="rounded-2xl bg-amber-50/90 border border-amber-300 p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-bold text-amber-950 text-base">
                Ready to Import: {pendingImport.fileName}
              </h3>
              <p className="text-xs text-amber-900 mt-1">
                Purana Master data (<strong>{master.length}</strong> rows) remove karke{' '}
                <strong>{pendingImport.items.length}</strong> compact rows add kiye jayenge
                {pendingImport.rawRowCount > pendingImport.items.length && (
                  <>
                    {' '}
                    (<strong>{pendingImport.rawRowCount}</strong> Excel rows ko Model + Colour ke hisaab se group karke sab sizes safe rakhi gayi hain)
                  </>
                )}
                .
                {pendingImport.skippedRows > 0 && ` (${pendingImport.skippedRows} blank-model rows skipped)`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleConfirmImport()}
                className="px-4 py-2 rounded-xl text-xs font-bold text-emerald-950 bg-emerald-200 hover:bg-emerald-300 border border-emerald-300 cursor-pointer disabled:opacity-60"
              >
                {importing
                  ? importProgress || 'Importing...'
                  : `Confirm Replace & Import (${pendingImport.items.length})`}
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => setPendingImport(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-amber-200 bg-white">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-amber-100/70 text-amber-950 font-bold uppercase tracking-wider border-b border-amber-200">
                  <th className="py-2 px-3">#</th>
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3">Model</th>
                  <th className="py-2 px-3">Colour</th>
                  <th className="py-2 px-3">Size</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {pendingImport.items.slice(0, 6).map((item, idx) => (
                  <tr key={`${item.model}-${item.colour}-${item.size}-${idx}`}>
                    <td className="py-2 px-3 font-mono text-slate-500">{idx + 1}</td>
                    <td className="py-2 px-3 text-slate-700">{item.category || '-'}</td>
                    <td className="py-2 px-3 font-mono font-bold text-indigo-900">{item.model}</td>
                    <td className="py-2 px-3 font-semibold text-slate-800">{item.colour || '-'}</td>
                    <td className="py-2 px-3 font-mono text-slate-700">{item.size || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pendingImport.items.length > 6 && (
              <div className="px-3 py-1.5 text-[11px] text-amber-800 bg-amber-50/70 border-t border-amber-100">
                Showing first 6 of {pendingImport.items.length} rows.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Manual Add / Edit Row Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-gradient-to-br from-purple-50/40 via-white/85 to-white/85 backdrop-blur-[2px] border border-purple-200/60 p-5 shadow-xs"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-purple-900">
            {editingId ? 'Edit Master Row' : 'Add Single Row'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-end">
          <div>
            <label className="block text-xs font-bold text-purple-900 mb-1">Category</label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g. ABAYA"
              className="w-full px-3.5 py-2.5 rounded-xl border border-purple-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-300"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-purple-900 mb-1">Model *</label>
            <input
              type="text"
              required
              value={model}
              onChange={(e) => setModel(e.target.value.toUpperCase())}
              placeholder="e.g. SP-3742"
              className="w-full px-3.5 py-2.5 rounded-xl border border-purple-200 bg-white text-sm font-mono font-bold uppercase text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-300"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-purple-900 mb-1">Colour</label>
            <input
              type="text"
              value={colour}
              onChange={(e) => setColour(e.target.value.toUpperCase())}
              placeholder="e.g. BLACK"
              className="w-full px-3.5 py-2.5 rounded-xl border border-purple-200 bg-white text-sm font-semibold uppercase text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-300"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-purple-900 mb-1">Size</label>
            <input
              type="text"
              value={size}
              onChange={(e) => setSize(e.target.value.toUpperCase())}
              placeholder="e.g. 54 ya 52,54,56"
              className="w-full px-3.5 py-2.5 rounded-xl border border-purple-200 bg-white text-sm font-mono uppercase text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-300"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm text-purple-900 bg-gradient-to-r from-purple-100 to-fuchsia-100 hover:from-purple-200 hover:to-fuchsia-200 border border-purple-200 shadow-xs cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>{submitting ? 'Saving...' : editingId ? 'Update Row' : 'Add Row'}</span>
          </button>
        </div>
      </form>

      {/* Search + Category Filter + Table */}
      <div className="rounded-2xl bg-white/85 backdrop-blur-[2px] border border-purple-200/60 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 bg-gradient-to-r from-purple-50/70 to-fuchsia-50/50 border-b border-purple-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-purple-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search model, colour, category, size..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-purple-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-300"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs font-semibold text-purple-900 focus:outline-none focus:ring-2 focus:ring-purple-300"
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs font-semibold text-purple-800 tabular-nums">
            Showing {visibleRows.length} of {filteredRows.length} rows
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-purple-50/60 text-purple-900 text-xs font-bold uppercase tracking-wider border-b border-purple-100">
                <th className="py-3 px-4">S.No</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Model</th>
                <th className="py-3 px-4">Colour</th>
                <th className="py-3 px-4">Size</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-purple-100/70 text-sm">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    {master.length === 0
                      ? 'No Master records yet. Click "Import Excel (Replace Old)" above to upload your Category, Model, Colour & Size sheet.'
                      : 'No rows match your search filter.'}
                  </td>
                </tr>
              ) : (
                visibleRows.map((row, idx) => (
                  <tr key={row.id} className="hover:bg-purple-50/40 transition-colors">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-500">
                      {(safePage - 1) * PAGE_SIZE + idx + 1}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 font-medium">
                      {row.category || '-'}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-bold text-indigo-900">
                      {row.model}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-800">
                      {row.colour || '-'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">
                      {row.size || '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleEdit(row)}
                        className="p-1.5 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 mr-1.5 cursor-pointer"
                        title="Edit row"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(row)}
                        className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                        title="Delete row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-5 py-3 bg-purple-50/40 border-t border-purple-100 flex items-center justify-between text-xs font-semibold text-purple-900">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg bg-white border border-purple-200 hover:bg-purple-50 disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <span className="tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg bg-white border border-purple-200 hover:bg-purple-50 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

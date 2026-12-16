import { useMemo, useState, type FormEvent } from 'react';
import { Edit2, Plus, Ruler, Trash2, X } from 'lucide-react';
import type { RecordStatus, SizeGroup } from '../types';
import { sortSizes } from '../utils/sizeSort';

interface SizePageProps {
  sizes: SizeGroup[];
  onRefresh: () => Promise<void>;
}

export function SizePage({ sizes, onRefresh }: SizePageProps) {
  const [sizeName, setSizeName] = useState('');
  const [sizesInput, setSizesInput] = useState('');
  const [status, setStatus] = useState<RecordStatus>('ACTIVE');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const sortedPreview = useMemo(() => {
    const tokens = sizesInput.split(/[,\n]+/).map((s) => s.trim()).filter(Boolean);
    return sortSizes(tokens);
  }, [sizesInput]);

  const resetForm = () => {
    setSizeName('');
    setSizesInput('');
    setStatus('ACTIVE');
    setEditingId(null);
    setError('');
  };

  const applyPreset = (name: string, list: string[]) => {
    setSizeName(name);
    setSizesInput(list.join(', '));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (sortedPreview.length === 0) {
      setError('Please enter at least one size (comma-separated, e.g. S, M, L, XL, 2XL, 3XL)');
      return;
    }
    setSubmitting(true);
    try {
      const endpoint = editingId ? `/api/sizes/${editingId}` : '/api/sizes';
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sizeName,
          sizes: sortedPreview,
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save size template');
        return;
      }
      resetForm();
      await onRefresh();
    } catch {
      setError('Network error while saving size template');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (group: SizeGroup) => {
    setEditingId(group.id);
    setSizeName(group.sizeName);
    setSizesInput(group.sizes.join(', '));
    setStatus(group.status);
    setError('');
  };

  const handleDelete = async (group: SizeGroup) => {
    await fetch(`/api/sizes/${group.id}`, { method: 'DELETE' });
    if (editingId === group.id) resetForm();
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Soft Pastel Rose-Magenta Header */}
      <div className="rounded-2xl bg-gradient-to-r from-rose-100 via-pink-100 to-fuchsia-100 p-6 text-rose-900 border border-rose-200/70 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white/80 border border-rose-200/60 flex items-center justify-center">
            <Ruler className="w-6 h-6 text-rose-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-rose-900">Size Master &amp; Auto-Sort Rows</h1>
            <p className="text-sm text-rose-800">
              Save size sets (S to 3XL, 1 to 5, 54 to 60). Selecting a Size Name in Model Order loads all sizes sorted row-by-row.
            </p>
          </div>
        </div>
        <div className="bg-white/80 border border-rose-200/70 rounded-xl px-4 py-2 text-sm font-semibold tabular-nums text-rose-900">
          Size Sets: {sizes.length}
        </div>
      </div>

      {/* Add / Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-gradient-to-br from-rose-50/50 via-white/80 to-white/80 backdrop-blur-[2px] border border-rose-200/60 p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-rose-900">
            {editingId ? 'Edit Size Set' : 'Add New Size Set'}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-rose-700">Quick Presets:</span>
            <button
              type="button"
              onClick={() => applyPreset('S to 3XL', ['S', 'M', 'L', 'XL', '2XL', '3XL'])}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100 cursor-pointer"
            >
              S to 3XL
            </button>
            <button
              type="button"
              onClick={() => applyPreset('1 to 5', ['1', '2', '3', '4', '5'])}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-fuchsia-50 text-fuchsia-800 border border-fuchsia-200 hover:bg-fuchsia-100 cursor-pointer"
            >
              1 to 5
            </button>
            <button
              type="button"
              onClick={() => applyPreset('54 to 60', ['54', '56', '58', '60'])}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-pink-50 text-pink-800 border border-pink-200 hover:bg-pink-100 cursor-pointer"
            >
              54 to 60
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-rose-800 ml-2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end">
          <div className="lg:col-span-3">
            <label className="block text-xs font-bold text-rose-900 mb-1">Size Name</label>
            <input
              type="text"
              required
              value={sizeName}
              onChange={(e) => setSizeName(e.target.value)}
              placeholder="e.g. S to 3XL"
              className="w-full px-3.5 py-2.5 rounded-xl border border-rose-200 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-300"
            />
          </div>

          <div className="lg:col-span-5">
            <label className="block text-xs font-bold text-rose-900 mb-1">
              Sizes (comma separated — auto-sorted)
            </label>
            <input
              type="text"
              required
              value={sizesInput}
              onChange={(e) => setSizesInput(e.target.value)}
              placeholder="e.g. 3XL, S, M, 2XL, L, XL"
              className="w-full px-3.5 py-2.5 rounded-xl border border-rose-200 bg-white text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-300"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-bold text-rose-900 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as RecordStatus)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-rose-200 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-300"
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-rose-900 bg-gradient-to-r from-rose-100 to-fuchsia-100 hover:from-rose-200 hover:to-fuchsia-200 border border-rose-200 shadow-xs transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{editingId ? 'Update' : 'Save Size'}</span>
            </button>
          </div>
        </div>

        {sortedPreview.length > 0 && (
          <div className="pt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-rose-800">Sorted Row Order Preview:</span>
            {sortedPreview.map((sz, i) => (
              <span
                key={sz}
                className="px-2.5 py-1 rounded-md bg-white border border-rose-200 font-mono font-bold text-rose-800 tabular-nums"
              >
                {i + 1}. {sz}
              </span>
            ))}
          </div>
        )}
      </form>

      {/* Size Sets Table */}
      <div className="rounded-2xl bg-white/80 backdrop-blur-[2px] border border-rose-200/60 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-rose-50/70 to-pink-50/70 text-rose-900 text-xs font-bold uppercase tracking-wider border-b border-rose-200/60">
                <th className="py-3.5 px-4">S.No</th>
                <th className="py-3.5 px-4">Size Name</th>
                <th className="py-3.5 px-4">Sorted Sizes (Row Order)</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rose-100/70 text-sm">
              {sizes.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    No size sets saved yet.
                  </td>
                </tr>
              ) : (
                sizes.map((group, idx) => (
                  <tr key={group.id} className="hover:bg-rose-50/50 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-600">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4 font-bold text-rose-900">{group.sizeName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">
                      {group.sizes.join('  /  ')}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                          group.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {group.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleEdit(group)}
                          className="p-2 rounded-lg bg-sky-50 text-sky-600 hover:bg-sky-100 transition-colors cursor-pointer"
                          title="Edit"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(group)}
                          className="p-2 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

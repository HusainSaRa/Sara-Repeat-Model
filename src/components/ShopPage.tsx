import { useState, type FormEvent } from 'react';
import { Edit2, Plus, Store, Trash2, X } from 'lucide-react';
import type { RecordStatus, Shop } from '../types';

interface ShopPageProps {
  shops: Shop[];
  onRefresh: () => Promise<void>;
}

export function ShopPage({ shops, onRefresh }: ShopPageProps) {
  const [shopName, setShopName] = useState('');
  const [shopPrefix, setShopPrefix] = useState('');
  const [status, setStatus] = useState<RecordStatus>('ACTIVE');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const resetForm = () => {
    setShopName('');
    setShopPrefix('');
    setStatus('ACTIVE');
    setEditingId(null);
    setError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const endpoint = editingId ? `/api/shops/${editingId}` : '/api/shops';
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopName,
          shopPrefix: shopPrefix.toUpperCase(),
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save shop');
        return;
      }
      resetForm();
      await onRefresh();
    } catch {
      setError('Network error while saving shop');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (s: Shop) => {
    setEditingId(s.id);
    setShopName(s.shopName);
    setShopPrefix(s.shopPrefix);
    setStatus(s.status);
    setError('');
  };

  const handleDelete = async (s: Shop) => {
    await fetch(`/api/shops/${s.id}`, { method: 'DELETE' });
    if (editingId === s.id) resetForm();
    await onRefresh();
  };

  const toggleStatus = async (s: Shop) => {
    await fetch(`/api/shops/${s.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: s.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }),
    });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Soft Pastel Sky-Cobalt Header */}
      <div className="rounded-2xl bg-gradient-to-r from-sky-200 via-blue-200 to-indigo-200 p-6 text-sky-950 border border-sky-300/70 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white/70 border border-sky-300/60 flex items-center justify-center">
            <Store className="w-6 h-6 text-sky-800" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-sky-950">Shop Master</h1>
            <p className="text-sm text-sky-900">
              Add or remove stores and configure shop prefixes for automatic order numbering.
            </p>
          </div>
        </div>
        <div className="bg-white/70 border border-sky-300/70 rounded-xl px-4 py-2 text-sm font-semibold tabular-nums text-sky-950">
          Total Shops: {shops.length}
        </div>
      </div>

      {/* Add / Edit Shop Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-gradient-to-br from-sky-50/60 via-white/80 to-white/80 backdrop-blur-[2px] border border-sky-200/80 p-5 shadow-xs"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-sky-950">
            {editingId ? 'Edit Shop' : 'Add New Shop'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:text-rose-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-100 border border-rose-300 px-3.5 py-2.5 text-xs font-semibold text-rose-900">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
          <div>
            <label className="block text-xs font-bold text-sky-950 mb-1">Shop Name</label>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="e.g. TO Store"
              className="w-full px-3.5 py-2.5 rounded-xl border border-sky-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-sky-950 mb-1">Shop Prefix</label>
            <input
              type="text"
              required
              maxLength={8}
              value={shopPrefix}
              onChange={(e) => setShopPrefix(e.target.value.toUpperCase())}
              placeholder="e.g. TO"
              className="w-full px-3.5 py-2.5 rounded-xl border border-sky-300 bg-white text-sm font-mono uppercase font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-sky-950 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as RecordStatus)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-sky-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-sky-950 bg-gradient-to-r from-sky-200 to-blue-200 hover:from-sky-300 hover:to-blue-300 border border-sky-300 shadow-xs transition-all cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{editingId ? 'Update Shop' : 'Add Shop'}</span>
          </button>
        </div>
      </form>

      {/* Shops Table */}
      <div className="rounded-2xl bg-white/80 backdrop-blur-[2px] border border-sky-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-sky-50/80 to-blue-50/80 text-sky-950 text-xs font-bold uppercase tracking-wider border-b border-sky-200/80">
                <th className="py-3.5 px-4">S.No</th>
                <th className="py-3.5 px-4">Shop Name</th>
                <th className="py-3.5 px-4">Shop Prefix</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-100 text-sm">
              {shops.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    No shops added yet. Add your first shop above.
                  </td>
                </tr>
              ) : (
                shops.map((s, idx) => (
                  <tr key={s.id} className="hover:bg-sky-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-700">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{s.shopName}</td>
                    <td className="py-3 px-4 font-mono font-bold text-blue-700">{s.shopPrefix}</td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => toggleStatus(s)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                          s.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                        }`}
                      >
                        {s.status}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleEdit(s)}
                          className="p-2 rounded-lg bg-sky-100 text-sky-700 hover:bg-sky-200 transition-colors cursor-pointer"
                          title="Edit"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s)}
                          className="p-2 rounded-lg bg-rose-100 text-rose-700 hover:bg-rose-200 transition-colors cursor-pointer"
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

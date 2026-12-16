import { useState, type FormEvent } from 'react';
import { Edit2, Eye, EyeOff, KeyRound, Plus, Trash2, X } from 'lucide-react';
import type { Credential, RecordStatus, Shop, UserRole } from '../types';

interface CredentialsPageProps {
  credentials: Credential[];
  shops: Shop[];
  onRefresh: () => Promise<void>;
}

export function CredentialsPage({ credentials, shops, onRefresh }: CredentialsPageProps) {
  const [shop, setShop] = useState('ALL');
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('STORE');
  const [status, setStatus] = useState<RecordStatus>('ACTIVE');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const resetForm = () => {
    setShop('ALL');
    setUserId('');
    setPassword('');
    setRole('STORE');
    setStatus('ACTIVE');
    setEditingId(null);
    setError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const endpoint = editingId ? `/api/credentials/${editingId}` : '/api/credentials';
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shop, userId, password, role, status }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save credential');
        return;
      }
      resetForm();
      await onRefresh();
    } catch {
      setError('Network error while saving credential');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (cred: Credential) => {
    setEditingId(cred.id);
    setShop(cred.shop);
    setUserId(cred.userId);
    setPassword(cred.password);
    setRole(cred.role);
    setStatus(cred.status);
    setError('');
  };

  const handleDelete = async (cred: Credential) => {
    await fetch(`/api/credentials/${cred.id}`, { method: 'DELETE' });
    if (editingId === cred.id) resetForm();
    await onRefresh();
  };

  const toggleStatus = async (cred: Credential) => {
    await fetch(`/api/credentials/${cred.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: cred.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }),
    });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Soft Pastel Amber Header Card */}
      <div className="rounded-2xl bg-gradient-to-r from-amber-100 via-orange-100 to-rose-100 p-6 text-amber-900 border border-amber-200/70 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white/80 border border-amber-200/60 flex items-center justify-center">
            <KeyRound className="w-6 h-6 text-amber-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-amber-900">Credentials Management</h1>
            <p className="text-sm text-amber-800">
              Manage Store &amp; Admin login accounts, roles, and active status.
            </p>
          </div>
        </div>
        <div className="bg-white/80 border border-amber-200/70 rounded-xl px-4 py-2 text-sm font-semibold tabular-nums text-amber-900">
          Total Logins: {credentials.length}
        </div>
      </div>

      {/* Add / Edit Form Card */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-gradient-to-br from-amber-50/50 via-white/80 to-white/80 backdrop-blur-[2px] border border-amber-200/60 p-5 shadow-xs"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-amber-900">
            {editingId ? 'Edit Credential' : 'Add New Login Credential'}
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

        {error && (
          <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5 items-end">
          <div>
            <label className="block text-xs font-bold text-amber-900 mb-1">Shop</label>
            <select
              value={shop}
              onChange={(e) => setShop(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-amber-200 bg-white text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              <option value="ALL">ALL SHOPS</option>
              {shops.map((s) => (
                <option key={s.id} value={s.shopPrefix}>
                  {s.shopPrefix} - {s.shopName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-amber-900 mb-1">User ID</label>
            <input
              type="text"
              required
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              placeholder="e.g. store_to"
              className="w-full px-3 py-2.5 rounded-xl border border-amber-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-amber-900 mb-1">Password</label>
            <input
              type="text"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full px-3 py-2.5 rounded-xl border border-amber-200 bg-white text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-amber-900 mb-1">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2.5 rounded-xl border border-amber-200 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              <option value="STORE">STORE (Model Order + View Reports)</option>
              <option value="ADMIN">ADMIN (All Access)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-amber-900 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as RecordStatus)}
              className="w-full px-3 py-2.5 rounded-xl border border-amber-200 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-amber-900 bg-gradient-to-r from-amber-100 to-orange-100 hover:from-amber-200 hover:to-orange-200 border border-amber-200 shadow-xs transition-all cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{editingId ? 'Update' : 'Add Login'}</span>
          </button>
        </div>
      </form>

      {/* Credentials Table */}
      <div className="rounded-2xl bg-white/80 backdrop-blur-[2px] border border-amber-200/60 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-amber-50/70 to-orange-50/70 text-amber-900 text-xs font-bold uppercase tracking-wider border-b border-amber-200/60">
                <th className="py-3.5 px-4">S.No</th>
                <th className="py-3.5 px-4">Shop</th>
                <th className="py-3.5 px-4">User ID</th>
                <th className="py-3.5 px-4">Password</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-100/70 text-sm">
              {credentials.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No login credentials created yet.
                  </td>
                </tr>
              ) : (
                credentials.map((cred, idx) => {
                  const revealed = !!revealedIds[cred.id];
                  return (
                    <tr key={cred.id} className="hover:bg-amber-50/50 transition-colors">
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-600">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4 font-semibold text-indigo-800">{cred.shop}</td>
                      <td className="py-3 px-4 font-semibold text-slate-800">{cred.userId}</td>
                      <td className="py-3 px-4 font-mono text-slate-700">
                        <div className="inline-flex items-center gap-2">
                          <span>{revealed ? cred.password : '••••••'}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedIds((prev) => ({ ...prev, [cred.id]: !prev[cred.id] }))
                            }
                            className="text-slate-400 hover:text-amber-600 p-1 cursor-pointer"
                            title={revealed ? 'Hide password' : 'Show password'}
                          >
                            {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold">
                        <span
                          className={
                            cred.role === 'ADMIN' ? 'text-violet-600' : 'text-teal-600'
                          }
                        >
                          {cred.role}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => toggleStatus(cred)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                            cred.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                              : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                          }`}
                        >
                          {cred.status}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEdit(cred)}
                            className="p-2 rounded-lg bg-sky-50 text-sky-600 hover:bg-sky-100 transition-colors cursor-pointer"
                            title="Edit"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(cred)}
                            className="p-2 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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
    </div>
  );
}

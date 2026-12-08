'use client';

import { useEffect, useState, useCallback, FormEvent } from 'react';
import { UserPlus, Shield, CarFront, Star } from 'lucide-react';
import { toast } from 'sonner';

interface StaffMember {
  id: string;
  name: string | null;
  email: string;
  phone: string | null;
  role: string;
  createdAt: string;
  verifiedPaymentsCount: number;
  verifiedPaymentsAmount: number;
  verifiedBookingsCount: number;
}

interface DriverItem {
  id: string;
  name: string;
  phone: string;
  status: string;
  rating: number;
  initialExperience: number;
  activeCar: string | null;
}

function formatRupiah(val: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

export function OwnerStaffTab() {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [drivers, setDrivers] = useState<DriverItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/owner/staff');
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal memuat data staff');
      }
      setStaff(json.data.staff);
      setDrivers(json.data.drivers);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat staff');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  const handleCreateAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/owner/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, phone: phone || undefined }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal menambah admin');
      }
      toast.success(`Admin ${json.data.email} berhasil dibuat`);
      setName('');
      setEmail('');
      setPassword('');
      setPhone('');
      setShowCreateForm(false);
      fetchStaff();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menambah admin');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRole = async (member: StaffMember) => {
    if (member.role === 'OWNER') return;
    const nextRole = member.role === 'ADMIN' ? 'USER' : 'ADMIN';
    try {
      const res = await fetch(`/api/owner/staff/${member.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal mengubah role');
      }
      toast.success(`Role ${member.email} diubah menjadi ${nextRole}`);
      fetchStaff();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengubah role');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">Pengawasan Admin & Driver</h2>
          <p className="text-xs text-zinc-500">
            Pantau kinerja verifikasi admin, kelola akses akun admin, dan status driver.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors"
        >
          <UserPlus className="w-3.5 h-3.5" />
          {showCreateForm ? 'Tutup Form' : 'Tambah Admin'}
        </button>
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleCreateAdmin}
          className="rounded-2xl bg-white border border-zinc-200 p-5 grid grid-cols-1 md:grid-cols-2 gap-4 shadow-sm"
        >
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">Nama Lengkap</label>
            <input
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Admin Operasional"
              className="w-full h-9 px-3 rounded-lg border border-zinc-200 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">Email</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin2@rentalmobil.com"
              className="w-full h-9 px-3 rounded-lg border border-zinc-200 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">Password (min 8 karakter)</label>
            <input
              required
              minLength={8}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              className="w-full h-9 px-3 rounded-lg border border-zinc-200 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">No. HP (Opsional)</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0812..."
              className="w-full h-9 px-3 rounded-lg border border-zinc-200 text-xs"
            />
          </div>
          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Akun Admin'}
            </button>
          </div>
        </form>
      )}

      {/* Admin Table */}
      <div className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <Shield className="w-4 h-4 text-zinc-700" />
          <h3 className="text-sm font-bold text-zinc-900">Akun Admin & Owner</h3>
        </div>
        {loading ? (
          <p className="text-xs text-zinc-400 py-6 text-center">Memuat data staff...</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="pb-2.5 font-semibold">Nama & Email</th>
                  <th className="pb-2.5 font-semibold">Role</th>
                  <th className="pb-2.5 font-semibold text-center">Pembayaran Diverifikasi</th>
                  <th className="pb-2.5 font-semibold text-right">Total Nominal Verifikasi</th>
                  <th className="pb-2.5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {staff.map((m) => (
                  <tr key={m.id} className="hover:bg-zinc-50/70">
                    <td className="py-3">
                      <p className="font-semibold text-zinc-900">{m.name || '-'}</p>
                      <p className="text-[11px] text-zinc-500">{m.email}</p>
                    </td>
                    <td className="py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          m.role === 'OWNER'
                            ? 'bg-zinc-900 text-white'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {m.role}
                      </span>
                    </td>
                    <td className="py-3 text-center font-medium text-zinc-700">
                      {m.verifiedPaymentsCount} transaksi
                    </td>
                    <td className="py-3 text-right font-semibold text-emerald-700">
                      {formatRupiah(m.verifiedPaymentsAmount)}
                    </td>
                    <td className="py-3 text-right">
                      {m.role !== 'OWNER' ? (
                        <button
                          type="button"
                          onClick={() => handleToggleRole(m)}
                          className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold"
                        >
                          Cabut Akses Admin
                        </button>
                      ) : (
                        <span className="text-[11px] text-zinc-400">Protected</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Drivers Overview */}
      <div className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <CarFront className="w-4 h-4 text-zinc-700" />
          <h3 className="text-sm font-bold text-zinc-900">Daftar Driver ({drivers.length})</h3>
        </div>
        {drivers.length === 0 ? (
          <p className="text-xs text-zinc-400 py-4 text-center">Belum ada driver terdaftar.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {drivers.map((d) => (
              <div key={d.id} className="rounded-xl border border-zinc-200 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-zinc-900">{d.name}</p>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      d.status === 'READY'
                        ? 'bg-emerald-100 text-emerald-800'
                        : d.status === 'ON_DUTY'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-zinc-100 text-zinc-600'
                    }`}
                  >
                    {d.status}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 mt-1">{d.phone}</p>
                <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-600">
                  <span className="inline-flex items-center gap-1">
                    <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                    {d.rating.toFixed(1)} • {d.initialExperience} thn
                  </span>
                  {d.activeCar && <span className="text-zinc-500 truncate max-w-[120px]">{d.activeCar}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

'use client';

import { useEffect, useState, useCallback, FormEvent } from 'react';
import { Save, Landmark, Plus } from 'lucide-react';
import { toast } from 'sonner';

interface BankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  isActive: boolean;
}

export function OwnerSettingsTab() {
  const [driverFeePerDay, setDriverFeePerDay] = useState('150000');
  const [latePenaltyPerHour, setLatePenaltyPerHour] = useState('50000');
  const [dpPercentage, setDpPercentage] = useState('50');
  const [banks, setBanks] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [newBankName, setNewBankName] = useState('');
  const [newAccountNumber, setNewAccountNumber] = useState('');
  const [newAccountName, setNewAccountName] = useState('');

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/owner/settings');
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal memuat pengaturan');
      }
      const s = json.data.settings as Record<string, string>;
      if (s.DRIVER_FEE_PER_DAY) setDriverFeePerDay(s.DRIVER_FEE_PER_DAY);
      if (s.LATE_PENALTY_PER_HOUR) setLatePenaltyPerHour(s.LATE_PENALTY_PER_HOUR);
      if (s.DP_PERCENTAGE) setDpPercentage(s.DP_PERCENTAGE);
      setBanks(json.data.bankAccounts || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat pengaturan');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleSaveRates = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/owner/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          driverFeePerDay: Number(driverFeePerDay),
          latePenaltyPerHour: Number(latePenaltyPerHour),
          dpPercentage: Number(dpPercentage),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal menyimpan pengaturan');
      }
      toast.success('Pengaturan tarif bisnis berhasil disimpan');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBank = async (bankId: string) => {
    try {
      const res = await fetch('/api/owner/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toggleBankId: bankId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal mengubah status rekening');
      setBanks(json.data.bankAccounts || []);
      toast.success('Status rekening bank diperbarui');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengubah status rekening');
    }
  };

  const handleAddBank = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/owner/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newBank: {
            bankName: newBankName,
            accountNumber: newAccountNumber,
            accountName: newAccountName,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal menambah rekening');
      setBanks(json.data.bankAccounts || []);
      setNewBankName('');
      setNewAccountNumber('');
      setNewAccountName('');
      toast.success('Rekening bank baru ditambahkan');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menambah rekening');
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-xs text-zinc-400">Memuat pengaturan bisnis...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-zinc-900">Pengaturan Bisnis & Rekening</h2>
        <p className="text-xs text-zinc-500">
          Atur tarif standar layanan driver, denda keterlambatan, persentase DP, dan rekening tujuan.
        </p>
      </div>

      <form
        onSubmit={handleSaveRates}
        className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm space-y-4"
      >
        <h3 className="text-sm font-bold text-zinc-900">Tarif & Kebijakan Sewa</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">Tarif Driver / Hari (Rp)</label>
            <input
              type="number"
              min={0}
              required
              value={driverFeePerDay}
              onChange={(e) => setDriverFeePerDay(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-zinc-200 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">Denda Keterlambatan / Jam (Rp)</label>
            <input
              type="number"
              min={0}
              required
              value={latePenaltyPerHour}
              onChange={(e) => setLatePenaltyPerHour(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-zinc-200 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">Persentase DP (%)</label>
            <input
              type="number"
              min={10}
              max={100}
              required
              value={dpPercentage}
              onChange={(e) => setDpPercentage(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-zinc-200 text-xs"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        </div>
      </form>

      {/* Bank Accounts */}
      <div className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Landmark className="w-4 h-4 text-zinc-700" />
          <h3 className="text-sm font-bold text-zinc-900">Rekening Transfer Manual</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {banks.map((b) => (
            <div key={b.id} className="rounded-xl border border-zinc-200 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-zinc-900">{b.bankName}</span>
                <button
                  type="button"
                  onClick={() => handleToggleBank(b.id)}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    b.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-100 text-zinc-500'
                  }`}
                >
                  {b.isActive ? 'Aktif' : 'Nonaktif'}
                </button>
              </div>
              <p className="font-mono text-zinc-800">{b.accountNumber}</p>
              <p className="text-[11px] text-zinc-500">a.n. {b.accountName}</p>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddBank} className="pt-3 border-t border-zinc-100 grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            required
            value={newBankName}
            onChange={(e) => setNewBankName(e.target.value)}
            placeholder="Nama Bank (mis. BRI)"
            className="h-9 px-3 rounded-lg border border-zinc-200 text-xs"
          />
          <input
            required
            value={newAccountNumber}
            onChange={(e) => setNewAccountNumber(e.target.value)}
            placeholder="Nomor Rekening"
            className="h-9 px-3 rounded-lg border border-zinc-200 text-xs"
          />
          <input
            required
            value={newAccountName}
            onChange={(e) => setNewAccountName(e.target.value)}
            placeholder="Atas Nama"
            className="h-9 px-3 rounded-lg border border-zinc-200 text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Rekening
          </button>
        </form>
      </div>
    </div>
  );
}

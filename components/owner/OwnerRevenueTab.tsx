'use client';

import { useEffect, useState, useCallback } from 'react';
import { Download, Filter, ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';

interface RevenuePaymentItem {
  id: string;
  bookingId: string;
  amount: number;
  type: string;
  method: string;
  status: string;
  verifiedAt: string | null;
  createdAt: string;
  bookingStatus: string;
  serviceType: string;
  customerName: string;
  customerEmail: string | null;
  carName: string;
}

interface RevenueResponse {
  payments: RevenuePaymentItem[];
  pagination: { page: number; limit: number; totalCount: number; totalPages: number };
  summary: {
    verifiedAmount: number;
    pendingAmount: number;
    rejectedAmount: number;
    verifiedCount: number;
    pendingCount: number;
    rejectedCount: number;
  };
  methodBreakdown: Array<{ method: string; totalAmount: number; count: number }>;
}

function formatRupiah(val: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

const STATUS_STYLE: Record<string, string> = {
  VERIFIED: 'bg-emerald-100 text-emerald-800',
  PENDING: 'bg-amber-100 text-amber-800',
  REJECTED: 'bg-rose-100 text-rose-800',
};

export function OwnerRevenueTab() {
  const [data, setData] = useState<RevenueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const buildParams = useCallback(
    (extra?: Record<string, string>) => {
      const params = new URLSearchParams({
        page: String(page),
        limit: '15',
        type: typeFilter,
        status: statusFilter,
      });
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      if (extra) {
        Object.entries(extra).forEach(([k, v]) => params.set(k, v));
      }
      return params.toString();
    },
    [page, typeFilter, statusFilter, startDate, endDate]
  );

  const fetchRevenue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/owner/revenue?${buildParams()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal memuat laporan keuangan');
      }
      setData(json.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat data keuangan');
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    fetchRevenue();
  }, [fetchRevenue]);

  const handleExportCsv = () => {
    const url = `/api/owner/revenue?${buildParams({ format: 'csv' })}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">Laporan Keuangan & Buku Besar</h2>
          <p className="text-xs text-zinc-500">
            Audit seluruh transaksi masuk, metode pembayaran, dan ekspor ke CSV.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Ekspor CSV
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-white border border-zinc-200 p-4 flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 mr-2 self-center">
          <Filter className="w-3.5 h-3.5" />
          Filter:
        </div>
        <div>
          <label className="block text-[11px] font-medium text-zinc-500 mb-1">Tipe</label>
          <select
            value={typeFilter}
            onChange={(e) => {
              setPage(1);
              setTypeFilter(e.target.value);
            }}
            className="h-9 px-3 rounded-lg border border-zinc-200 text-xs bg-white"
          >
            <option value="ALL">Semua Tipe</option>
            <option value="DP">DP</option>
            <option value="FULL_PAYMENT">Pelunasan</option>
            <option value="PENALTY">Denda</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-zinc-500 mb-1">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="h-9 px-3 rounded-lg border border-zinc-200 text-xs bg-white"
          >
            <option value="ALL">Semua Status</option>
            <option value="VERIFIED">Terverifikasi</option>
            <option value="PENDING">Pending</option>
            <option value="REJECTED">Ditolak</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-zinc-500 mb-1">Dari Tanggal</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setPage(1);
              setStartDate(e.target.value);
            }}
            className="h-9 px-3 rounded-lg border border-zinc-200 text-xs bg-white"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-zinc-500 mb-1">Sampai Tanggal</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setPage(1);
              setEndDate(e.target.value);
            }}
            className="h-9 px-3 rounded-lg border border-zinc-200 text-xs bg-white"
          />
        </div>
      </div>

      {/* Summary Cards */}
      {data && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4">
            <p className="text-xs font-medium text-emerald-800">Terverifikasi ({data.summary.verifiedCount})</p>
            <p className="text-xl font-bold text-emerald-900 mt-1">
              {formatRupiah(data.summary.verifiedAmount)}
            </p>
          </div>
          <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-4">
            <p className="text-xs font-medium text-amber-800">Menunggu ({data.summary.pendingCount})</p>
            <p className="text-xl font-bold text-amber-900 mt-1">
              {formatRupiah(data.summary.pendingAmount)}
            </p>
          </div>
          <div className="rounded-2xl bg-rose-50/70 border border-rose-200 p-4">
            <p className="text-xs font-medium text-rose-800">Ditolak ({data.summary.rejectedCount})</p>
            <p className="text-xl font-bold text-rose-900 mt-1">
              {formatRupiah(data.summary.rejectedAmount)}
            </p>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm">
        {loading ? (
          <div className="py-12 text-center text-xs text-zinc-400">Memuat data transaksi...</div>
        ) : !data || data.payments.length === 0 ? (
          <div className="py-12 text-center text-xs text-zinc-400">Tidak ada transaksi sesuai filter.</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500">
                    <th className="pb-2.5 font-semibold">Tanggal</th>
                    <th className="pb-2.5 font-semibold">Pelanggan</th>
                    <th className="pb-2.5 font-semibold">Unit Mobil</th>
                    <th className="pb-2.5 font-semibold">Tipe</th>
                    <th className="pb-2.5 font-semibold">Metode</th>
                    <th className="pb-2.5 font-semibold">Status</th>
                    <th className="pb-2.5 font-semibold text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.payments.map((p) => (
                    <tr key={p.id} className="hover:bg-zinc-50/70">
                      <td className="py-2.5 text-zinc-500 whitespace-nowrap">
                        {new Date(p.verifiedAt || p.createdAt).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="py-2.5">
                        <p className="font-medium text-zinc-900">{p.customerName}</p>
                        {p.customerEmail && <p className="text-[11px] text-zinc-400">{p.customerEmail}</p>}
                      </td>
                      <td className="py-2.5 text-zinc-700">{p.carName}</td>
                      <td className="py-2.5 text-zinc-700">{p.type}</td>
                      <td className="py-2.5 text-zinc-600">{p.method}</td>
                      <td className="py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            STATUS_STYLE[p.status] || 'bg-zinc-100 text-zinc-700'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-bold text-zinc-900">
                        {formatRupiah(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="mt-4 pt-3 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-600">
              <span>
                Halaman {data.pagination.page} dari {data.pagination.totalPages} ({data.pagination.totalCount}{' '}
                entri)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-zinc-200 disabled:opacity-40 hover:bg-zinc-50"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={page >= data.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="p-1.5 rounded-lg border border-zinc-200 disabled:opacity-40 hover:bg-zinc-50"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

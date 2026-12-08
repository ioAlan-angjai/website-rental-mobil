'use client';

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  Clock,
  Car,
  CalendarCheck,
  Users,
  Award,
  ArrowUpRight,
} from 'lucide-react';

export interface OverviewData {
  period: string;
  revenue: {
    totalAllTime: number;
    totalTransactionsAllTime: number;
    periodTotal: number;
    previousPeriodTotal: number;
    growthPercent: number | null;
    dpCollected: number;
    fullPaymentCollected: number;
    penaltyCollected: number;
    pendingReceivables: number;
    pendingReceivablesCount: number;
    averageBookingValue: number;
  };
  bookings: {
    totalAllTime: number;
    periodTotal: number;
    completed: number;
    active: number;
    cancelled: number;
    cancellationRatePercent: number;
    statusBreakdown: Record<string, number>;
    serviceTypeBreakdown: Record<string, number>;
  };
  fleet: {
    totalCars: number;
    availableCars: number;
    bookedCars: number;
    maintenanceCars: number;
    utilizationPercent: number;
  };
  drivers: {
    totalDrivers: number;
    readyDrivers: number;
    onDutyDrivers: number;
    inactiveDrivers: number;
  };
  revenueSeries: Array<{ date: string; revenue: number; transactions: number }>;
  topCars: Array<{
    carId: string;
    name: string;
    brand: string;
    category: string;
    revenue: number;
    bookingsCount: number;
  }>;
  recentTransactions: Array<{
    id: string;
    amount: number;
    type: string;
    method: string;
    verifiedAt: string;
    bookingId: string;
    serviceType: string;
    customerName: string;
    carName: string;
  }>;
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

const PAYMENT_TYPE_LABEL: Record<string, string> = {
  DP: 'Uang Muka (DP)',
  FULL_PAYMENT: 'Pelunasan',
  PENALTY: 'Denda',
};

export function OwnerOverviewTab({
  data,
  loading,
  period,
  onPeriodChange,
}: {
  data: OverviewData | null;
  loading: boolean;
  period: string;
  onPeriodChange: (p: string) => void;
}) {
  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-32 rounded-2xl bg-white border border-zinc-200 animate-pulse p-5" />
        ))}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl bg-white border border-zinc-200 p-8 text-center text-sm text-zinc-500">
        Data ringkasan belum tersedia.
      </div>
    );
  }

  const growth = data.revenue.growthPercent;
  const isPositive = growth !== null && growth >= 0;

  return (
    <div className="space-y-6">
      {/* Period Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">Ringkasan Eksekutif Bisnis</h2>
          <p className="text-xs text-zinc-500">
            Pantau arus kas terverifikasi, piutang berjalan, performa armada, dan tren booking.
          </p>
        </div>
        <div className="flex items-center gap-1.5 bg-white border border-zinc-200 rounded-xl p-1">
          {[
            { value: '7d', label: '7 Hari' },
            { value: '30d', label: '30 Hari' },
            { value: '90d', label: '90 Hari' },
            { value: '12m', label: '1 Tahun' },
            { value: 'all', label: 'Semua' },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onPeriodChange(opt.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                period === opt.value
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:bg-zinc-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              Pendapatan Periode
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-zinc-900">{formatRupiah(data.revenue.periodTotal)}</p>
          <div className="mt-2 flex items-center justify-between text-xs">
            {growth !== null ? (
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  isPositive ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {isPositive ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                {isPositive ? '+' : ''}
                {growth}% vs periode lalu
              </span>
            ) : (
              <span className="text-zinc-500">Total sepanjang waktu</span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">
            All-time: {formatRupiah(data.revenue.totalAllTime)}
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              Piutang Berjalan
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-zinc-900">
            {formatRupiah(data.revenue.pendingReceivables)}
          </p>
          <p className="mt-2 text-xs text-zinc-500">
            Dari <span className="font-semibold text-zinc-800">{data.revenue.pendingReceivablesCount}</span>{' '}
            booking aktif belum lunas
          </p>
          <p className="mt-1 text-[11px] text-zinc-400">
            Rata-rata nilai booking: {formatRupiah(data.revenue.averageBookingValue)}
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              Total Booking
            </span>
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <CalendarCheck className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-zinc-900">{data.bookings.periodTotal}</p>
          <div className="mt-2 flex items-center gap-3 text-xs text-zinc-600">
            <span>Aktif: <b>{data.bookings.active}</b></span>
            <span>Selesai: <b>{data.bookings.completed}</b></span>
            <span className="text-rose-600">Batal: <b>{data.bookings.cancellationRatePercent}%</b></span>
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">
            All-time: {data.bookings.totalAllTime} booking
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              Utilisasi Armada
            </span>
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
              <Car className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-zinc-900">{data.fleet.utilizationPercent}%</p>
          <div className="mt-2 flex items-center gap-2 text-xs text-zinc-600">
            <span>Tersedia: <b>{data.fleet.availableCars}</b></span>
            <span>Disewa: <b>{data.fleet.bookedCars}</b></span>
            <span>Bengkel: <b>{data.fleet.maintenanceCars}</b></span>
          </div>
          <p className="mt-1 text-[11px] text-zinc-400 flex items-center gap-1">
            <Users className="w-3 h-3" />
            Driver: {data.drivers.readyDrivers} ready / {data.drivers.onDutyDrivers} tugas
          </p>
        </div>
      </div>

      {/* Chart + Revenue Breakdown & Top Cars */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-zinc-900">Tren Pendapatan Terverifikasi</h3>
              <p className="text-xs text-zinc-500">Akumulasi pembayaran masuk (DP, Pelunasan & Denda)</p>
            </div>
          </div>
          {data.revenueSeries.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-zinc-400">
              Belum ada transaksi terverifikasi pada periode ini.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.revenueSeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="ownerRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f4f4f5" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#71717a' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#71717a' }}
                    tickFormatter={(v) => `${Math.round(v / 1000)}rb`}
                  />
                  <Tooltip
                    formatter={(val: number) => [formatRupiah(val), 'Pendapatan']}
                    contentStyle={{
                      borderRadius: '12px',
                      borderColor: '#e4e4e7',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#059669"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#ownerRevGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-zinc-900 mb-3">Komposisi Pemasukan</h3>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-600">Uang Muka (DP)</span>
                <span className="font-semibold text-zinc-900">{formatRupiah(data.revenue.dpCollected)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-600">Pelunasan</span>
                <span className="font-semibold text-zinc-900">
                  {formatRupiah(data.revenue.fullPaymentCollected)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-600">Denda Keterlambatan</span>
                <span className="font-semibold text-zinc-900">
                  {formatRupiah(data.revenue.penaltyCollected)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Award className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-bold text-zinc-900">Top 5 Unit Terlaris</h3>
            </div>
            {data.topCars.length === 0 ? (
              <p className="text-xs text-zinc-400">Belum ada data pendapatan unit.</p>
            ) : (
              <div className="space-y-2.5">
                {data.topCars.map((car, idx) => (
                  <div key={car.carId} className="flex items-center justify-between text-xs">
                    <div className="min-w-0 pr-2">
                      <p className="font-semibold text-zinc-900 truncate">
                        {idx + 1}. {car.brand} {car.name}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {car.category} • {car.bookingsCount} booking
                      </p>
                    </div>
                    <span className="font-bold text-emerald-700 shrink-0">
                      {formatRupiah(car.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Verified Transactions */}
      <div className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-zinc-900">Transaksi Terverifikasi Terbaru</h3>
          <span className="text-xs text-zinc-500">10 entri terakhir</span>
        </div>
        {data.recentTransactions.length === 0 ? (
          <p className="text-xs text-zinc-400 py-6 text-center">Belum ada transaksi terverifikasi.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="pb-2.5 font-semibold">Pelanggan</th>
                  <th className="pb-2.5 font-semibold">Unit Mobil</th>
                  <th className="pb-2.5 font-semibold">Tipe</th>
                  <th className="pb-2.5 font-semibold">Metode</th>
                  <th className="pb-2.5 font-semibold">Tanggal</th>
                  <th className="pb-2.5 font-semibold text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {data.recentTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-zinc-50/70">
                    <td className="py-2.5 font-medium text-zinc-900">{tx.customerName}</td>
                    <td className="py-2.5 text-zinc-700">{tx.carName}</td>
                    <td className="py-2.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 font-medium">
                        {PAYMENT_TYPE_LABEL[tx.type] || tx.type}
                      </span>
                    </td>
                    <td className="py-2.5 text-zinc-600">{tx.method}</td>
                    <td className="py-2.5 text-zinc-500">
                      {new Date(tx.verifiedAt).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="py-2.5 text-right font-bold text-emerald-700 inline-flex items-center justify-end gap-1 w-full">
                      {formatRupiah(tx.amount)}
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

'use client';

import { useEffect, useState, useCallback } from 'react';
import { toast } from 'sonner';

interface FleetCar {
  id: string;
  name: string;
  brand: string;
  category: string;
  year: number;
  transmission: string;
  pricePerDay: number;
  status: string;
  totalBookings: number;
  completedBookings: number;
  activeBookings: number;
  cancelledBookings: number;
  totalRentalDays: number;
  totalRevenue: number;
  estimatedUtilizationPercent: number;
}

interface CategoryStat {
  category: string;
  carCount: number;
  bookingsCount: number;
  revenue: number;
}

function formatRupiah(val: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

const CAR_STATUS_STYLE: Record<string, string> = {
  AVAILABLE: 'bg-emerald-100 text-emerald-800',
  BOOKED: 'bg-blue-100 text-blue-800',
  MAINTENANCE: 'bg-amber-100 text-amber-800',
};

export function OwnerFleetTab() {
  const [cars, setCars] = useState<FleetCar[]>([]);
  const [categories, setCategories] = useState<CategoryStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState('30d');
  const [sortBy, setSortBy] = useState('revenue');

  const fetchFleet = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/owner/fleet?period=${period}&sortBy=${sortBy}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal memuat performa armada');
      }
      setCars(json.data.cars);
      setCategories(json.data.categoryBreakdown);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat armada');
    } finally {
      setLoading(false);
    }
  }, [period, sortBy]);

  useEffect(() => {
    fetchFleet();
  }, [fetchFleet]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">Performa & Utilisasi Armada</h2>
          <p className="text-xs text-zinc-500">
            Evaluasi kontribusi pendapatan, jumlah hari sewa, dan tingkat okupansi setiap unit.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="h-9 px-3 rounded-xl border border-zinc-200 text-xs bg-white font-medium"
          >
            <option value="7d">7 Hari Terakhir</option>
            <option value="30d">30 Hari Terakhir</option>
            <option value="90d">90 Hari Terakhir</option>
            <option value="12m">1 Tahun Terakhir</option>
            <option value="all">Semua Waktu</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="h-9 px-3 rounded-xl border border-zinc-200 text-xs bg-white font-medium"
          >
            <option value="revenue">Urutkan: Pendapatan</option>
            <option value="bookings">Urutkan: Total Booking</option>
            <option value="utilization">Urutkan: Utilisasi %</option>
          </select>
        </div>
      </div>

      {/* Category Breakdown */}
      {categories.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {categories.map((cat) => (
            <div key={cat.category} className="rounded-2xl bg-white border border-zinc-200 p-4">
              <p className="text-xs font-bold text-zinc-900">{cat.category}</p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {cat.carCount} unit • {cat.bookingsCount} booking
              </p>
              <p className="text-sm font-bold text-emerald-700 mt-2">{formatRupiah(cat.revenue)}</p>
            </div>
          ))}
        </div>
      )}

      {/* Fleet Table */}
      <div className="rounded-2xl bg-white border border-zinc-200 p-5 shadow-sm">
        {loading ? (
          <div className="py-12 text-center text-xs text-zinc-400">Memuat data performa armada...</div>
        ) : cars.length === 0 ? (
          <div className="py-12 text-center text-xs text-zinc-400">Belum ada unit armada terdaftar.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="pb-2.5 font-semibold">Unit Mobil</th>
                  <th className="pb-2.5 font-semibold">Tarif / Hari</th>
                  <th className="pb-2.5 font-semibold">Status</th>
                  <th className="pb-2.5 font-semibold text-center">Booking</th>
                  <th className="pb-2.5 font-semibold text-center">Hari Sewa</th>
                  <th className="pb-2.5 font-semibold">Utilisasi</th>
                  <th className="pb-2.5 font-semibold text-right">Pendapatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {cars.map((car) => (
                  <tr key={car.id} className="hover:bg-zinc-50/70">
                    <td className="py-3">
                      <p className="font-semibold text-zinc-900">
                        {car.brand} {car.name}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {car.category} • {car.transmission} • {car.year}
                      </p>
                    </td>
                    <td className="py-3 text-zinc-700">{formatRupiah(car.pricePerDay)}</td>
                    <td className="py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          CAR_STATUS_STYLE[car.status] || 'bg-zinc-100 text-zinc-700'
                        }`}
                      >
                        {car.status}
                      </span>
                    </td>
                    <td className="py-3 text-center">
                      <span className="font-semibold text-zinc-900">{car.totalBookings}</span>
                      <p className="text-[10px] text-zinc-400">
                        {car.completedBookings} selesai / {car.cancelledBookings} batal
                      </p>
                    </td>
                    <td className="py-3 text-center font-medium text-zinc-700">
                      {car.totalRentalDays} hari
                    </td>
                    <td className="py-3 w-36">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-zinc-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full"
                            style={{ width: `${Math.min(100, car.estimatedUtilizationPercent)}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-semibold text-zinc-700 w-10 text-right">
                          {car.estimatedUtilizationPercent}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 text-right font-bold text-emerald-700">
                      {formatRupiah(car.totalRevenue)}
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

'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { signOut, useSession } from 'next-auth/react';
import {
  LayoutDashboard,
  Wallet,
  Car,
  Users,
  Settings,
  LogOut,
  ArrowLeft,
  Crown,
} from 'lucide-react';
import { toast } from 'sonner';
import { OwnerOverviewTab, OverviewData } from '@/components/owner/OwnerOverviewTab';
import { OwnerRevenueTab } from '@/components/owner/OwnerRevenueTab';
import { OwnerFleetTab } from '@/components/owner/OwnerFleetTab';
import { OwnerStaffTab } from '@/components/owner/OwnerStaffTab';
import { OwnerSettingsTab } from '@/components/owner/OwnerSettingsTab';

type OwnerTab = 'overview' | 'revenue' | 'fleet' | 'staff' | 'settings';

const NAV_ITEMS: Array<{ id: OwnerTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Ringkasan Eksekutif', icon: LayoutDashboard },
  { id: 'revenue', label: 'Laporan Keuangan', icon: Wallet },
  { id: 'fleet', label: 'Performa Armada', icon: Car },
  { id: 'staff', label: 'Admin & Driver', icon: Users },
  { id: 'settings', label: 'Pengaturan Bisnis', icon: Settings },
];

export default function OwnerDashboardPage() {
  const { data: session } = useSession();
  const [activeTab, setActiveTab] = useState<OwnerTab>('overview');
  const [period, setPeriod] = useState('30d');
  const [overviewData, setOverviewData] = useState<OverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  const fetchOverview = useCallback(async (selectedPeriod: string) => {
    setLoadingOverview(true);
    try {
      const res = await fetch(`/api/owner/overview?period=${selectedPeriod}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal memuat ringkasan owner');
      }
      setOverviewData(json.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat dashboard');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'overview') {
      fetchOverview(period);
    }
  }, [activeTab, period, fetchOverview]);

  return (
    <div className="min-h-screen bg-[#F8F7F6] text-zinc-900">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 text-amber-400 flex items-center justify-center">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-bold text-zinc-900 leading-tight">
                Owner Executive Portal
              </h1>
              <p className="text-[11px] text-zinc-500">
                {session?.user?.name || 'Owner'} • {session?.user?.email || 'owner@rentalmobil.com'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Lihat Website</span>
            </Link>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: '/login' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col lg:flex-row gap-6">
        {/* Sidebar Navigation */}
        <aside className="lg:w-60 shrink-0">
          <nav className="bg-white border border-zinc-200 rounded-2xl p-2 flex lg:flex-col gap-1 overflow-x-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-zinc-900 text-white'
                      : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0">
          {activeTab === 'overview' && (
            <OwnerOverviewTab
              data={overviewData}
              loading={loadingOverview}
              period={period}
              onPeriodChange={setPeriod}
            />
          )}
          {activeTab === 'revenue' && <OwnerRevenueTab />}
          {activeTab === 'fleet' && <OwnerFleetTab />}
          {activeTab === 'staff' && <OwnerStaffTab />}
          {activeTab === 'settings' && <OwnerSettingsTab />}
        </main>
      </div>
    </div>
  );
}

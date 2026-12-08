import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireOwnerSession } from '@/lib/owner-auth';

export const dynamic = 'force-dynamic';

const overviewQuerySchema = z.object({
  period: z.enum(['7d', '30d', '90d', '12m', 'all']).default('30d'),
});

function getPeriodRange(period: '7d' | '30d' | '90d' | '12m' | 'all') {
  const now = new Date();
  if (period === 'all') {
    return { start: null, prevStart: null, prevEnd: null, now };
  }

  const daysMap = { '7d': 7, '30d': 30, '90d': 90, '12m': 365 } as const;
  const days = daysMap[period];
  const ms = days * 24 * 60 * 60 * 1000;

  const start = new Date(now.getTime() - ms);
  const prevEnd = new Date(start.getTime());
  const prevStart = new Date(start.getTime() - ms);

  return { start, prevStart, prevEnd, now };
}

function formatBucketKey(date: Date, useMonthly: boolean): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  if (useMonthly) return `${y}-${m}`;
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireOwnerSession();
    if (auth.error) return auth.error;

    const rawPeriod = req.nextUrl.searchParams.get('period') ?? undefined;
    const parsed = overviewQuerySchema.safeParse({ period: rawPeriod });
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Parameter period tidak valid (7d | 30d | 90d | 12m | all)' },
        { status: 400 }
      );
    }

    const { period } = parsed.data;
    const { start, prevStart, prevEnd } = getPeriodRange(period);
    const useMonthly = period === '12m' || period === 'all';

    const paymentDateFilter = start ? { gte: start } : undefined;
    const bookingDateFilter = start ? { gte: start } : undefined;

    const [
      allVerifiedPayments,
      periodVerifiedPayments,
      prevVerifiedPayments,
      allBookingsCount,
      periodBookings,
      receivablesAgg,
      cars,
      drivers,
      recentTransactions,
    ] = await Promise.all([
      prisma.payment.aggregate({
        where: { status: 'VERIFIED' },
        _sum: { amount: true },
        _count: { id: true },
      }),
      prisma.payment.findMany({
        where: {
          status: 'VERIFIED',
          ...(paymentDateFilter ? { verifiedAt: paymentDateFilter } : {}),
        },
        select: {
          id: true,
          amount: true,
          type: true,
          method: true,
          verifiedAt: true,
          createdAt: true,
          booking: {
            select: {
              carId: true,
              car: { select: { id: true, name: true, brand: true, category: true } },
            },
          },
        },
      }),
      prevStart && prevEnd
        ? prisma.payment.aggregate({
            where: {
              status: 'VERIFIED',
              verifiedAt: { gte: prevStart, lt: prevEnd },
            },
            _sum: { amount: true },
          })
        : Promise.resolve({ _sum: { amount: 0 } }),
      prisma.booking.count(),
      prisma.booking.findMany({
        where: bookingDateFilter ? { createdAt: bookingDateFilter } : undefined,
        select: {
          id: true,
          status: true,
          serviceType: true,
          totalPrice: true,
          carId: true,
        },
      }),
      prisma.booking.aggregate({
        where: {
          status: { in: ['DP_CONFIRMED', 'IN_PROGRESS', 'WAITING_RETURN', 'WAITING_PAYMENT'] },
          remainingAmount: { gt: 0 },
        },
        _sum: { remainingAmount: true },
        _count: { id: true },
      }),
      prisma.car.findMany({
        select: { id: true, name: true, brand: true, category: true, status: true, pricePerDay: true },
      }),
      prisma.driver.findMany({
        select: { id: true, status: true },
      }),
      prisma.payment.findMany({
        where: { status: 'VERIFIED' },
        orderBy: [{ verifiedAt: 'desc' }, { createdAt: 'desc' }],
        take: 10,
        select: {
          id: true,
          amount: true,
          type: true,
          method: true,
          verifiedAt: true,
          createdAt: true,
          booking: {
            select: {
              id: true,
              serviceType: true,
              guestName: true,
              user: { select: { name: true, email: true } },
              car: { select: { id: true, name: true, brand: true } },
            },
          },
        },
      }),
    ]);

    // Revenue calculations
    let periodRevenue = 0;
    let dpCollected = 0;
    let fullPaymentCollected = 0;
    let penaltyCollected = 0;

    const chartMap = new Map<string, { date: string; revenue: number; transactions: number }>();
    const carRevenueMap = new Map<
      string,
      { carId: string; name: string; brand: string; category: string; revenue: number; bookingsCount: number }
    >();

    for (const p of periodVerifiedPayments) {
      periodRevenue += p.amount;
      if (p.type === 'DP') dpCollected += p.amount;
      else if (p.type === 'FULL_PAYMENT') fullPaymentCollected += p.amount;
      else if (p.type === 'PENALTY') penaltyCollected += p.amount;

      const refDate = p.verifiedAt ?? p.createdAt;
      const bucketKey = formatBucketKey(refDate, useMonthly);
      const bucket = chartMap.get(bucketKey) ?? { date: bucketKey, revenue: 0, transactions: 0 };
      bucket.revenue += p.amount;
      bucket.transactions += 1;
      chartMap.set(bucketKey, bucket);

      const car = p.booking.car;
      const existingCar = carRevenueMap.get(car.id) ?? {
        carId: car.id,
        name: car.name,
        brand: car.brand,
        category: car.category,
        revenue: 0,
        bookingsCount: 0,
      };
      existingCar.revenue += p.amount;
      carRevenueMap.set(car.id, existingCar);
    }

    // Booking status & serviceType breakdown
    const statusBreakdown: Record<string, number> = {};
    const serviceTypeBreakdown: Record<string, number> = {};
    let completedBookings = 0;
    let activeBookings = 0;
    let cancelledBookings = 0;
    let periodBookingValueSum = 0;

    for (const b of periodBookings) {
      statusBreakdown[b.status] = (statusBreakdown[b.status] ?? 0) + 1;
      serviceTypeBreakdown[b.serviceType] = (serviceTypeBreakdown[b.serviceType] ?? 0) + 1;
      periodBookingValueSum += b.totalPrice;

      if (b.status === 'COMPLETED') completedBookings += 1;
      if (['DP_CONFIRMED', 'IN_PROGRESS', 'WAITING_RETURN', 'WAITING_PAYMENT'].includes(b.status)) {
        activeBookings += 1;
      }
      if (['CANCELLED', 'REJECTED', 'DENIED'].includes(b.status)) {
        cancelledBookings += 1;
      }

      const carEntry = carRevenueMap.get(b.carId);
      if (carEntry) {
        carEntry.bookingsCount += 1;
      }
    }

    const prevRevenue = prevVerifiedPayments._sum.amount ?? 0;
    const revenueGrowthPercent =
      prevStart === null
        ? null
        : prevRevenue === 0
          ? periodRevenue > 0
            ? 100
            : 0
          : Number((((periodRevenue - prevRevenue) / prevRevenue) * 100).toFixed(1));

    const totalPeriodBookings = periodBookings.length;
    const cancellationRatePercent =
      totalPeriodBookings > 0 ? Number(((cancelledBookings / totalPeriodBookings) * 100).toFixed(1)) : 0;
    const averageBookingValue =
      totalPeriodBookings > 0 ? Math.round(periodBookingValueSum / totalPeriodBookings) : 0;

    // Fleet & driver summary
    const totalCars = cars.length;
    const availableCars = cars.filter((c) => c.status === 'AVAILABLE').length;
    const bookedCars = cars.filter((c) => c.status === 'BOOKED').length;
    const maintenanceCars = cars.filter((c) => c.status === 'MAINTENANCE').length;
    const activeFleetBase = totalCars - maintenanceCars;
    const fleetUtilizationPercent =
      activeFleetBase > 0 ? Number(((bookedCars / activeFleetBase) * 100).toFixed(1)) : 0;

    const totalDrivers = drivers.length;
    const readyDrivers = drivers.filter((d) => d.status === 'READY').length;
    const onDutyDrivers = drivers.filter((d) => d.status === 'ON_DUTY').length;
    const inactiveDrivers = drivers.filter((d) => d.status === 'INACTIVE').length;

    const revenueSeries = Array.from(chartMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    const topCars = Array.from(carRevenueMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    return NextResponse.json({
      success: true,
      data: {
        period,
        revenue: {
          totalAllTime: allVerifiedPayments._sum.amount ?? 0,
          totalTransactionsAllTime: allVerifiedPayments._count.id,
          periodTotal: periodRevenue,
          previousPeriodTotal: prevRevenue,
          growthPercent: revenueGrowthPercent,
          dpCollected,
          fullPaymentCollected,
          penaltyCollected,
          pendingReceivables: receivablesAgg._sum.remainingAmount ?? 0,
          pendingReceivablesCount: receivablesAgg._count.id,
          averageBookingValue,
        },
        bookings: {
          totalAllTime: allBookingsCount,
          periodTotal: totalPeriodBookings,
          completed: completedBookings,
          active: activeBookings,
          cancelled: cancelledBookings,
          cancellationRatePercent,
          statusBreakdown,
          serviceTypeBreakdown,
        },
        fleet: {
          totalCars,
          availableCars,
          bookedCars,
          maintenanceCars,
          utilizationPercent: fleetUtilizationPercent,
        },
        drivers: {
          totalDrivers,
          readyDrivers,
          onDutyDrivers,
          inactiveDrivers,
        },
        revenueSeries,
        topCars,
        recentTransactions: recentTransactions.map((t) => ({
          id: t.id,
          amount: t.amount,
          type: t.type,
          method: t.method,
          verifiedAt: t.verifiedAt ?? t.createdAt,
          bookingId: t.booking.id,
          serviceType: t.booking.serviceType,
          customerName: t.booking.user?.name || t.booking.guestName || 'Tamu',
          carName: `${t.booking.car.brand} ${t.booking.car.name}`,
        })),
      },
    });
  } catch (error) {
    console.error('Owner overview error:', error);
    return NextResponse.json(
      { success: false, error: 'Gagal memuat ringkasan dashboard owner' },
      { status: 500 }
    );
  }
}

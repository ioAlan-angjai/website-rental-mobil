import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireOwnerSession } from '@/lib/owner-auth';

export const dynamic = 'force-dynamic';

const fleetQuerySchema = z.object({
  period: z.enum(['7d', '30d', '90d', '12m', 'all']).default('30d'),
  sortBy: z.enum(['revenue', 'bookings', 'utilization']).default('revenue'),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireOwnerSession();
    if (auth.error) return auth.error;

    const sp = req.nextUrl.searchParams;
    const parsed = fleetQuerySchema.safeParse({
      period: sp.get('period') ?? undefined,
      sortBy: sp.get('sortBy') ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Parameter filter armada tidak valid' },
        { status: 400 }
      );
    }

    const { period, sortBy } = parsed.data;
    const daysMap = { '7d': 7, '30d': 30, '90d': 90, '12m': 365 } as const;
    const periodDays = period === 'all' ? 365 : daysMap[period];
    const start =
      period === 'all' ? undefined : new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000);

    const cars = await prisma.car.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        brand: true,
        category: true,
        year: true,
        transmission: true,
        fuelType: true,
        seats: true,
        pricePerDay: true,
        status: true,
        bookings: {
          where: start ? { createdAt: { gte: start } } : undefined,
          select: {
            id: true,
            status: true,
            durationMinutes: true,
            createdAt: true,
            payments: {
              where: { status: 'VERIFIED' },
              select: { amount: true },
            },
          },
        },
      },
    });

    const categoryMap = new Map<
      string,
      { category: string; carCount: number; bookingsCount: number; revenue: number }
    >();

    const fleetStats = cars.map((car) => {
      let totalBookings = 0;
      let completedBookings = 0;
      let activeBookings = 0;
      let cancelledBookings = 0;
      let totalMinutes = 0;
      let totalRevenue = 0;
      let lastBookingAt: Date | null = null;

      for (const b of car.bookings) {
        totalBookings += 1;
        if (!lastBookingAt || b.createdAt > lastBookingAt) {
          lastBookingAt = b.createdAt;
        }
        if (b.status === 'COMPLETED') {
          completedBookings += 1;
          totalMinutes += b.durationMinutes;
        } else if (['DP_CONFIRMED', 'IN_PROGRESS', 'WAITING_RETURN', 'WAITING_PAYMENT'].includes(b.status)) {
          activeBookings += 1;
          totalMinutes += b.durationMinutes;
        } else if (['CANCELLED', 'REJECTED', 'DENIED'].includes(b.status)) {
          cancelledBookings += 1;
        }

        for (const p of b.payments) {
          totalRevenue += p.amount;
        }
      }

      const totalRentalDays = Number((totalMinutes / (60 * 24)).toFixed(1));
      const rawUtil = (totalRentalDays / periodDays) * 100;
      const estimatedUtilizationPercent = Number(Math.min(100, rawUtil).toFixed(1));

      const cat = categoryMap.get(car.category) ?? {
        category: car.category,
        carCount: 0,
        bookingsCount: 0,
        revenue: 0,
      };
      cat.carCount += 1;
      cat.bookingsCount += totalBookings;
      cat.revenue += totalRevenue;
      categoryMap.set(car.category, cat);

      return {
        id: car.id,
        name: car.name,
        brand: car.brand,
        category: car.category,
        year: car.year,
        transmission: car.transmission,
        fuelType: car.fuelType,
        seats: car.seats,
        pricePerDay: car.pricePerDay,
        status: car.status,
        totalBookings,
        completedBookings,
        activeBookings,
        cancelledBookings,
        totalRentalDays,
        totalRevenue,
        estimatedUtilizationPercent,
        lastBookingAt,
      };
    });

    fleetStats.sort((a, b) => {
      if (sortBy === 'bookings') return b.totalBookings - a.totalBookings;
      if (sortBy === 'utilization') return b.estimatedUtilizationPercent - a.estimatedUtilizationPercent;
      return b.totalRevenue - a.totalRevenue;
    });

    return NextResponse.json({
      success: true,
      data: {
        period,
        sortBy,
        cars: fleetStats,
        categoryBreakdown: Array.from(categoryMap.values()).sort((a, b) => b.revenue - a.revenue),
      },
    });
  } catch (error) {
    console.error('Owner fleet error:', error);
    return NextResponse.json(
      { success: false, error: 'Gagal memuat performa armada' },
      { status: 500 }
    );
  }
}

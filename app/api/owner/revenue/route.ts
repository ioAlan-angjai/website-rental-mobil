import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireOwnerSession } from '@/lib/owner-auth';

export const dynamic = 'force-dynamic';

const revenueQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  type: z.enum(['ALL', 'DP', 'FULL_PAYMENT', 'PENALTY']).default('ALL'),
  status: z.enum(['ALL', 'VERIFIED', 'PENDING', 'REJECTED']).default('ALL'),
  method: z.string().trim().max(40).optional(),
  startDate: z.string().datetime({ offset: true }).optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  endDate: z.string().datetime({ offset: true }).optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  format: z.enum(['json', 'csv']).default('json'),
});

/** Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) */
function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireOwnerSession();
    if (auth.error) return auth.error;

    const sp = req.nextUrl.searchParams;
    const parsed = revenueQuerySchema.safeParse({
      page: sp.get('page') ?? undefined,
      limit: sp.get('limit') ?? undefined,
      type: sp.get('type') ?? undefined,
      status: sp.get('status') ?? undefined,
      method: sp.get('method') || undefined,
      startDate: sp.get('startDate') || undefined,
      endDate: sp.get('endDate') || undefined,
      format: sp.get('format') ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Parameter filter laporan keuangan tidak valid' },
        { status: 400 }
      );
    }

    const { page, limit, type, status, method, startDate, endDate, format } = parsed.data;

    const createdAtFilter: { gte?: Date; lte?: Date } = {};
    if (startDate) createdAtFilter.gte = new Date(startDate);
    if (endDate) {
      const end = new Date(endDate);
      if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        end.setUTCHours(23, 59, 59, 999);
      }
      createdAtFilter.lte = end;
    }

    const whereClause = {
      ...(type !== 'ALL' ? { type } : {}),
      ...(status !== 'ALL' ? { status } : {}),
      ...(method ? { method } : {}),
      ...(Object.keys(createdAtFilter).length > 0 ? { createdAt: createdAtFilter } : {}),
    };

    if (format === 'csv') {
      const rows = await prisma.payment.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        take: 2000,
        select: {
          id: true,
          amount: true,
          type: true,
          method: true,
          status: true,
          verifiedAt: true,
          createdAt: true,
          booking: {
            select: {
              id: true,
              serviceType: true,
              guestName: true,
              user: { select: { name: true, email: true } },
              car: { select: { brand: true, name: true } },
            },
          },
        },
      });

      const header = ['Payment ID', 'Booking ID', 'Tanggal', 'Pelanggan', 'Unit Mobil', 'Layanan', 'Tipe', 'Metode', 'Status', 'Nominal (IDR)'];
      const lines = [
        header.map(escapeCsvCell).join(','),
        ...rows.map((r) =>
          [
            r.id,
            r.booking.id,
            (r.verifiedAt ?? r.createdAt).toISOString(),
            r.booking.user?.name || r.booking.guestName || 'Tamu',
            `${r.booking.car.brand} ${r.booking.car.name}`,
            r.booking.serviceType,
            r.type,
            r.method,
            r.status,
            r.amount,
          ]
            .map(escapeCsvCell)
            .join(',')
        ),
      ];

      return new NextResponse(lines.join('\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="laporan-keuangan-owner.csv"',
          'Cache-Control': 'no-store',
        },
      });
    }

    const skip = (page - 1) * limit;

    const [payments, totalCount, statusSummary, methodBreakdown] = await Promise.all([
      prisma.payment.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          bookingId: true,
          amount: true,
          type: true,
          method: true,
          status: true,
          verifiedAt: true,
          verifiedBy: true,
          createdAt: true,
          booking: {
            select: {
              id: true,
              status: true,
              serviceType: true,
              startDateTime: true,
              endDateTime: true,
              guestName: true,
              user: { select: { id: true, name: true, email: true } },
              car: { select: { id: true, brand: true, name: true } },
            },
          },
        },
      }),
      prisma.payment.count({ where: whereClause }),
      prisma.payment.groupBy({
        by: ['status'],
        where: whereClause,
        _sum: { amount: true },
        _count: { id: true },
      }),
      prisma.payment.groupBy({
        by: ['method'],
        where: { ...whereClause, status: 'VERIFIED' },
        _sum: { amount: true },
        _count: { id: true },
      }),
    ]);

    const totals = {
      verifiedAmount: 0,
      pendingAmount: 0,
      rejectedAmount: 0,
      verifiedCount: 0,
      pendingCount: 0,
      rejectedCount: 0,
    };

    for (const s of statusSummary) {
      const amt = s._sum.amount ?? 0;
      const cnt = s._count.id;
      if (s.status === 'VERIFIED') {
        totals.verifiedAmount = amt;
        totals.verifiedCount = cnt;
      } else if (s.status === 'PENDING') {
        totals.pendingAmount = amt;
        totals.pendingCount = cnt;
      } else if (s.status === 'REJECTED') {
        totals.rejectedAmount = amt;
        totals.rejectedCount = cnt;
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        payments: payments.map((p) => ({
          id: p.id,
          bookingId: p.bookingId,
          amount: p.amount,
          type: p.type,
          method: p.method,
          status: p.status,
          verifiedAt: p.verifiedAt,
          verifiedBy: p.verifiedBy,
          createdAt: p.createdAt,
          bookingStatus: p.booking.status,
          serviceType: p.booking.serviceType,
          customerName: p.booking.user?.name || p.booking.guestName || 'Tamu',
          customerEmail: p.booking.user?.email || null,
          carName: `${p.booking.car.brand} ${p.booking.car.name}`,
        })),
        pagination: {
          page,
          limit,
          totalCount,
          totalPages: Math.max(1, Math.ceil(totalCount / limit)),
        },
        summary: totals,
        methodBreakdown: methodBreakdown.map((m) => ({
          method: m.method,
          totalAmount: m._sum.amount ?? 0,
          count: m._count.id,
        })),
      },
    });
  } catch (error) {
    console.error('Owner revenue error:', error);
    return NextResponse.json(
      { success: false, error: 'Gagal memuat laporan keuangan' },
      { status: 500 }
    );
  }
}

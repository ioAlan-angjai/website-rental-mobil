import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { hash } from 'bcryptjs';
import prisma from '@/lib/prisma';
import { requireOwnerSession } from '@/lib/owner-auth';

export const dynamic = 'force-dynamic';

const createAdminSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(100),
  email: z.string().trim().email('Format email tidak valid').transform((v) => v.toLowerCase()),
  password: z.string().min(8, 'Password minimal 8 karakter').max(100),
  phone: z.string().trim().max(25).optional(),
});

export async function GET() {
  try {
    const auth = await requireOwnerSession();
    if (auth.error) return auth.error;

    const [staffUsers, drivers, verifiedPaymentsByAdmin, verifiedBookingsByAdmin] = await Promise.all([
      prisma.user.findMany({
        where: { role: { in: ['ADMIN', 'OWNER'] } },
        orderBy: [{ role: 'desc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.driver.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          phone: true,
          status: true,
          rating: true,
          initialExperience: true,
          activeCar: true,
          createdAt: true,
        },
      }),
      prisma.payment.groupBy({
        by: ['verifiedBy'],
        where: { status: 'VERIFIED', verifiedBy: { not: null } },
        _count: { id: true },
        _sum: { amount: true },
      }),
      prisma.booking.groupBy({
        by: ['paymentVerifiedBy'],
        where: { paymentVerifiedBy: { not: null } },
        _count: { id: true },
      }),
    ]);

    const paymentStatMap = new Map<string, { count: number; amount: number }>();
    for (const row of verifiedPaymentsByAdmin) {
      if (row.verifiedBy) {
        paymentStatMap.set(row.verifiedBy, {
          count: row._count.id,
          amount: row._sum.amount ?? 0,
        });
      }
    }

    const bookingStatMap = new Map<string, number>();
    for (const row of verifiedBookingsByAdmin) {
      if (row.paymentVerifiedBy) {
        bookingStatMap.set(row.paymentVerifiedBy, row._count.id);
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        staff: staffUsers.map((u) => {
          const pStat = paymentStatMap.get(u.id) ?? { count: 0, amount: 0 };
          const bCount = bookingStatMap.get(u.id) ?? 0;
          return {
            ...u,
            verifiedPaymentsCount: pStat.count,
            verifiedPaymentsAmount: pStat.amount,
            verifiedBookingsCount: bCount,
          };
        }),
        drivers,
      },
    });
  } catch (error) {
    console.error('Owner staff GET error:', error);
    return NextResponse.json(
      { success: false, error: 'Gagal memuat data admin dan driver' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireOwnerSession();
    if (auth.error) return auth.error;

    const body = await req.json().catch(() => null);
    const parsed = createAdminSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Data admin tidak valid';
      return NextResponse.json({ success: false, error: firstIssue }, { status: 400 });
    }

    const { name, email, password, phone } = parsed.data;

    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { success: false, error: 'Email sudah terdaftar di sistem' },
        { status: 409 }
      );
    }

    const hashedPassword = await hash(password, 12);
    const createdAdmin = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
        phone: phone || null,
        role: 'ADMIN',
        emailVerified: new Date(),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ success: true, data: createdAdmin }, { status: 201 });
  } catch (error) {
    console.error('Owner create admin error:', error);
    return NextResponse.json(
      { success: false, error: 'Gagal membuat akun admin baru' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireOwnerSession } from '@/lib/owner-auth';

export const dynamic = 'force-dynamic';

const updateSettingsSchema = z.object({
  driverFeePerDay: z.number().int().min(0).max(5_000_000).optional(),
  latePenaltyPerHour: z.number().int().min(0).max(2_000_000).optional(),
  dpPercentage: z.number().int().min(10).max(100).optional(),
  toggleBankId: z.string().trim().min(1).optional(),
  newBank: z
    .object({
      bankName: z.string().trim().min(2).max(50),
      accountNumber: z.string().trim().min(5).max(30),
      accountName: z.string().trim().min(2).max(100),
    })
    .optional(),
});

export async function GET() {
  try {
    const auth = await requireOwnerSession();
    if (auth.error) return auth.error;

    const [settings, bankAccounts] = await Promise.all([
      prisma.setting.findMany({ orderBy: { key: 'asc' } }),
      prisma.bankAccount.findMany({ orderBy: { createdAt: 'asc' } }),
    ]);

    const settingsMap: Record<string, string> = {};
    for (const s of settings) {
      settingsMap[s.key] = s.value;
    }

    return NextResponse.json({
      success: true,
      data: {
        settings: settingsMap,
        bankAccounts,
      },
    });
  } catch (error) {
    console.error('Owner settings GET error:', error);
    return NextResponse.json(
      { success: false, error: 'Gagal memuat pengaturan bisnis' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireOwnerSession();
    if (auth.error) return auth.error;

    const body = await req.json().catch(() => null);
    const parsed = updateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Data pengaturan tidak valid';
      return NextResponse.json({ success: false, error: firstIssue }, { status: 400 });
    }

    const { driverFeePerDay, latePenaltyPerHour, dpPercentage, toggleBankId, newBank } = parsed.data;

    await prisma.$transaction(async (tx) => {
      const upserts: Array<{ key: string; value: string }> = [];
      if (driverFeePerDay !== undefined) {
        upserts.push({ key: 'DRIVER_FEE_PER_DAY', value: String(driverFeePerDay) });
      }
      if (latePenaltyPerHour !== undefined) {
        upserts.push({ key: 'LATE_PENALTY_PER_HOUR', value: String(latePenaltyPerHour) });
      }
      if (dpPercentage !== undefined) {
        upserts.push({ key: 'DP_PERCENTAGE', value: String(dpPercentage) });
      }

      for (const item of upserts) {
        await tx.setting.upsert({
          where: { key: item.key },
          update: { value: item.value },
          create: { key: item.key, value: item.value },
        });
      }

      if (toggleBankId) {
        const bank = await tx.bankAccount.findUnique({ where: { id: toggleBankId } });
        if (bank) {
          await tx.bankAccount.update({
            where: { id: toggleBankId },
            data: { isActive: !bank.isActive },
          });
        }
      }

      if (newBank) {
        await tx.bankAccount.create({
          data: {
            bankName: newBank.bankName,
            accountNumber: newBank.accountNumber,
            accountName: newBank.accountName,
            isActive: true,
          },
        });
      }
    });

    const [settings, bankAccounts] = await Promise.all([
      prisma.setting.findMany({ orderBy: { key: 'asc' } }),
      prisma.bankAccount.findMany({ orderBy: { createdAt: 'asc' } }),
    ]);

    const settingsMap: Record<string, string> = {};
    for (const s of settings) {
      settingsMap[s.key] = s.value;
    }

    return NextResponse.json({
      success: true,
      data: {
        settings: settingsMap,
        bankAccounts,
      },
    });
  } catch (error) {
    console.error('Owner settings PATCH error:', error);
    return NextResponse.json(
      { success: false, error: 'Gagal menyimpan pengaturan bisnis' },
      { status: 500 }
    );
  }
}

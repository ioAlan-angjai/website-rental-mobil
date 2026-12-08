import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireOwnerSession } from '@/lib/owner-auth';

export const dynamic = 'force-dynamic';

const updateStaffSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().max(25).nullable().optional(),
    role: z.enum(['ADMIN', 'USER']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Minimal satu field harus diubah',
  });

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  try {
    const auth = await requireOwnerSession();
    if (auth.error) return auth.error;

    const targetId = context.params.id;
    if (!targetId) {
      return NextResponse.json({ success: false, error: 'ID staff tidak valid' }, { status: 400 });
    }

    if (targetId === auth.owner.userId) {
      return NextResponse.json(
        { success: false, error: 'Owner tidak dapat mengubah role akun sendiri dari endpoint ini' },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = updateStaffSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Data update tidak valid';
      return NextResponse.json({ success: false, error: firstIssue }, { status: 400 });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, role: true },
    });

    if (!targetUser) {
      return NextResponse.json({ success: false, error: 'User tidak ditemukan' }, { status: 404 });
    }

    if (targetUser.role === 'OWNER') {
      return NextResponse.json(
        { success: false, error: 'Tidak dapat memodifikasi akun OWNER lain' },
        { status: 403 }
      );
    }

    const updated = await prisma.user.update({
      where: { id: targetId },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
        ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Owner staff PATCH error:', error);
    return NextResponse.json(
      { success: false, error: 'Gagal memperbarui data staff' },
      { status: 500 }
    );
  }
}

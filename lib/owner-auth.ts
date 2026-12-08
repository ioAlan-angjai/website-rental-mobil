import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';

export interface OwnerSessionResult {
  userId: string;
  email: string;
  name: string | null;
}

/**
 * Verifies that the current request belongs to an authenticated user
 * whose live database record still holds the OWNER role.
 */
export async function requireOwnerSession(): Promise<
  { owner: OwnerSessionResult; error?: never } | { owner?: never; error: NextResponse }
> {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as { id?: string; email?: string | null; role?: string } | undefined;

  if (!sessionUser?.email) {
    return {
      error: NextResponse.json(
        { success: false, error: 'Unauthorized: Silakan login terlebih dahulu' },
        { status: 401 }
      ),
    };
  }

  const dbUser = await prisma.user.findUnique({
    where: { email: sessionUser.email },
    select: { id: true, email: true, name: true, role: true },
  });

  if (!dbUser || dbUser.role !== 'OWNER') {
    return {
      error: NextResponse.json(
        { success: false, error: 'Forbidden: Akses khusus Owner' },
        { status: 403 }
      ),
    };
  }

  return {
    owner: {
      userId: dbUser.id,
      email: dbUser.email,
      name: dbUser.name,
    },
  };
}

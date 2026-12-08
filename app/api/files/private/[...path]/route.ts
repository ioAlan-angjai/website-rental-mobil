import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { readPrivateFile } from '@/lib/upload';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: { path: string[] } }
) {
  try {
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user as { id?: string; email?: string | null; role?: string } | undefined;

    if (!sessionUser?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const segments = params.path || [];
    if (segments.length !== 2) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const [subfolder, filename] = segments;
    if (!['documents', 'payments'].includes(subfolder) || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const targetUrl = `/api/files/private/${subfolder}/${filename}`;

    // Verify authorization: ADMIN/OWNER or the owning user
    const dbUser = await prisma.user.findUnique({
      where: { email: sessionUser.email },
      select: { id: true, role: true, ktpImage: true, simImage: true },
    });

    if (!dbUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const isPrivileged = dbUser.role === 'ADMIN' || dbUser.role === 'OWNER';

    if (!isPrivileged) {
      const ownsProfileDoc = dbUser.ktpImage === targetUrl || dbUser.simImage === targetUrl;

      let ownsBookingDoc = false;
      if (!ownsProfileDoc) {
        const bookingMatch = await prisma.booking.findFirst({
          where: {
            userId: dbUser.id,
            OR: [
              { ktpBookingImage: targetUrl },
              { simBookingImage: targetUrl },
              { payments: { some: { proofImage: targetUrl } } },
            ],
          },
          select: { id: true },
        });
        ownsBookingDoc = Boolean(bookingMatch);
      }

      if (!ownsProfileDoc && !ownsBookingDoc) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    const fileData = await readPrivateFile(subfolder, filename);
    if (!fileData) {
      return NextResponse.json({ error: 'File tidak ditemukan' }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(fileData.buffer), {
      status: 200,
      headers: {
        'Content-Type': fileData.mimeType,
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Private file proxy error:', error);
    return NextResponse.json({ error: 'Gagal memuat file' }, { status: 500 });
  }
}

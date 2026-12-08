import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';

export async function middleware(request: NextRequest) {
  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
  const { pathname } = request.nextUrl;

  // Protect owner API routes: must be logged in as OWNER
  if (pathname.startsWith('/api/owner')) {
    if (!token || token.role !== 'OWNER') {
      return NextResponse.json(
        { error: 'Akses Ditolak: Memerlukan Sesi Owner' },
        { status: token ? 403 : 401 }
      );
    }
  }

  // Protect owner page routes: must be logged in as OWNER
  if (pathname.startsWith('/owner') || pathname === '/owner') {
    if (!token || token.role !== 'OWNER') {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('callbackUrl', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  // Protect admin API routes: must be logged in as ADMIN
  if (pathname.startsWith('/api/admin')) {
    if (!token || token.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'Akses Ditolak: Memerlukan Sesi Admin' },
        { status: 401 }
      );
    }
  }

  // Protect admin page routes: must be logged in as ADMIN
  if (pathname.startsWith('/admin') || pathname === '/admin') {
    if (!token || token.role !== 'ADMIN') {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('callbackUrl', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  // Protect user routes: must be logged in (any role)
  const protectedUserRoutes = ['/account', '/riwayat-booking'];
  if (protectedUserRoutes.some((route) => pathname.startsWith(route) || pathname === route)) {
    if (!token) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('callbackUrl', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  // If already logged in as ADMIN or OWNER and trying to go to login, redirect to respective dashboard
  if (pathname === '/login' && token) {
    if (token.role === 'OWNER') {
      return NextResponse.redirect(new URL('/owner', request.url));
    }
    if (token.role === 'ADMIN') {
      return NextResponse.redirect(new URL('/admin', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/owner',
    '/owner/:path*',
    '/api/owner/:path*',
    '/admin',
    '/admin/:path*',
    '/api/admin/:path*',
    '/account',
    '/account/:path*',
    '/riwayat-booking',
    '/riwayat-booking/:path*',
    '/login',
    '/register',
  ],
};

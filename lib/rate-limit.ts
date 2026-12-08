import { NextRequest, NextResponse } from 'next/server';

interface RateLimitStore {
  [key: string]: { count: number; resetTime: number };
}

const store: RateLimitStore = {};

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return req.ip || 'unknown';
}

export interface RateLimitOptions {
  interval?: number;
  maxRequests?: number;
  prefix?: string;
  keyGenerator?: (req: NextRequest) => string;
}

export function createRateLimiter(options: RateLimitOptions = {}) {
  const {
    interval = 60000,
    maxRequests = 60,
    prefix = 'global',
    keyGenerator = getClientIp,
  } = options;

  return (req: NextRequest) => {
    const now = Date.now();

    // Prune expired keys occasionally to avoid unbounded memory growth
    const keys = Object.keys(store);
    if (keys.length > 500) {
      for (const k of keys) {
        if (now > store[k].resetTime) {
          delete store[k];
        }
      }
    }

    const key = `${prefix}:${keyGenerator(req)}`;

    if (!store[key] || now > store[key].resetTime) {
      store[key] = { count: 1, resetTime: now + interval };
      return null;
    }

    store[key].count++;

    if (store[key].count > maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((store[key].resetTime - now) / 1000));
      return NextResponse.json(
        { error: 'Terlalu banyak permintaan. Silakan coba lagi nanti.' },
        {
          status: 429,
          headers: { 'Retry-After': retryAfter.toString() },
        }
      );
    }

    return null;
  };
}

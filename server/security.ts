import type { NextFunction, Request, RequestHandler, Response } from 'express';

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: https:",
  "connect-src 'self' https://openrouter.ai https://api.freedompay.kz https://epay.bcc.kz",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  next();
}

export function stripPrototypePollution<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripPrototypePollution(item)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(key)) {
      continue;
    }
    clean[key] = stripPrototypePollution(val);
  }
  return clean as T;
}

export function sanitizeBodyMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = stripPrototypePollution(req.body);
  }
  next();
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 254) return false;
  return EMAIL_REGEX.test(trimmed);
}

export function validatePassword(password: string): { valid: boolean; error?: string } {
  if (typeof password !== 'string' || password.length < 6) {
    return { valid: false, error: 'Пароль должен содержать минимум 6 символов.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Пароль не может превышать 128 символов.' };
  }
  return { valid: true };
}

export interface RateLimiterOptions {
  windowMs: number;
  maxAttempts: number;
  message?: string;
  onBlocked?: (ip: string) => void;
}

export interface RateLimiterInstance {
  middleware: RequestHandler;
  getBlockedCount: () => number;
  reset: () => void;
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiterInstance {
  const {
    windowMs,
    maxAttempts,
    message = 'Слишком много запросов. Повторите попытку позже.',
    onBlocked,
  } = options;

  const hits = new Map<string, number[]>();
  let blockedCount = 0;

  const middleware: RequestHandler = (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || '127.0.0.1';
    const now = Date.now();
    const cutoff = now - windowMs;

    const existing = hits.get(ip) ?? [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= maxAttempts) {
      blockedCount += 1;
      hits.set(ip, recent);
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      onBlocked?.(ip);
      res.status(429).json({
        error: message,
        retryAfterSec,
      });
      return;
    }

    recent.push(now);
    hits.set(ip, recent);
    next();
  };

  return {
    middleware,
    getBlockedCount: () => blockedCount,
    reset: () => {
      hits.clear();
      blockedCount = 0;
    },
  };
}

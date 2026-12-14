import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { PublicUser, Tenant, UserAccount, UserRole } from '../src/types.js';

const TOKEN_SECRET = process.env.WIFIMIK_JWT_SECRET || 'wifimik-utel-saas-jwt-secret-2026-v1';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface AuthTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  tenantId: string | null;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: UserAccount;
}

export interface AuthStoreAccessor {
  users: UserAccount[];
  tenants: Tenant[];
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf-8');
}

function signHmac(data: string): string {
  return crypto.createHmac('sha256', TOKEN_SECRET).update(data).digest('base64url');
}

export function signAuthToken(user: Pick<UserAccount, 'id' | 'email' | 'role' | 'tenantId'>): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: AuthTokenPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    tenantId: user.tenantId,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signHmac(`${header}.${encodedPayload}`);
  return `${header}.${encodedPayload}.${signature}`;
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, encodedPayload, signature] = parts;
    const expectedSig = signHmac(`${header}.${encodedPayload}`);
    const sigBuf = Buffer.from(signature, 'utf-8');
    const expBuf = Buffer.from(expectedSig, 'utf-8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as AuthTokenPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!payload.sub || !payload.exp || payload.exp < now) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function sanitizeUser(user: UserAccount): PublicUser {
  const { passwordHash: _passwordHash, ...rest } = user;
  return rest;
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const queryToken = req.query.token;
  if (typeof queryToken === 'string' && queryToken.trim().length > 0) {
    return queryToken.trim();
  }
  return null;
}

export function createAuthMiddleware(getStore: () => AuthStoreAccessor) {
  function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Требуется авторизация. Выполните вход в систему.' });
      return;
    }

    const payload = verifyAuthToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Сессия недействительна или истекла. Выполните вход повторно.' });
      return;
    }

    const store = getStore();
    const user = store.users.find((u) => u.id === payload.sub);
    if (!user) {
      res.status(401).json({ error: 'Пользователь не найден.' });
      return;
    }

    if (user.status !== 'active') {
      res.status(403).json({ error: 'Учётная запись приостановлена администратором.' });
      return;
    }

    if (user.role !== 'superadmin') {
      const tenant = store.tenants.find((t) => t.id === user.tenantId);
      if (!tenant) {
        res.status(403).json({ error: 'Организация пользователя не найдена.' });
        return;
      }
      if (tenant.status !== 'active') {
        res.status(403).json({ error: 'Организация приостановлена. Обратитесь в поддержку utel.cc.' });
        return;
      }
    }

    req.authUser = user;
    next();
  }

  function requireSuperadmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    if (!req.authUser) {
      res.status(401).json({ error: 'Требуется авторизация.' });
      return;
    }
    if (req.authUser.role !== 'superadmin') {
      res.status(403).json({ error: 'Доступ запрещён: требуются права суперадминистратора.' });
      return;
    }
    next();
  }

  function resolveTenantId(req: AuthenticatedRequest): string | null {
    const user = req.authUser;
    if (!user) return null;
    const store = getStore();

    if (user.role === 'superadmin') {
      const headerTenant = req.header('x-tenant-id');
      const queryTenant = typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined;
      const requested = (headerTenant || queryTenant || '').trim();
      if (requested) {
        const exists = store.tenants.some((t) => t.id === requested);
        return exists ? requested : null;
      }
      return store.tenants[0]?.id ?? null;
    }

    return user.tenantId;
  }

  return {
    requireAuth,
    requireSuperadmin,
    resolveTenantId,
  };
}

import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';

export interface JsonResponse<T = any> {
  status: number;
  headers: Headers;
  body: T;
  rawText: string;
}

export interface TestServer {
  baseUrl: string;
  dbPath: string;
  request: <T = any>(
    endpoint: string,
    options?: {
      method?: string;
      token?: string;
      tenantId?: string;
      body?: unknown;
      headers?: Record<string, string>;
    }
  ) => Promise<JsonResponse<T>>;
  requestRaw: (
    endpoint: string,
    options?: {
      method?: string;
      token?: string;
      tenantId?: string;
      headers?: Record<string, string>;
    }
  ) => Promise<{ status: number; headers: Headers; buffer: Buffer }>;
  login: (
    email: string,
    password: string
  ) => Promise<{ token: string; user: any; tenant: any }>;
  close: () => Promise<void>;
}

export async function startTestServer(prefix = 'wifimik-test-'): Promise<TestServer> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dbPath = path.join(tempDir, 'data.json');
  const app = createApp(dbPath);
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function request<T = any>(
    endpoint: string,
    options: {
      method?: string;
      token?: string;
      tenantId?: string;
      body?: unknown;
      headers?: Record<string, string>;
    } = {}
  ): Promise<JsonResponse<T>> {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.body !== undefined && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.token) {
      headers['Authorization'] = `Bearer ${options.token}`;
    }
    if (options.tenantId) {
      headers['X-Tenant-Id'] = options.tenantId;
    }

    const res = await fetch(`${baseUrl}${endpoint}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const rawText = await res.text();
    let parsed: any = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = rawText;
    }

    return {
      status: res.status,
      headers: res.headers,
      body: parsed as T,
      rawText,
    };
  }

  async function requestRaw(
    endpoint: string,
    options: {
      method?: string;
      token?: string;
      tenantId?: string;
      headers?: Record<string, string>;
    } = {}
  ): Promise<{ status: number; headers: Headers; buffer: Buffer }> {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.token) {
      headers['Authorization'] = `Bearer ${options.token}`;
    }
    if (options.tenantId) {
      headers['X-Tenant-Id'] = options.tenantId;
    }

    const res = await fetch(`${baseUrl}${endpoint}`, {
      method: options.method ?? 'GET',
      headers,
    });

    const arrayBuf = await res.arrayBuffer();
    return {
      status: res.status,
      headers: res.headers,
      buffer: Buffer.from(arrayBuf),
    };
  }

  async function login(email: string, password: string) {
    const res = await request('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    if (res.status !== 200) {
      throw new Error(`Login failed for ${email}: HTTP ${res.status} ${res.rawText}`);
    }
    return res.body as { token: string; user: any; tenant: any };
  }

  async function close(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  return { baseUrl, dbPath, request, requestRaw, login, close };
}

import cors from 'cors';
import express from 'express';
import type { Express, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import type {
  AccountStatus,
  BillingTransaction,
  ConfigSnapshot,
  DeviceConfig,
  EquipmentRole,
  EquipmentVendor,
  MikroTikDevice,
  NetworkEquipment,
  PaymentMethod,
  PlanId,
  ProvisionScenario,
  SecurityStatusSummary,
  SuperadminOverview,
  Tenant,
  UserAccount,
  UserLanguage,
  UserRole,
  WifiAccessMode,
} from '../src/types.js';
import {
  createAuthMiddleware,
  hashPassword,
  sanitizeUser,
  signAuthToken,
  verifyPassword,
} from './auth.js';
import type { AuthenticatedRequest } from './auth.js';
import {
  disconnectMikroTikSession,
  generateProvisionScript,
  generateRouterOsBootstrapScript,
  getEquipmentSmartHints,
  PROVISION_SCENARIO_PRESETS,
  pushConfigToMikroTik,
  testMikroTikConnection,
  toSafeInt,
} from './mikrotik.js';
import {
  callOpenRouter,
  POPULAR_OPENROUTER_MODELS,
} from './openrouter.js';
import {
  createCheckoutSession,
  sanitizePaymentGateways,
  verifyPaymentSignature,
} from './payments.js';
import {
  createRateLimiter,
  isValidEmail,
  sanitizeBodyMiddleware,
  securityHeadersMiddleware,
  validatePassword,
} from './security.js';
import {
  buildTenantSummaries,
  createDefaultAlertSettings,
  createDefaultOpenRouterConfig,
  createDefaultSmsLedger,
  createStarterDeviceForTenant,
  getPublicOpenRouterSettings,
  loadDatabase,
  sanitizeAlertSettings,
  sanitizeTenant,
  saveDatabase,
} from './store.js';

const PORT = Number(process.env.PORT || 3001);

const VALID_ROLES: UserRole[] = ['superadmin', 'tenant_admin', 'operator'];
const VALID_LANGUAGES: UserLanguage[] = ['ru', 'en', 'kk', 'tr', 'es'];
const VALID_PAYMENT_METHODS: PaymentMethod[] = [
  'freedompay',
  'bcc',
  'kaspi',
  'card',
  'stripe',
  'invoice',
  'system',
];
const VALID_SCENARIOS: ProvisionScenario[] = ['cafe', 'park', 'mall', 'office'];
const VALID_ACCESS_MODES: WifiAccessMode[] = [
  'free_sms',
  'free_egov_osms',
  'paid_portal',
  'hybrid_freemium',
];
const VALID_EQUIPMENT_VENDORS: EquipmentVendor[] = [
  'ubiquiti',
  'tplink_omada',
  'ruijie',
  'keenetic',
  'cisco_aruba',
  'poe_switch',
  'cctv_pos',
  'other',
];
const VALID_EQUIPMENT_ROLES: EquipmentRole[] = ['ap', 'switch', 'cctv_pos', 'router'];

interface RequestWithRawBody extends Request {
  rawBody?: string;
}

function sanitizeDevice(device: MikroTikDevice): MikroTikDevice {
  return {
    ...device,
    equipment: Array.isArray(device.equipment) ? device.equipment : [],
    password: device.password ? '••••••••' : '',
  };
}

function generateInvoiceNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const rnd = Math.floor(1000 + Math.random() * 9000);
  return `INV-${y}-${rnd}`;
}

export function createApp(customDataFile?: string): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use(cors());
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as RequestWithRawBody).rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(sanitizeBodyMiddleware);

  const LOGIN_WINDOW_MS = 15 * 60 * 1000;
  const LOGIN_MAX_ATTEMPTS = 20;
  const REGISTER_MAX_ATTEMPTS = 20;

  const loginRateLimiter = createRateLimiter({
    windowMs: LOGIN_WINDOW_MS,
    maxAttempts: LOGIN_MAX_ATTEMPTS,
    message: 'Слишком много попыток входа. Повторите через 15 минут.',
  });
  const registerRateLimiter = createRateLimiter({
    windowMs: LOGIN_WINDOW_MS,
    maxAttempts: REGISTER_MAX_ATTEMPTS,
    message: 'Слишком много попыток регистрации. Повторите через 15 минут.',
  });

  const db = loadDatabase(customDataFile);
  const persist = () => saveDatabase(db, customDataFile);

  const { requireAuth, requireSuperadmin, resolveTenantId } = createAuthMiddleware(() => db);

  function getActiveTenant(req: AuthenticatedRequest, res: Response): Tenant | null {
    const tenantId = resolveTenantId(req);
    if (!tenantId) {
      res.status(404).json({ error: 'Организация не найдена.' });
      return null;
    }
    const tenant = db.tenants.find((t) => t.id === tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Организация не найдена.' });
      return null;
    }
    return tenant;
  }

  function findTenantDevice(deviceId: string, tenantId: string, res: Response): MikroTikDevice | null {
    const device = db.devices.find((d) => d.id === deviceId);
    if (!device) {
      res.status(404).json({ error: 'Устройство не найдено.' });
      return null;
    }
    if (device.tenantId !== tenantId) {
      res.status(403).json({ error: 'Доступ запрещён: устройство принадлежит другой организации.' });
      return null;
    }
    return device;
  }

  // ==================== PUBLIC ENDPOINTS ====================

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'utel.cc MikroTik SaaS Control Panel API',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/plans', (_req, res) => {
    res.json({ plans: db.plans });
  });

  // ==================== AUTH ENDPOINTS ====================

  app.post('/api/auth/register', registerRateLimiter.middleware, (req, res) => {
    const body = req.body ?? {};
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const name = String(body.name || '').trim();
    const orgName = String(body.orgName || body.organization || '').trim() || `${name} Wi-Fi`;
    const domain =
      String(body.domain || '').trim().toLowerCase() ||
      `${email.split('@')[0]?.replace(/[^a-z0-9-]/g, '') || 'wifi'}.utel.cc`;
    const language: UserLanguage = VALID_LANGUAGES.includes(body.language) ? body.language : 'ru';

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Укажите корректный email.' });
      return;
    }
    const pwdCheck = validatePassword(password);
    if (!pwdCheck.valid) {
      res.status(400).json({ error: pwdCheck.error });
      return;
    }
    if (!name) {
      res.status(400).json({ error: 'Укажите имя пользователя.' });
      return;
    }

    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'Пользователь с таким email уже зарегистрирован.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const suffix = Date.now().toString(36);
    const newTenant: Tenant = {
      id: `tenant-${suffix}`,
      name: orgName,
      domain,
      status: 'active',
      planId: 'trial',
      balanceKzt: 10000,
      createdAt: nowIso,
      alertSettings: createDefaultAlertSettings(email),
      smsLedger: createDefaultSmsLedger(2500),
      openrouter: createDefaultOpenRouterConfig(),
    };

    const newUser: UserAccount = {
      id: `user-${suffix}`,
      email,
      name,
      passwordHash: hashPassword(password),
      role: 'tenant_admin',
      tenantId: newTenant.id,
      status: 'active',
      language,
      createdAt: nowIso,
    };

    const starterDevice = createStarterDeviceForTenant(newTenant);
    const welcomeTx: BillingTransaction = {
      id: `tx-${suffix}`,
      tenantId: newTenant.id,
      type: 'admin_adjustment',
      amountKzt: 10000,
      paymentMethod: 'system',
      status: 'completed',
      description: 'Стартовый баланс при регистрации (Trial)',
      invoiceNumber: generateInvoiceNumber(),
      createdAt: nowIso,
    };

    db.tenants.push(newTenant);
    db.users.push(newUser);
    db.devices.push(starterDevice);
    db.transactions.unshift(welcomeTx);
    persist();

    const token = signAuthToken(newUser);
    res.status(201).json({
      token,
      user: sanitizeUser(newUser),
      tenant: sanitizeTenant(newTenant),
    });
  });

  app.post('/api/auth/login', loginRateLimiter.middleware, (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      res.status(400).json({ error: 'Укажите email и пароль.' });
      return;
    }

    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Неверный email или пароль.' });
      return;
    }

    if (user.status !== 'active') {
      res.status(403).json({ error: 'Учётная запись приостановлена администратором.' });
      return;
    }

    let tenant: Tenant | undefined;
    if (user.tenantId) {
      tenant = db.tenants.find((t) => t.id === user.tenantId);
      if (!tenant || tenant.status !== 'active') {
        res.status(403).json({ error: 'Организация приостановлена. Обратитесь в поддержку utel.cc.' });
        return;
      }
    } else if (user.role === 'superadmin') {
      tenant = db.tenants[0];
    }

    const token = signAuthToken(user);
    res.json({
      token,
      user: sanitizeUser(user),
      tenant: tenant ? sanitizeTenant(tenant) : null,
    });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const tenantId = resolveTenantId(req);
    const tenant = tenantId ? db.tenants.find((t) => t.id === tenantId) : undefined;
    res.json({
      user: sanitizeUser(user),
      tenant: tenant ? sanitizeTenant(tenant) : null,
    });
  });

  app.patch('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    if (typeof body.name === 'string' && body.name.trim()) {
      user.name = body.name.trim();
    }
    if (VALID_LANGUAGES.includes(body.language)) {
      user.language = body.language;
    }
    persist();
    res.json({ user: sanitizeUser(user) });
  });

  // ==================== TENANT-SCOPED STATE ====================

  app.get('/api/state', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const tenantDevices = db.devices
      .filter((d) => d.tenantId === tenant.id)
      .map(sanitizeDevice);
    const tenantSessions = db.activeSessions.filter((s) => s.tenantId === tenant.id);
    const tenantAudit = db.auditLogs.filter((a) => a.tenantId === tenant.id);
    const tenantSnapshots = db.snapshots
      .filter((s) => s.tenantId === tenant.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const tenantTransactions = db.transactions
      .filter((t) => t.tenantId === tenant.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({
      user: sanitizeUser(user),
      tenant: sanitizeTenant(tenant),
      plans: db.plans,
      devices: tenantDevices,
      activeSessions: tenantSessions,
      auditLogs: tenantAudit,
      smsLedger: tenant.smsLedger,
      snapshots: tenantSnapshots,
      transactions: tenantTransactions,
      openrouter: getPublicOpenRouterSettings(tenant),
      popularModels: POPULAR_OPENROUTER_MODELS,
      paymentGateways: sanitizePaymentGateways(db.paymentGateways),
      ...(user.role === 'superadmin' ? { tenants: buildTenantSummaries(db) } : {}),
    });
  });

  // ==================== DEVICES (TENANT-SCOPED) ====================

  app.post('/api/devices/test', requireAuth, async (req: AuthenticatedRequest, res) => {
    const {
      host,
      port = 443,
      protocol = 'https',
      username = 'admin',
      password = '',
      mode = 'demo',
    } = req.body ?? {};
    if (!host) {
      res.status(400).json({ reachable: false, message: 'Укажите IP-адрес или хост MikroTik.' });
      return;
    }
    const result = await testMikroTikConnection({
      host: String(host).trim(),
      port: Number(port) || 443,
      protocol: protocol === 'http' ? 'http' : 'https',
      username: String(username),
      password: String(password),
      mode: mode === 'live' ? 'live' : 'demo',
    });
    res.json(result);
  });

  app.post('/api/devices', requireAuth, async (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const plan = db.plans.find((p) => p.id === tenant.planId);
    const existingCount = db.devices.filter((d) => d.tenantId === tenant.id).length;
    if (plan && existingCount >= plan.maxDevices) {
      res.status(403).json({
        error: `Достигнут лимит устройств тарифа «${plan.name}» (${plan.maxDevices}). Перейдите на более высокий тариф в разделе Биллинг.`,
      });
      return;
    }

    const body = req.body ?? {};
    const name = String(body.name || '').trim();
    const host = String(body.host || '').trim();
    if (!name || !host) {
      res.status(400).json({ error: 'Укажите название объекта и IP/хост MikroTik.' });
      return;
    }

    const id = `dev-${Date.now().toString(36)}`;
    const architecture = body.architecture === 'hardware' ? 'hardware' : 'chr';
    const mode = body.mode === 'live' ? 'live' : 'demo';
    const port = Number(body.port) || 443;
    const protocol = body.protocol === 'http' ? 'http' : 'https';
    const portalDomain = String(body.portalDomain || `wifi-${id.slice(-4)}.kz`).trim();
    const guestVlanId = Number(body.guestVlanId) || 100;
    const mgmtVlanId = Number(body.mgmtVlanId) || 10;

    const testResult = await testMikroTikConnection({
      host,
      port,
      protocol,
      username: String(body.username || 'admin'),
      password: String(body.password || ''),
      mode,
    });

    const newDevice: MikroTikDevice = {
      id,
      tenantId: tenant.id,
      name,
      location: String(body.location || 'г. Павлодар, РК').trim(),
      architecture,
      model:
        String(body.model || '').trim() ||
        (architecture === 'chr' ? 'Сервер с MikroTik CHR (3×NIC)' : 'MikroTik CCR2004 / RB5009'),
      host,
      port,
      protocol,
      username: String(body.username || 'admin').trim(),
      password: String(body.password || ''),
      mode,
      wireguardIp: String(body.wireguardIp || `10.14.254.${20 + db.devices.length}`).trim(),
      wireguardStatus: testResult.reachable ? 'connected' : 'disconnected',
      portalDomain,
      sslValidUntil: '2027-12-31',
      status: testResult.reachable ? 'online' : 'offline',
      routerOsVersion: testResult.routerOsVersion || '7.18.2 (stable)',
      uptime: testResult.uptime || '0d 00h 05m',
      cpuLoad: testResult.cpuLoad ?? 12,
      memoryUsedMb: testResult.memoryUsedMb ?? 380,
      memoryTotalMb: testResult.memoryTotalMb ?? 2048,
      wanRxMbps: mode === 'demo' ? 48.5 : 0,
      wanTxMbps: mode === 'demo' ? 14.2 : 0,
      activeUsers: mode === 'demo' ? 24 : 0,
      dau: mode === 'demo' ? 210 : 0,
      wau: mode === 'demo' ? 1140 : 0,
      mau: mode === 'demo' ? 4200 : 0,
      avgSessionMin: 32,
      lastSync: new Date().toISOString(),
      trafficHistory: [
        { time: '14:00', rxMbps: 22, txMbps: 6, users: 11 },
        { time: '15:00', rxMbps: 34, txMbps: 9, users: 16 },
        { time: '16:00', rxMbps: 41, txMbps: 12, users: 20 },
        { time: '17:00', rxMbps: 49, txMbps: 14, users: 24 },
      ],
      accessPoints: [
        {
          id: 'AP-01',
          name: 'Точка доступа №1 · Входная группа',
          zone: 'Зона 1 · Вход',
          switchName: 'PoE-SW-1',
          status: 'online',
          clients: mode === 'demo' ? 14 : 0,
          loadPercent: mode === 'demo' ? 28 : 0,
          poeWatts: 10.4,
          uptime: '1d 02h',
        },
        {
          id: 'AP-02',
          name: 'Точка доступа №2 · Основная зона',
          zone: 'Зона 2 · Центр',
          switchName: 'PoE-SW-1',
          status: 'online',
          clients: mode === 'demo' ? 10 : 0,
          loadPercent: mode === 'demo' ? 20 : 0,
          poeWatts: 9.8,
          uptime: '1d 02h',
        },
      ],
      equipment: [],
      config: {
        hotspot: {
          rateLimitDownMbps: 15,
          rateLimitUpMbps: 10,
          sessionTimeoutMin: 120,
          idleTimeoutMin: 20,
          sharedUsers: 1,
          autoLoginDisabled: true,
          accessMode: VALID_ACCESS_MODES.includes(body.accessMode) ? body.accessMode : 'free_sms',
        },
        vlan: {
          guestVlanId,
          guestSubnet: `10.${guestVlanId}.0.0/21`,
          dhcpPool: `10.${guestVlanId}.0.20-10.${guestVlanId}.7.250`,
          mgmtVlanId,
          l2ClientIsolation: true,
          arpProtection: true,
          radiusServerIp: '10.14.10.20',
          coaPort: 3799,
        },
        walledGarden: [
          {
            id: `wg-${Date.now()}-1`,
            dstHost: portalDomain,
            comment: 'Домен Captive Portal (TLS 1.3)',
            enabled: true,
          },
          {
            id: `wg-${Date.now()}-2`,
            dstHost: 'utel.cc',
            comment: 'Сервисы utel.cc',
            enabled: true,
          },
        ],
        blacklist: [
          {
            id: `bl-${Date.now()}-1`,
            domain: 'rutracker.org',
            category: 'Торренты / P2P',
            comment: 'Защита канала',
            enabled: true,
          },
        ],
        portal: {
          title: `${name.toUpperCase()} · FREE WI-FI`,
          subtitle: 'Вход в интернет по Приказу № 322/НҚ РК',
          promoTitle: 'Новости, афиша и сервисы объекта',
          promoDurationSec: 5,
          egovOptionEnabled: Boolean(body.egovOptionEnabled),
          showPosterBtn: true,
          showMapBtn: true,
          showServicesBtn: true,
          impressions: 0,
          clicks: 0,
        },
        rawScript: '',
      },
    };

    newDevice.config.rawScript = generateRouterOsBootstrapScript(newDevice);
    db.devices.push(newDevice);
    persist();

    res.status(201).json({
      device: sanitizeDevice(newDevice),
      connectionTest: testResult,
    });
  });

  app.delete('/api/devices/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const device = findTenantDevice(String(req.params.id), tenant.id, res);
    if (!device) return;

    const idx = db.devices.findIndex((d) => d.id === device.id);
    if (idx !== -1) {
      db.devices.splice(idx, 1);
    }
    db.activeSessions = db.activeSessions.filter((s) => s.deviceId !== device.id);
    db.snapshots = db.snapshots.filter((s) => s.deviceId !== device.id);
    persist();
    res.json({ ok: true });
  });

  app.post('/api/devices/:id/sync', requireAuth, async (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const device = findTenantDevice(String(req.params.id), tenant.id, res);
    if (!device) return;

    if (device.mode === 'live') {
      const result = await testMikroTikConnection({
        host: device.host,
        port: device.port,
        protocol: device.protocol,
        username: device.username,
        password: device.password || '',
        mode: 'live',
      });
      device.status = result.reachable ? 'online' : 'offline';
      device.wireguardStatus = result.reachable ? 'connected' : 'disconnected';
      if (result.cpuLoad !== undefined) device.cpuLoad = result.cpuLoad;
      if (result.memoryUsedMb !== undefined) device.memoryUsedMb = result.memoryUsedMb;
      if (result.memoryTotalMb !== undefined) device.memoryTotalMb = result.memoryTotalMb;
      if (result.uptime) device.uptime = result.uptime;
      if (result.routerOsVersion) device.routerOsVersion = result.routerOsVersion;
      device.lastSync = new Date().toISOString();
      persist();
      res.json({ device: sanitizeDevice(device), syncMessage: result.message });
      return;
    }

    const delta = Math.round((Math.random() - 0.45) * 14);
    device.cpuLoad = Math.max(8, Math.min(86, device.cpuLoad + Math.round((Math.random() - 0.5) * 6)));
    device.wanRxMbps = Math.max(20, Number((device.wanRxMbps + delta).toFixed(1)));
    device.wanTxMbps = Math.max(8, Number((device.wanTxMbps + delta * 0.25).toFixed(1)));
    device.activeUsers = Math.max(5, device.activeUsers + Math.round((Math.random() - 0.45) * 8));
    const now = new Date();
    const label = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    device.trafficHistory = [
      ...device.trafficHistory.slice(-7),
      {
        time: label,
        rxMbps: Math.round(device.wanRxMbps),
        txMbps: Math.round(device.wanTxMbps),
        users: device.activeUsers,
      },
    ];
    device.lastSync = now.toISOString();
    persist();

    res.json({
      device: sanitizeDevice(device),
      syncMessage: `Телеметрия ${device.name} обновлена (${label}).`,
    });
  });

  app.put('/api/devices/:id/config', requireAuth, async (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const device = findTenantDevice(String(req.params.id), tenant.id, res);
    if (!device) return;

    const { config, section = 'all', regenerateScript = true } = (req.body ?? {}) as {
      config?: Partial<DeviceConfig>;
      section?: string;
      regenerateScript?: boolean;
    };

    const mergedHotspot = { ...device.config.hotspot, ...(config?.hotspot || {}) };
    const mergedVlan = { ...device.config.vlan, ...(config?.vlan || {}) };

    device.config = {
      ...device.config,
      ...(config || {}),
      hotspot: {
        ...mergedHotspot,
        rateLimitDownMbps: toSafeInt(mergedHotspot.rateLimitDownMbps, device.config.hotspot.rateLimitDownMbps, 1, 10000),
        rateLimitUpMbps: toSafeInt(mergedHotspot.rateLimitUpMbps, device.config.hotspot.rateLimitUpMbps, 1, 10000),
        sessionTimeoutMin: toSafeInt(mergedHotspot.sessionTimeoutMin, device.config.hotspot.sessionTimeoutMin, 1, 43200),
        idleTimeoutMin: toSafeInt(mergedHotspot.idleTimeoutMin, device.config.hotspot.idleTimeoutMin, 1, 1440),
        sharedUsers: toSafeInt(mergedHotspot.sharedUsers, device.config.hotspot.sharedUsers, 1, 100),
        ...(mergedHotspot.paidTariffKzt !== undefined
          ? { paidTariffKzt: toSafeInt(mergedHotspot.paidTariffKzt, 500, 0, 10000000) }
          : {}),
        ...(mergedHotspot.paidDurationHours !== undefined
          ? { paidDurationHours: toSafeInt(mergedHotspot.paidDurationHours, 24, 1, 720) }
          : {}),
        ...(mergedHotspot.freePromoMinutes !== undefined
          ? { freePromoMinutes: toSafeInt(mergedHotspot.freePromoMinutes, 15, 1, 1440) }
          : {}),
      },
      vlan: {
        ...mergedVlan,
        guestVlanId: toSafeInt(mergedVlan.guestVlanId, device.config.vlan.guestVlanId, 1, 4094),
        mgmtVlanId: toSafeInt(mergedVlan.mgmtVlanId, device.config.vlan.mgmtVlanId, 1, 4094),
        coaPort: toSafeInt(mergedVlan.coaPort, device.config.vlan.coaPort, 1, 65535),
      },
      portal: { ...device.config.portal, ...(config?.portal || {}) },
      walledGarden: config?.walledGarden ?? device.config.walledGarden,
      blacklist: config?.blacklist ?? device.config.blacklist,
      rawScript: config?.rawScript ?? device.config.rawScript,
    };

    if (regenerateScript && section !== 'rawScript') {
      device.config.rawScript = generateRouterOsBootstrapScript(device);
    }

    const pushResult = await pushConfigToMikroTik(device, section);
    device.lastSync = new Date().toISOString();
    persist();

    res.json({
      device: sanitizeDevice(device),
      pushResult,
    });
  });

  // ==================== CONFIG SNAPSHOTS ====================

  app.post('/api/devices/:id/snapshots', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const device = findTenantDevice(String(req.params.id), tenant.id, res);
    if (!device) return;

    const label =
      String(req.body?.label || '').trim() ||
      `Снимок ${new Date().toISOString().replace('T', ' ').slice(0, 16)}`;

    const snapshot: ConfigSnapshot = {
      id: `snap-${Date.now().toString(36)}`,
      tenantId: tenant.id,
      deviceId: device.id,
      createdAt: new Date().toISOString(),
      createdBy: req.authUser!.email,
      label,
      config: structuredClone(device.config),
    };

    db.snapshots.unshift(snapshot);
    persist();

    res.status(201).json({ snapshot });
  });

  app.post('/api/devices/:id/snapshots/:snapId/restore', requireAuth, async (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const device = findTenantDevice(String(req.params.id), tenant.id, res);
    if (!device) return;

    const snapId = String(req.params.snapId);
    const snapshot = db.snapshots.find((s) => s.id === snapId && s.deviceId === device.id);
    if (!snapshot) {
      res.status(404).json({ error: 'Снимок конфигурации не найден.' });
      return;
    }
    if (snapshot.tenantId !== tenant.id) {
      res.status(403).json({ error: 'Доступ запрещён: снимок принадлежит другой организации.' });
      return;
    }

    device.config = structuredClone(snapshot.config);
    const pushResult = await pushConfigToMikroTik(device, 'all');
    device.lastSync = new Date().toISOString();
    persist();

    res.json({
      device: sanitizeDevice(device),
      snapshot,
      pushResult,
    });
  });

  // ==================== 1-CLICK AUTO-PROVISIONING SCRIPT ====================

  app.post('/api/devices/:id/provision-script', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const device = findTenantDevice(String(req.params.id), tenant.id, res);
    if (!device) return;

    const rawScenario = String(req.body?.scenario || 'cafe').toLowerCase() as ProvisionScenario;
    const scenario: ProvisionScenario = VALID_SCENARIOS.includes(rawScenario) ? rawScenario : 'cafe';
    const rawAccessMode = req.body?.accessMode as WifiAccessMode | undefined;
    const accessMode: WifiAccessMode | undefined =
      rawAccessMode && VALID_ACCESS_MODES.includes(rawAccessMode) ? rawAccessMode : undefined;
    const applyToDevice = Boolean(req.body?.applyToDevice);

    const result = generateProvisionScript(device, scenario, accessMode);

    if (applyToDevice) {
      const preset = PROVISION_SCENARIO_PRESETS[scenario];
      device.config.hotspot.rateLimitDownMbps = preset.rateLimitDownMbps;
      device.config.hotspot.rateLimitUpMbps = preset.rateLimitUpMbps;
      device.config.hotspot.sessionTimeoutMin = preset.sessionTimeoutMin;
      device.config.hotspot.idleTimeoutMin = preset.idleTimeoutMin;
      device.config.hotspot.autoLoginDisabled = true;
      device.config.hotspot.accessMode = result.summary.accessMode ?? preset.defaultAccessMode;
      device.config.vlan.guestVlanId = preset.guestVlanId;
      device.config.vlan.guestSubnet = `10.${preset.guestVlanId}.0.0/21`;
      device.config.vlan.dhcpPool = `10.${preset.guestVlanId}.0.20-10.${preset.guestVlanId}.7.250`;
      device.config.vlan.l2ClientIsolation = preset.l2ClientIsolation;
      device.config.portal.egovOptionEnabled =
        preset.egovOptionEnabled || device.config.hotspot.accessMode === 'free_egov_osms';
      device.config.rawScript = result.rscScript;
      device.lastSync = new Date().toISOString();
      persist();
    }

    res.json(result);
  });

  // ==================== EXTRA EQUIPMENT & SMART ADVISOR ====================

  app.post('/api/equipment/hints', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const rawVendor = String(body.vendor || 'other') as EquipmentVendor;
    const vendor: EquipmentVendor = VALID_EQUIPMENT_VENDORS.includes(rawVendor)
      ? rawVendor
      : 'other';
    const rawRole = String(body.role || 'ap') as EquipmentRole;
    const role: EquipmentRole = VALID_EQUIPMENT_ROLES.includes(rawRole) ? rawRole : 'ap';
    const guestVlanId = Number(body.guestVlanId) > 0 ? Math.round(Number(body.guestVlanId)) : 100;
    const mgmtVlanId = Number(body.mgmtVlanId) > 0 ? Math.round(Number(body.mgmtVlanId)) : 10;

    const hints = getEquipmentSmartHints(vendor, role, guestVlanId, mgmtVlanId);
    res.json({
      vendor,
      role,
      guestVlanId,
      mgmtVlanId,
      hints,
    });
  });

  app.post('/api/devices/:id/equipment', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const device = findTenantDevice(String(req.params.id), tenant.id, res);
    if (!device) return;

    const body = req.body ?? {};
    const name = String(body.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Укажите название оборудования.' });
      return;
    }

    const rawVendor = String(body.vendor || 'other') as EquipmentVendor;
    const vendor: EquipmentVendor = VALID_EQUIPMENT_VENDORS.includes(rawVendor)
      ? rawVendor
      : 'other';
    const rawRole = String(body.role || (vendor === 'cctv_pos' ? 'cctv_pos' : vendor === 'poe_switch' ? 'switch' : 'ap')) as EquipmentRole;
    const role: EquipmentRole = VALID_EQUIPMENT_ROLES.includes(rawRole) ? rawRole : 'ap';

    const guestVlanId = device.config.vlan.guestVlanId || 100;
    const mgmtVlanId = device.config.vlan.mgmtVlanId || 10;
    const defaultVlanId = role === 'cctv_pos' || role === 'switch' ? mgmtVlanId : guestVlanId;
    const vlanId = Number(body.vlanId) > 0 ? Math.round(Number(body.vlanId)) : defaultVlanId;
    const ipAddress = typeof body.ipAddress === 'string' && body.ipAddress.trim()
      ? body.ipAddress.trim()
      : undefined;

    const equipmentItem: NetworkEquipment = {
      id: `eq-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
      vendor,
      name,
      role,
      ...(ipAddress ? { ipAddress } : {}),
      vlanId,
      hints: getEquipmentSmartHints(vendor, role, guestVlanId, mgmtVlanId),
    };

    if (!Array.isArray(device.equipment)) {
      device.equipment = [];
    }
    device.equipment.push(equipmentItem);
    persist();

    res.status(201).json({
      equipment: equipmentItem,
      device: sanitizeDevice(device),
    });
  });

  app.delete('/api/devices/:id/equipment/:eqId', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const device = findTenantDevice(String(req.params.id), tenant.id, res);
    if (!device) return;

    const eqId = String(req.params.eqId);
    if (!Array.isArray(device.equipment)) {
      device.equipment = [];
    }
    const idx = device.equipment.findIndex((item) => item.id === eqId);
    if (idx === -1) {
      res.status(404).json({ error: 'Оборудование не найдено.' });
      return;
    }

    device.equipment.splice(idx, 1);
    persist();

    res.json({
      ok: true,
      device: sanitizeDevice(device),
    });
  });

  // ==================== SESSIONS (TENANT-SCOPED) ====================

  app.post('/api/sessions/:id/disconnect', requireAuth, async (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const sessionId = String(req.params.id);
    const idx = db.activeSessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) {
      res.status(404).json({ error: 'Сессия не найдена.' });
      return;
    }

    const session = db.activeSessions[idx];
    if (session.tenantId !== tenant.id) {
      res.status(403).json({ error: 'Доступ запрещён: сессия принадлежит другой организации.' });
      return;
    }

    const device = db.devices.find((d) => d.id === session.deviceId && d.tenantId === tenant.id);
    const result = device
      ? await disconnectMikroTikSession(device, session.ipAddress)
      : { ok: true, message: 'Сессия завершена.' };

    db.activeSessions.splice(idx, 1);
    if (device && device.activeUsers > 0) {
      device.activeUsers -= 1;
    }

    const auditEntry = db.auditLogs.find(
      (a) =>
        a.tenantId === tenant.id &&
        a.macAddress === session.macAddress &&
        a.endedAt === 'Активна'
    );
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
    if (auditEntry) {
      auditEntry.endedAt = `${nowStr} (CoA)`;
    }

    persist();
    res.json({ ok: true, message: result.message });
  });

  // ==================== AUDIT EXPORT (TENANT-SCOPED, SUPPORTS ?token=) ====================

  app.get('/api/audit/export', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
    const query = String(req.query.q || '').trim().toLowerCase();
    const method = String(req.query.method || 'all');
    const deviceId = String(req.query.deviceId || 'all');

    const filtered = db.auditLogs.filter((entry) => {
      if (entry.tenantId !== tenant.id) return false;
      if (method !== 'all' && entry.authMethod !== method) return false;
      if (deviceId !== 'all' && entry.deviceId !== deviceId) return false;
      if (!query) return true;
      return (
        entry.phoneOrIin.toLowerCase().includes(query) ||
        entry.macAddress.toLowerCase().includes(query) ||
        entry.ipAddress.toLowerCase().includes(query) ||
        entry.apId.toLowerCase().includes(query) ||
        entry.apZone.toLowerCase().includes(query) ||
        entry.deviceName.toLowerCase().includes(query)
      );
    });

    const rows = filtered.map((e) => ({
      'Объект': e.deviceName,
      'Телефон / ИИН': e.phoneOrIin,
      'Начало сессии': e.startedAt,
      'Конец сессии': e.endedAt,
      'MAC-адрес': e.macAddress,
      'IP-адрес': e.ipAddress,
      'Точка доступа (AP)': `${e.apId} (${e.apZone})`,
      'Способ входа': e.authMethod,
    }));

    if (format === 'xlsx') {
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Аудит 322-НК');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="utel_audit_322nk.xlsx"');
      res.send(buf);
      return;
    }

    const headers = [
      'Объект',
      'Телефон / ИИН',
      'Начало сессии',
      'Конец сессии',
      'MAC-адрес',
      'IP-адрес',
      'Точка доступа (AP)',
      'Способ входа',
    ];
    const csvLines = [
      headers.join(';'),
      ...rows.map((r) =>
        headers
          .map((h) => `"${String(r[h as keyof typeof r] ?? '').replace(/"/g, '""')}"`)
          .join(';')
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="utel_audit_322nk.csv"');
    res.send('\uFEFF' + csvLines.join('\n'));
  });

  // ==================== SMS & BILLING (TENANT-SCOPED) ====================

  app.post('/api/sms/topup', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const amount = Number(req.body?.amountKzt || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Укажите корректную сумму пополнения в тенге.' });
      return;
    }
    const rounded = Math.round(amount);
    tenant.smsLedger.balanceKzt += rounded;
    const tx: BillingTransaction = {
      id: `tx-${Date.now().toString(36)}`,
      tenantId: tenant.id,
      type: 'topup',
      amountKzt: rounded,
      paymentMethod: 'kaspi',
      status: 'completed',
      description: `Прямое пополнение SMS-кошелька (+${rounded} ₸)`,
      invoiceNumber: generateInvoiceNumber(),
      createdAt: new Date().toISOString(),
    };
    db.transactions.unshift(tx);
    persist();
    res.json({ smsLedger: tenant.smsLedger, transaction: tx });
  });

  app.post('/api/billing/topup', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const amount = Number(req.body?.amountKzt || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Укажите сумму пополнения больше 0 ₸.' });
      return;
    }

    const rawMethod = String(req.body?.paymentMethod || 'kaspi') as PaymentMethod;
    const paymentMethod: PaymentMethod = VALID_PAYMENT_METHODS.includes(rawMethod) ? rawMethod : 'kaspi';
    const rounded = Math.round(amount);
    tenant.balanceKzt += rounded;

    const methodLabels: Record<PaymentMethod, string> = {
      freedompay: 'Freedom Pay',
      bcc: 'Банк ЦентрКредит (БЦК)',
      kaspi: 'Kaspi Pay',
      card: 'Банковская карта',
      stripe: 'Stripe',
      invoice: 'Счёт на оплату (B2B)',
      system: 'Системное зачисление',
    };

    const transaction: BillingTransaction = {
      id: `tx-${Date.now().toString(36)}`,
      tenantId: tenant.id,
      type: 'topup',
      amountKzt: rounded,
      paymentMethod,
      status: 'completed',
      description: `Пополнение баланса (${methodLabels[paymentMethod]})`,
      invoiceNumber: generateInvoiceNumber(),
      createdAt: new Date().toISOString(),
    };
    db.transactions.unshift(transaction);
    persist();

    res.json({
      tenant: sanitizeTenant(tenant),
      transaction,
    });
  });

  app.post('/api/billing/checkout', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const amount = Number(req.body?.amountKzt || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Укажите сумму пополнения больше 0 ₸.' });
      return;
    }

    const rawGateway = String(req.body?.gateway || req.body?.paymentMethod || 'freedompay') as PaymentMethod;
    if (!VALID_PAYMENT_METHODS.includes(rawGateway) || rawGateway === 'system') {
      res.status(400).json({ error: 'Укажите поддерживаемый платёжный шлюз (freedompay, bcc, kaspi, card, stripe, invoice).' });
      return;
    }

    if (rawGateway === 'freedompay' && !db.paymentGateways.freedompay.enabled) {
      res.status(400).json({ error: 'Шлюз Freedom Pay временно отключён администратором.' });
      return;
    }
    if (rawGateway === 'bcc' && !db.paymentGateways.bcc.enabled) {
      res.status(400).json({ error: 'Шлюз Банк ЦентрКредит (БЦК) временно отключён администратором.' });
      return;
    }

    const rounded = Math.round(amount);
    const invoiceNumber = generateInvoiceNumber();
    const isTestMode =
      rawGateway === 'freedompay'
        ? db.paymentGateways.freedompay.testMode
        : rawGateway === 'bcc'
          ? db.paymentGateways.bcc.testMode
          : true;
    const confirmImmediately = Boolean(req.body?.confirmImmediately) && isTestMode;
    const status: 'pending' | 'completed' = confirmImmediately ? 'completed' : 'pending';

    const session = createCheckoutSession({
      gateway: rawGateway,
      tenantId: tenant.id,
      amountKzt: rounded,
      invoiceNumber,
      gateways: db.paymentGateways,
      status,
    });

    const gatewayLabels: Record<PaymentMethod, string> = {
      freedompay: 'Freedom Pay',
      bcc: 'Банк ЦентрКредит (БЦК)',
      kaspi: 'Kaspi Pay',
      card: 'Банковская карта',
      stripe: 'Stripe',
      invoice: 'Счёт на оплату (B2B)',
      system: 'Система',
    };

    const transaction: BillingTransaction = {
      id: session.paymentId,
      tenantId: tenant.id,
      type: 'topup',
      amountKzt: rounded,
      paymentMethod: rawGateway,
      status,
      description: `Пополнение через ${gatewayLabels[rawGateway]} (${invoiceNumber})`,
      invoiceNumber,
      createdAt: session.createdAt,
    };

    if (status === 'completed') {
      tenant.balanceKzt += rounded;
    }

    db.transactions.unshift(transaction);
    persist();

    res.status(201).json({
      session,
      transaction,
      tenant: sanitizeTenant(tenant),
    });
  });

  app.post('/api/billing/checkout/:paymentId/confirm', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const paymentId = String(req.params.paymentId);
    const tx = db.transactions.find(
      (t) => t.id === paymentId || t.invoiceNumber === paymentId
    );
    if (!tx) {
      res.status(404).json({ error: 'Платёжная сессия не найдена.' });
      return;
    }
    if (tx.tenantId !== tenant.id) {
      res.status(403).json({ error: 'Доступ запрещён: платёж принадлежит другой организации.' });
      return;
    }

    if (tx.paymentMethod === 'freedompay' && !db.paymentGateways.freedompay.testMode) {
      res.status(400).json({ error: 'Ручное подтверждение доступно только в Sandbox-режиме Freedom Pay.' });
      return;
    }
    if (tx.paymentMethod === 'bcc' && !db.paymentGateways.bcc.testMode) {
      res.status(400).json({ error: 'Ручное подтверждение доступно только в Sandbox-режиме БЦК.' });
      return;
    }

    if (tx.status === 'completed') {
      res.json({
        ok: true,
        alreadyCompleted: true,
        transaction: tx,
        tenant: sanitizeTenant(tenant),
      });
      return;
    }

    tx.status = 'completed';
    tenant.balanceKzt += tx.amountKzt;
    persist();

    res.json({
      ok: true,
      alreadyCompleted: false,
      transaction: tx,
      tenant: sanitizeTenant(tenant),
    });
  });

  function handleGatewayWebhook(gateway: 'freedompay' | 'bcc') {
    return (req: Request, res: Response) => {
      const signature = req.header('x-signature');
      const secret =
        gateway === 'freedompay'
          ? db.paymentGateways.freedompay.secretKey
          : db.paymentGateways.bcc.secretKey;

      const rawBody = (req as RequestWithRawBody).rawBody;
      const verified =
        (rawBody !== undefined && verifyPaymentSignature(rawBody, signature, secret)) ||
        verifyPaymentSignature((req.body ?? {}) as Record<string, unknown>, signature, secret);

      if (!verified) {
        res.status(401).json({
          error: 'Недействительная или отсутствующая HMAC-SHA256 подпись (X-Signature).',
        });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const lookupId = String(body.paymentId || body.orderId || body.invoiceNumber || '').trim();
      if (!lookupId) {
        res.status(400).json({ error: 'Отсутствует paymentId или invoiceNumber в теле webhook.' });
        return;
      }

      const tx = db.transactions.find(
        (t) => t.id === lookupId || t.invoiceNumber === lookupId
      );
      if (!tx) {
        res.status(404).json({ error: 'Транзакция не найдена.' });
        return;
      }

      if (tx.status === 'completed') {
        res.json({
          ok: true,
          gateway,
          idempotent: true,
          status: 'completed',
          transaction: tx,
        });
        return;
      }

      const incomingStatus = String(body.status || 'completed').toLowerCase();
      if (incomingStatus === 'failed' || incomingStatus === 'cancelled') {
        res.json({
          ok: true,
          gateway,
          idempotent: false,
          status: 'pending',
          transaction: tx,
        });
        return;
      }

      const tenant = db.tenants.find((t) => t.id === tx.tenantId);
      if (!tenant) {
        res.status(404).json({ error: 'Организация транзакции не найдена.' });
        return;
      }

      tx.status = 'completed';
      tenant.balanceKzt += tx.amountKzt;
      persist();

      res.json({
        ok: true,
        gateway,
        idempotent: false,
        status: 'completed',
        transaction: tx,
        tenantBalanceKzt: tenant.balanceKzt,
      });
    };
  }

  app.post('/api/payments/webhook/freedompay', handleGatewayWebhook('freedompay'));
  app.post('/api/payments/webhook/bcc', handleGatewayWebhook('bcc'));

  app.post('/api/billing/subscribe', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const planId = String(req.body?.planId || '') as PlanId;
    const plan = db.plans.find((p) => p.id === planId);
    if (!plan) {
      res.status(404).json({ error: 'Выбранный тариф не найден.' });
      return;
    }

    if (tenant.balanceKzt < plan.priceMonthlyKzt) {
      res.status(400).json({
        error: `Недостаточно средств на балансе (${tenant.balanceKzt} ₸). Для тарифа «${plan.name}» требуется ${plan.priceMonthlyKzt} ₸.`,
      });
      return;
    }

    tenant.balanceKzt -= plan.priceMonthlyKzt;
    tenant.planId = plan.id;

    const transaction: BillingTransaction = {
      id: `tx-${Date.now().toString(36)}`,
      tenantId: tenant.id,
      type: 'subscription',
      amountKzt: -plan.priceMonthlyKzt,
      paymentMethod: 'system',
      status: 'completed',
      description: `Оплата подписки на тариф «${plan.name}» (1 мес.)`,
      invoiceNumber: generateInvoiceNumber(),
      createdAt: new Date().toISOString(),
    };
    db.transactions.unshift(transaction);
    persist();

    res.json({
      tenant: sanitizeTenant(tenant),
      plan,
      transaction,
    });
  });

  app.post('/api/billing/transfer-to-sms', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const amount = Number(req.body?.amountKzt || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Укажите сумму перевода больше 0 ₸.' });
      return;
    }

    const rounded = Math.round(amount);
    if (tenant.balanceKzt < rounded) {
      res.status(400).json({
        error: `Недостаточно средств на основном балансе (${tenant.balanceKzt} ₸).`,
      });
      return;
    }

    tenant.balanceKzt -= rounded;
    tenant.smsLedger.balanceKzt += rounded;

    const smsCount = Math.floor(rounded / Math.max(1, tenant.smsLedger.pricePerSms));
    const transaction: BillingTransaction = {
      id: `tx-${Date.now().toString(36)}`,
      tenantId: tenant.id,
      type: 'sms_transfer',
      amountKzt: -rounded,
      paymentMethod: 'system',
      status: 'completed',
      description: `Перевод на SMS-баланс (${smsCount} SMS)`,
      invoiceNumber: generateInvoiceNumber(),
      createdAt: new Date().toISOString(),
    };
    db.transactions.unshift(transaction);
    persist();

    res.json({
      tenant: sanitizeTenant(tenant),
      smsLedger: tenant.smsLedger,
      transaction,
    });
  });

  // ==================== ALERTS (TENANT-SCOPED) ====================

  app.put('/api/alerts/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const body = req.body ?? {};
    const current = tenant.alertSettings;

    if (body.clearTelegramBotToken) {
      current.telegramBotToken = '';
    } else if (
      typeof body.telegramBotToken === 'string' &&
      body.telegramBotToken.trim().length > 0 &&
      !body.telegramBotToken.includes('•••') &&
      !body.telegramBotToken.includes('...')
    ) {
      current.telegramBotToken = body.telegramBotToken.trim();
    }

    if (typeof body.telegramChatId === 'string') {
      current.telegramChatId = body.telegramChatId.trim();
    }
    if (typeof body.webhookUrl === 'string') {
      current.webhookUrl = body.webhookUrl.trim();
    }
    if (typeof body.emailAlerts === 'string') {
      current.emailAlerts = body.emailAlerts.trim();
    }
    if (typeof body.cpuThresholdPct === 'number' && body.cpuThresholdPct >= 10 && body.cpuThresholdPct <= 100) {
      current.cpuThresholdPct = Math.round(body.cpuThresholdPct);
    }
    if (typeof body.lowBalanceThresholdKzt === 'number' && body.lowBalanceThresholdKzt >= 0) {
      current.lowBalanceThresholdKzt = Math.round(body.lowBalanceThresholdKzt);
    }
    if (typeof body.notifyDeviceOffline === 'boolean') {
      current.notifyDeviceOffline = body.notifyDeviceOffline;
    }
    if (typeof body.notifyAntifraud === 'boolean') {
      current.notifyAntifraud = body.notifyAntifraud;
    }

    persist();
    res.json({ alertSettings: sanitizeAlertSettings(current) });
  });

  app.post('/api/alerts/test', requireAuth, async (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const channel = String(req.body?.channel || 'all');
    const settings = tenant.alertSettings;
    const timestamp = new Date().toISOString();
    const channels: string[] = [];
    let simulated = true;

    const text = `[utel.cc WifiMik Alert Test] Организация: ${tenant.name} · Баланс: ${tenant.balanceKzt} ₸ · Время: ${timestamp}`;

    if ((channel === 'telegram' || channel === 'all') && settings.telegramBotToken && settings.telegramChatId) {
      try {
        const tgRes = await fetch(
          `https://api.telegram.org/bot${encodeURIComponent(settings.telegramBotToken)}/sendMessage`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: settings.telegramChatId, text }),
            signal: AbortSignal.timeout(4000),
          }
        );
        if (tgRes.ok) {
          simulated = false;
          channels.push('telegram:sent');
        } else {
          channels.push(`telegram:simulated(HTTP ${tgRes.status})`);
        }
      } catch {
        channels.push('telegram:simulated');
      }
    } else if (channel === 'telegram' || channel === 'all') {
      channels.push('telegram:simulated');
    }

    if ((channel === 'webhook' || channel === 'all') && settings.webhookUrl.startsWith('http')) {
      try {
        const whRes = await fetch(settings.webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'test_alert',
            tenantId: tenant.id,
            tenantName: tenant.name,
            message: text,
            timestamp,
          }),
          signal: AbortSignal.timeout(4000),
        });
        if (whRes.ok) {
          simulated = false;
          channels.push('webhook:sent');
        } else {
          channels.push(`webhook:simulated(HTTP ${whRes.status})`);
        }
      } catch {
        channels.push('webhook:simulated');
      }
    } else if (channel === 'webhook' || channel === 'all') {
      channels.push('webhook:simulated');
    }

    res.json({
      ok: true,
      simulated,
      channels,
      message: simulated
        ? `Тестовое уведомление для «${tenant.name}» выполнено в режиме симуляции (${channels.join(', ')}).`
        : `Тестовое уведомление для «${tenant.name}» успешно доставлено (${channels.join(', ')}).`,
      timestamp,
    });
  });

  // ==================== OPENROUTER AI (TENANT-SCOPED) ====================

  app.put('/api/ai/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const { apiKey, model, temperature, includeDeviceContext, systemPrompt, clearApiKey } =
      req.body ?? {};
    if (clearApiKey) {
      tenant.openrouter.apiKey = '';
    } else if (typeof apiKey === 'string' && apiKey.trim().length > 0) {
      tenant.openrouter.apiKey = apiKey.trim();
    }
    if (typeof model === 'string' && model.trim().length > 0) {
      tenant.openrouter.model = model.trim();
    }
    if (typeof temperature === 'number' && temperature >= 0 && temperature <= 2) {
      tenant.openrouter.temperature = temperature;
    }
    if (typeof includeDeviceContext === 'boolean') {
      tenant.openrouter.includeDeviceContext = includeDeviceContext;
    }
    if (typeof systemPrompt === 'string' && systemPrompt.trim().length > 0) {
      tenant.openrouter.systemPrompt = systemPrompt.trim();
    }

    persist();
    res.json({ openrouter: getPublicOpenRouterSettings(tenant) });
  });

  app.post('/api/ai/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
    const tenant = getActiveTenant(req, res);
    if (!tenant) return;

    const { messages, deviceId } = (req.body ?? {}) as {
      messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
      deviceId?: string;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Передайте хотя бы одно сообщение.' });
      return;
    }

    const tenantDevices = db.devices.filter((d) => d.tenantId === tenant.id);
    const device = tenantDevices.find((d) => d.id === deviceId) || tenantDevices[0];
    const effectiveKey = tenant.openrouter.apiKey || process.env.OPENROUTER_API_KEY || '';

    try {
      const reply = await callOpenRouter({
        settings: getPublicOpenRouterSettings(tenant),
        apiKey: effectiveKey,
        messages: messages.slice(-12),
        device,
        sms: tenant.smsLedger,
      });
      res.json(reply);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(502).json({ error: msg });
    }
  });

  // ==================== SUPERADMIN ROUTES ====================

  app.get('/api/superadmin/overview', requireAuth, requireSuperadmin, (_req, res) => {
    const planMap = new Map(db.plans.map((p) => [p.id, p]));
    const activeTenants = db.tenants.filter((t) => t.status === 'active');
    const totalMrrKzt = activeTenants.reduce(
      (sum, t) => sum + (planMap.get(t.planId)?.priceMonthlyKzt ?? 0),
      0
    );
    const totalBalanceKzt = db.tenants.reduce((sum, t) => sum + t.balanceKzt, 0);

    const overview: SuperadminOverview = {
      totalMrrKzt,
      totalBalanceKzt,
      totalTenants: db.tenants.length,
      activeTenants: activeTenants.length,
      totalDevices: db.devices.length,
      totalUsers: db.users.length,
      tenants: buildTenantSummaries(db),
      users: db.users.map(sanitizeUser),
      plans: db.plans,
    };

    res.json(overview);
  });

  app.patch('/api/superadmin/tenants/:id', requireAuth, requireSuperadmin, (req, res) => {
    const tenantId = String(req.params.id);
    const tenant = db.tenants.find((t) => t.id === tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Организация не найдена.' });
      return;
    }

    const body = req.body ?? {};
    if (body.status === 'active' || body.status === 'suspended') {
      tenant.status = body.status as AccountStatus;
    }
    if (typeof body.planId === 'string') {
      const planExists = db.plans.some((p) => p.id === body.planId);
      if (!planExists) {
        res.status(400).json({ error: 'Указанный тариф не существует.' });
        return;
      }
      tenant.planId = body.planId as PlanId;
    }
    if (typeof body.name === 'string' && body.name.trim()) {
      tenant.name = body.name.trim();
    }
    if (typeof body.domain === 'string' && body.domain.trim()) {
      tenant.domain = body.domain.trim().toLowerCase();
    }

    let adjustmentTx: BillingTransaction | undefined;
    if (typeof body.adjustBalanceKzt === 'number' && Number.isFinite(body.adjustBalanceKzt) && body.adjustBalanceKzt !== 0) {
      const delta = Math.round(body.adjustBalanceKzt);
      tenant.balanceKzt += delta;
      adjustmentTx = {
        id: `tx-${Date.now().toString(36)}`,
        tenantId: tenant.id,
        type: 'admin_adjustment',
        amountKzt: delta,
        paymentMethod: 'system',
        status: 'completed',
        description: String(body.adjustmentNote || `Корректировка баланса суперадмином (${delta > 0 ? '+' : ''}${delta} ₸)`),
        invoiceNumber: generateInvoiceNumber(),
        createdAt: new Date().toISOString(),
      };
      db.transactions.unshift(adjustmentTx);
    }

    persist();
    const summary = buildTenantSummaries(db).find((s) => s.id === tenant.id);
    res.json({
      tenant: sanitizeTenant(tenant),
      summary,
      ...(adjustmentTx ? { transaction: adjustmentTx } : {}),
    });
  });

  app.post('/api/superadmin/users', requireAuth, requireSuperadmin, (req, res) => {
    const body = req.body ?? {};
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const name = String(body.name || '').trim();
    const role = String(body.role || 'operator') as UserRole;
    const language: UserLanguage = VALID_LANGUAGES.includes(body.language) ? body.language : 'ru';

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Укажите корректный email.' });
      return;
    }
    const pwdCheck = validatePassword(password);
    if (!pwdCheck.valid) {
      res.status(400).json({ error: pwdCheck.error });
      return;
    }
    if (!name) {
      res.status(400).json({ error: 'Укажите имя пользователя.' });
      return;
    }
    if (!VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Недопустимая роль пользователя.' });
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'Пользователь с таким email уже существует.' });
      return;
    }

    let tenantId: string | null = null;
    if (role !== 'superadmin') {
      const requestedTenantId = String(body.tenantId || '').trim();
      if (!requestedTenantId || !db.tenants.some((t) => t.id === requestedTenantId)) {
        res.status(400).json({ error: 'Для пользователя необходимо указать существующую организацию (tenantId).' });
        return;
      }
      tenantId = requestedTenantId;
    }

    const newUser: UserAccount = {
      id: `user-${Date.now().toString(36)}`,
      email,
      name,
      passwordHash: hashPassword(password),
      role,
      tenantId,
      status: 'active',
      language,
      createdAt: new Date().toISOString(),
    };

    db.users.push(newUser);
    persist();

    res.status(201).json({ user: sanitizeUser(newUser) });
  });

  app.patch('/api/superadmin/users/:id', requireAuth, requireSuperadmin, (req: AuthenticatedRequest, res) => {
    const userId = String(req.params.id);
    const user = db.users.find((u) => u.id === userId);
    if (!user) {
      res.status(404).json({ error: 'Пользователь не найден.' });
      return;
    }

    const body = req.body ?? {};
    if (body.status === 'active' || body.status === 'suspended') {
      if (user.id === req.authUser!.id && body.status === 'suspended') {
        res.status(400).json({ error: 'Нельзя приостановить собственную учётную запись суперадмина.' });
        return;
      }
      user.status = body.status;
    }
    if (typeof body.role === 'string' && VALID_ROLES.includes(body.role as UserRole)) {
      user.role = body.role as UserRole;
      if (user.role === 'superadmin') {
        user.tenantId = null;
      }
    }
    if (typeof body.tenantId === 'string' && user.role !== 'superadmin') {
      if (!db.tenants.some((t) => t.id === body.tenantId)) {
        res.status(400).json({ error: 'Указанная организация не найдена.' });
        return;
      }
      user.tenantId = body.tenantId;
    }
    if (typeof body.name === 'string' && body.name.trim()) {
      user.name = body.name.trim();
    }
    if (VALID_LANGUAGES.includes(body.language)) {
      user.language = body.language;
    }

    persist();
    res.json({ user: sanitizeUser(user) });
  });

  app.put('/api/superadmin/plans/:id', requireAuth, requireSuperadmin, (req, res) => {
    const planId = String(req.params.id) as PlanId;
    const plan = db.plans.find((p) => p.id === planId);
    if (!plan) {
      res.status(404).json({ error: 'Тарифный план не найден.' });
      return;
    }

    const body = req.body ?? {};
    if (typeof body.name === 'string' && body.name.trim()) {
      plan.name = body.name.trim();
    }
    if (typeof body.priceMonthlyUsd === 'number' && Number.isFinite(body.priceMonthlyUsd) && body.priceMonthlyUsd >= 0) {
      plan.priceMonthlyUsd = body.priceMonthlyUsd;
    }
    if (typeof body.priceMonthlyKzt === 'number' && Number.isFinite(body.priceMonthlyKzt) && body.priceMonthlyKzt >= 0) {
      plan.priceMonthlyKzt = Math.round(body.priceMonthlyKzt);
    }
    if (typeof body.maxDevices === 'number' && Number.isFinite(body.maxDevices) && body.maxDevices >= 1) {
      plan.maxDevices = Math.round(body.maxDevices);
    }
    if (typeof body.maxAps === 'number' && Number.isFinite(body.maxAps) && body.maxAps >= 1) {
      plan.maxAps = Math.round(body.maxAps);
    }
    if (typeof body.aiIncluded === 'boolean') {
      plan.aiIncluded = body.aiIncluded;
    }
    if (typeof body.egovIncluded === 'boolean') {
      plan.egovIncluded = body.egovIncluded;
    }
    if (typeof body.slaLabel === 'string' && body.slaLabel.trim()) {
      plan.slaLabel = body.slaLabel.trim();
    }

    persist();
    res.json({ plan });
  });

  app.get('/api/superadmin/payment-gateways', requireAuth, requireSuperadmin, (_req, res) => {
    res.json({
      paymentGateways: sanitizePaymentGateways(db.paymentGateways),
    });
  });

  app.put('/api/superadmin/payment-gateways', requireAuth, requireSuperadmin, (req, res) => {
    const body = req.body ?? {};

    if (body.freedompay && typeof body.freedompay === 'object') {
      const fp = body.freedompay as Record<string, unknown>;
      if (typeof fp.enabled === 'boolean') db.paymentGateways.freedompay.enabled = fp.enabled;
      if (typeof fp.merchantId === 'string') db.paymentGateways.freedompay.merchantId = fp.merchantId.trim();
      if (typeof fp.testMode === 'boolean') db.paymentGateways.freedompay.testMode = fp.testMode;
      if (typeof fp.callbackUrl === 'string') db.paymentGateways.freedompay.callbackUrl = fp.callbackUrl.trim();
      if (fp.clearSecretKey) {
        db.paymentGateways.freedompay.secretKey = '';
      } else if (
        typeof fp.secretKey === 'string' &&
        fp.secretKey.trim().length > 0 &&
        !fp.secretKey.includes('•••') &&
        !fp.secretKey.includes('...')
      ) {
        db.paymentGateways.freedompay.secretKey = fp.secretKey.trim();
      }
    }

    if (body.bcc && typeof body.bcc === 'object') {
      const bcc = body.bcc as Record<string, unknown>;
      if (typeof bcc.enabled === 'boolean') db.paymentGateways.bcc.enabled = bcc.enabled;
      if (typeof bcc.merchantId === 'string') db.paymentGateways.bcc.merchantId = bcc.merchantId.trim();
      if (typeof bcc.terminalId === 'string') db.paymentGateways.bcc.terminalId = bcc.terminalId.trim();
      if (typeof bcc.testMode === 'boolean') db.paymentGateways.bcc.testMode = bcc.testMode;
      if (typeof bcc.callbackUrl === 'string') db.paymentGateways.bcc.callbackUrl = bcc.callbackUrl.trim();
      if (bcc.clearSecretKey) {
        db.paymentGateways.bcc.secretKey = '';
      } else if (
        typeof bcc.secretKey === 'string' &&
        bcc.secretKey.trim().length > 0 &&
        !bcc.secretKey.includes('•••') &&
        !bcc.secretKey.includes('...')
      ) {
        db.paymentGateways.bcc.secretKey = bcc.secretKey.trim();
      }
    }

    persist();
    res.json({
      paymentGateways: sanitizePaymentGateways(db.paymentGateways),
    });
  });

  app.get('/api/security/status', requireAuth, requireSuperadmin, (_req, res) => {
    const summary: SecurityStatusSummary = {
      headers: {
        xContentTypeOptions: 'nosniff',
        xFrameOptions: 'DENY',
        referrerPolicy: 'strict-origin-when-cross-origin',
        permissionsPolicy: 'camera=(), microphone=(), geolocation=()',
        xXssProtection: '0',
        contentSecurityPolicy: true,
        xPoweredByDisabled: true,
      },
      rateLimiting: {
        enabled: true,
        loginMaxAttempts: LOGIN_MAX_ATTEMPTS,
        registerMaxAttempts: REGISTER_MAX_ATTEMPTS,
        windowMinutes: Math.round(LOGIN_WINDOW_MS / 60000),
        recentBlockedAuthAttempts:
          loginRateLimiter.getBlockedCount() + registerRateLimiter.getBlockedCount(),
      },
      authentication: {
        passwordHashing: 'scrypt (16-byte random salt, 64-byte key, timingSafeEqual)',
        tokenSigning: 'HMAC-SHA256 JWT (7d TTL)',
        minPasswordLength: 6,
      },
      webhooks: {
        hmacAlgorithm: 'HMAC-SHA256 (X-Signature)',
        timingSafeComparison: true,
        idempotentCrediting: true,
      },
      tenantIsolation: {
        enforced: true,
        prototypePollutionProtection: true,
        routerOsScriptSanitizer: true,
      },
      checkedAt: new Date().toISOString(),
    };
    res.json(summary);
  });

  // Serve built frontend in production if dist/ exists
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

const isMainModule =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  const app = createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[utel.cc WifiMik SaaS API] listening on http://127.0.0.1:${PORT}`);
  });
}

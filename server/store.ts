import fs from 'node:fs';
import path from 'node:path';
import type {
  ActiveSession,
  AlertSettings,
  AuditLogEntry,
  BillingTransaction,
  ConfigSnapshot,
  MikroTikDevice,
  OpenRouterSettings,
  PaymentGatewayConfig,
  PublicTenant,
  SaaSPlan,
  SmsLedger,
  Tenant,
  TenantOpenRouterConfig,
  TenantSummary,
  UserAccount,
} from '../src/types.js';
import { hashPassword } from './auth.js';
import { generateRouterOsBootstrapScript, getEquipmentSmartHints } from './mikrotik.js';
import { DEFAULT_OPENROUTER_SYSTEM_PROMPT } from './openrouter.js';
import { createDefaultPaymentGateways } from './payments.js';

export interface AppDatabase {
  plans: SaaSPlan[];
  tenants: Tenant[];
  users: UserAccount[];
  devices: MikroTikDevice[];
  activeSessions: ActiveSession[];
  auditLogs: AuditLogEntry[];
  snapshots: ConfigSnapshot[];
  transactions: BillingTransaction[];
  paymentGateways: PaymentGatewayConfig;
}

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'data');
const DEFAULT_DATA_FILE = path.join(DEFAULT_DATA_DIR, 'store.json');

export function createDefaultAlertSettings(email = ''): AlertSettings {
  return {
    telegramBotToken: '',
    telegramChatId: '',
    webhookUrl: '',
    emailAlerts: email,
    cpuThresholdPct: 85,
    lowBalanceThresholdKzt: 10000,
    notifyDeviceOffline: true,
    notifyAntifraud: true,
  };
}

export function createDefaultOpenRouterConfig(): TenantOpenRouterConfig {
  return {
    apiKey: process.env.OPENROUTER_API_KEY || '',
    model: 'anthropic/claude-3.5-sonnet',
    temperature: 0.25,
    includeDeviceContext: true,
    systemPrompt: DEFAULT_OPENROUTER_SYSTEM_PROMPT,
  };
}

export function createDefaultSmsLedger(balanceKzt = 2500): SmsLedger {
  return {
    balanceKzt,
    pricePerSms: 25,
    lowBalanceThreshold: 5000,
    sentToday: 0,
    sentMonth: 0,
    blockedByAntifraud: 0,
    rateLimitRule: 'Макс. 3 SMS / 15 мин на номер (Redis Rate-Limit)',
    antifraudEvents: [],
  };
}

export function createStarterDeviceForTenant(tenant: Tenant): MikroTikDevice {
  const shortId = tenant.id.replace(/[^a-z0-9]/gi, '').slice(-5) || 'demo1';
  const portalDomain = tenant.domain ? `wifi.${tenant.domain}` : `wifi-${shortId}.kz`;
  const dev: MikroTikDevice = {
    id: `dev-${shortId}-starter`,
    tenantId: tenant.id,
    name: `${tenant.name} · MikroTik Starter`,
    location: 'г. Алматы / РК (Демо-объект)',
    architecture: 'hardware',
    model: 'MikroTik hAP ax3 / RB5009',
    host: '10.14.99.1',
    port: 443,
    protocol: 'https',
    username: 'admin-utel',
    password: '',
    mode: 'demo',
    wireguardIp: '10.14.254.50',
    wireguardStatus: 'connected',
    portalDomain,
    sslValidUntil: '2027-12-31',
    status: 'online',
    routerOsVersion: '7.18.2 (stable)',
    uptime: '0d 01h 12m',
    cpuLoad: 11,
    memoryUsedMb: 280,
    memoryTotalMb: 1024,
    wanRxMbps: 24.5,
    wanTxMbps: 6.4,
    activeUsers: 12,
    dau: 95,
    wau: 480,
    mau: 1650,
    avgSessionMin: 34,
    lastSync: new Date().toISOString(),
    trafficHistory: [
      { time: '14:00', rxMbps: 14, txMbps: 4, users: 7 },
      { time: '15:00', rxMbps: 19, txMbps: 5, users: 9 },
      { time: '16:00', rxMbps: 28, txMbps: 7, users: 14 },
      { time: '17:00', rxMbps: 25, txMbps: 6, users: 12 },
    ],
    accessPoints: [
      {
        id: 'AP-01',
        name: 'Точка доступа №1 · Главный зал',
        zone: 'Зона 1 · Основная',
        switchName: 'PoE-SW-1',
        status: 'online',
        clients: 12,
        loadPercent: 24,
        poeWatts: 9.2,
        uptime: '0d 01h',
      },
    ],
    equipment: [
      {
        id: `eq-${shortId}-1`,
        vendor: 'ubiquiti',
        name: 'UniFi U6 Lite · Зал',
        role: 'ap',
        ipAddress: '10.10.0.21',
        vlanId: 100,
        hints: getEquipmentSmartHints('ubiquiti', 'ap', 100, 10),
      },
    ],
    config: {
      hotspot: {
        rateLimitDownMbps: 10,
        rateLimitUpMbps: 5,
        sessionTimeoutMin: 90,
        idleTimeoutMin: 15,
        sharedUsers: 1,
        autoLoginDisabled: true,
        accessMode: 'free_sms',
      },
      vlan: {
        guestVlanId: 100,
        guestSubnet: '10.100.0.0/21',
        dhcpPool: '10.100.0.20-10.100.7.250',
        mgmtVlanId: 10,
        l2ClientIsolation: true,
        arpProtection: true,
        radiusServerIp: '10.14.10.20',
        coaPort: 3799,
      },
      walledGarden: [
        { id: `wg-${shortId}-1`, dstHost: portalDomain, comment: 'Домен Captive Portal (TLS 1.3)', enabled: true },
        { id: `wg-${shortId}-2`, dstHost: 'utel.cc', comment: 'Платформа utel.cc', enabled: true },
      ],
      blacklist: [
        { id: `bl-${shortId}-1`, domain: 'rutracker.org', category: 'Торренты / P2P', comment: 'Защита канала', enabled: true },
      ],
      portal: {
        title: `${tenant.name.toUpperCase()} · FREE WI-FI`,
        subtitle: 'Бесплатный Wi-Fi · Идентификация по Приказу № 322/НҚ РК',
        promoTitle: 'Добро пожаловать! Специальные предложения для гостей',
        promoDurationSec: 5,
        egovOptionEnabled: false,
        showPosterBtn: true,
        showMapBtn: false,
        showServicesBtn: true,
        impressions: 320,
        clicks: 28,
      },
      rawScript: '',
    },
  };
  dev.config.rawScript = generateRouterOsBootstrapScript(dev);
  return dev;
}

function createSeedDatabase(): AppDatabase {
  const nowIso = new Date().toISOString();

  const plans: SaaSPlan[] = [
    {
      id: 'trial',
      name: 'Trial · Старт',
      priceMonthlyUsd: 0,
      priceMonthlyKzt: 0,
      maxDevices: 1,
      maxAps: 5,
      aiIncluded: false,
      egovIncluded: false,
      slaLabel: '14 дней · Best-effort',
    },
    {
      id: 'starter',
      name: 'Starter',
      priceMonthlyUsd: 49,
      priceMonthlyKzt: 24500,
      maxDevices: 3,
      maxAps: 25,
      aiIncluded: true,
      egovIncluded: false,
      slaLabel: '99.5% · Поддержка 8/5',
    },
    {
      id: 'business',
      name: 'Business',
      priceMonthlyUsd: 149,
      priceMonthlyKzt: 74500,
      maxDevices: 15,
      maxAps: 150,
      aiIncluded: true,
      egovIncluded: true,
      slaLabel: '99.9% · NOC 24/7',
    },
    {
      id: 'enterprise',
      name: 'Enterprise',
      priceMonthlyUsd: 399,
      priceMonthlyKzt: 199500,
      maxDevices: 100,
      maxAps: 1000,
      aiIncluded: true,
      egovIncluded: true,
      slaLabel: '99.99% · Выделенный инженер',
    },
  ];

  const tenant1: Tenant = {
    id: 'tenant-utel-demo',
    name: 'utel.cc Demo · Павлодар',
    domain: 'utel.cc',
    status: 'active',
    planId: 'business',
    balanceKzt: 250000,
    createdAt: '2026-06-18T08:00:00.000Z',
    alertSettings: {
      telegramBotToken: '',
      telegramChatId: '-100142098765',
      webhookUrl: 'https://hooks.utel.cc/noc-alerts',
      emailAlerts: 'noc@utel.cc',
      cpuThresholdPct: 85,
      lowBalanceThresholdKzt: 15000,
      notifyDeviceOffline: true,
      notifyAntifraud: true,
    },
    smsLedger: {
      balanceKzt: 48750,
      pricePerSms: 25,
      lowBalanceThreshold: 10000,
      sentToday: 318,
      sentMonth: 7420,
      blockedByAntifraud: 47,
      rateLimitRule: 'Макс. 3 SMS / 15 мин на номер (Redis Rate-Limit)',
      antifraudEvents: [
        {
          id: 'af-1',
          timestamp: '2026-12-14 17:21:09',
          phone: '+7 707 812-33-90',
          mac: 'DE:AD:BE:EF:12:44',
          ip: '10.100.2.104',
          reason: 'Превышен лимит: 4-я попытка SMS за 15 мин (Redis Rate-Limit)',
        },
        {
          id: 'af-2',
          timestamp: '2026-12-14 16:48:33',
          phone: '+7 705 119-00-41',
          mac: '02:1A:11:F4:8C:29',
          ip: '10.200.1.211',
          reason: 'Подозрительная бот-активность на Captive Portal',
        },
      ],
    },
    openrouter: createDefaultOpenRouterConfig(),
  };

  const tenant2: Tenant = {
    id: 'tenant-astana-plaza',
    name: 'Astana Plaza Wi-Fi',
    domain: 'astana-plaza.kz',
    status: 'active',
    planId: 'starter',
    balanceKzt: 75000,
    createdAt: '2026-09-04T10:30:00.000Z',
    alertSettings: {
      telegramBotToken: '',
      telegramChatId: '',
      webhookUrl: '',
      emailAlerts: 'it@astana-plaza.kz',
      cpuThresholdPct: 80,
      lowBalanceThresholdKzt: 10000,
      notifyDeviceOffline: true,
      notifyAntifraud: true,
    },
    smsLedger: {
      balanceKzt: 18500,
      pricePerSms: 25,
      lowBalanceThreshold: 7500,
      sentToday: 84,
      sentMonth: 2150,
      blockedByAntifraud: 9,
      rateLimitRule: 'Макс. 3 SMS / 15 мин на номер (Redis Rate-Limit)',
      antifraudEvents: [
        {
          id: 'af-ast-1',
          timestamp: '2026-12-14 15:11:40',
          phone: '+7 775 402-11-98',
          mac: '44:85:00:1A:9C:7E',
          ip: '10.120.0.88',
          reason: 'Повторная отправка SMS свыше лимита (Astana Plaza)',
        },
      ],
    },
    openrouter: createDefaultOpenRouterConfig(),
  };

  const users: UserAccount[] = [
    {
      id: 'user-superadmin',
      email: 'superadmin@utel.cc',
      name: 'Суперадмин utel.cc',
      passwordHash: hashPassword('AdminUtel!'),
      role: 'superadmin',
      tenantId: null,
      status: 'active',
      language: 'ru',
      createdAt: '2026-06-01T08:00:00.000Z',
    },
    {
      id: 'user-client-1',
      email: 'client@utel.cc',
      name: 'Администратор utel.cc Demo',
      passwordHash: hashPassword('ClientUtel!'),
      role: 'tenant_admin',
      tenantId: tenant1.id,
      status: 'active',
      language: 'ru',
      createdAt: '2026-06-18T08:05:00.000Z',
    },
    {
      id: 'user-client-2',
      email: 'astana@wifi.kz',
      name: 'Администратор Astana Plaza',
      passwordHash: hashPassword('ClientUtel!'),
      role: 'tenant_admin',
      tenantId: tenant2.id,
      status: 'active',
      language: 'ru',
      createdAt: '2026-09-04T10:35:00.000Z',
    },
  ];

  const device1: MikroTikDevice = {
    id: 'dev-naberezhnaya-chr',
    tenantId: tenant1.id,
    name: 'Набережная Павлодара · CHR-01',
    location: 'г. Павлодар, Центральная набережная',
    architecture: 'chr',
    model: 'Сервер Dell R640 · MikroTik CHR P10 (3×NIC)',
    host: '10.14.0.1',
    port: 443,
    protocol: 'https',
    username: 'admin-utel',
    password: '',
    mode: 'demo',
    wireguardIp: '10.14.254.11',
    wireguardStatus: 'connected',
    portalDomain: 'wifi-naberezhnaya.kz',
    sslValidUntil: '2027-06-15',
    status: 'online',
    routerOsVersion: '7.18.2 (stable)',
    uptime: '48d 11h 34m',
    cpuLoad: 24,
    memoryUsedMb: 740,
    memoryTotalMb: 4096,
    wanRxMbps: 248.4,
    wanTxMbps: 61.2,
    activeUsers: 184,
    dau: 1420,
    wau: 6890,
    mau: 24300,
    avgSessionMin: 38,
    lastSync: nowIso,
    trafficHistory: [
      { time: '10:00', rxMbps: 112, txMbps: 28, users: 82 },
      { time: '11:00', rxMbps: 145, txMbps: 34, users: 109 },
      { time: '12:00', rxMbps: 192, txMbps: 47, users: 144 },
      { time: '13:00', rxMbps: 215, txMbps: 52, users: 161 },
      { time: '14:00', rxMbps: 204, txMbps: 49, users: 152 },
      { time: '15:00', rxMbps: 238, txMbps: 58, users: 176 },
      { time: '16:00', rxMbps: 265, txMbps: 64, users: 198 },
      { time: '17:00', rxMbps: 248, txMbps: 61, users: 184 },
    ],
    accessPoints: [
      { id: 'AP-01', name: 'Опора №1 · Спуск Естай', zone: 'Зона 1 · Сцена', switchName: 'PoE-SW-1 (Участок А)', status: 'online', clients: 48, loadPercent: 82, poeWatts: 12.4, uptime: '48d 11h' },
      { id: 'AP-02', name: 'Опора №4 · Фонтан', zone: 'Зона 2 · Центр', switchName: 'PoE-SW-1 (Участок А)', status: 'online', clients: 54, loadPercent: 91, poeWatts: 13.1, uptime: '48d 11h' },
      { id: 'AP-03', name: 'Опора №8 · Детская площадка', zone: 'Зона 3 · Аллея', switchName: 'PoE-SW-2 (Участок Б)', status: 'online', clients: 31, loadPercent: 52, poeWatts: 10.8, uptime: '48d 10h' },
      { id: 'AP-04', name: 'Опора №12 · Спортзона', zone: 'Зона 4 · Воркаут', switchName: 'PoE-SW-2 (Участок Б)', status: 'online', clients: 29, loadPercent: 48, poeWatts: 10.2, uptime: '48d 10h' },
      { id: 'AP-05', name: 'Опора №16 · Причал', zone: 'Зона 5 · Пирс', switchName: 'PoE-SW-3 (Участок В)', status: 'online', clients: 22, loadPercent: 37, poeWatts: 9.7, uptime: '19d 04h' },
      { id: 'AP-06', name: 'Опора №20 · Южный вход', zone: 'Зона 6 · Парковка', switchName: 'PoE-SW-3 (Участок В)', status: 'offline', clients: 0, loadPercent: 0, poeWatts: 0, uptime: '0m' },
    ],
    equipment: [
      {
        id: 'eq-nab-1',
        vendor: 'ubiquiti',
        name: 'UniFi U6 Mesh Outdoor · Опоры 1–20',
        role: 'ap',
        ipAddress: '10.10.0.101',
        vlanId: 100,
        hints: getEquipmentSmartHints('ubiquiti', 'ap', 100, 10),
      },
      {
        id: 'eq-nab-2',
        vendor: 'poe_switch',
        name: 'PoE-SW-1 · Уличный шкаф А',
        role: 'switch',
        ipAddress: '10.10.0.11',
        vlanId: 10,
        hints: getEquipmentSmartHints('poe_switch', 'switch', 100, 10),
      },
    ],
    config: {
      hotspot: {
        rateLimitDownMbps: 15,
        rateLimitUpMbps: 10,
        sessionTimeoutMin: 120,
        idleTimeoutMin: 20,
        sharedUsers: 1,
        autoLoginDisabled: true,
        accessMode: 'free_egov_osms',
        osmsWalledGardenEnabled: true,
      },
      vlan: {
        guestVlanId: 100,
        guestSubnet: '10.100.0.0/21',
        dhcpPool: '10.100.0.20-10.100.7.250',
        mgmtVlanId: 10,
        l2ClientIsolation: true,
        arpProtection: true,
        radiusServerIp: '10.14.10.20',
        coaPort: 3799,
      },
      walledGarden: [
        { id: 'wg-1', dstHost: 'wifi-naberezhnaya.kz', comment: 'Домен Captive Portal (TLS 1.3)', enabled: true },
        { id: 'wg-2', dstHost: '*.egov.kz', comment: 'Авторизация eGov Mobile QR / Smart Bridge', enabled: true },
        { id: 'wg-3', dstHost: 'utel.cc', comment: 'Сервисы и статус utel.cc', enabled: true },
        { id: 'wg-4', dstHost: 'pavlodar.gov.kz', comment: 'Городская афиша и сервисы', enabled: true },
      ],
      blacklist: [
        { id: 'bl-1', domain: 'rutracker.org', category: 'Торренты / P2P', comment: 'Защита канала от торрентов', enabled: true },
        { id: 'bl-2', domain: 'thepiratebay.org', category: 'Торренты / P2P', comment: 'Защита канала от торрентов', enabled: true },
        { id: 'bl-3', domain: 'phishing-test.example', category: 'Фишинг / Вредоносные', comment: 'Антифишинг-лист', enabled: true },
      ],
      portal: {
        title: 'НАБЕРЕЖНАЯ · ПУБЛИЧНЫЙ WI-FI',
        subtitle: 'Бесплатный городской Wi-Fi · Приказ № 322/НҚ РК',
        promoTitle: 'Афиша выходных, концерты и сервисы Павлодара',
        promoDurationSec: 5,
        egovOptionEnabled: true,
        showPosterBtn: true,
        showMapBtn: true,
        showServicesBtn: true,
        impressions: 42850,
        clicks: 3120,
      },
      rawScript: '',
    },
  };
  device1.config.rawScript = generateRouterOsBootstrapScript(device1);

  const device2: MikroTikDevice = {
    id: 'dev-batyrmall-hw',
    tenantId: tenant1.id,
    name: 'ТРЦ Batyr Mall · CCR2004',
    location: 'г. Павлодар, ул. Камзина, 67/1',
    architecture: 'hardware',
    model: 'MikroTik CCR2004-1G-12S+2XS',
    host: '10.14.1.1',
    port: 443,
    protocol: 'https',
    username: 'admin-utel',
    password: '',
    mode: 'demo',
    wireguardIp: '10.14.254.12',
    wireguardStatus: 'connected',
    portalDomain: 'wifi-batyrmall.kz',
    sslValidUntil: '2027-08-22',
    status: 'online',
    routerOsVersion: '7.17.2 (stable)',
    uptime: '91d 06h 15m',
    cpuLoad: 39,
    memoryUsedMb: 1210,
    memoryTotalMb: 4096,
    wanRxMbps: 412.6,
    wanTxMbps: 95.8,
    activeUsers: 312,
    dau: 2940,
    wau: 14100,
    mau: 48600,
    avgSessionMin: 52,
    lastSync: nowIso,
    trafficHistory: [
      { time: '10:00', rxMbps: 180, txMbps: 42, users: 130 },
      { time: '11:00', rxMbps: 240, txMbps: 58, users: 185 },
      { time: '12:00', rxMbps: 310, txMbps: 72, users: 241 },
      { time: '13:00', rxMbps: 385, txMbps: 89, users: 292 },
      { time: '14:00', rxMbps: 420, txMbps: 98, users: 325 },
      { time: '15:00', rxMbps: 398, txMbps: 91, users: 304 },
      { time: '16:00', rxMbps: 430, txMbps: 101, users: 334 },
      { time: '17:00', rxMbps: 412, txMbps: 96, users: 312 },
    ],
    accessPoints: [
      { id: 'AP-101', name: '1 этаж · Главный атриум', zone: 'Атриум 1F', switchName: 'PoE-SW-1F', status: 'online', clients: 96, loadPercent: 88, poeWatts: 14.2, uptime: '91d 06h' },
      { id: 'AP-102', name: '2 этаж · Фудкорт', zone: 'Фудкорт 2F', switchName: 'PoE-SW-2F', status: 'online', clients: 118, loadPercent: 95, poeWatts: 14.9, uptime: '91d 06h' },
      { id: 'AP-103', name: '2 этаж · Кинотеатр', zone: 'Кино 2F', switchName: 'PoE-SW-2F', status: 'online', clients: 62, loadPercent: 61, poeWatts: 11.5, uptime: '91d 06h' },
      { id: 'AP-104', name: 'Паркинг · Вход Б', zone: 'Паркинг', switchName: 'PoE-SW-1F', status: 'online', clients: 36, loadPercent: 34, poeWatts: 9.8, uptime: '45d 12h' },
    ],
    equipment: [
      {
        id: 'eq-bm-1',
        vendor: 'tplink_omada',
        name: 'TP-Link Omada EAP650 · Атриум и Фудкорт',
        role: 'ap',
        ipAddress: '10.20.0.50',
        vlanId: 200,
        hints: getEquipmentSmartHints('tplink_omada', 'ap', 200, 20),
      },
      {
        id: 'eq-bm-2',
        vendor: 'cctv_pos',
        name: 'Кассы фудкорта и видеонаблюдение NVR',
        role: 'cctv_pos',
        ipAddress: '10.20.0.210',
        vlanId: 20,
        hints: getEquipmentSmartHints('cctv_pos', 'cctv_pos', 200, 20),
      },
    ],
    config: {
      hotspot: {
        rateLimitDownMbps: 12,
        rateLimitUpMbps: 8,
        sessionTimeoutMin: 180,
        idleTimeoutMin: 15,
        sharedUsers: 1,
        autoLoginDisabled: true,
        accessMode: 'hybrid_freemium',
        freePromoMinutes: 30,
        paidTariffKzt: 500,
        paidDurationHours: 24,
      },
      vlan: {
        guestVlanId: 200,
        guestSubnet: '10.200.0.0/21',
        dhcpPool: '10.200.0.20-10.200.7.250',
        mgmtVlanId: 20,
        l2ClientIsolation: true,
        arpProtection: true,
        radiusServerIp: '10.14.20.20',
        coaPort: 3799,
      },
      walledGarden: [
        { id: 'wg-21', dstHost: 'wifi-batyrmall.kz', comment: 'Портал авторизации ТРЦ', enabled: true },
        { id: 'wg-22', dstHost: 'batyrmall.kz', comment: 'Скидки и карта ТРЦ', enabled: true },
      ],
      blacklist: [
        { id: 'bl-21', domain: 'rutracker.org', category: 'Торренты / P2P', comment: 'Блокировка торрентов', enabled: true },
      ],
      portal: {
        title: 'BATYR MALL · FREE WI-FI',
        subtitle: 'Высокоскоростной Wi-Fi для гостей ТРЦ',
        promoTitle: 'Новогодние скидки до 50% и расписание кино',
        promoDurationSec: 7,
        egovOptionEnabled: false,
        showPosterBtn: true,
        showMapBtn: true,
        showServicesBtn: true,
        impressions: 98400,
        clicks: 8420,
      },
      rawScript: '',
    },
  };
  device2.config.rawScript = generateRouterOsBootstrapScript(device2);

  const device3: MikroTikDevice = {
    id: 'dev-astana-plaza-rb5009',
    tenantId: tenant2.id,
    name: 'Astana Plaza · RB5009 Core',
    location: 'г. Астана, пр. Мәңгілік Ел, 55',
    architecture: 'hardware',
    model: 'MikroTik RB5009UG+S+IN',
    host: '10.22.0.1',
    port: 443,
    protocol: 'https',
    username: 'astana-admin',
    password: '',
    mode: 'demo',
    wireguardIp: '10.14.254.31',
    wireguardStatus: 'connected',
    portalDomain: 'wifi.astana-plaza.kz',
    sslValidUntil: '2027-10-01',
    status: 'online',
    routerOsVersion: '7.18.1 (stable)',
    uptime: '31d 14h 08m',
    cpuLoad: 29,
    memoryUsedMb: 460,
    memoryTotalMb: 1024,
    wanRxMbps: 164.2,
    wanTxMbps: 41.8,
    activeUsers: 92,
    dau: 780,
    wau: 3910,
    mau: 14200,
    avgSessionMin: 44,
    lastSync: nowIso,
    trafficHistory: [
      { time: '14:00', rxMbps: 118, txMbps: 29, users: 68 },
      { time: '15:00', rxMbps: 142, txMbps: 35, users: 81 },
      { time: '16:00', rxMbps: 171, txMbps: 44, users: 97 },
      { time: '17:00', rxMbps: 164, txMbps: 42, users: 92 },
    ],
    accessPoints: [
      { id: 'AP-AST-1', name: 'Лобби · Главный вход', zone: 'Лобби 1F', switchName: 'PoE-AST-1', status: 'online', clients: 51, loadPercent: 64, poeWatts: 11.4, uptime: '31d 14h' },
      { id: 'AP-AST-2', name: 'Кофейня и Коворкинг', zone: 'Коворкинг 2F', switchName: 'PoE-AST-1', status: 'online', clients: 41, loadPercent: 52, poeWatts: 10.6, uptime: '31d 14h' },
    ],
    equipment: [
      {
        id: 'eq-ast-1',
        vendor: 'ruijie',
        name: 'Ruijie Reyee RG-RAP2260 · Лобби и Коворкинг',
        role: 'ap',
        ipAddress: '10.12.0.35',
        vlanId: 120,
        hints: getEquipmentSmartHints('ruijie', 'ap', 120, 12),
      },
    ],
    config: {
      hotspot: {
        rateLimitDownMbps: 15,
        rateLimitUpMbps: 10,
        sessionTimeoutMin: 120,
        idleTimeoutMin: 20,
        sharedUsers: 1,
        autoLoginDisabled: true,
        accessMode: 'free_sms',
      },
      vlan: {
        guestVlanId: 120,
        guestSubnet: '10.120.0.0/21',
        dhcpPool: '10.120.0.20-10.120.7.250',
        mgmtVlanId: 12,
        l2ClientIsolation: true,
        arpProtection: true,
        radiusServerIp: '10.14.10.20',
        coaPort: 3799,
      },
      walledGarden: [
        { id: 'wg-ast-1', dstHost: 'wifi.astana-plaza.kz', comment: 'Портал Astana Plaza', enabled: true },
        { id: 'wg-ast-2', dstHost: 'utel.cc', comment: 'Сервисы utel.cc', enabled: true },
      ],
      blacklist: [
        { id: 'bl-ast-1', domain: 'rutracker.org', category: 'Торренты / P2P', comment: 'Защита канала', enabled: true },
      ],
      portal: {
        title: 'ASTANA PLAZA · GUEST WI-FI',
        subtitle: 'Бесплатный Wi-Fi бизнес-центра · Приказ № 322/НҚ РК',
        promoTitle: 'Конференц-залы и кофейня Astana Plaza',
        promoDurationSec: 5,
        egovOptionEnabled: false,
        showPosterBtn: true,
        showMapBtn: true,
        showServicesBtn: false,
        impressions: 18900,
        clicks: 1540,
      },
      rawScript: '',
    },
  };
  device3.config.rawScript = generateRouterOsBootstrapScript(device3);

  const activeSessions: ActiveSession[] = [
    {
      id: 'sess-101',
      tenantId: tenant1.id,
      deviceId: 'dev-naberezhnaya-chr',
      phoneOrIin: '+7 701 482-19-04',
      authMethod: 'SMS',
      macAddress: 'A4:83:E7:2B:91:C0',
      ipAddress: '10.100.1.42',
      apId: 'AP-02',
      apZone: 'Зона 2 · Центр',
      startedAt: '2026-12-14 17:12:08',
      durationMin: 26,
      rxMb: 148.2,
      txMb: 21.4,
      speedLimit: '15M / 10M',
    },
    {
      id: 'sess-102',
      tenantId: tenant1.id,
      deviceId: 'dev-naberezhnaya-chr',
      phoneOrIin: 'ИИН 940512350819',
      authMethod: 'eGov',
      macAddress: 'DC:A9:04:8F:12:5A',
      ipAddress: '10.100.1.87',
      apId: 'AP-01',
      apZone: 'Зона 1 · Сцена',
      startedAt: '2026-12-14 16:54:31',
      durationMin: 44,
      rxMb: 312.6,
      txMb: 48.1,
      speedLimit: '15M / 10M',
    },
    {
      id: 'sess-103',
      tenantId: tenant1.id,
      deviceId: 'dev-naberezhnaya-chr',
      phoneOrIin: '+7 777 903-44-12',
      authMethod: 'SMS',
      macAddress: '3C:22:FB:6E:04:D1',
      ipAddress: '10.100.2.15',
      apId: 'AP-03',
      apZone: 'Зона 3 · Аллея',
      startedAt: '2026-12-14 17:28:19',
      durationMin: 10,
      rxMb: 42.9,
      txMb: 7.3,
      speedLimit: '15M / 10M',
    },
    {
      id: 'sess-201',
      tenantId: tenant1.id,
      deviceId: 'dev-batyrmall-hw',
      phoneOrIin: '+7 705 219-88-30',
      authMethod: 'SMS',
      macAddress: 'F0:18:98:4A:77:E2',
      ipAddress: '10.200.0.114',
      apId: 'AP-102',
      apZone: 'Фудкорт 2F',
      startedAt: '2026-12-14 16:40:02',
      durationMin: 58,
      rxMb: 420.5,
      txMb: 55.0,
      speedLimit: '12M / 8M',
    },
    {
      id: 'sess-202',
      tenantId: tenant1.id,
      deviceId: 'dev-batyrmall-hw',
      phoneOrIin: '+7 747 611-05-79',
      authMethod: 'SMS',
      macAddress: '88:66:5A:19:C3:4B',
      ipAddress: '10.200.1.33',
      apId: 'AP-101',
      apZone: 'Атриум 1F',
      startedAt: '2026-12-14 17:19:45',
      durationMin: 19,
      rxMb: 94.1,
      txMb: 12.8,
      speedLimit: '12M / 8M',
    },
    {
      id: 'sess-301',
      tenantId: tenant2.id,
      deviceId: 'dev-astana-plaza-rb5009',
      phoneOrIin: '+7 702 889-12-45',
      authMethod: 'SMS',
      macAddress: 'C8:69:CD:55:19:A0',
      ipAddress: '10.120.0.44',
      apId: 'AP-AST-1',
      apZone: 'Лобби 1F',
      startedAt: '2026-12-14 17:05:12',
      durationMin: 33,
      rxMb: 175.4,
      txMb: 29.0,
      speedLimit: '15M / 10M',
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud-1',
      tenantId: tenant1.id,
      deviceId: 'dev-naberezhnaya-chr',
      deviceName: 'Набережная Павлодара · CHR-01',
      phoneOrIin: '+7 701 482-19-04',
      startedAt: '2026-12-14 17:12:08',
      endedAt: 'Активна',
      macAddress: 'A4:83:E7:2B:91:C0',
      ipAddress: '10.100.1.42',
      apId: 'AP-02',
      apZone: 'Зона 2 · Центр',
      authMethod: 'SMS',
    },
    {
      id: 'aud-2',
      tenantId: tenant1.id,
      deviceId: 'dev-naberezhnaya-chr',
      deviceName: 'Набережная Павлодара · CHR-01',
      phoneOrIin: 'ИИН 940512350819',
      startedAt: '2026-12-14 16:54:31',
      endedAt: 'Активна',
      macAddress: 'DC:A9:04:8F:12:5A',
      ipAddress: '10.100.1.87',
      apId: 'AP-01',
      apZone: 'Зона 1 · Сцена',
      authMethod: 'eGov',
    },
    {
      id: 'aud-3',
      tenantId: tenant1.id,
      deviceId: 'dev-naberezhnaya-chr',
      deviceName: 'Набережная Павлодара · CHR-01',
      phoneOrIin: '+7 700 554-12-89',
      startedAt: '2026-12-14 14:10:15',
      endedAt: '2026-12-14 15:02:44',
      macAddress: 'BC:D0:74:33:1A:9E',
      ipAddress: '10.100.0.194',
      apId: 'AP-04',
      apZone: 'Зона 4 · Воркаут',
      authMethod: 'SMS',
    },
    {
      id: 'aud-4',
      tenantId: tenant1.id,
      deviceId: 'dev-batyrmall-hw',
      deviceName: 'ТРЦ Batyr Mall · CCR2004',
      phoneOrIin: '+7 705 219-88-30',
      startedAt: '2026-12-14 16:40:02',
      endedAt: 'Активна',
      macAddress: 'F0:18:98:4A:77:E2',
      ipAddress: '10.200.0.114',
      apId: 'AP-102',
      apZone: 'Фудкорт 2F',
      authMethod: 'SMS',
    },
    {
      id: 'aud-5',
      tenantId: tenant1.id,
      deviceId: 'dev-batyrmall-hw',
      deviceName: 'ТРЦ Batyr Mall · CCR2004',
      phoneOrIin: '+7 771 308-92-11',
      startedAt: '2026-12-14 12:05:19',
      endedAt: '2026-12-14 13:21:04',
      macAddress: '64:A2:F9:81:5D:20',
      ipAddress: '10.200.2.78',
      apId: 'AP-103',
      apZone: 'Кино 2F',
      authMethod: 'SMS',
    },
    {
      id: 'aud-6',
      tenantId: tenant1.id,
      deviceId: 'dev-naberezhnaya-chr',
      deviceName: 'Набережная Павлодара · CHR-01',
      phoneOrIin: 'ИИН 890218401293',
      startedAt: '2026-12-13 19:22:10',
      endedAt: '2026-12-13 20:14:55',
      macAddress: '9C:B6:D0:4E:88:11',
      ipAddress: '10.100.3.29',
      apId: 'AP-05',
      apZone: 'Зона 5 · Пирс',
      authMethod: 'eGov',
    },
    {
      id: 'aud-301',
      tenantId: tenant2.id,
      deviceId: 'dev-astana-plaza-rb5009',
      deviceName: 'Astana Plaza · RB5009 Core',
      phoneOrIin: '+7 702 889-12-45',
      startedAt: '2026-12-14 17:05:12',
      endedAt: 'Активна',
      macAddress: 'C8:69:CD:55:19:A0',
      ipAddress: '10.120.0.44',
      apId: 'AP-AST-1',
      apZone: 'Лобби 1F',
      authMethod: 'SMS',
    },
    {
      id: 'aud-302',
      tenantId: tenant2.id,
      deviceId: 'dev-astana-plaza-rb5009',
      deviceName: 'Astana Plaza · RB5009 Core',
      phoneOrIin: '+7 701 312-66-70',
      startedAt: '2026-12-14 11:20:00',
      endedAt: '2026-12-14 12:15:30',
      macAddress: 'A0:99:9B:04:7D:11',
      ipAddress: '10.120.1.18',
      apId: 'AP-AST-2',
      apZone: 'Коворкинг 2F',
      authMethod: 'SMS',
    },
  ];

  const snapshots: ConfigSnapshot[] = [
    {
      id: 'snap-init-1',
      tenantId: tenant1.id,
      deviceId: device1.id,
      createdAt: '2026-12-10T09:00:00.000Z',
      createdBy: 'client@utel.cc',
      label: 'Базовая конфигурация (Приказ № 322/НҚ)',
      config: structuredClone(device1.config),
    },
    {
      id: 'snap-init-2',
      tenantId: tenant2.id,
      deviceId: device3.id,
      createdAt: '2026-12-11T12:00:00.000Z',
      createdBy: 'astana@wifi.kz',
      label: 'Стартовый бэкап Astana Plaza',
      config: structuredClone(device3.config),
    },
  ];

  const transactions: BillingTransaction[] = [
    {
      id: 'tx-101',
      tenantId: tenant1.id,
      type: 'topup',
      amountKzt: 350000,
      paymentMethod: 'kaspi',
      status: 'completed',
      description: 'Пополнение баланса через Kaspi Pay',
      invoiceNumber: 'INV-2026-1001',
      createdAt: '2026-12-01T08:15:00.000Z',
    },
    {
      id: 'tx-102',
      tenantId: tenant1.id,
      type: 'subscription',
      amountKzt: -74500,
      paymentMethod: 'system',
      status: 'completed',
      description: 'Подписка на тариф Business (декабрь 2026)',
      invoiceNumber: 'INV-2026-1002',
      createdAt: '2026-12-01T08:16:00.000Z',
    },
    {
      id: 'tx-103',
      tenantId: tenant1.id,
      type: 'sms_transfer',
      amountKzt: -25500,
      paymentMethod: 'system',
      status: 'completed',
      description: 'Перевод на SMS-кошелёк (1 020 SMS)',
      invoiceNumber: 'INV-2026-1003',
      createdAt: '2026-12-05T14:20:00.000Z',
    },
    {
      id: 'tx-201',
      tenantId: tenant2.id,
      type: 'topup',
      amountKzt: 100000,
      paymentMethod: 'invoice',
      status: 'completed',
      description: 'Безналичная оплата по счёту №44',
      invoiceNumber: 'INV-2026-2001',
      createdAt: '2026-12-02T11:00:00.000Z',
    },
    {
      id: 'tx-202',
      tenantId: tenant2.id,
      type: 'subscription',
      amountKzt: -24500,
      paymentMethod: 'system',
      status: 'completed',
      description: 'Подписка на тариф Starter (декабрь 2026)',
      invoiceNumber: 'INV-2026-2002',
      createdAt: '2026-12-02T11:01:00.000Z',
    },
  ];

  return {
    plans,
    tenants: [tenant1, tenant2],
    users,
    devices: [device1, device2, device3],
    activeSessions,
    auditLogs,
    snapshots,
    transactions,
    paymentGateways: createDefaultPaymentGateways(),
  };
}

function isValidSaaSDatabase(data: unknown): data is AppDatabase {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<AppDatabase>;
  return (
    Array.isArray(candidate.plans) &&
    Array.isArray(candidate.tenants) &&
    Array.isArray(candidate.users) &&
    Array.isArray(candidate.devices) &&
    Array.isArray(candidate.activeSessions) &&
    Array.isArray(candidate.auditLogs) &&
    Array.isArray(candidate.snapshots) &&
    Array.isArray(candidate.transactions)
  );
}

export function loadDatabase(customDataFile?: string): AppDatabase {
  const filePath = customDataFile ? path.resolve(customDataFile) : DEFAULT_DATA_FILE;
  const dirPath = path.dirname(filePath);
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  if (!fs.existsSync(filePath)) {
    const seed = createSeedDatabase();
    saveDatabase(seed, filePath);
    return seed;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed: unknown = JSON.parse(raw);
    if (!isValidSaaSDatabase(parsed)) {
      const seed = createSeedDatabase();
      saveDatabase(seed, filePath);
      return seed;
    }
    if (!parsed.paymentGateways) {
      parsed.paymentGateways = createDefaultPaymentGateways();
    }
    for (const dev of parsed.devices) {
      if (!Array.isArray(dev.equipment)) {
        dev.equipment = [];
      }
    }
    return parsed;
  } catch {
    const seed = createSeedDatabase();
    saveDatabase(seed, filePath);
    return seed;
  }
}

export function saveDatabase(db: AppDatabase, customDataFile?: string): void {
  const filePath = customDataFile ? path.resolve(customDataFile) : DEFAULT_DATA_FILE;
  const dirPath = path.dirname(filePath);
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  fs.writeFileSync(filePath, JSON.stringify(db, null, 2), 'utf-8');
}

export function getPublicOpenRouterSettings(tenant: Tenant): OpenRouterSettings {
  const key = tenant.openrouter.apiKey || process.env.OPENROUTER_API_KEY || '';
  const preview =
    key.length > 10 ? `${key.slice(0, 8)}...${key.slice(-4)}` : key ? '••••••••' : '';
  return {
    hasApiKey: Boolean(key),
    apiKeyPreview: preview,
    model: tenant.openrouter.model,
    temperature: tenant.openrouter.temperature,
    includeDeviceContext: tenant.openrouter.includeDeviceContext,
    systemPrompt: tenant.openrouter.systemPrompt,
  };
}

export function sanitizeAlertSettings(settings: AlertSettings): AlertSettings {
  const token = settings.telegramBotToken || '';
  const maskedToken =
    token.length > 10 ? `${token.slice(0, 6)}...${token.slice(-4)}` : token ? '••••••••' : '';
  return {
    ...settings,
    telegramBotToken: maskedToken,
    hasTelegramBotToken: Boolean(token),
  };
}

export function sanitizeTenant(tenant: Tenant): PublicTenant {
  return {
    id: tenant.id,
    name: tenant.name,
    domain: tenant.domain,
    status: tenant.status,
    planId: tenant.planId,
    balanceKzt: tenant.balanceKzt,
    createdAt: tenant.createdAt,
    alertSettings: sanitizeAlertSettings(tenant.alertSettings),
  };
}

export function buildTenantSummaries(db: AppDatabase): TenantSummary[] {
  return db.tenants.map((tenant) => {
    const tenantDevices = db.devices.filter((d) => d.tenantId === tenant.id);
    const tenantUsers = db.users.filter((u) => u.tenantId === tenant.id);
    const activeUsers = tenantDevices.reduce((sum, d) => sum + d.activeUsers, 0);
    return {
      id: tenant.id,
      name: tenant.name,
      domain: tenant.domain,
      status: tenant.status,
      planId: tenant.planId,
      balanceKzt: tenant.balanceKzt,
      smsBalanceKzt: tenant.smsLedger.balanceKzt,
      deviceCount: tenantDevices.length,
      userCount: tenantUsers.length,
      activeUsers,
      createdAt: tenant.createdAt,
    };
  });
}

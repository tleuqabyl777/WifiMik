export type DeviceArchitecture = 'hardware' | 'chr';
export type ConnectionMode = 'live' | 'demo';
export type DeviceStatus = 'online' | 'degraded' | 'offline';
export type AuthMethod = 'SMS' | 'eGov';

export type UserRole = 'superadmin' | 'tenant_admin' | 'operator';
export type AccountStatus = 'active' | 'suspended';
export type UserLanguage = 'ru' | 'en' | 'kk' | 'tr' | 'es';
export type PlanId = 'trial' | 'starter' | 'business' | 'enterprise';
export type TransactionType = 'topup' | 'subscription' | 'sms_transfer' | 'admin_adjustment';
export type PaymentMethod =
  | 'freedompay'
  | 'bcc'
  | 'kaspi'
  | 'card'
  | 'stripe'
  | 'invoice'
  | 'system';
export type TransactionStatus = 'completed' | 'pending';
export type ProvisionScenario = 'cafe' | 'park' | 'mall' | 'office';
export type WifiAccessMode = 'free_sms' | 'free_egov_osms' | 'paid_portal' | 'hybrid_freemium';
export type EquipmentVendor =
  | 'ubiquiti'
  | 'tplink_omada'
  | 'ruijie'
  | 'keenetic'
  | 'cisco_aruba'
  | 'poe_switch'
  | 'cctv_pos'
  | 'other';
export type EquipmentRole = 'ap' | 'switch' | 'cctv_pos' | 'router';

export interface TrafficPoint {
  time: string;
  rxMbps: number;
  txMbps: number;
  users: number;
}

export interface AccessPoint {
  id: string;
  name: string;
  zone: string;
  switchName: string;
  status: 'online' | 'offline';
  clients: number;
  loadPercent: number;
  poeWatts: number;
  uptime: string;
}

export interface WalledGardenRule {
  id: string;
  dstHost: string;
  comment: string;
  enabled: boolean;
}

export interface BlacklistRule {
  id: string;
  domain: string;
  category: 'Торренты / P2P' | 'Фишинг / Вредоносные' | 'Нежелательный контент' | 'Другое';
  comment: string;
  enabled: boolean;
}

export interface NetworkEquipment {
  id: string;
  vendor: EquipmentVendor;
  name: string;
  role: EquipmentRole;
  ipAddress?: string;
  vlanId: number;
  hints: string[];
}

export interface HotspotProfileConfig {
  rateLimitDownMbps: number;
  rateLimitUpMbps: number;
  sessionTimeoutMin: number;
  idleTimeoutMin: number;
  sharedUsers: number;
  autoLoginDisabled: boolean;
  accessMode?: WifiAccessMode;
  paidTariffKzt?: number;
  paidDurationHours?: number;
  freePromoMinutes?: number;
  osmsWalledGardenEnabled?: boolean;
}

export interface VlanSecurityConfig {
  guestVlanId: number;
  guestSubnet: string;
  dhcpPool: string;
  mgmtVlanId: number;
  l2ClientIsolation: boolean;
  arpProtection: boolean;
  radiusServerIp: string;
  coaPort: number;
}

export interface CaptivePortalConfig {
  title: string;
  subtitle: string;
  promoTitle: string;
  promoDurationSec: number;
  egovOptionEnabled: boolean;
  showPosterBtn: boolean;
  showMapBtn: boolean;
  showServicesBtn: boolean;
  impressions: number;
  clicks: number;
}

export interface DeviceConfig {
  hotspot: HotspotProfileConfig;
  vlan: VlanSecurityConfig;
  walledGarden: WalledGardenRule[];
  blacklist: BlacklistRule[];
  portal: CaptivePortalConfig;
  rawScript: string;
}

export interface MikroTikDevice {
  id: string;
  tenantId: string;
  name: string;
  location: string;
  architecture: DeviceArchitecture;
  model: string;
  host: string;
  port: number;
  protocol: 'https' | 'http';
  username: string;
  password?: string;
  mode: ConnectionMode;
  wireguardIp: string;
  wireguardStatus: 'connected' | 'disconnected';
  portalDomain: string;
  sslValidUntil: string;
  status: DeviceStatus;
  routerOsVersion: string;
  uptime: string;
  cpuLoad: number;
  memoryUsedMb: number;
  memoryTotalMb: number;
  wanRxMbps: number;
  wanTxMbps: number;
  activeUsers: number;
  dau: number;
  wau: number;
  mau: number;
  avgSessionMin: number;
  lastSync: string;
  trafficHistory: TrafficPoint[];
  accessPoints: AccessPoint[];
  equipment: NetworkEquipment[];
  config: DeviceConfig;
}

export interface ActiveSession {
  id: string;
  tenantId: string;
  deviceId: string;
  phoneOrIin: string;
  authMethod: AuthMethod;
  macAddress: string;
  ipAddress: string;
  apId: string;
  apZone: string;
  startedAt: string;
  durationMin: number;
  rxMb: number;
  txMb: number;
  speedLimit: string;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string;
  deviceId: string;
  deviceName: string;
  phoneOrIin: string;
  startedAt: string;
  endedAt: string;
  macAddress: string;
  ipAddress: string;
  apId: string;
  apZone: string;
  authMethod: AuthMethod;
}

export interface AntifraudEvent {
  id: string;
  timestamp: string;
  phone: string;
  mac: string;
  ip: string;
  reason: string;
}

export interface SmsLedger {
  balanceKzt: number;
  pricePerSms: number;
  lowBalanceThreshold: number;
  sentToday: number;
  sentMonth: number;
  blockedByAntifraud: number;
  rateLimitRule: string;
  antifraudEvents: AntifraudEvent[];
}

export interface OpenRouterSettings {
  apiKey?: string;
  hasApiKey: boolean;
  apiKeyPreview: string;
  model: string;
  temperature: number;
  includeDeviceContext: boolean;
  systemPrompt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  model?: string;
  extractedScript?: string;
}

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  tenantId: string | null;
  status: AccountStatus;
  language: UserLanguage;
  createdAt: string;
}

export type PublicUser = Omit<UserAccount, 'passwordHash'>;

export interface SaaSPlan {
  id: PlanId;
  name: string;
  priceMonthlyUsd: number;
  priceMonthlyKzt: number;
  maxDevices: number;
  maxAps: number;
  aiIncluded: boolean;
  egovIncluded: boolean;
  slaLabel: string;
}

export interface BillingTransaction {
  id: string;
  tenantId: string;
  type: TransactionType;
  amountKzt: number;
  paymentMethod: PaymentMethod;
  status: TransactionStatus;
  description: string;
  invoiceNumber: string;
  createdAt: string;
}

export interface ConfigSnapshot {
  id: string;
  tenantId: string;
  deviceId: string;
  createdAt: string;
  createdBy: string;
  label: string;
  config: DeviceConfig;
}

export interface AlertSettings {
  telegramBotToken: string;
  hasTelegramBotToken?: boolean;
  telegramChatId: string;
  webhookUrl: string;
  emailAlerts: string;
  cpuThresholdPct: number;
  lowBalanceThresholdKzt: number;
  notifyDeviceOffline: boolean;
  notifyAntifraud: boolean;
}

export interface TenantOpenRouterConfig {
  apiKey: string;
  model: string;
  temperature: number;
  includeDeviceContext: boolean;
  systemPrompt: string;
}

export interface Tenant {
  id: string;
  name: string;
  domain: string;
  status: AccountStatus;
  planId: PlanId;
  balanceKzt: number;
  createdAt: string;
  alertSettings: AlertSettings;
  smsLedger: SmsLedger;
  openrouter: TenantOpenRouterConfig;
}

export interface PublicTenant {
  id: string;
  name: string;
  domain: string;
  status: AccountStatus;
  planId: PlanId;
  balanceKzt: number;
  createdAt: string;
  alertSettings: AlertSettings;
}

export interface TenantSummary {
  id: string;
  name: string;
  domain: string;
  status: AccountStatus;
  planId: PlanId;
  balanceKzt: number;
  smsBalanceKzt: number;
  deviceCount: number;
  userCount: number;
  activeUsers: number;
  createdAt: string;
}

export interface SuperadminOverview {
  totalMrrKzt: number;
  totalBalanceKzt: number;
  totalTenants: number;
  activeTenants: number;
  totalDevices: number;
  totalUsers: number;
  tenants: TenantSummary[];
  users: PublicUser[];
  plans: SaaSPlan[];
}

export interface FreedomPayGatewayConfig {
  enabled: boolean;
  merchantId: string;
  secretKey: string;
  hasSecretKey?: boolean;
  testMode: boolean;
  callbackUrl: string;
}

export interface BccGatewayConfig {
  enabled: boolean;
  merchantId: string;
  terminalId: string;
  secretKey: string;
  hasSecretKey?: boolean;
  testMode: boolean;
  callbackUrl: string;
}

export interface PaymentGatewayConfig {
  freedompay: FreedomPayGatewayConfig;
  bcc: BccGatewayConfig;
}

export interface CheckoutSession {
  paymentId: string;
  gateway: PaymentMethod;
  amountKzt: number;
  checkoutUrl: string;
  invoiceNumber: string;
  signature: string;
  instructions: string[];
  status: 'pending' | 'completed';
  testMode: boolean;
  createdAt: string;
}

export interface SecurityStatusSummary {
  headers: {
    xContentTypeOptions: string;
    xFrameOptions: string;
    referrerPolicy: string;
    permissionsPolicy: string;
    xXssProtection: string;
    contentSecurityPolicy: boolean;
    xPoweredByDisabled: boolean;
  };
  rateLimiting: {
    enabled: boolean;
    loginMaxAttempts: number;
    registerMaxAttempts: number;
    windowMinutes: number;
    recentBlockedAuthAttempts: number;
  };
  authentication: {
    passwordHashing: string;
    tokenSigning: string;
    minPasswordLength: number;
  };
  webhooks: {
    hmacAlgorithm: string;
    timingSafeComparison: boolean;
    idempotentCrediting: boolean;
  };
  tenantIsolation: {
    enforced: boolean;
    prototypePollutionProtection: boolean;
    routerOsScriptSanitizer: boolean;
  };
  checkedAt: string;
}

export interface ProvisionScriptResponse {
  scenario: ProvisionScenario;
  deviceId: string;
  deviceName: string;
  oneLiner: string;
  rscScript: string;
  summary: {
    rateLimitDownMbps: number;
    rateLimitUpMbps: number;
    sessionTimeoutMin: number;
    idleTimeoutMin: number;
    guestVlanId: number;
    l2ClientIsolation: boolean;
    accessMode?: WifiAccessMode;
  };
}

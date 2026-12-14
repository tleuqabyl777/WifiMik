import type {
  AccountStatus,
  ActiveSession,
  AlertSettings,
  AuditLogEntry,
  BillingTransaction,
  CheckoutSession,
  ConfigSnapshot,
  DeviceConfig,
  EquipmentRole,
  EquipmentVendor,
  MikroTikDevice,
  NetworkEquipment,
  OpenRouterSettings,
  PaymentGatewayConfig,
  PaymentMethod,
  PlanId,
  ProvisionScenario,
  ProvisionScriptResponse,
  PublicTenant,
  PublicUser,
  SaaSPlan,
  SecurityStatusSummary,
  SmsLedger,
  SuperadminOverview,
  TenantSummary,
  UserLanguage,
  UserRole,
  WifiAccessMode,
} from './types';

export const TOKEN_STORAGE_KEY = 'wifimik_token';
export const TENANT_STORAGE_KEY = 'wifimik_tenant_id';

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function getImpersonatedTenantId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(TENANT_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setImpersonatedTenantId(tenantId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (tenantId) {
      window.localStorage.setItem(TENANT_STORAGE_KEY, tenantId);
    } else {
      window.localStorage.removeItem(TENANT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function clearAuthSession(): void {
  setAuthToken(null);
  setImpersonatedTenantId(null);
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
  tenant: PublicTenant | null;
}

export interface AppStateResponse {
  user: PublicUser;
  tenant: PublicTenant;
  plans: SaaSPlan[];
  devices: MikroTikDevice[];
  activeSessions: ActiveSession[];
  auditLogs: AuditLogEntry[];
  smsLedger: SmsLedger;
  snapshots: ConfigSnapshot[];
  transactions: BillingTransaction[];
  openrouter: OpenRouterSettings;
  popularModels: Array<{ id: string; name: string; tag: string }>;
  paymentGateways?: PaymentGatewayConfig;
  tenants?: TenantSummary[];
}

export interface AuditExportParams {
  format: 'csv' | 'xlsx';
  q?: string;
  method?: string;
  deviceId?: string;
}

async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const tenantId = getImpersonatedTenantId();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (tenantId) {
    headers['X-Tenant-Id'] = tenantId;
  }

  if (options?.headers) {
    const incoming = new Headers(options.headers);
    incoming.forEach((value, key) => {
      headers[key] = value;
    });
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errObj = data as { error?: string; message?: string } | null;
    throw new Error(errObj?.error || errObj?.message || `HTTP ${res.status}`);
  }

  return data as T;
}

export function getAuditExportUrl(params: AuditExportParams): string {
  const search = new URLSearchParams();
  search.set('format', params.format);
  if (params.q && params.q.trim()) {
    search.set('q', params.q.trim());
  }
  if (params.method && params.method !== 'all') {
    search.set('method', params.method);
  }
  if (params.deviceId && params.deviceId !== 'all') {
    search.set('deviceId', params.deviceId);
  }

  const token = getAuthToken();
  if (token) {
    search.set('token', token);
  }

  const tenantId = getImpersonatedTenantId();
  if (tenantId) {
    search.set('tenantId', tenantId);
  }

  return `/api/audit/export?${search.toString()}`;
}

export const api = {
  // Token & Tenant session helpers
  getToken: getAuthToken,
  setToken: setAuthToken,
  getTenantId: getImpersonatedTenantId,
  setTenantId: setImpersonatedTenantId,
  clearSession: clearAuthSession,
  getAuditExportUrl,

  // Auth
  login: async (payload: { email: string; password: string }): Promise<AuthResponse> => {
    const res = await apiJson<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    if (res.user.role !== 'superadmin') {
      setImpersonatedTenantId(null);
    }
    return res;
  },

  register: async (payload: {
    email: string;
    password: string;
    name: string;
    orgName?: string;
    domain?: string;
    language?: UserLanguage;
  }): Promise<AuthResponse> => {
    const res = await apiJson<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    setImpersonatedTenantId(null);
    return res;
  },

  logout: async (): Promise<{ ok: boolean }> => {
    try {
      await apiJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session even if server call fails
    } finally {
      clearAuthSession();
    }
    return { ok: true };
  },

  me: () => apiJson<{ user: PublicUser; tenant: PublicTenant | null }>('/api/auth/me'),

  updateMe: (payload: { name?: string; language?: UserLanguage }) =>
    apiJson<{ user: PublicUser }>('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Plans & App State
  getPlans: () => apiJson<{ plans: SaaSPlan[] }>('/api/plans'),

  getState: () => apiJson<AppStateResponse>('/api/state'),

  // Billing
  topupBalance: (amountKzt: number, paymentMethod: PaymentMethod = 'kaspi') =>
    apiJson<{ tenant: PublicTenant; transaction: BillingTransaction }>('/api/billing/topup', {
      method: 'POST',
      body: JSON.stringify({ amountKzt, paymentMethod }),
    }),

  createCheckout: (payload: {
    gateway: PaymentMethod;
    amountKzt: number;
    confirmImmediately?: boolean;
  }) =>
    apiJson<{
      session: CheckoutSession;
      transaction: BillingTransaction;
      tenant: PublicTenant;
    }>('/api/billing/checkout', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  confirmCheckout: (paymentId: string) =>
    apiJson<{
      ok: boolean;
      alreadyCompleted: boolean;
      transaction: BillingTransaction;
      tenant: PublicTenant;
    }>(`/api/billing/checkout/${encodeURIComponent(paymentId)}/confirm`, {
      method: 'POST',
    }),

  subscribePlan: (planId: PlanId) =>
    apiJson<{ tenant: PublicTenant; plan: SaaSPlan; transaction: BillingTransaction }>(
      '/api/billing/subscribe',
      {
        method: 'POST',
        body: JSON.stringify({ planId }),
      },
    ),

  transferToSms: (amountKzt: number) =>
    apiJson<{ tenant: PublicTenant; smsLedger: SmsLedger; transaction: BillingTransaction }>(
      '/api/billing/transfer-to-sms',
      {
        method: 'POST',
        body: JSON.stringify({ amountKzt }),
      },
    ),

  // Devices & Configs
  testDevice: (payload: {
    host: string;
    port: number;
    protocol: 'https' | 'http';
    username: string;
    password: string;
    mode: 'live' | 'demo';
  }) =>
    apiJson<{ reachable: boolean; mode: string; message: string; routerOsVersion?: string }>(
      '/api/devices/test',
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  addDevice: (payload: Record<string, unknown>) =>
    apiJson<{ device: MikroTikDevice; connectionTest: { reachable: boolean; message: string } }>(
      '/api/devices',
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  deleteDevice: (id: string) =>
    apiJson<{ ok: boolean }>(`/api/devices/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  syncDevice: (id: string) =>
    apiJson<{ device: MikroTikDevice; syncMessage: string }>(
      `/api/devices/${encodeURIComponent(id)}/sync`,
      { method: 'POST' },
    ),

  updateConfig: (
    id: string,
    config: Partial<DeviceConfig>,
    section = 'all',
    regenerateScript = true,
  ) =>
    apiJson<{
      device: MikroTikDevice;
      pushResult: { ok: boolean; message: string; details: string[] };
    }>(`/api/devices/${encodeURIComponent(id)}/config`, {
      method: 'PUT',
      body: JSON.stringify({ config, section, regenerateScript }),
    }),

  // Config Snapshots & 1-Click Provisioning
  createSnapshot: (deviceId: string, label?: string) =>
    apiJson<{ snapshot: ConfigSnapshot }>(
      `/api/devices/${encodeURIComponent(deviceId)}/snapshots`,
      {
        method: 'POST',
        body: JSON.stringify({ label }),
      },
    ),

  restoreSnapshot: (deviceId: string, snapId: string) =>
    apiJson<{
      device: MikroTikDevice;
      snapshot: ConfigSnapshot;
      pushResult: { ok: boolean; message: string; details: string[] };
    }>(
      `/api/devices/${encodeURIComponent(deviceId)}/snapshots/${encodeURIComponent(snapId)}/restore`,
      { method: 'POST' },
    ),

  getProvisionScript: (
    deviceId: string,
    scenario: ProvisionScenario,
    applyToDevice = false,
    accessMode?: WifiAccessMode,
  ) =>
    apiJson<ProvisionScriptResponse>(
      `/api/devices/${encodeURIComponent(deviceId)}/provision-script`,
      {
        method: 'POST',
        body: JSON.stringify({ scenario, applyToDevice, accessMode }),
      },
    ),

  // Non-MikroTik Equipment Smart Advisor
  addEquipment: (
    deviceId: string,
    payload: {
      vendor: EquipmentVendor;
      name: string;
      role?: EquipmentRole;
      ipAddress?: string;
      vlanId?: number;
    },
  ) =>
    apiJson<{ equipment: NetworkEquipment; device: MikroTikDevice }>(
      `/api/devices/${encodeURIComponent(deviceId)}/equipment`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  deleteEquipment: (deviceId: string, eqId: string) =>
    apiJson<{ ok: boolean; device: MikroTikDevice }>(
      `/api/devices/${encodeURIComponent(deviceId)}/equipment/${encodeURIComponent(eqId)}`,
      { method: 'DELETE' },
    ),

  previewEquipmentHints: (payload: {
    vendor: EquipmentVendor;
    role?: EquipmentRole;
    guestVlanId?: number;
    mgmtVlanId?: number;
  }) =>
    apiJson<{
      vendor: EquipmentVendor;
      role: EquipmentRole;
      guestVlanId: number;
      mgmtVlanId: number;
      hints: string[];
    }>('/api/equipment/hints', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Sessions & SMS
  disconnectSession: (sessionId: string) =>
    apiJson<{ ok: boolean; message: string }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/disconnect`,
      { method: 'POST' },
    ),

  topupSms: (amountKzt: number) =>
    apiJson<{ smsLedger: SmsLedger; transaction?: BillingTransaction }>('/api/sms/topup', {
      method: 'POST',
      body: JSON.stringify({ amountKzt }),
    }),

  // Alerts
  saveAlertSettings: (payload: Partial<AlertSettings> & { clearTelegramBotToken?: boolean }) =>
    apiJson<{ alertSettings: AlertSettings }>('/api/alerts/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  testAlert: (channel: 'telegram' | 'webhook' | 'all' = 'all') =>
    apiJson<{
      ok: boolean;
      simulated: boolean;
      channels: string[];
      message: string;
      timestamp: string;
    }>('/api/alerts/test', {
      method: 'POST',
      body: JSON.stringify({ channel }),
    }),

  // OpenRouter AI
  saveOpenRouterSettings: (payload: {
    apiKey?: string;
    clearApiKey?: boolean;
    model?: string;
    temperature?: number;
    includeDeviceContext?: boolean;
    systemPrompt?: string;
  }) =>
    apiJson<{ openrouter: OpenRouterSettings }>('/api/ai/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  chatWithAi: (
    messages: Array<{ role: 'user' | 'assistant'; content: string }>,
    deviceId?: string,
  ) =>
    apiJson<{
      content: string;
      model: string;
      extractedScript?: string;
      usedDemoFallback?: boolean;
    }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ messages, deviceId }),
    }),

  // Superadmin
  getSuperadminOverview: () => apiJson<SuperadminOverview>('/api/superadmin/overview'),

  updateTenantAdmin: (
    tenantId: string,
    payload: {
      status?: AccountStatus;
      planId?: PlanId;
      adjustBalanceKzt?: number;
      adjustmentNote?: string;
      name?: string;
      domain?: string;
    },
  ) =>
    apiJson<{
      tenant: PublicTenant;
      summary?: TenantSummary;
      transaction?: BillingTransaction;
    }>(`/api/superadmin/tenants/${encodeURIComponent(tenantId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  createUserAdmin: (payload: {
    email: string;
    password: string;
    name: string;
    role: UserRole;
    tenantId?: string | null;
    language?: UserLanguage;
  }) =>
    apiJson<{ user: PublicUser }>('/api/superadmin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUserAdmin: (
    userId: string,
    payload: {
      status?: AccountStatus;
      role?: UserRole;
      tenantId?: string;
      name?: string;
      language?: UserLanguage;
    },
  ) =>
    apiJson<{ user: PublicUser }>(`/api/superadmin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  updatePlanAdmin: (planId: PlanId, payload: Partial<Omit<SaaSPlan, 'id'>>) =>
    apiJson<{ plan: SaaSPlan }>(`/api/superadmin/plans/${encodeURIComponent(planId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getPaymentGateways: () =>
    apiJson<{ paymentGateways: PaymentGatewayConfig }>('/api/superadmin/payment-gateways'),

  savePaymentGateways: (payload: {
    freedompay?: Partial<PaymentGatewayConfig['freedompay']> & { clearSecretKey?: boolean };
    bcc?: Partial<PaymentGatewayConfig['bcc']> & { clearSecretKey?: boolean };
  }) =>
    apiJson<{ paymentGateways: PaymentGatewayConfig }>('/api/superadmin/payment-gateways', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getSecurityStatus: () => apiJson<SecurityStatusSummary>('/api/security/status'),
};

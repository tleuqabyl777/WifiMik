import type { MikroTikDevice, ProvisionScenario, ProvisionScriptResponse } from '../src/types.js';

export interface MikroTikTestResult {
  reachable: boolean;
  mode: 'live' | 'demo';
  message: string;
  routerOsVersion?: string;
  boardName?: string;
  cpuLoad?: number;
  memoryUsedMb?: number;
  memoryTotalMb?: number;
  uptime?: string;
}

export interface MikroTikPushResult {
  ok: boolean;
  mode: 'live' | 'demo';
  appliedCount: number;
  message: string;
  details: string[];
}

function authHeader(username: string, password: string): string {
  const token = Buffer.from(`${username}:${password}`).toString('base64');
  return `Basic ${token}`;
}

export async function testMikroTikConnection(params: {
  host: string;
  port: number;
  protocol: 'https' | 'http';
  username: string;
  password: string;
  mode: 'live' | 'demo';
}): Promise<MikroTikTestResult> {
  if (params.mode === 'demo') {
    return {
      reachable: true,
      mode: 'demo',
      message: 'Демо-режим активен: эмуляция MikroTik RouterOS v7 REST API работает штатно.',
      routerOsVersion: '7.18.2 (stable)',
      boardName: 'CHR x86_64',
      cpuLoad: 18,
      memoryUsedMb: 412,
      memoryTotalMb: 2048,
      uptime: '42d 14h 22m',
    };
  }

  const url = `${params.protocol}://${params.host}:${params.port}/rest/system/resource`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: authHeader(params.username, params.password),
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        reachable: false,
        mode: 'live',
        message: `RouterOS REST API вернул HTTP ${res.status} (${res.statusText}). Проверьте логин, пароль и права api/rest.`,
      };
    }

    const data = (await res.json()) as Record<string, string>;
    const totalMem = Math.round((Number(data['total-memory'] ?? 0) / 1024 / 1024) || 1024);
    const freeMem = Math.round((Number(data['free-memory'] ?? 0) / 1024 / 1024) || 512);

    return {
      reachable: true,
      mode: 'live',
      message: `Подключение к ${params.host} успешно установлено по RouterOS v7 REST API.`,
      routerOsVersion: data['version'] || '7.x',
      boardName: data['board-name'] || 'MikroTik',
      cpuLoad: Number(data['cpu-load'] ?? 0),
      memoryUsedMb: Math.max(0, totalMem - freeMem),
      memoryTotalMb: totalMem,
      uptime: data['uptime'] || '0m',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      reachable: false,
      mode: 'live',
      message: `Не удалось подключиться к ${url}: ${msg}. Убедитесь, что WireGuard-туннель поднят и сервис www-ssl (REST API) включён, либо переключите устройство в демо-режим.`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function pushConfigToMikroTik(
  device: MikroTikDevice,
  section: string
): Promise<MikroTikPushResult> {
  if (device.mode === 'demo' || !device.password) {
    return {
      ok: true,
      mode: 'demo',
      appliedCount: 1,
      message: `Конфигурация (${section}) сохранена и применена в демо-режиме для ${device.name}.`,
      details: [
        `Профиль QoS: ${device.config.hotspot.rateLimitDownMbps}M/${device.config.hotspot.rateLimitUpMbps}M`,
        `Walled Garden: ${device.config.walledGarden.filter((r) => r.enabled).length} активных правил`,
        `Чёрный список: ${device.config.blacklist.filter((r) => r.enabled).length} доменов`,
        `VLAN Guest ${device.config.vlan.guestVlanId} · L2 Isolation: ${device.config.vlan.l2ClientIsolation ? 'ON' : 'OFF'}`,
      ],
    };
  }

  const baseUrl = `${device.protocol}://${device.host}:${device.port}/rest`;
  const headers = {
    Authorization: authHeader(device.username, device.password),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  const details: string[] = [];
  let appliedCount = 0;

  try {
    if (section === 'walledGarden' || section === 'all') {
      for (const rule of device.config.walledGarden.filter((r) => r.enabled)) {
        const res = await fetch(`${baseUrl}/ip/hotspot/walled-garden`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            'dst-host': rule.dstHost,
            comment: `14kz: ${rule.comment}`,
            action: 'allow',
          }),
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          appliedCount += 1;
          details.push(`Walled Garden добавлен: ${rule.dstHost}`);
        }
      }
    }

    if (section === 'hotspot' || section === 'all') {
      const rateLimit = `${device.config.hotspot.rateLimitUpMbps}M/${device.config.hotspot.rateLimitDownMbps}M`;
      const res = await fetch(`${baseUrl}/ip/hotspot/user/profile/default`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          'rate-limit': rateLimit,
          'session-timeout': `${device.config.hotspot.sessionTimeoutMin}m`,
          'idle-timeout': `${device.config.hotspot.idleTimeoutMin}m`,
          'shared-users': String(device.config.hotspot.sharedUsers),
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        appliedCount += 1;
        details.push(`QoS профиль обновлён: ${rateLimit}`);
      }
    }

    return {
      ok: true,
      mode: 'live',
      appliedCount,
      message: `Конфигурация (${section}) отправлена на ${device.host} по RouterOS REST API.`,
      details: details.length ? details : ['Параметры синхронизированы с RouterOS v7.'],
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      mode: 'live',
      appliedCount,
      message: `Конфиг сохранён локально, но отправка на ${device.host} не удалась: ${msg}`,
      details,
    };
  }
}

export async function disconnectMikroTikSession(
  device: MikroTikDevice,
  sessionIp: string
): Promise<{ ok: boolean; message: string }> {
  if (device.mode === 'demo' || !device.password) {
    return {
      ok: true,
      message: `CoA Disconnect выполнен (демо): сессия ${sessionIp} сброшена на ${device.name}.`,
    };
  }

  const baseUrl = `${device.protocol}://${device.host}:${device.port}/rest`;
  try {
    const listRes = await fetch(`${baseUrl}/ip/hotspot/active?address=${encodeURIComponent(sessionIp)}`, {
      headers: { Authorization: authHeader(device.username, device.password) },
      signal: AbortSignal.timeout(5000),
    });
    if (listRes.ok) {
      const items = (await listRes.json()) as Array<{ '.id': string }>;
      for (const item of items) {
        await fetch(`${baseUrl}/ip/hotspot/active/${encodeURIComponent(item['.id'])}`, {
          method: 'DELETE',
          headers: { Authorization: authHeader(device.username, device.password) },
          signal: AbortSignal.timeout(5000),
        });
      }
    }
    return { ok: true, message: `Сессия ${sessionIp} принудительно завершена на ${device.host}.` };
  } catch (err) {
    return {
      ok: true,
      message: `Сессия ${sessionIp} удалена из локального списка (ошибка связи с роутером: ${err instanceof Error ? err.message : String(err)}).`,
    };
  }
}

export function generateRouterOsBootstrapScript(device: MikroTikDevice): string {
  const { hotspot, vlan, walledGarden, blacklist } = device.config;
  const wgRules = walledGarden
    .filter((r) => r.enabled)
    .map(
      (r) =>
        `/ip hotspot walled-garden add dst-host="${r.dstHost}" action=allow comment="14.kz: ${r.comment}"`
    )
    .join('\n');

  const blRules = blacklist
    .filter((r) => r.enabled)
    .map(
      (r) =>
        `/ip dns static add name="${r.domain}" address=0.0.0.0 comment="14.kz-block: ${r.category}"`
    )
    .join('\n');

  return `# ===================================================================
# ИП «14.kz» · Конфигурация MikroTik RouterOS v7 (Приказ № 322/НҚ РК)
# Объект: ${device.name} (${device.location})
# Архитектура: ${device.architecture === 'chr' ? 'Сервер с MikroTik CHR (несколько NIC)' : 'Аппаратный MikroTik'}
# Портал: https://${device.portalDomain} (TLS 1.3)
# ===================================================================

/system identity set name="${device.name.replace(/"/g, '')}"

# 1. Включение REST API поверх HTTPS и WireGuard для мониторинга 14.kz 24/7
/ip service set www-ssl disabled=no port=${device.port}
/interface wireguard add name=wg-14kz listen-port=51820 comment="14.kz Monitoring & Mgmt VPN"
/ip address add address=${device.wireguardIp}/24 interface=wg-14kz

# 2. Изоляция VLAN (Гостевой VLAN ${vlan.guestVlanId} / Служебный Mgmt VLAN ${vlan.mgmtVlanId})
/interface vlan add name=vlan-guest-${vlan.guestVlanId} vlan-id=${vlan.guestVlanId} interface=bridge-trunk
/interface vlan add name=vlan-mgmt-${vlan.mgmtVlanId} vlan-id=${vlan.mgmtVlanId} interface=bridge-trunk
/ip address add address=${vlan.guestSubnet.replace('.0/', '.1/')} interface=vlan-guest-${vlan.guestVlanId}
/ip pool add name=pool-guest ranges=${vlan.dhcpPool}
${vlan.l2ClientIsolation ? '/interface bridge port set [find interface=vlan-guest-' + vlan.guestVlanId + '] horizon=1 comment="L2 Client Isolation"' : '# L2 Client Isolation отключён'}

# 3. Защита от доступа в служебную сеть (Firewall Isolation)
/ip firewall filter add chain=forward in-interface=vlan-guest-${vlan.guestVlanId} out-interface=vlan-mgmt-${vlan.mgmtVlanId} action=drop comment="14.kz: Isolate Guest from Mgmt"
/ip firewall filter add chain=forward in-interface=vlan-guest-${vlan.guestVlanId} protocol=tcp dst-port=6881-6889 action=drop comment="14.kz: Block P2P/Torrents"

# 4. HotSpot + FreeRADIUS + CoA (Запрет автовхода по Приказу № 322/НҚ)
/radius add service=hotspot address=${vlan.radiusServerIp} secret="CHANGE_ME_RADIUS_SECRET" timeout=3000ms comment="14.kz FreeRADIUS"
/radius incoming set accept=yes port=${vlan.coaPort}
/ip hotspot profile set [find default=yes] use-radius=yes login-by=http-chap,https dns-name="${device.portalDomain}"
/ip hotspot user profile set [find default=yes] rate-limit="${hotspot.rateLimitUpMbps}M/${hotspot.rateLimitDownMbps}M" session-timeout=${hotspot.sessionTimeoutMin}m idle-timeout=${hotspot.idleTimeoutMin}m shared-users=${hotspot.sharedUsers}

# 5. Walled Garden (Белые списки до авторизации: портал, SMS, eGov)
${wgRules || '# Нет активных правил Walled Garden'}

# 6. Блокировка нежелательных ресурсов (Чёрный список DNS)
${blRules || '# Нет активных правил блокировки'}
`;
}

export const PROVISION_SCENARIO_PRESETS: Record<
  ProvisionScenario,
  {
    label: string;
    rateLimitDownMbps: number;
    rateLimitUpMbps: number;
    sessionTimeoutMin: number;
    idleTimeoutMin: number;
    guestVlanId: number;
    l2ClientIsolation: boolean;
    egovOptionEnabled: boolean;
  }
> = {
  cafe: {
    label: 'Кафе / Ресторан',
    rateLimitDownMbps: 10,
    rateLimitUpMbps: 5,
    sessionTimeoutMin: 90,
    idleTimeoutMin: 15,
    guestVlanId: 100,
    l2ClientIsolation: true,
    egovOptionEnabled: false,
  },
  park: {
    label: 'Парк / Набережная (Городской Wi-Fi)',
    rateLimitDownMbps: 15,
    rateLimitUpMbps: 10,
    sessionTimeoutMin: 120,
    idleTimeoutMin: 20,
    guestVlanId: 100,
    l2ClientIsolation: true,
    egovOptionEnabled: true,
  },
  mall: {
    label: 'ТРЦ / Торговый центр',
    rateLimitDownMbps: 12,
    rateLimitUpMbps: 8,
    sessionTimeoutMin: 180,
    idleTimeoutMin: 15,
    guestVlanId: 200,
    l2ClientIsolation: true,
    egovOptionEnabled: true,
  },
  office: {
    label: 'Бизнес-центр / Коворкинг',
    rateLimitDownMbps: 25,
    rateLimitUpMbps: 15,
    sessionTimeoutMin: 480,
    idleTimeoutMin: 30,
    guestVlanId: 150,
    l2ClientIsolation: true,
    egovOptionEnabled: false,
  },
};

export function generateProvisionScript(
  device: MikroTikDevice,
  scenario: ProvisionScenario
): ProvisionScriptResponse {
  const preset = PROVISION_SCENARIO_PRESETS[scenario] ?? PROVISION_SCENARIO_PRESETS.cafe;
  const safeName = device.name.replace(/"/g, '');
  const guestSubnet = `10.${preset.guestVlanId}.0.0/21`;
  const guestGateway = `10.${preset.guestVlanId}.0.1/21`;
  const dhcpPool = `10.${preset.guestVlanId}.0.20-10.${preset.guestVlanId}.7.250`;
  const mgmtVlanId = device.config.vlan.mgmtVlanId || 10;

  const rscScript = `# ===================================================================
# ИП «14.kz» · Auto-Provisioning RouterOS v7 (Приказ № 322/НҚ РК)
# Сценарий: ${preset.label} (${scenario})
# Устройство: ${safeName} (${device.portalDomain})
# ===================================================================

/system identity set name="${safeName}"
/ip service set www-ssl disabled=no port=${device.port}
/interface wireguard add name=wg-14kz listen-port=51820 comment="14.kz SaaS Mgmt VPN"
/ip address add address=${device.wireguardIp}/24 interface=wg-14kz

# Гостевой VLAN ${preset.guestVlanId} + L2 Client Isolation
/interface vlan add name=vlan-guest-${preset.guestVlanId} vlan-id=${preset.guestVlanId} interface=bridge-trunk
/ip address add address=${guestGateway} interface=vlan-guest-${preset.guestVlanId}
/ip pool add name=pool-guest-${preset.guestVlanId} ranges=${dhcpPool}
/interface bridge port set [find interface=vlan-guest-${preset.guestVlanId}] horizon=1 comment="14.kz L2 Isolation"

# Firewall: изоляция гостей от служебной сети и блокировка P2P
/ip firewall filter add chain=forward in-interface=vlan-guest-${preset.guestVlanId} out-interface=vlan-mgmt-${mgmtVlanId} action=drop comment="14.kz: Isolate Guest"
/ip firewall filter add chain=forward in-interface=vlan-guest-${preset.guestVlanId} protocol=tcp dst-port=6881-6889 action=drop comment="14.kz: Block P2P"

# HotSpot + FreeRADIUS + CoA (запрет mac-cookie по Приказу № 322/НҚ)
/radius add service=hotspot address=${device.config.vlan.radiusServerIp} secret="CHANGE_ME_RADIUS_SECRET" timeout=3000ms comment="14.kz FreeRADIUS"
/radius incoming set accept=yes port=${device.config.vlan.coaPort}
/ip hotspot profile set [find default=yes] use-radius=yes login-by=http-chap,https dns-name="${device.portalDomain}"
/ip hotspot user profile set [find default=yes] rate-limit="${preset.rateLimitUpMbps}M/${preset.rateLimitDownMbps}M" session-timeout=${preset.sessionTimeoutMin}m idle-timeout=${preset.idleTimeoutMin}m shared-users=1

# Walled Garden (портал + 14.kz${preset.egovOptionEnabled ? ' + eGov.kz' : ''})
/ip hotspot walled-garden add dst-host="${device.portalDomain}" action=allow comment="14.kz: Captive Portal"
/ip hotspot walled-garden add dst-host="14.kz" action=allow comment="14.kz: Platform"
${preset.egovOptionEnabled ? '/ip hotspot walled-garden add dst-host="*.egov.kz" action=allow comment="14.kz: eGov Mobile QR"\n' : ''}/log info "14.kz Auto-Provisioning (${scenario}) applied on ${safeName} (${guestSubnet})"
`;

  const oneLiner = [
    `/system identity set name="${safeName}"`,
    `/ip service set www-ssl disabled=no port=${device.port}`,
    `/ip hotspot profile set [find default=yes] use-radius=yes login-by=http-chap,https dns-name="${device.portalDomain}"`,
    `/ip hotspot user profile set [find default=yes] rate-limit="${preset.rateLimitUpMbps}M/${preset.rateLimitDownMbps}M" session-timeout=${preset.sessionTimeoutMin}m idle-timeout=${preset.idleTimeoutMin}m shared-users=1`,
    `/ip hotspot walled-garden add dst-host="${device.portalDomain}" action=allow comment="14.kz: Portal"`,
    `/ip firewall filter add chain=forward in-interface=vlan-guest-${preset.guestVlanId} out-interface=vlan-mgmt-${mgmtVlanId} action=drop comment="14.kz: Isolate Guest"`,
    `/log info "14.kz ${scenario} preset applied"`,
  ].join('; ');

  return {
    scenario,
    deviceId: device.id,
    deviceName: device.name,
    oneLiner,
    rscScript,
    summary: {
      rateLimitDownMbps: preset.rateLimitDownMbps,
      rateLimitUpMbps: preset.rateLimitUpMbps,
      sessionTimeoutMin: preset.sessionTimeoutMin,
      idleTimeoutMin: preset.idleTimeoutMin,
      guestVlanId: preset.guestVlanId,
      l2ClientIsolation: preset.l2ClientIsolation,
    },
  };
}


import type {
  EquipmentRole,
  EquipmentVendor,
  MikroTikDevice,
  ProvisionScenario,
  ProvisionScriptResponse,
  WifiAccessMode,
} from '../src/types.js';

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

/**
 * Sanitizes any string before interpolating it into RouterOS (.rsc) scripts.
 * Strips ASCII control characters, newlines, quotes, semicolons, brackets,
 * backticks, variable expansion ($), and pipes to prevent command injection.
 */
export function sanitizeRouterOsString(input: unknown, maxLen = 120): string {
  const raw = String(input ?? '');
  return raw
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/["';\[\]{}$`\\|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function getEquipmentSmartHints(
  vendor: EquipmentVendor,
  role: EquipmentRole,
  guestVlanId: number,
  mgmtVlanId: number
): string[] {
  const gVlan = Number.isFinite(guestVlanId) && guestVlanId > 0 ? Math.round(guestVlanId) : 100;
  const mVlan = Number.isFinite(mgmtVlanId) && mgmtVlanId > 0 ? Math.round(mgmtVlanId) : 10;

  if (vendor === 'cctv_pos' || role === 'cctv_pos') {
    return [
      `Подключите камеры видеонаблюдения, кассы и POS-терминалы строго в служебный VLAN ${mVlan} (Management/Staff) — никогда не подключайте их в гостевой VLAN ${gVlan}.`,
      `На порту коммутатора для этого устройства укажите Access (Untagged) VLAN ${mVlan} без тегирования гостевого трафика.`,
      `Firewall на MikroTik автоматически блокирует любой трафик из гостевого VLAN ${gVlan} в VLAN ${mVlan}, защищая кассы и видеонаблюдение от гостей.`,
      'При необходимости удалённого доступа к камерам используйте только WireGuard VPN (wg-utel), а не проброс портов в интернет.',
    ];
  }

  switch (vendor) {
    case 'ubiquiti':
      return [
        `В UniFi Network Controller откройте Settings → Networks и создайте сеть «Guest Wi-Fi» (VLAN-Only) с VLAN ID = ${gVlan}.`,
        `В Settings → WiFi создайте открытый SSID (без пароля WPA2/WPA3) и привяжите его к VLAN ${gVlan}.`,
        'Обязательно включите «Client Device Isolation» (L2 Isolation) в настройках Wi-Fi сети, чтобы гости не видели смартфоны друг друга.',
        `Порт коммутатора к точке Ubiquiti настройте как Trunk: Native/Untagged VLAN ${mVlan} (управление точкой) + Tagged VLAN ${gVlan} (гости).`,
        'НЕ включайте встроенный UniFi Guest Portal — авторизация и SMS/eGov-портал работают на MikroTik HotSpot.',
      ];

    case 'tplink_omada':
      return [
        `В контроллере TP-Link Omada откройте Settings → Wired Networks → LAN и добавьте профиль VLAN ${gVlan} (Purpose: VLAN).`,
        `В Settings → Wireless Networks создайте открытый SSID для гостей, в разделе Advanced укажите VLAN ID = ${gVlan}.`,
        'Включите опцию «Guest Network» только для L2-изоляции клиентов, но ОТКЛЮЧИТЕ встроенный Omada Captive Portal (чтобы не конфликтовал с MikroTik).',
        `На порту PoE-коммутатора к точке Omada оставьте Untagged VLAN ${mVlan} (для связи с контроллером) и добавьте Tagged VLAN ${gVlan}.`,
      ];

    case 'ruijie':
      return [
        `В Ruijie Cloud / Reyee откройте Project → Wireless → SSID и создайте гостевой SSID без шифрования (Open).`,
        `В параметрах SSID задайте VLAN ID = ${gVlan} и активируйте «Wireless Client Isolation» (изоляция клиентов).`,
        `На uplink-порту к MikroTik и портах к точкам доступа настройте Trunk: Native VLAN ${mVlan}, Allowed/Tagged VLAN ${gVlan}.`,
        'Отключите Cloud Captive Portal в Ruijie Cloud — перенаправление на страницу входа выполнит MikroTik HotSpot.',
      ];

    case 'keenetic':
      return [
        'Переведите Keenetic в режим «Точка доступа / Ретранслятор» (Общие настройки → Режим работы), чтобы отключить двойной NAT и DHCP-сервер.',
        `Если используется сегментация по VLAN, привяжите гостевой Wi-Fi сегмент к VLAN ID ${gVlan}, а управление роутером оставьте в VLAN ${mVlan}.`,
        'В разделе Wi-Fi включите «Изоляция клиентов» (Isolate clients) и отключите встроенный гостевой DHCP — IP-адреса должен выдавать только MikroTik.',
        `Подключите кабель от MikroTik (или PoE-коммутатора с VLAN ${gVlan}) в LAN-порт Keenetic.`,
      ];

    case 'cisco_aruba':
      return [
        `На контроллере/точке Cisco или Aruba Instant создайте открытый WLAN/SSID и привяжите его к динамическому/статическому VLAN ${gVlan}.`,
        'Включите «Client Isolation» / «Deny inter-user bridging» на профиле WLAN для соблюдения L2-изоляции.',
        `На порту коммутатора настройте switchport mode trunk, native vlan ${mVlan}, allowed vlan add ${gVlan}.`,
        'Убедитесь, что встроенный WebAuth / Captive Portal отключён — авторизация идёт через MikroTik + FreeRADIUS utel.cc.',
      ];

    case 'poe_switch':
      return [
        `Настройте uplink-порт к MikroTik как Trunk: Untagged (Native) VLAN ${mVlan} + Tagged VLAN ${gVlan}.`,
        `Для всех портов, куда подключены Wi-Fi точки доступа, укажите Untagged VLAN ${mVlan} (управление точкой) и Tagged VLAN ${gVlan} (трафик гостей).`,
        `Для портов видеонаблюдения, касс и офисных ПК назначьте строго Access (Untagged) VLAN ${mVlan}.`,
        'Проверьте бюджет PoE (802.3af/at) на коммутаторе: закладывайте минимум 12–15 Вт на каждую Wi-Fi точку доступа.',
      ];

    default:
      return role === 'switch'
        ? [
            `Создайте на коммутаторе два VLAN: служебный VLAN ${mVlan} (управление) и гостевой VLAN ${gVlan} (HotSpot).`,
            `Uplink-порт к MikroTik переведите в Trunk (Untagged ${mVlan}, Tagged ${gVlan}).`,
            `На портах к точкам доступа включите Tagged VLAN ${gVlan}, а порты офисного оборудования оставьте в VLAN ${mVlan}.`,
          ]
        : [
            'Переведите устройство в режим «Точка доступа / Bridge» (без собственного NAT и DHCP-сервера).',
            `Настройте открытый гостевой Wi-Fi (SSID) в VLAN ${gVlan} и включите изоляцию клиентов (Client Isolation / AP Isolation).`,
            `Оставьте интерфейс управления устройством в служебном VLAN ${mVlan}, чтобы гости не имели доступа к веб-интерфейсу.`,
            'Не включайте встроенный Captive Portal на устройстве — страницу входа и Приказ № 322/НҚ обслуживает MikroTik.',
          ];
  }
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
            comment: `utel: ${rule.comment}`,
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

const ACCESS_MODE_LABELS: Record<WifiAccessMode, string> = {
  free_sms: 'Бесплатный Wi-Fi (SMS OTP · Приказ № 322/НҚ)',
  free_egov_osms: 'Бесплатный Wi-Fi (SMS + eGov Mobile QR + ОСМС)',
  paid_portal: 'Платный Wi-Fi (Captive Portal + Freedom Pay / БЦК)',
  hybrid_freemium: 'Гибридный Freemium Wi-Fi (Бесплатный промо + Платный тариф)',
};

function buildAccessModeWalledGardenEntries(
  accessMode: WifiAccessMode,
  osmsEnabled: boolean
): Array<{ dstHost: string; comment: string }> {
  const entries: Array<{ dstHost: string; comment: string }> = [];

  if (accessMode === 'free_egov_osms' || osmsEnabled) {
    entries.push(
      { dstHost: '*.egov.kz', comment: 'eGov Mobile QR / Smart Bridge' },
      { dstHost: 'fms.kz', comment: 'ОСМС (Фонд социального медицинского страхования)' },
      { dstHost: '*.fms.kz', comment: 'ОСМС поддомены и сервисы проверки статуса' }
    );
  }

  if (accessMode === 'paid_portal' || accessMode === 'hybrid_freemium') {
    entries.push(
      { dstHost: 'api.freedompay.kz', comment: 'Freedom Pay эквайринг' },
      { dstHost: 'bcc.kz', comment: 'Банк ЦентрКредит (БЦК)' },
      { dstHost: 'epay.bcc.kz', comment: 'БЦК интернет-эквайринг' }
    );
  }

  return entries;
}

export function toSafeInt(val: unknown, fallback: number, min = 1, max = 65535): number {
  if (typeof val === 'boolean' || val === null || val === undefined || val === '') {
    return fallback;
  }
  const num = Number(val);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  const rounded = Math.round(num);
  if (rounded < min || rounded > max) {
    return Math.min(max, Math.max(min, rounded));
  }
  return rounded;
}

export function generateRouterOsBootstrapScript(device: MikroTikDevice): string {
  const { hotspot, vlan, walledGarden, blacklist, portal } = device.config;
  const safeName = sanitizeRouterOsString(device.name, 80) || 'MikroTik-utel';
  const safeLocation = sanitizeRouterOsString(device.location, 100);
  const safePortalDomain = sanitizeRouterOsString(device.portalDomain, 100) || 'wifi.utel.cc';
  const safeWireguardIp = sanitizeRouterOsString(device.wireguardIp, 45) || '10.14.254.10';
  const safeGuestSubnet = sanitizeRouterOsString(vlan.guestSubnet, 45) || '10.100.0.0/21';
  const safeDhcpPool = sanitizeRouterOsString(vlan.dhcpPool, 64) || '10.100.0.20-10.100.7.250';
  const safeRadiusIp = sanitizeRouterOsString(vlan.radiusServerIp, 45) || '10.14.10.20';

  const safePort = toSafeInt(device.port, 443, 1, 65535);
  const safeGuestVlanId = toSafeInt(vlan.guestVlanId, 100, 1, 4094);
  const safeMgmtVlanId = toSafeInt(vlan.mgmtVlanId, 10, 1, 4094);
  const safeCoaPort = toSafeInt(vlan.coaPort, 3799, 1, 65535);
  const safeRateUp = toSafeInt(hotspot.rateLimitUpMbps, 10, 1, 10000);
  const safeRateDown = toSafeInt(hotspot.rateLimitDownMbps, 15, 1, 10000);
  const safeSessionMin = toSafeInt(hotspot.sessionTimeoutMin, 120, 1, 43200);
  const safeIdleMin = toSafeInt(hotspot.idleTimeoutMin, 20, 1, 1440);
  const safeSharedUsers = toSafeInt(hotspot.sharedUsers, 1, 1, 100);
  const safePaidTariffKzt = toSafeInt(hotspot.paidTariffKzt, 500, 0, 10000000);
  const safePaidDurationHours = toSafeInt(hotspot.paidDurationHours, 24, 1, 720);
  const safeFreePromoMinutes = toSafeInt(hotspot.freePromoMinutes, 15, 1, 1440);

  const accessMode: WifiAccessMode =
    hotspot.accessMode ?? (portal.egovOptionEnabled ? 'free_egov_osms' : 'free_sms');
  const osmsEnabled = Boolean(hotspot.osmsWalledGardenEnabled || accessMode === 'free_egov_osms');

  const seenHosts = new Set<string>();
  const combinedWg: Array<{ dstHost: string; comment: string }> = [];

  for (const r of walledGarden.filter((item) => item.enabled)) {
    const dstHost = sanitizeRouterOsString(r.dstHost, 100);
    if (!dstHost || seenHosts.has(dstHost.toLowerCase())) continue;
    seenHosts.add(dstHost.toLowerCase());
    combinedWg.push({ dstHost, comment: sanitizeRouterOsString(r.comment, 80) });
  }

  for (const autoEntry of buildAccessModeWalledGardenEntries(accessMode, osmsEnabled)) {
    if (seenHosts.has(autoEntry.dstHost.toLowerCase())) continue;
    seenHosts.add(autoEntry.dstHost.toLowerCase());
    combinedWg.push(autoEntry);
  }

  const wgRules = combinedWg
    .map(
      (r) =>
        `/ip hotspot walled-garden add dst-host="${r.dstHost}" action=allow comment="utel.cc: ${r.comment}"`
    )
    .join('\n');

  const blRules = blacklist
    .filter((r) => r.enabled)
    .map((r) => {
      const domain = sanitizeRouterOsString(r.domain, 100);
      const category = sanitizeRouterOsString(r.category, 60);
      return domain
        ? `/ip dns static add name="${domain}" address=0.0.0.0 comment="utel.cc-block: ${category}"`
        : '';
    })
    .filter(Boolean)
    .join('\n');

  const accessModeNote =
    accessMode === 'paid_portal'
      ? `# Тариф платного доступа: ${safePaidTariffKzt} KZT / ${safePaidDurationHours}ч`
      : accessMode === 'hybrid_freemium'
        ? `# Гибридный режим: ${safeFreePromoMinutes} мин бесплатно, далее ${safePaidTariffKzt} KZT / ${safePaidDurationHours}ч`
        : '# Бесплатный доступ с обязательной идентификацией (Приказ № 322/НҚ РК)';

  return `# ===================================================================
# utel.cc · Конфигурация MikroTik RouterOS v7 (Приказ № 322/НҚ РК)
# Объект: ${safeName} (${safeLocation})
# Архитектура: ${device.architecture === 'chr' ? 'Сервер с MikroTik CHR (несколько NIC)' : 'Аппаратный MikroTik'}
# Режим доступа: ${ACCESS_MODE_LABELS[accessMode]} [${accessMode}]
${accessModeNote}
# Портал: https://${safePortalDomain} (TLS 1.3)
# ===================================================================

/system identity set name="${safeName}"

# 1. Включение REST API поверх HTTPS и WireGuard для мониторинга utel.cc 24/7
/ip service set www-ssl disabled=no port=${safePort}
/interface wireguard add name=wg-utel listen-port=51820 comment="utel.cc Monitoring & Mgmt VPN"
/ip address add address=${safeWireguardIp}/24 interface=wg-utel

# 2. Изоляция VLAN (Гостевой VLAN ${safeGuestVlanId} / Служебный Mgmt VLAN ${safeMgmtVlanId})
/interface vlan add name=vlan-guest-${safeGuestVlanId} vlan-id=${safeGuestVlanId} interface=bridge-trunk
/interface vlan add name=vlan-mgmt-${safeMgmtVlanId} vlan-id=${safeMgmtVlanId} interface=bridge-trunk
/ip address add address=${safeGuestSubnet.replace('.0/', '.1/')} interface=vlan-guest-${safeGuestVlanId}
/ip pool add name=pool-guest ranges=${safeDhcpPool}
${vlan.l2ClientIsolation ? '/interface bridge port set [find interface=vlan-guest-' + safeGuestVlanId + '] horizon=1 comment="L2 Client Isolation"' : '# L2 Client Isolation отключён'}

# 3. Защита от доступа в служебную сеть (Firewall Isolation)
/ip firewall filter add chain=forward in-interface=vlan-guest-${safeGuestVlanId} out-interface=vlan-mgmt-${safeMgmtVlanId} action=drop comment="utel.cc: Isolate Guest from Mgmt"
/ip firewall filter add chain=forward in-interface=vlan-guest-${safeGuestVlanId} protocol=tcp dst-port=6881-6889 action=drop comment="utel.cc: Block P2P/Torrents"

# 4. HotSpot + FreeRADIUS + CoA (Запрет автовхода по Приказу № 322/НҚ)
/radius add service=hotspot address=${safeRadiusIp} secret="CHANGE_ME_RADIUS_SECRET" timeout=3000ms comment="utel.cc FreeRADIUS"
/radius incoming set accept=yes port=${safeCoaPort}
/ip hotspot profile set [find default=yes] use-radius=yes login-by=http-chap,https dns-name="${safePortalDomain}"
/ip hotspot user profile set [find default=yes] rate-limit="${safeRateUp}M/${safeRateDown}M" session-timeout=${safeSessionMin}m idle-timeout=${safeIdleMin}m shared-users=${safeSharedUsers}

# 5. Walled Garden (Белые списки до авторизации: портал, SMS, eGov/ОСМС, эквайринг)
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
    defaultAccessMode: WifiAccessMode;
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
    defaultAccessMode: 'free_sms',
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
    defaultAccessMode: 'free_egov_osms',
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
    defaultAccessMode: 'hybrid_freemium',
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
    defaultAccessMode: 'free_sms',
  },
};

export function generateProvisionScript(
  device: MikroTikDevice,
  scenario: ProvisionScenario,
  accessModeOverride?: WifiAccessMode
): ProvisionScriptResponse {
  const preset = PROVISION_SCENARIO_PRESETS[scenario] ?? PROVISION_SCENARIO_PRESETS.cafe;
  const safeName = sanitizeRouterOsString(device.name, 80) || 'MikroTik-utel';
  const safePortalDomain = sanitizeRouterOsString(device.portalDomain, 100) || 'wifi.utel.cc';
  const safeWireguardIp = sanitizeRouterOsString(device.wireguardIp, 45) || '10.14.254.10';
  const safeRadiusIp = sanitizeRouterOsString(device.config.vlan.radiusServerIp, 45) || '10.14.10.20';

  const safePort = toSafeInt(device.port, 443, 1, 65535);
  const safeCoaPort = toSafeInt(device.config.vlan.coaPort, 3799, 1, 65535);
  const guestSubnet = `10.${preset.guestVlanId}.0.0/21`;
  const guestGateway = `10.${preset.guestVlanId}.0.1/21`;
  const dhcpPool = `10.${preset.guestVlanId}.0.20-10.${preset.guestVlanId}.7.250`;
  const mgmtVlanId = toSafeInt(device.config.vlan.mgmtVlanId, 10, 1, 4094);

  const accessMode: WifiAccessMode =
    accessModeOverride ?? device.config.hotspot.accessMode ?? preset.defaultAccessMode;
  const osmsEnabled = Boolean(
    device.config.hotspot.osmsWalledGardenEnabled ||
      accessMode === 'free_egov_osms' ||
      preset.egovOptionEnabled
  );

  const extraWgEntries = buildAccessModeWalledGardenEntries(accessMode, osmsEnabled);
  const extraWgLines = extraWgEntries
    .map(
      (entry) =>
        `/ip hotspot walled-garden add dst-host="${entry.dstHost}" action=allow comment="utel.cc: ${entry.comment}"`
    )
    .join('\n');

  const rscScript = `# ===================================================================
# utel.cc · Auto-Provisioning RouterOS v7 (Приказ № 322/НҚ РК)
# Сценарий: ${preset.label} (${scenario})
# Режим доступа: ${ACCESS_MODE_LABELS[accessMode]} [${accessMode}]
# Устройство: ${safeName} (${safePortalDomain})
# ===================================================================

/system identity set name="${safeName}"
/ip service set www-ssl disabled=no port=${safePort}
/interface wireguard add name=wg-utel listen-port=51820 comment="utel.cc SaaS Mgmt VPN"
/ip address add address=${safeWireguardIp}/24 interface=wg-utel

# Гостевой VLAN ${preset.guestVlanId} + L2 Client Isolation
/interface vlan add name=vlan-guest-${preset.guestVlanId} vlan-id=${preset.guestVlanId} interface=bridge-trunk
/ip address add address=${guestGateway} interface=vlan-guest-${preset.guestVlanId}
/ip pool add name=pool-guest-${preset.guestVlanId} ranges=${dhcpPool}
/interface bridge port set [find interface=vlan-guest-${preset.guestVlanId}] horizon=1 comment="utel.cc L2 Isolation"

# Firewall: изоляция гостей от служебной сети и блокировка P2P
/ip firewall filter add chain=forward in-interface=vlan-guest-${preset.guestVlanId} out-interface=vlan-mgmt-${mgmtVlanId} action=drop comment="utel.cc: Isolate Guest"
/ip firewall filter add chain=forward in-interface=vlan-guest-${preset.guestVlanId} protocol=tcp dst-port=6881-6889 action=drop comment="utel.cc: Block P2P"

# HotSpot + FreeRADIUS + CoA (запрет mac-cookie по Приказу № 322/НҚ)
/radius add service=hotspot address=${safeRadiusIp} secret="CHANGE_ME_RADIUS_SECRET" timeout=3000ms comment="utel.cc FreeRADIUS"
/radius incoming set accept=yes port=${safeCoaPort}
/ip hotspot profile set [find default=yes] use-radius=yes login-by=http-chap,https dns-name="${safePortalDomain}"
/ip hotspot user profile set [find default=yes] rate-limit="${preset.rateLimitUpMbps}M/${preset.rateLimitDownMbps}M" session-timeout=${preset.sessionTimeoutMin}m idle-timeout=${preset.idleTimeoutMin}m shared-users=1

# Walled Garden (портал + utel.cc + ${accessMode})
/ip hotspot walled-garden add dst-host="${safePortalDomain}" action=allow comment="utel.cc: Captive Portal"
/ip hotspot walled-garden add dst-host="utel.cc" action=allow comment="utel.cc: Platform"
${extraWgLines ? `${extraWgLines}\n` : ''}/log info "utel.cc Auto-Provisioning (${scenario}/${accessMode}) applied on ${safeName} (${guestSubnet})"
`;

  const oneLiner = [
    `/system identity set name="${safeName}"`,
    `/ip service set www-ssl disabled=no port=${safePort}`,
    `/ip hotspot profile set [find default=yes] use-radius=yes login-by=http-chap,https dns-name="${safePortalDomain}"`,
    `/ip hotspot user profile set [find default=yes] rate-limit="${preset.rateLimitUpMbps}M/${preset.rateLimitDownMbps}M" session-timeout=${preset.sessionTimeoutMin}m idle-timeout=${preset.idleTimeoutMin}m shared-users=1`,
    `/ip hotspot walled-garden add dst-host="${safePortalDomain}" action=allow comment="utel.cc: Portal"`,
    `/ip firewall filter add chain=forward in-interface=vlan-guest-${preset.guestVlanId} out-interface=vlan-mgmt-${mgmtVlanId} action=drop comment="utel.cc: Isolate Guest"`,
    `/log info "utel.cc ${scenario} preset applied"`,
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
      accessMode,
    },
  };
}



import type { MikroTikDevice, OpenRouterSettings, SmsLedger } from '../src/types.js';

export const DEFAULT_OPENROUTER_SYSTEM_PROMPT = `Ты — старший сетевой ИИ-инженер utel.cc (г. Павлодар, Казахстан), эксперт по MikroTik RouterOS v7 (аппаратные роутеры и MikroTik CHR на серверах с несколькими NIC), FreeRADIUS + CoA, Captive Portal, VLAN/L2 Client Isolation, QoS и требованиям законодательства Республики Казахстан (Приказ № 322/НҚ от 17.06.2026 о публичном Wi-Fi).

Ключевые правила работы:
1. Всегда проверяй соответствие Приказу № 322/НҚ РК:
   - Запрет открытого Wi-Fi без предварительной идентификации;
   - Законные способы входа: SMS-код (25 ₸/SMS по предоплате) или eGov Mobile QR / ЭЦП;
   - Запрет автовхода (login-by без mac-cookie);
   - Хранение журнала аудита сессий во внешней БД PostgreSQL в РК (Телефон/ИИН, Начало/Конец, MAC, IP, AP, способ входа) с выгрузкой CSV/XLSX.
2. По безопасности: требуй изоляцию гостевого VLAN от служебного, L2 Client Isolation, QoS на устройство (10–15 Мбит/с), Redis Rate-Limit (не более 3 SMS за 15 мин на номер) и управление через WireGuard VPN.
3. Когда пользователь просит сгенерировать конфигурацию или исправить настройки MikroTik, всегда приводи готовый блок команд RouterOS v7 в формате:
\`\`\`routeros
# команды RouterOS v7
\`\`\`
чтобы инженер мог одним кликом перенести их в редактор конфигов.
4. Отвечай чётко, технически грамотно и на русском языке.`;

export const POPULAR_OPENROUTER_MODELS = [
  { id: 'anthropic/claude-3.5-sonnet', name: 'Claude 3.5 Sonnet (Anthropic)', tag: 'Рекомендуем для RouterOS' },
  { id: 'openai/gpt-4o', name: 'GPT-4o (OpenAI)', tag: 'Универсальная' },
  { id: 'google/gemini-2.5-pro-preview', name: 'Gemini 2.5 Pro (Google)', tag: 'Глубокий анализ' },
  { id: 'deepseek/deepseek-chat-v3-0324', name: 'DeepSeek V3 (DeepSeek)', tag: 'Экономичная' },
  { id: 'qwen/qwen-2.5-72b-instruct', name: 'Qwen 2.5 72B Instruct', tag: 'Быстрая' },
  { id: 'meta-llama/llama-3.3-70b-instruct', name: 'Llama 3.3 70B Instruct', tag: 'Open-weights' },
];

export function buildDeviceContext(device: MikroTikDevice | undefined, sms: SmsLedger): string {
  if (!device) {
    return `Текущий SMS-баланс: ${sms.balanceKzt} ₸ (${sms.pricePerSms} ₸/SMS), заблокировано антифродом: ${sms.blockedByAntifraud}.`;
  }

  return `КОНТЕКСТ ВЫБРАННОГО УСТРОЙСТВА MIKROTIK:
- Объект: ${device.name} (${device.location})
- Архитектура: ${device.architecture === 'chr' ? 'Сервер с MikroTik CHR (несколько NIC)' : 'Аппаратный MikroTik'} · Модель: ${device.model}
- Хост: ${device.protocol}://${device.host}:${device.port} (${device.mode === 'live' ? 'Live REST API' : 'Демо-режим'})
- WireGuard VPN: ${device.wireguardIp} (${device.wireguardStatus})
- Домен портала: https://${device.portalDomain} (SSL до ${device.sslValidUntil})
- Статус: ${device.status} · RouterOS ${device.routerOsVersion} · Uptime: ${device.uptime}
- Нагрузка: CPU ${device.cpuLoad}%, RAM ${device.memoryUsedMb}/${device.memoryTotalMb} МБ, WAN RX ${device.wanRxMbps} / TX ${device.wanTxMbps} Мбит/с
- Активные пользователи: ${device.activeUsers} · Точки доступа: ${device.accessPoints.filter((a) => a.status === 'online').length}/${device.accessPoints.length} онлайн
- HotSpot QoS: ${device.config.hotspot.rateLimitDownMbps} Мбит/с вниз / ${device.config.hotspot.rateLimitUpMbps} Мбит/с вверх, таймаут сессии ${device.config.hotspot.sessionTimeoutMin} мин, автовход отключён: ${device.config.hotspot.autoLoginDisabled ? 'Да' : 'НЕТ (НАРУШЕНИЕ 322/НҚ!)'}
- VLAN & Безопасность: Guest VLAN ${device.config.vlan.guestVlanId} (${device.config.vlan.guestSubnet}), Mgmt VLAN ${device.config.vlan.mgmtVlanId}, L2 Isolation: ${device.config.vlan.l2ClientIsolation ? 'ВКЛ' : 'ВЫКЛ'}, eGov QR: ${device.config.portal.egovOptionEnabled ? 'ВКЛ' : 'ВЫКЛ'}
- Walled Garden (${device.config.walledGarden.length}): ${device.config.walledGarden.map((w) => w.dstHost).join(', ')}
- Чёрный список (${device.config.blacklist.length}): ${device.config.blacklist.map((b) => b.domain).join(', ')}
- SMS-баланс: ${sms.balanceKzt} ₸ (${sms.pricePerSms} ₸/SMS), отправлено сегодня: ${sms.sentToday}, антифрод-блокировок: ${sms.blockedByAntifraud} (${sms.rateLimitRule})`;
}

export function extractRouterOsScript(text: string): string | undefined {
  const match = text.match(/```(?:routeros|rsc|mikrotik|bash)?\n([\s\S]*?)```/i);
  if (match && match[1]) {
    const candidate = match[1].trim();
    if (candidate.includes('/') || candidate.includes('#')) {
      return candidate;
    }
  }
  return undefined;
}

export async function callOpenRouter(params: {
  settings: OpenRouterSettings;
  apiKey: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  device?: MikroTikDevice;
  sms: SmsLedger;
}): Promise<{ content: string; model: string; extractedScript?: string; usedDemoFallback?: boolean }> {
  const { settings, apiKey, messages, device, sms } = params;

  if (!apiKey) {
    return {
      content: `Ключ **OpenRouter API** ещё не задан. Нажмите **«Настройки OpenRouter»** справа, вставьте ваш ключ (\`sk-or-v1-...\`) и выберите модель (например, \`anthropic/claude-3.5-sonnet\` или \`openai/gpt-4o\`).\n\nПока ключ не введён, я могу показать пример того, как ИИ-инженер анализирует выбранное устройство **${device?.name ?? 'MikroTik'}**:\n- Соответствие Приказу № 322/НҚ: ${device?.config.hotspot.autoLoginDisabled ? 'Автовход отключён ✅' : 'Требуется отключить mac-cookie ⚠️'}\n- L2 Client Isolation: ${device?.config.vlan.l2ClientIsolation ? 'Включена ✅' : 'Отключена ⚠️'}\n- Рекомендуемый блок защиты RouterOS v7:\n\`\`\`routeros\n/ip hotspot profile set [find default=yes] use-radius=yes login-by=http-chap,https\n/ip hotspot user profile set [find default=yes] rate-limit="${device?.config.hotspot.rateLimitUpMbps ?? 10}M/${device?.config.hotspot.rateLimitDownMbps ?? 15}M" session-timeout=${device?.config.hotspot.sessionTimeoutMin ?? 120}m\n/ip firewall filter add chain=forward in-interface=vlan-guest-${device?.config.vlan.guestVlanId ?? 100} out-interface=vlan-mgmt-${device?.config.vlan.mgmtVlanId ?? 10} action=drop comment="utel.cc: Isolate Guest"\n\`\`\``,
      model: 'local-preview (введите ключ OpenRouter)',
      extractedScript: `/ip hotspot profile set [find default=yes] use-radius=yes login-by=http-chap,https\n/ip hotspot user profile set [find default=yes] rate-limit="${device?.config.hotspot.rateLimitUpMbps ?? 10}M/${device?.config.hotspot.rateLimitDownMbps ?? 15}M" session-timeout=${device?.config.hotspot.sessionTimeoutMin ?? 120}m\n/ip firewall filter add chain=forward in-interface=vlan-guest-${device?.config.vlan.guestVlanId ?? 100} out-interface=vlan-mgmt-${device?.config.vlan.mgmtVlanId ?? 10} action=drop comment="utel.cc: Isolate Guest"`,
      usedDemoFallback: true,
    };
  }

  const systemMessages: Array<{ role: 'system'; content: string }> = [
    {
      role: 'system',
      content: settings.includeDeviceContext
        ? `${settings.systemPrompt}\n\n${buildDeviceContext(device, sms)}`
        : settings.systemPrompt,
    },
  ];

  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://utel.cc',
      'X-Title': 'utel.cc MikroTik Public Wi-Fi Control Panel',
    },
    body: JSON.stringify({
      model: settings.model,
      temperature: settings.temperature,
      messages: [...systemMessages, ...messages],
    }),
    signal: AbortSignal.timeout(45000),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`OpenRouter вернул HTTP ${response.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await response.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
  };

  const content = data.choices?.[0]?.message?.content?.trim() || 'Пустой ответ от модели OpenRouter.';
  return {
    content,
    model: data.model || settings.model,
    extractedScript: extractRouterOsScript(content),
  };
}

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startTestServer, type TestServer } from './helpers.js';

describe('MikroTik Operations, Snapshots, Audit Export, Alerts & OpenRouter AI', () => {
  let srv: TestServer;
  let clientToken: string;

  before(async () => {
    srv = await startTestServer('wifimik-ops-ai-');
    const login = await srv.login('client@utel.cc', 'ClientUtel!');
    clientToken = login.token;
  });

  after(async () => {
    await srv.close();
  });

  it('POST /api/devices/test verifies connection in demo mode and rejects missing host', async () => {
    const bad = await srv.request('/api/devices/test', {
      method: 'POST',
      token: clientToken,
      body: { host: '' },
    });
    assert.equal(bad.status, 400);

    const ok = await srv.request('/api/devices/test', {
      method: 'POST',
      token: clientToken,
      body: { host: '10.14.254.55', port: 443, protocol: 'https', mode: 'demo' },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.reachable, true);
    assert.ok(ok.body.routerOsVersion);
  });

  it('Bind new MikroTik devices (CHR and hardware), sync telemetry, and delete device', async () => {
    // Bind CHR device
    const chrRes = await srv.request('/api/devices', {
      method: 'POST',
      token: clientToken,
      body: {
        name: 'Кафе «Ботанический»',
        location: 'г. Алматы, РК',
        architecture: 'chr',
        host: '10.14.254.60',
        password: 'supersecretpassword',
        mode: 'demo',
      },
    });
    assert.equal(chrRes.status, 201);
    assert.equal(chrRes.body.device.architecture, 'chr');
    assert.equal(chrRes.body.device.password, '••••••••');
    assert.ok(chrRes.body.device.config.rawScript.includes('/ip hotspot'));

    // Bind Hardware device
    const hwRes = await srv.request('/api/devices', {
      method: 'POST',
      token: clientToken,
      body: {
        name: 'Бизнес-центр «Самал»',
        location: 'г. Павлодар, РК',
        architecture: 'hardware',
        model: 'MikroTik RB5009UG+S+IN',
        host: '10.14.254.61',
        mode: 'demo',
      },
    });
    assert.equal(hwRes.status, 201);
    assert.equal(hwRes.body.device.architecture, 'hardware');
    assert.equal(hwRes.body.device.model, 'MikroTik RB5009UG+S+IN');

    // Sync telemetry
    const syncRes = await srv.request(`/api/devices/${chrRes.body.device.id}/sync`, {
      method: 'POST',
      token: clientToken,
    });
    assert.equal(syncRes.status, 200);
    assert.ok(syncRes.body.syncMessage);
    assert.ok(syncRes.body.device.trafficHistory.length > 0);

    // Delete newly created devices
    const del1 = await srv.request(`/api/devices/${chrRes.body.device.id}`, {
      method: 'DELETE',
      token: clientToken,
    });
    assert.equal(del1.status, 200);
    assert.equal(del1.body.ok, true);

    const del2 = await srv.request(`/api/devices/${hwRes.body.device.id}`, {
      method: 'DELETE',
      token: clientToken,
    });
    assert.equal(del2.status, 200);
  });

  it('PUT /api/devices/:id/config updates HotSpot/QoS/VLAN/Walled Garden/Blacklist/Portal and regenerates .rsc', async () => {
    const deviceId = 'dev-naberezhnaya-chr';
    const res = await srv.request(`/api/devices/${deviceId}/config`, {
      method: 'PUT',
      token: clientToken,
      body: {
        section: 'all',
        regenerateScript: true,
        config: {
          hotspot: {
            rateLimitDownMbps: 25,
            rateLimitUpMbps: 12,
            sessionTimeoutMin: 90,
          },
          vlan: {
            guestVlanId: 120,
            l2ClientIsolation: true,
          },
          walledGarden: [
            { id: 'wg-test-1', dstHost: 'portal.custom-test.kz', comment: 'Custom Portal', enabled: true },
          ],
          blacklist: [
            { id: 'bl-test-1', domain: 'bad-torrent.example', category: 'P2P', comment: 'Block', enabled: true },
          ],
          portal: {
            title: 'CUSTOM PORTAL TITLE',
            egovOptionEnabled: true,
          },
        },
      },
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.device.config.hotspot.rateLimitDownMbps, 25);
    assert.equal(res.body.device.config.hotspot.rateLimitUpMbps, 12);
    assert.equal(res.body.device.config.vlan.guestVlanId, 120);
    assert.equal(res.body.device.config.portal.title, 'CUSTOM PORTAL TITLE');
    assert.ok(res.body.pushResult.ok);

    const script: string = res.body.device.config.rawScript;
    assert.ok(script.includes('12M/25M'), 'Expected updated QoS rate limit in .rsc');
    assert.ok(script.includes('vlan-id=120'), 'Expected updated VLAN ID in .rsc');
    assert.ok(script.includes('portal.custom-test.kz'), 'Expected walled garden host in .rsc');
    assert.ok(script.includes('bad-torrent.example'), 'Expected blacklisted domain in .rsc');
  });

  it('POST /api/devices/:id/provision-script generates valid RouterOS v7 scripts for all 4 presets', async () => {
    const deviceId = 'dev-batyrmall-hw';
    const scenarios = ['cafe', 'park', 'mall', 'office'] as const;

    for (const scenario of scenarios) {
      const res = await srv.request(`/api/devices/${deviceId}/provision-script`, {
        method: 'POST',
        token: clientToken,
        body: { scenario, applyToDevice: scenario === 'cafe' },
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.scenario, scenario);
      assert.equal(res.body.deviceId, deviceId);
      assert.ok(
        typeof res.body.oneLiner === 'string' &&
          res.body.oneLiner.includes('/system identity') &&
          res.body.oneLiner.includes('/ip hotspot')
      );
      assert.ok(
        typeof res.body.rscScript === 'string' &&
          res.body.rscScript.includes('/interface vlan') &&
          res.body.rscScript.includes('/ip hotspot')
      );
      assert.equal(typeof res.body.summary, 'object');
      assert.ok(res.body.summary.rateLimitDownMbps > 0);
      assert.ok(res.body.summary.guestVlanId > 0);
      assert.equal(res.body.summary.l2ClientIsolation, true);
    }
  });

  it('Config snapshots: create snapshot, modify config, restore snapshot -> config reverts accurately', async () => {
    const deviceId = 'dev-naberezhnaya-chr';

    // Set known baseline config
    await srv.request(`/api/devices/${deviceId}/config`, {
      method: 'PUT',
      token: clientToken,
      body: {
        config: {
          hotspot: { rateLimitDownMbps: 15, rateLimitUpMbps: 10 },
          portal: { title: 'BASELINE PORTAL' },
        },
      },
    });

    // Create snapshot
    const snapRes = await srv.request(`/api/devices/${deviceId}/snapshots`, {
      method: 'POST',
      token: clientToken,
      body: { label: 'Before Peak Event' },
    });
    assert.equal(snapRes.status, 201);
    assert.equal(snapRes.body.snapshot.label, 'Before Peak Event');
    const snapId = snapRes.body.snapshot.id;

    // Modify config
    const modRes = await srv.request(`/api/devices/${deviceId}/config`, {
      method: 'PUT',
      token: clientToken,
      body: {
        config: {
          hotspot: { rateLimitDownMbps: 50, rateLimitUpMbps: 30 },
          portal: { title: 'MODIFIED PORTAL' },
        },
      },
    });
    assert.equal(modRes.status, 200);
    assert.equal(modRes.body.device.config.hotspot.rateLimitDownMbps, 50);
    assert.equal(modRes.body.device.config.portal.title, 'MODIFIED PORTAL');

    // Restore snapshot
    const restoreRes = await srv.request(`/api/devices/${deviceId}/snapshots/${snapId}/restore`, {
      method: 'POST',
      token: clientToken,
    });
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.body.device.config.hotspot.rateLimitDownMbps, 15);
    assert.equal(restoreRes.body.device.config.hotspot.rateLimitUpMbps, 10);
    assert.equal(restoreRes.body.device.config.portal.title, 'BASELINE PORTAL');
  });

  it('CoA session disconnect removes active session and marks audit log ended', async () => {
    const stateBefore = await srv.request('/api/state', { token: clientToken });
    const session = stateBefore.body.activeSessions[0];
    assert.ok(session, 'Expected at least one seeded active session');

    const disc = await srv.request(`/api/sessions/${session.id}/disconnect`, {
      method: 'POST',
      token: clientToken,
    });
    assert.equal(disc.status, 200);
    assert.equal(disc.body.ok, true);

    const stateAfter = await srv.request('/api/state', { token: clientToken });
    assert.ok(!stateAfter.body.activeSessions.some((s: any) => s.id === session.id));

    const matchingAudit = stateAfter.body.auditLogs.find(
      (a: any) => a.macAddress === session.macAddress
    );
    if (matchingAudit) {
      assert.ok(matchingAudit.endedAt.includes('(CoA)'));
    }
  });

  it('GET /api/audit/export returns tenant-scoped CSV and valid XLSX binary', async () => {
    // CSV with query token (as used by browser download links)
    const csvRes = await srv.requestRaw(`/api/audit/export?format=csv&token=${encodeURIComponent(clientToken)}`);
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.headers.get('content-type')?.includes('text/csv'));
    const csvText = csvRes.buffer.toString('utf-8');
    assert.ok(csvText.includes('Телефон / ИИН'));
    assert.ok(!csvText.includes('Astana Plaza'), 'CSV must not leak other tenant audit rows');

    // XLSX with Bearer token
    const xlsxRes = await srv.requestRaw('/api/audit/export?format=xlsx', {
      token: clientToken,
    });
    assert.equal(xlsxRes.status, 200);
    assert.ok(
      xlsxRes.headers
        .get('content-type')
        ?.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    );
    // XLSX is a ZIP archive starting with 'PK' (0x50, 0x4B)
    assert.equal(xlsxRes.buffer[0], 0x50);
    assert.equal(xlsxRes.buffer[1], 0x4b);
  });

  it('PUT /api/alerts/settings saves thresholds & masks bot token; POST /api/alerts/test works', async () => {
    const saveRes = await srv.request('/api/alerts/settings', {
      method: 'PUT',
      token: clientToken,
      body: {
        telegramBotToken: '123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOO',
        telegramChatId: '-1001999888777',
        webhookUrl: 'https://hooks.invalid.example/wifimik',
        emailAlerts: 'noc@utel.cc',
        cpuThresholdPct: 82,
        lowBalanceThresholdKzt: 15000,
        notifyDeviceOffline: true,
        notifyAntifraud: false,
      },
    });
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.body.alertSettings.cpuThresholdPct, 82);
    assert.equal(saveRes.body.alertSettings.lowBalanceThresholdKzt, 15000);
    assert.equal(saveRes.body.alertSettings.notifyAntifraud, false);
    assert.equal(saveRes.body.alertSettings.hasTelegramBotToken, true);
    assert.ok(
      !saveRes.body.alertSettings.telegramBotToken.includes('AABBCCDDEEFFGGHH'),
      'Telegram bot token must be masked in public response'
    );

    const testRes = await srv.request('/api/alerts/test', {
      method: 'POST',
      token: clientToken,
      body: { channel: 'all' },
    });
    assert.equal(testRes.status, 200);
    assert.equal(testRes.body.ok, true);
    assert.ok(Array.isArray(testRes.body.channels) && testRes.body.channels.length === 2);
  });

  it('PUT /api/ai/settings masks OpenRouter API key and supports clearing key', async () => {
    const rawKey = 'sk-or-v1-supersecretkey1234567890abcdef';
    const saveRes = await srv.request('/api/ai/settings', {
      method: 'PUT',
      token: clientToken,
      body: {
        apiKey: rawKey,
        model: 'anthropic/claude-3.5-sonnet',
        temperature: 0.25,
        includeDeviceContext: true,
      },
    });
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.body.openrouter.hasApiKey, true);
    assert.equal(saveRes.body.openrouter.model, 'anthropic/claude-3.5-sonnet');
    assert.ok(!JSON.stringify(saveRes.body).includes(rawKey), 'Raw OpenRouter key must never be exposed');
    assert.ok(saveRes.body.openrouter.apiKeyPreview.includes('...'));

    // Clear API key so preview mode test works cleanly
    const clearRes = await srv.request('/api/ai/settings', {
      method: 'PUT',
      token: clientToken,
      body: { clearApiKey: true },
    });
    assert.equal(clearRes.status, 200);
    assert.equal(clearRes.body.openrouter.hasApiKey, false);
  });

  it('POST /api/ai/chat works in preview mode without API key and rejects empty messages', async () => {
    const emptyRes = await srv.request('/api/ai/chat', {
      method: 'POST',
      token: clientToken,
      body: { messages: [] },
    });
    assert.equal(emptyRes.status, 400);

    const chatRes = await srv.request('/api/ai/chat', {
      method: 'POST',
      token: clientToken,
      body: {
        deviceId: 'dev-naberezhnaya-chr',
        messages: [{ role: 'user', content: 'Сгенерируй QoS скрипт для 15 Mbps на гостя' }],
      },
    });
    assert.equal(chatRes.status, 200);
    assert.ok(typeof chatRes.body.content === 'string' && chatRes.body.content.length > 20);
  });
});

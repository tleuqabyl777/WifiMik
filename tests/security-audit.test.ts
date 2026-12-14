import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateProvisionScript,
  generateRouterOsBootstrapScript,
  sanitizeRouterOsString,
} from '../server/mikrotik.js';
import { createDefaultPaymentGateways, signPaymentPayload } from '../server/payments.js';
import { startTestServer } from './helpers.js';

const DEFAULT_GATEWAYS = createDefaultPaymentGateways();

test('Security: HTTP security headers are present and X-Powered-By is disabled', async () => {
  const srv = await startTestServer('wifimik-sec-headers-');
  try {
    const res = await srv.request('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(
      res.headers.get('permissions-policy'),
      'camera=(), microphone=(), geolocation=()'
    );
    assert.equal(res.headers.get('x-xss-protection'), '0');
    const csp = res.headers.get('content-security-policy') || '';
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
  } finally {
    await srv.close();
  }
});

test('Security: Brute-force rate limiting blocks /api/auth/login after 20 attempts and records metric', async () => {
  const srv = await startTestServer('wifimik-sec-ratelimit-');
  try {
    // Log in as superadmin first (attempt 1 of 20) to check security status later
    const admin = await srv.login('superadmin@utel.cc', 'AdminUtel!');

    // Exhaust remaining 19 attempts with bad credentials
    for (let i = 0; i < 19; i++) {
      const attempt = await srv.request('/api/auth/login', {
        method: 'POST',
        body: { email: 'client@utel.cc', password: `WrongPass-${i}` },
      });
      assert.equal(attempt.status, 401, `Attempt ${i + 2} should return 401`);
    }

    // 21st attempt within the window MUST be rate-limited with 429 + Retry-After
    const blocked = await srv.request('/api/auth/login', {
      method: 'POST',
      body: { email: 'client@utel.cc', password: 'WrongPass-blocked' },
    });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
    assert.ok(blocked.body.retryAfterSec >= 1);

    // Superadmin security status should reflect the blocked attempt
    const secStatus = await srv.request('/api/security/status', { token: admin.token });
    assert.equal(secStatus.status, 200);
    assert.ok(secStatus.body.rateLimiting.recentBlockedAuthAttempts >= 1);
  } finally {
    await srv.close();
  }
});

test('Security: Registration validates email/password and ignores role escalation fields', async () => {
  const srv = await startTestServer('wifimik-sec-reg-');
  try {
    const badEmail = await srv.request('/api/auth/register', {
      method: 'POST',
      body: { email: 'not-an-email', password: 'Password123!', name: 'Test' },
    });
    assert.equal(badEmail.status, 400);

    const shortPass = await srv.request('/api/auth/register', {
      method: 'POST',
      body: { email: 'valid@example.kz', password: '123', name: 'Test' },
    });
    assert.equal(shortPass.status, 400);

    // Attempt to self-assign superadmin role on register
    const reg = await srv.request('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'escalate@example.kz',
        password: 'Password123!',
        name: 'Escalate Attempt',
        role: 'superadmin',
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.role, 'tenant_admin');
    assert.ok(reg.body.user.tenantId);

    // Verify cannot access superadmin endpoint
    const saRes = await srv.request('/api/superadmin/overview', { token: reg.body.token });
    assert.equal(saRes.status, 403);
  } finally {
    await srv.close();
  }
});

test('Security: PATCH /api/auth/me cannot escalate role, tenantId, or status', async () => {
  const srv = await startTestServer('wifimik-sec-me-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const patchRes = await srv.request('/api/auth/me', {
      method: 'PATCH',
      token: client.token,
      body: {
        name: 'Updated Name',
        role: 'superadmin',
        tenantId: 'tenant-astana-plaza',
        status: 'suspended',
      },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.user.name, 'Updated Name');
    assert.equal(patchRes.body.user.role, 'tenant_admin');
    assert.equal(patchRes.body.user.tenantId, 'tenant-utel-demo');
    assert.equal(patchRes.body.user.status, 'active');
  } finally {
    await srv.close();
  }
});

test('Security: Regular tenant user is blocked (403) from all /api/superadmin/* and /api/security/status endpoints', async () => {
  const srv = await startTestServer('wifimik-sec-privesc-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');

    const checks: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'GET', path: '/api/superadmin/overview' },
      { method: 'GET', path: '/api/superadmin/payment-gateways' },
      {
        method: 'PUT',
        path: '/api/superadmin/payment-gateways',
        body: { freedompay: { enabled: false } },
      },
      {
        method: 'PATCH',
        path: '/api/superadmin/tenants/tenant-astana-plaza',
        body: { status: 'suspended' },
      },
      {
        method: 'POST',
        path: '/api/superadmin/users',
        body: {
          email: 'rogue@utel.cc',
          password: 'Password123!',
          name: 'Rogue',
          role: 'superadmin',
        },
      },
      {
        method: 'PUT',
        path: '/api/superadmin/plans/enterprise',
        body: { priceMonthlyKzt: 0 },
      },
      { method: 'GET', path: '/api/security/status' },
    ];

    for (const check of checks) {
      const res = await srv.request(check.path, {
        method: check.method,
        token: client.token,
        body: check.body,
      });
      assert.equal(
        res.status,
        403,
        `${check.method} ${check.path} should return 403 for tenant_admin, got ${res.status}`
      );
    }
  } finally {
    await srv.close();
  }
});

test('Security: Unauthenticated requests to protected endpoints return 401', async () => {
  const srv = await startTestServer('wifimik-sec-unauth-');
  try {
    const endpoints: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'GET', path: '/api/security/status' },
      { method: 'GET', path: '/api/superadmin/payment-gateways' },
      { method: 'POST', path: '/api/billing/checkout', body: { gateway: 'freedompay', amountKzt: 5000 } },
      { method: 'POST', path: '/api/equipment/hints', body: { vendor: 'ubiquiti', role: 'ap' } },
      { method: 'POST', path: '/api/devices/dev-naberezhnaya-chr/equipment', body: { name: 'AP' } },
    ];
    for (const ep of endpoints) {
      const res = await srv.request(ep.path, { method: ep.method, body: ep.body });
      assert.equal(res.status, 401, `${ep.method} ${ep.path} should return 401 without token`);
    }
  } finally {
    await srv.close();
  }
});

test('Security: Cross-tenant IDOR blocked on state, audit export, equipment, snapshots, sessions, and billing checkout confirm', async () => {
  const srv = await startTestServer('wifimik-sec-idor-');
  try {
    const tenantA = await srv.login('client@utel.cc', 'ClientUtel!');
    const tenantB = await srv.login('astana@wifi.kz', 'ClientUtel!');

    // 1. Tenant B trying to spoof X-Tenant-Id / ?tenantId= on /api/state
    const stateSpoof = await srv.request('/api/state?tenantId=tenant-utel-demo', {
      token: tenantB.token,
      tenantId: 'tenant-utel-demo',
    });
    assert.equal(stateSpoof.status, 200);
    assert.equal(stateSpoof.body.tenant.id, 'tenant-astana-plaza');
    assert.ok(
      stateSpoof.body.devices.every((d: any) => d.tenantId === 'tenant-astana-plaza'),
      'Tenant B must never see Tenant A devices'
    );

    // 2. Tenant B trying to add equipment to Tenant A's device
    const addEqIdor = await srv.request('/api/devices/dev-naberezhnaya-chr/equipment', {
      method: 'POST',
      token: tenantB.token,
      body: { vendor: 'ubiquiti', name: 'Rogue AP', role: 'ap' },
    });
    assert.equal(addEqIdor.status, 403);

    // 3. Tenant B trying to delete equipment from Tenant A's device
    const delEqIdor = await srv.request('/api/devices/dev-naberezhnaya-chr/equipment/eq-nab-1', {
      method: 'DELETE',
      token: tenantB.token,
    });
    assert.equal(delEqIdor.status, 403);

    // 4. Tenant B trying to create/restore snapshot on Tenant A's device
    const snapIdor = await srv.request('/api/devices/dev-naberezhnaya-chr/snapshots', {
      method: 'POST',
      token: tenantB.token,
      body: { label: 'IDOR snap' },
    });
    assert.equal(snapIdor.status, 403);

    const restoreIdor = await srv.request(
      '/api/devices/dev-naberezhnaya-chr/snapshots/snap-init-1/restore',
      { method: 'POST', token: tenantB.token }
    );
    assert.equal(restoreIdor.status, 403);

    // 5. Tenant B trying to disconnect Tenant A's session
    const sessIdor = await srv.request('/api/sessions/sess-101/disconnect', {
      method: 'POST',
      token: tenantB.token,
    });
    assert.equal(sessIdor.status, 403);

    // 6. Tenant A creates a pending checkout; Tenant B tries to confirm it -> 403
    const checkout = await srv.request('/api/billing/checkout', {
      method: 'POST',
      token: tenantA.token,
      body: { gateway: 'freedompay', amountKzt: 15000 },
    });
    assert.equal(checkout.status, 201);
    const paymentId = checkout.body.session.paymentId;

    const confirmIdor = await srv.request(`/api/billing/checkout/${paymentId}/confirm`, {
      method: 'POST',
      token: tenantB.token,
    });
    assert.equal(confirmIdor.status, 403);

    // 7. Tenant B audit export must not contain Tenant A phone/IIN
    const csvExport = await srv.requestRaw(
      '/api/audit/export?format=csv&tenantId=tenant-utel-demo',
      { token: tenantB.token, tenantId: 'tenant-utel-demo' }
    );
    assert.equal(csvExport.status, 200);
    const csvText = csvExport.buffer.toString('utf-8');
    assert.ok(!csvText.includes('Набережная Павлодара'));
    assert.ok(!csvText.includes('940512350819'));
  } finally {
    await srv.close();
  }
});

test('Security: Freedom Pay webhook rejects missing or forged HMAC-SHA256 signature with 401', async () => {
  const srv = await startTestServer('wifimik-sec-fp-wh-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const initialBalance = client.tenant.balanceKzt;

    const checkout = await srv.request('/api/billing/checkout', {
      method: 'POST',
      token: client.token,
      body: { gateway: 'freedompay', amountKzt: 20000 },
    });
    assert.equal(checkout.status, 201);
    const paymentId = checkout.body.session.paymentId;

    // Missing X-Signature
    const noSig = await srv.request('/api/payments/webhook/freedompay', {
      method: 'POST',
      body: { paymentId, status: 'completed' },
    });
    assert.equal(noSig.status, 401);

    // Forged signature signed with wrong secret
    const forgedSig = signPaymentPayload({ paymentId, status: 'completed' }, 'wrong-secret-key');
    const badSig = await srv.request('/api/payments/webhook/freedompay', {
      method: 'POST',
      headers: { 'X-Signature': forgedSig },
      body: { paymentId, status: 'completed' },
    });
    assert.equal(badSig.status, 401);

    // Verify balance was NOT credited
    const state = await srv.request('/api/state', { token: client.token });
    assert.equal(state.body.tenant.balanceKzt, initialBalance);
  } finally {
    await srv.close();
  }
});

test('Security: БЦК (BCC) webhook rejects missing or invalid HMAC-SHA256 signature with 401', async () => {
  const srv = await startTestServer('wifimik-sec-bcc-wh-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const initialBalance = client.tenant.balanceKzt;

    const checkout = await srv.request('/api/billing/checkout', {
      method: 'POST',
      token: client.token,
      body: { gateway: 'bcc', amountKzt: 30000 },
    });
    assert.equal(checkout.status, 201);
    const paymentId = checkout.body.session.paymentId;

    // Missing X-Signature
    const noSig = await srv.request('/api/payments/webhook/bcc', {
      method: 'POST',
      body: { paymentId, status: 'completed' },
    });
    assert.equal(noSig.status, 401);

    // Cross-gateway secret forgery (signing BCC webhook with Freedom Pay secret)
    const crossSig = signPaymentPayload(
      { paymentId, status: 'completed' },
      DEFAULT_GATEWAYS.freedompay.secretKey
    );
    const badSig = await srv.request('/api/payments/webhook/bcc', {
      method: 'POST',
      headers: { 'X-Signature': crossSig },
      body: { paymentId, status: 'completed' },
    });
    assert.equal(badSig.status, 401);

    const state = await srv.request('/api/state', { token: client.token });
    assert.equal(state.body.tenant.balanceKzt, initialBalance);
  } finally {
    await srv.close();
  }
});

test('Security: Replaying an already-completed webhook MUST NOT double-credit tenant balance', async () => {
  const srv = await startTestServer('wifimik-sec-replay-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const initialBalance = client.tenant.balanceKzt;

    const checkout = await srv.request('/api/billing/checkout', {
      method: 'POST',
      token: client.token,
      body: { gateway: 'freedompay', amountKzt: 50000 },
    });
    const paymentId = checkout.body.session.paymentId;

    const payload = { paymentId, status: 'completed' };
    const sig = signPaymentPayload(payload, DEFAULT_GATEWAYS.freedompay.secretKey);

    // First delivery -> credits +50,000 KZT
    const first = await srv.request('/api/payments/webhook/freedompay', {
      method: 'POST',
      headers: { 'X-Signature': sig },
      body: payload,
    });
    assert.equal(first.status, 200);
    assert.equal(first.body.idempotent, false);
    assert.equal(first.body.tenantBalanceKzt, initialBalance + 50000);

    // Replay delivery -> idempotent, MUST NOT credit again
    const replay = await srv.request('/api/payments/webhook/freedompay', {
      method: 'POST',
      headers: { 'X-Signature': sig },
      body: payload,
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.idempotent, true);

    const state = await srv.request('/api/state', { token: client.token });
    assert.equal(state.body.tenant.balanceKzt, initialBalance + 50000);
  } finally {
    await srv.close();
  }
});

test('Security: RouterOS .rsc command injection via device name and Walled Garden host is sanitized', async () => {
  const srv = await startTestServer('wifimik-sec-rsc-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');

    // Direct sanitizer check
    const sanitized = sanitizeRouterOsString('test"\n/user add name=hacker group=full; [put $x]');
    assert.ok(!sanitized.includes('\n'));
    assert.ok(!sanitized.includes('"'));
    assert.ok(!sanitized.includes(';'));
    assert.ok(!sanitized.includes('['));
    assert.ok(!sanitized.includes('$'));

    // Create device with malicious name & portalDomain
    const createRes = await srv.request('/api/devices', {
      method: 'POST',
      token: client.token,
      body: {
        name: 'test"\n/user add name=hacker group=full',
        host: '10.14.99.9',
        portalDomain: 'evil.kz"\n/ip service enable telnet',
        mode: 'demo',
      },
    });
    assert.equal(createRes.status, 201);
    const dev = createRes.body.device;
    const rawScript: string = dev.config.rawScript;

    // Must never contain an injected command starting on its own line
    const lines = rawScript.split('\n').map((l) => l.trim());
    assert.ok(
      !lines.some((l) => l.startsWith('/user add')),
      'Device name must not inject /user add line into .rsc'
    );
    assert.ok(
      !lines.some((l) => l.startsWith('/ip service enable')),
      'Portal domain must not inject /ip service enable line into .rsc'
    );

    // Update Walled Garden with malicious host & comment
    const wgRes = await srv.request(`/api/devices/${dev.id}/config`, {
      method: 'PUT',
      token: client.token,
      body: {
        section: 'walledGarden',
        config: {
          walledGarden: [
            {
              id: 'wg-evil',
              dstHost: 'ok.kz"\n/user add name=pwn group=full',
              comment: 'comment"\n/system reboot',
              enabled: true,
            },
          ],
        },
      },
    });
    assert.equal(wgRes.status, 200);
    const updatedLines = String(wgRes.body.device.config.rawScript)
      .split('\n')
      .map((l) => l.trim());
    assert.ok(!updatedLines.some((l) => l.startsWith('/user add')));
    assert.ok(!updatedLines.some((l) => l.startsWith('/system reboot')));

    // Also verify generateProvisionScript sanitizes device name & portalDomain
    const prov = generateProvisionScript(wgRes.body.device, 'cafe');
    const provLines = prov.rscScript.split('\n').map((l) => l.trim());
    assert.ok(!provLines.some((l) => l.startsWith('/user add')));
    assert.ok(!provLines.some((l) => l.startsWith('/ip service enable')));

    // Verify bootstrap script directly
    const boot = generateRouterOsBootstrapScript(wgRes.body.device);
    assert.ok(!boot.split('\n').some((l) => l.trim().startsWith('/user add')));
  } finally {
    await srv.close();
  }
});

test('Security: RouterOS .rsc numeric VLAN/HotSpot fields cannot be abused for command injection via PUT /config', async () => {
  const srv = await startTestServer('wifimik-sec-rsc-num-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const res = await srv.request('/api/devices/dev-naberezhnaya-chr/config', {
      method: 'PUT',
      token: client.token,
      body: {
        section: 'all',
        config: {
          vlan: {
            guestVlanId: '100\n/user add name=hacker group=full',
            mgmtVlanId: '10\n/system reboot',
          },
          hotspot: {
            rateLimitUpMbps: '10"\n/user add name=h2 group=full',
          },
        },
      },
    });
    assert.equal(res.status, 200);
    const lines = String(res.body.device.config.rawScript)
      .split('\n')
      .map((l) => l.trim());
    assert.ok(
      !lines.some((l) => l.startsWith('/user add')),
      'Numeric VLAN/HotSpot fields must be coerced and never inject /user add'
    );
    assert.ok(
      !lines.some((l) => l.startsWith('/system reboot')),
      'Numeric mgmtVlanId must never inject /system reboot'
    );
  } finally {
    await srv.close();
  }
});

test('Security: Secret leakage check — API never returns plaintext passwordHash, device password, OpenRouter key, Telegram token, or gateway secrets', async () => {
  const srv = await startTestServer('wifimik-sec-secrets-');
  try {
    const admin = await srv.login('superadmin@utel.cc', 'AdminUtel!');
    const client = await srv.login('client@utel.cc', 'ClientUtel!');

    const secretOpenRouter = 'sk-or-v1-SUPERSECRETKEY999988887777';
    const secretTelegram = '987654321:AAH_SUPER_SECRET_BOT_TOKEN_XYZ';
    const secretDevicePass = 'MikroTikSuperSecret2026!';
    const secretFp = 'fp_live_super_secret_key_998877';
    const secretBcc = 'bcc_live_super_secret_key_665544';

    // Save secrets across endpoints
    const aiRes = await srv.request('/api/ai/settings', {
      method: 'PUT',
      token: client.token,
      body: { apiKey: secretOpenRouter },
    });
    assert.equal(aiRes.status, 200);
    assert.ok(!aiRes.rawText.includes(secretOpenRouter));

    const alertRes = await srv.request('/api/alerts/settings', {
      method: 'PUT',
      token: client.token,
      body: { telegramBotToken: secretTelegram, telegramChatId: '-10012345' },
    });
    assert.equal(alertRes.status, 200);
    assert.ok(!alertRes.rawText.includes(secretTelegram));

    const devRes = await srv.request('/api/devices', {
      method: 'POST',
      token: client.token,
      body: {
        name: 'Secret Test Router',
        host: '10.14.88.1',
        password: secretDevicePass,
        mode: 'demo',
      },
    });
    assert.equal(devRes.status, 201);
    assert.ok(!devRes.rawText.includes(secretDevicePass));
    assert.equal(devRes.body.device.password, '••••••••');

    const gwRes = await srv.request('/api/superadmin/payment-gateways', {
      method: 'PUT',
      token: admin.token,
      body: {
        freedompay: { secretKey: secretFp },
        bcc: { secretKey: secretBcc },
      },
    });
    assert.equal(gwRes.status, 200);
    assert.ok(!gwRes.rawText.includes(secretFp));
    assert.ok(!gwRes.rawText.includes(secretBcc));

    // Inspect /api/state and /api/superadmin/overview for any leakage
    const stateRes = await srv.request('/api/state', { token: client.token });
    assert.equal(stateRes.status, 200);
    for (const secret of [
      'passwordHash',
      secretOpenRouter,
      secretTelegram,
      secretDevicePass,
      secretFp,
      secretBcc,
    ]) {
      assert.ok(
        !stateRes.rawText.includes(secret),
        `/api/state must never contain secret/field: ${secret}`
      );
    }

    const overviewRes = await srv.request('/api/superadmin/overview', { token: admin.token });
    assert.equal(overviewRes.status, 200);
    assert.ok(!overviewRes.rawText.includes('passwordHash'));
    assert.ok(!overviewRes.rawText.includes(secretFp));
    assert.ok(!overviewRes.rawText.includes(secretBcc));
  } finally {
    await srv.close();
  }
});

test('Security: Prototype pollution keys (__proto__, constructor, prototype) are stripped from request bodies', async () => {
  const srv = await startTestServer('wifimik-sec-proto-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const res = await fetch(`${srv.baseUrl}/api/auth/me`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${client.token}`,
        'Content-Type': 'application/json',
      },
      body: '{"name":"Safe User","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted2":true}}}',
    });
    assert.equal(res.status, 200);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
    assert.equal(({} as Record<string, unknown>).polluted2, undefined);
  } finally {
    await srv.close();
  }
});

test('Security: Rate limiting also protects /api/auth/register against automated account creation', async () => {
  const srv = await startTestServer('wifimik-sec-reglimit-');
  try {
    for (let i = 0; i < 20; i++) {
      const res = await srv.request('/api/auth/register', {
        method: 'POST',
        body: { email: 'invalid-email', password: '123', name: 'Spam' },
      });
      assert.equal(res.status, 400);
    }

    const blocked = await srv.request('/api/auth/register', {
      method: 'POST',
      body: { email: 'spam21@example.kz', password: 'Password123!', name: 'Spam' },
    });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
  } finally {
    await srv.close();
  }
});

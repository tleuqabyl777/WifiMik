import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultPaymentGateways, signPaymentPayload } from '../server/payments.js';
import { startTestServer } from './helpers.js';

const DEFAULT_GATEWAYS = createDefaultPaymentGateways();

test('Payments: Freedom Pay checkout creates pending session and signed HMAC webhook credits balance', async () => {
  const srv = await startTestServer('wifimik-pay-fp-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const startBalance = client.tenant.balanceKzt;

    const checkout = await srv.request('/api/billing/checkout', {
      method: 'POST',
      token: client.token,
      body: { gateway: 'freedompay', amountKzt: 45000 },
    });
    assert.equal(checkout.status, 201);
    assert.equal(checkout.body.session.gateway, 'freedompay');
    assert.equal(checkout.body.session.status, 'pending');
    assert.equal(checkout.body.session.amountKzt, 45000);
    assert.match(checkout.body.session.checkoutUrl, /^https:\/\/api\.freedompay\.kz\/payment\.php/);
    assert.ok(checkout.body.session.signature.length === 64);
    assert.ok(checkout.body.session.instructions.length >= 2);
    assert.equal(checkout.body.tenant.balanceKzt, startBalance);

    const payload = { paymentId: checkout.body.session.paymentId, status: 'completed' };
    const sig = signPaymentPayload(payload, DEFAULT_GATEWAYS.freedompay.secretKey);

    const wh = await srv.request('/api/payments/webhook/freedompay', {
      method: 'POST',
      headers: { 'X-Signature': sig },
      body: payload,
    });
    assert.equal(wh.status, 200);
    assert.equal(wh.body.ok, true);
    assert.equal(wh.body.gateway, 'freedompay');
    assert.equal(wh.body.idempotent, false);
    assert.equal(wh.body.transaction.status, 'completed');
    assert.equal(wh.body.tenantBalanceKzt, startBalance + 45000);
  } finally {
    await srv.close();
  }
});

test('Payments: БЦК (BCC) checkout creates pending session with terminalId and signed webhook credits balance', async () => {
  const srv = await startTestServer('wifimik-pay-bcc-');
  try {
    const client = await srv.login('astana@wifi.kz', 'ClientUtel!');
    const startBalance = client.tenant.balanceKzt;

    const checkout = await srv.request('/api/billing/checkout', {
      method: 'POST',
      token: client.token,
      body: { gateway: 'bcc', amountKzt: 60000 },
    });
    assert.equal(checkout.status, 201);
    assert.equal(checkout.body.session.gateway, 'bcc');
    assert.equal(checkout.body.session.status, 'pending');
    assert.match(checkout.body.session.checkoutUrl, /^https:\/\/epay\.bcc\.kz\/checkout/);
    assert.match(checkout.body.session.checkoutUrl, /terminal=90014777/);

    const payload = { invoiceNumber: checkout.body.session.invoiceNumber, status: 'completed' };
    const sig = signPaymentPayload(payload, DEFAULT_GATEWAYS.bcc.secretKey);

    const wh = await srv.request('/api/payments/webhook/bcc', {
      method: 'POST',
      headers: { 'X-Signature': `sha256=${sig}` },
      body: payload,
    });
    assert.equal(wh.status, 200);
    assert.equal(wh.body.ok, true);
    assert.equal(wh.body.gateway, 'bcc');
    assert.equal(wh.body.tenantBalanceKzt, startBalance + 60000);
  } finally {
    await srv.close();
  }
});

test('Payments: Interactive sandbox confirm is idempotent and does not double-credit', async () => {
  const srv = await startTestServer('wifimik-pay-confirm-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const startBalance = client.tenant.balanceKzt;

    const checkout = await srv.request('/api/billing/checkout', {
      method: 'POST',
      token: client.token,
      body: { gateway: 'bcc', amountKzt: 25000 },
    });
    assert.equal(checkout.status, 201);
    const paymentId = checkout.body.session.paymentId;

    const confirm1 = await srv.request(`/api/billing/checkout/${paymentId}/confirm`, {
      method: 'POST',
      token: client.token,
    });
    assert.equal(confirm1.status, 200);
    assert.equal(confirm1.body.alreadyCompleted, false);
    assert.equal(confirm1.body.tenant.balanceKzt, startBalance + 25000);

    const confirm2 = await srv.request(`/api/billing/checkout/${paymentId}/confirm`, {
      method: 'POST',
      token: client.token,
    });
    assert.equal(confirm2.status, 200);
    assert.equal(confirm2.body.alreadyCompleted, true);
    assert.equal(confirm2.body.tenant.balanceKzt, startBalance + 25000);
  } finally {
    await srv.close();
  }
});

test('Payments: confirmImmediately works in testMode and is blocked when testMode is disabled', async () => {
  const srv = await startTestServer('wifimik-pay-testmode-');
  try {
    const admin = await srv.login('superadmin@utel.cc', 'AdminUtel!');
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const startBalance = client.tenant.balanceKzt;

    // In testMode: confirmImmediately completes immediately
    const fastCheckout = await srv.request('/api/billing/checkout', {
      method: 'POST',
      token: client.token,
      body: { gateway: 'freedompay', amountKzt: 10000, confirmImmediately: true },
    });
    assert.equal(fastCheckout.status, 201);
    assert.equal(fastCheckout.body.session.status, 'completed');
    assert.equal(fastCheckout.body.tenant.balanceKzt, startBalance + 10000);

    // Switch Freedom Pay to production (testMode: false)
    const prodRes = await srv.request('/api/superadmin/payment-gateways', {
      method: 'PUT',
      token: admin.token,
      body: { freedompay: { testMode: false } },
    });
    assert.equal(prodRes.status, 200);
    assert.equal(prodRes.body.paymentGateways.freedompay.testMode, false);

    // Now confirmImmediately must remain pending, and manual sandbox confirm must return 400
    const prodCheckout = await srv.request('/api/billing/checkout', {
      method: 'POST',
      token: client.token,
      body: { gateway: 'freedompay', amountKzt: 12000, confirmImmediately: true },
    });
    assert.equal(prodCheckout.status, 201);
    assert.equal(prodCheckout.body.session.status, 'pending');

    const manualConfirm = await srv.request(
      `/api/billing/checkout/${prodCheckout.body.session.paymentId}/confirm`,
      { method: 'POST', token: client.token }
    );
    assert.equal(manualConfirm.status, 400);
  } finally {
    await srv.close();
  }
});

test('Payments: Superadmin can update/disable payment gateways and rotate HMAC webhook secret', async () => {
  const srv = await startTestServer('wifimik-pay-superadmin-');
  try {
    const admin = await srv.login('superadmin@utel.cc', 'AdminUtel!');
    const client = await srv.login('client@utel.cc', 'ClientUtel!');

    const newSecret = 'fp_rotated_secret_2026_xyz999';
    const putRes = await srv.request('/api/superadmin/payment-gateways', {
      method: 'PUT',
      token: admin.token,
      body: {
        freedompay: { merchantId: 'fp_prod_9900', secretKey: newSecret, enabled: true },
        bcc: { enabled: false },
      },
    });
    assert.equal(putRes.status, 200);
    assert.equal(putRes.body.paymentGateways.freedompay.merchantId, 'fp_prod_9900');
    assert.equal(putRes.body.paymentGateways.freedompay.hasSecretKey, true);
    assert.ok(!putRes.rawText.includes(newSecret));
    assert.equal(putRes.body.paymentGateways.bcc.enabled, false);

    // Disabled BCC gateway rejects checkout
    const disabledBcc = await srv.request('/api/billing/checkout', {
      method: 'POST',
      token: client.token,
      body: { gateway: 'bcc', amountKzt: 5000 },
    });
    assert.equal(disabledBcc.status, 400);

    // Freedom Pay checkout uses new merchantId and validates webhook against rotated secret
    const checkout = await srv.request('/api/billing/checkout', {
      method: 'POST',
      token: client.token,
      body: { gateway: 'freedompay', amountKzt: 18000 },
    });
    assert.equal(checkout.status, 201);
    assert.match(checkout.body.session.checkoutUrl, /pg_merchant_id=fp_prod_9900/);

    const payload = { paymentId: checkout.body.session.paymentId, status: 'completed' };
    const oldSig = signPaymentPayload(payload, DEFAULT_GATEWAYS.freedompay.secretKey);
    const oldWh = await srv.request('/api/payments/webhook/freedompay', {
      method: 'POST',
      headers: { 'X-Signature': oldSig },
      body: payload,
    });
    assert.equal(oldWh.status, 401);

    const newSig = signPaymentPayload(payload, newSecret);
    const newWh = await srv.request('/api/payments/webhook/freedompay', {
      method: 'POST',
      headers: { 'X-Signature': newSig },
      body: payload,
    });
    assert.equal(newWh.status, 200);
    assert.equal(newWh.body.ok, true);
  } finally {
    await srv.close();
  }
});

test('Security Status: Superadmin GET /api/security/status returns complete posture summary', async () => {
  const srv = await startTestServer('wifimik-sec-posture-');
  try {
    const admin = await srv.login('superadmin@utel.cc', 'AdminUtel!');
    const res = await srv.request('/api/security/status', { token: admin.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.headers.xContentTypeOptions, 'nosniff');
    assert.equal(res.body.headers.xFrameOptions, 'DENY');
    assert.equal(res.body.headers.xPoweredByDisabled, true);
    assert.equal(res.body.rateLimiting.enabled, true);
    assert.equal(res.body.webhooks.timingSafeComparison, true);
    assert.equal(res.body.webhooks.idempotentCrediting, true);
    assert.equal(res.body.tenantIsolation.enforced, true);
    assert.equal(res.body.tenantIsolation.routerOsScriptSanitizer, true);
  } finally {
    await srv.close();
  }
});

test('Equipment Smart Advisor: POST /api/equipment/hints returns tailored VLAN hints for every vendor', async () => {
  const srv = await startTestServer('wifimik-eq-hints-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const vendors = [
      { vendor: 'ubiquiti', role: 'ap', expectMatch: /UniFi/i },
      { vendor: 'tplink_omada', role: 'ap', expectMatch: /Omada/i },
      { vendor: 'ruijie', role: 'ap', expectMatch: /Ruijie/i },
      { vendor: 'keenetic', role: 'ap', expectMatch: /Keenetic/i },
      { vendor: 'cisco_aruba', role: 'ap', expectMatch: /Cisco|Aruba/i },
      { vendor: 'poe_switch', role: 'switch', expectMatch: /Trunk|PoE/i },
      { vendor: 'cctv_pos', role: 'cctv_pos', expectMatch: /VLAN 15/i },
      { vendor: 'other', role: 'ap', expectMatch: /VLAN 150/i },
    ];

    for (const item of vendors) {
      const res = await srv.request('/api/equipment/hints', {
        method: 'POST',
        token: client.token,
        body: { vendor: item.vendor, role: item.role, guestVlanId: 150, mgmtVlanId: 15 },
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.guestVlanId, 150);
      assert.equal(res.body.mgmtVlanId, 15);
      assert.ok(Array.isArray(res.body.hints) && res.body.hints.length >= 3);
      const joined = res.body.hints.join('\n');
      assert.match(joined, item.expectMatch, `Expected vendor hint match for ${item.vendor}`);
      assert.match(joined, /150|15/, `Hints for ${item.vendor} should mention configured VLANs`);
    }
  } finally {
    await srv.close();
  }
});

test('Equipment CRUD: Tenant can add and delete non-MikroTik equipment with auto-generated smart hints', async () => {
  const srv = await startTestServer('wifimik-eq-crud-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');

    const addRes = await srv.request('/api/devices/dev-naberezhnaya-chr/equipment', {
      method: 'POST',
      token: client.token,
      body: {
        vendor: 'keenetic',
        name: 'Keenetic Viva · Терраса',
        role: 'ap',
        ipAddress: '10.10.0.55',
      },
    });
    assert.equal(addRes.status, 201);
    const eqId = addRes.body.equipment.id;
    assert.equal(addRes.body.equipment.vendor, 'keenetic');
    assert.equal(addRes.body.equipment.vlanId, 100);
    assert.ok(addRes.body.equipment.hints.length >= 3);
    assert.ok(addRes.body.equipment.hints.some((h: string) => h.includes('100')));

    // Confirm persisted in /api/state
    const state = await srv.request('/api/state', { token: client.token });
    const dev = state.body.devices.find((d: any) => d.id === 'dev-naberezhnaya-chr');
    assert.ok(dev.equipment.some((e: any) => e.id === eqId));

    // Delete equipment
    const delRes = await srv.request(`/api/devices/dev-naberezhnaya-chr/equipment/${eqId}`, {
      method: 'DELETE',
      token: client.token,
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.ok, true);
    assert.ok(!delRes.body.device.equipment.some((e: any) => e.id === eqId));

    // Deleting again returns 404
    const delAgain = await srv.request(`/api/devices/dev-naberezhnaya-chr/equipment/${eqId}`, {
      method: 'DELETE',
      token: client.token,
    });
    assert.equal(delAgain.status, 404);
  } finally {
    await srv.close();
  }
});

test('Wi-Fi Access Mode: free_egov_osms adds *.egov.kz, fms.kz, and *.fms.kz (ОСМС) to Walled Garden', async () => {
  const srv = await startTestServer('wifimik-mode-osms-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const res = await srv.request('/api/devices/dev-naberezhnaya-chr/provision-script', {
      method: 'POST',
      token: client.token,
      body: { scenario: 'park', accessMode: 'free_egov_osms', applyToDevice: true },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.summary.accessMode, 'free_egov_osms');
    const script: string = res.body.rscScript;
    assert.match(script, /dst-host="\*\.egov\.kz"/);
    assert.match(script, /dst-host="fms\.kz"/);
    assert.match(script, /dst-host="\*\.fms\.kz"/);
    assert.match(script, /ОСМС/);
  } finally {
    await srv.close();
  }
});

test('Wi-Fi Access Mode: paid_portal adds Freedom Pay & БЦК Walled Garden hosts and tariff comment', async () => {
  const srv = await startTestServer('wifimik-mode-paid-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');

    // Configure paid_portal via PUT /config
    const cfgRes = await srv.request('/api/devices/dev-batyrmall-hw/config', {
      method: 'PUT',
      token: client.token,
      body: {
        section: 'hotspot',
        config: {
          hotspot: {
            accessMode: 'paid_portal',
            paidTariffKzt: 750,
            paidDurationHours: 12,
          },
        },
      },
    });
    assert.equal(cfgRes.status, 200);
    const script: string = cfgRes.body.device.config.rawScript;
    assert.match(script, /\[paid_portal\]/);
    assert.match(script, /750 KZT \/ 12ч/);
    assert.match(script, /dst-host="api\.freedompay\.kz"/);
    assert.match(script, /dst-host="bcc\.kz"/);
    assert.match(script, /dst-host="epay\.bcc\.kz"/);
  } finally {
    await srv.close();
  }
});

test('Wi-Fi Access Mode: hybrid_freemium includes promo minutes, paid tariff, and payment gateway Walled Garden', async () => {
  const srv = await startTestServer('wifimik-mode-hybrid-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const res = await srv.request('/api/devices/dev-batyrmall-hw/provision-script', {
      method: 'POST',
      token: client.token,
      body: { scenario: 'mall', accessMode: 'hybrid_freemium' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.summary.accessMode, 'hybrid_freemium');
    const script: string = res.body.rscScript;
    assert.match(script, /\[hybrid_freemium\]/);
    assert.match(script, /dst-host="api\.freedompay\.kz"/);
    assert.match(script, /dst-host="bcc\.kz"/);
    assert.match(script, /dst-host="epay\.bcc\.kz"/);
  } finally {
    await srv.close();
  }
});

test('Wi-Fi Access Mode: free_sms generates Decree 322/NK compliant script without mac-cookie or payment gateways', async () => {
  const srv = await startTestServer('wifimik-mode-freesms-');
  try {
    const client = await srv.login('astana@wifi.kz', 'ClientUtel!');
    const res = await srv.request('/api/devices/dev-astana-plaza-rb5009/provision-script', {
      method: 'POST',
      token: client.token,
      body: { scenario: 'cafe', accessMode: 'free_sms' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.summary.accessMode, 'free_sms');
    const script: string = res.body.rscScript;
    assert.match(script, /\[free_sms\]/);
    assert.match(script, /Приказ № 322\/НҚ/);
    assert.match(script, /login-by=http-chap,https/);
    const commandLines = script
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .join('\n');
    assert.ok(!commandLines.includes('mac-cookie'));
    assert.ok(!script.includes('api.freedompay.kz'));
    assert.ok(!script.includes('epay.bcc.kz'));
  } finally {
    await srv.close();
  }
});

test('Payments: Webhook with status=failed or cancelled leaves transaction pending without crediting balance', async () => {
  const srv = await startTestServer('wifimik-pay-failed-wh-');
  try {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');
    const startBalance = client.tenant.balanceKzt;

    const checkout = await srv.request('/api/billing/checkout', {
      method: 'POST',
      token: client.token,
      body: { gateway: 'freedompay', amountKzt: 35000 },
    });
    assert.equal(checkout.status, 201);
    const paymentId = checkout.body.session.paymentId;

    const payload = { paymentId, status: 'failed' };
    const sig = signPaymentPayload(payload, DEFAULT_GATEWAYS.freedompay.secretKey);

    const wh = await srv.request('/api/payments/webhook/freedompay', {
      method: 'POST',
      headers: { 'X-Signature': sig },
      body: payload,
    });
    assert.equal(wh.status, 200);
    assert.equal(wh.body.ok, true);
    assert.equal(wh.body.status, 'pending');

    const state = await srv.request('/api/state', { token: client.token });
    assert.equal(state.body.tenant.balanceKzt, startBalance);
  } finally {
    await srv.close();
  }
});

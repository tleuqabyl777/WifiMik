import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startTestServer, type TestServer } from './helpers.js';

describe('Multi-Tenant Isolation & SaaS Billing', () => {
  let srv: TestServer;
  let client1Token: string;
  let client2Token: string;

  before(async () => {
    srv = await startTestServer('wifimik-isolation-billing-');
    const c1 = await srv.login('client@utel.cc', 'ClientUtel!');
    const c2 = await srv.login('astana@wifi.kz', 'ClientUtel!');
    client1Token = c1.token;
    client2Token = c2.token;
  });

  after(async () => {
    await srv.close();
  });

  it('Client 1 only sees its own devices, sessions, and audit logs (ignores X-Tenant-Id spoofing)', async () => {
    const state1 = await srv.request('/api/state', {
      token: client1Token,
      tenantId: 'tenant-astana-plaza', // Regular client must NOT be able to impersonate
    });
    assert.equal(state1.status, 200);
    assert.equal(state1.body.tenant.id, 'tenant-utel-demo');
    assert.ok(state1.body.devices.length >= 2);
    assert.ok(state1.body.devices.every((d: any) => d.tenantId === 'tenant-utel-demo'));
    assert.ok(!state1.body.devices.some((d: any) => d.id === 'dev-astana-plaza-rb5009'));
    assert.ok(state1.body.auditLogs.every((a: any) => a.tenantId === 'tenant-utel-demo'));
    assert.ok(state1.body.activeSessions.every((s: any) => s.tenantId === 'tenant-utel-demo'));
  });

  it('Client 1 cannot sync, update config, delete, or snapshot Client 2 devices (403)', async () => {
    const foreignDeviceId = 'dev-astana-plaza-rb5009';

    const syncRes = await srv.request(`/api/devices/${foreignDeviceId}/sync`, {
      method: 'POST',
      token: client1Token,
    });
    assert.equal(syncRes.status, 403);

    const cfgRes = await srv.request(`/api/devices/${foreignDeviceId}/config`, {
      method: 'PUT',
      token: client1Token,
      body: { config: { hotspot: { rateLimitDownMbps: 99 } } },
    });
    assert.equal(cfgRes.status, 403);

    const snapRes = await srv.request(`/api/devices/${foreignDeviceId}/snapshots`, {
      method: 'POST',
      token: client1Token,
      body: { label: 'Unauthorized snapshot' },
    });
    assert.equal(snapRes.status, 403);

    const provRes = await srv.request(`/api/devices/${foreignDeviceId}/provision-script`, {
      method: 'POST',
      token: client1Token,
      body: { scenario: 'cafe' },
    });
    assert.equal(provRes.status, 403);

    const delRes = await srv.request(`/api/devices/${foreignDeviceId}`, {
      method: 'DELETE',
      token: client1Token,
    });
    assert.equal(delRes.status, 403);
  });

  it('Client 1 cannot disconnect Client 2 active session (403)', async () => {
    const state2 = await srv.request('/api/state', { token: client2Token });
    assert.equal(state2.status, 200);
    assert.ok(state2.body.activeSessions.length > 0);
    const foreignSessionId = state2.body.activeSessions[0].id;

    const discRes = await srv.request(`/api/sessions/${foreignSessionId}/disconnect`, {
      method: 'POST',
      token: client1Token,
    });
    assert.equal(discRes.status, 403);
  });

  it('Non-existent device returns 404 rather than leaking info', async () => {
    const res = await srv.request('/api/devices/dev-does-not-exist/sync', {
      method: 'POST',
      token: client1Token,
    });
    assert.equal(res.status, 404);
  });

  it('Billing top-up supports Kaspi, Card, Stripe, and Invoice and records invoiceNumber', async () => {
    const methods = ['kaspi', 'card', 'stripe', 'invoice'] as const;
    const initialState = await srv.request('/api/state', { token: client2Token });
    let expectedBalance = initialState.body.tenant.balanceKzt;

    for (const paymentMethod of methods) {
      const amountKzt = 10000;
      const res = await srv.request('/api/billing/topup', {
        method: 'POST',
        token: client2Token,
        body: { amountKzt, paymentMethod },
      });
      assert.equal(res.status, 200);
      expectedBalance += amountKzt;
      assert.equal(res.body.tenant.balanceKzt, expectedBalance);
      assert.equal(res.body.transaction.type, 'topup');
      assert.equal(res.body.transaction.paymentMethod, paymentMethod);
      assert.equal(res.body.transaction.amountKzt, amountKzt);
      assert.match(res.body.transaction.invoiceNumber, /^INV-\d{4}-\d{4}$/);
    }
  });

  it('Billing top-up rejects zero and negative amounts with 400', async () => {
    const zero = await srv.request('/api/billing/topup', {
      method: 'POST',
      token: client2Token,
      body: { amountKzt: 0, paymentMethod: 'kaspi' },
    });
    assert.equal(zero.status, 400);

    const neg = await srv.request('/api/billing/topup', {
      method: 'POST',
      token: client2Token,
      body: { amountKzt: -5000, paymentMethod: 'card' },
    });
    assert.equal(neg.status, 400);
  });

  it('Subscribe to SaaS plan deducts balance and updates tenant.planId', async () => {
    const beforeState = await srv.request('/api/state', { token: client2Token });
    const businessPlan = beforeState.body.plans.find((p: any) => p.id === 'business');
    assert.ok(businessPlan);
    const balanceBefore = beforeState.body.tenant.balanceKzt;
    assert.ok(balanceBefore >= businessPlan.priceMonthlyKzt);

    const sub = await srv.request('/api/billing/subscribe', {
      method: 'POST',
      token: client2Token,
      body: { planId: 'business' },
    });
    assert.equal(sub.status, 200);
    assert.equal(sub.body.tenant.planId, 'business');
    assert.equal(sub.body.tenant.balanceKzt, balanceBefore - businessPlan.priceMonthlyKzt);
    assert.equal(sub.body.transaction.type, 'subscription');
    assert.equal(sub.body.transaction.amountKzt, -businessPlan.priceMonthlyKzt);
  });

  it('Subscribe to SaaS plan rejects insufficient balance with 400', async () => {
    // Enterprise is 250000 KZT; Client 2 has < 250000 KZT after buying Business
    const sub = await srv.request('/api/billing/subscribe', {
      method: 'POST',
      token: client2Token,
      body: { planId: 'enterprise' },
    });
    assert.equal(sub.status, 400);
    assert.ok(sub.body.error);
  });

  it('Transfer balance to SMS gateway deducts SaaS balance and increments smsLedger.balanceKzt', async () => {
    const beforeState = await srv.request('/api/state', { token: client1Token });
    const saasBefore = beforeState.body.tenant.balanceKzt;
    const smsBefore = beforeState.body.smsLedger.balanceKzt;

    const transfer = await srv.request('/api/billing/transfer-to-sms', {
      method: 'POST',
      token: client1Token,
      body: { amountKzt: 15000 },
    });
    assert.equal(transfer.status, 200);
    assert.equal(transfer.body.tenant.balanceKzt, saasBefore - 15000);
    assert.equal(transfer.body.smsLedger.balanceKzt, smsBefore + 15000);
    assert.equal(transfer.body.transaction.type, 'sms_transfer');
    assert.equal(transfer.body.transaction.amountKzt, -15000);
  });

  it('Transfer to SMS rejects insufficient balance and non-positive amounts with 400', async () => {
    const tooMuch = await srv.request('/api/billing/transfer-to-sms', {
      method: 'POST',
      token: client1Token,
      body: { amountKzt: 99999999 },
    });
    assert.equal(tooMuch.status, 400);

    const negative = await srv.request('/api/billing/transfer-to-sms', {
      method: 'POST',
      token: client1Token,
      body: { amountKzt: -100 },
    });
    assert.equal(negative.status, 400);
  });
});

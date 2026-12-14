import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startTestServer, type TestServer } from './helpers.js';

describe('Auth, Registration & Superadmin RBAC', () => {
  let srv: TestServer;

  before(async () => {
    srv = await startTestServer('wifimik-auth-');
  });

  after(async () => {
    await srv.close();
  });

  it('GET /api/health returns service status and timestamp', async () => {
    const res = await srv.request('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(typeof res.body.service, 'string');
    assert.ok(Date.parse(res.body.timestamp) > 0);
  });

  it('GET /api/plans returns all 4 public SaaS plans', async () => {
    const res = await srv.request('/api/plans');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.plans));
    const ids = res.body.plans.map((p: any) => p.id);
    assert.deepEqual(ids, ['trial', 'starter', 'business', 'enterprise']);
  });

  it('GET /api/state without auth token returns 401', async () => {
    const res = await srv.request('/api/state');
    assert.equal(res.status, 401);
    assert.ok(res.body.error);
  });

  it('POST /api/auth/register creates new SaaS tenant, trial balance, and starter device', async () => {
    const reg = await srv.request('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'newowner@coffee.kz',
        password: 'Password123!',
        name: 'Алия Нурланова',
        orgName: 'Coffee House Almaty',
        language: 'kk',
      },
    });

    assert.equal(reg.status, 201);
    assert.ok(reg.body.token);
    assert.equal(reg.body.user.role, 'tenant_admin');
    assert.equal(reg.body.user.email, 'newowner@coffee.kz');
    assert.equal(reg.body.user.language, 'kk');
    assert.equal(reg.body.user.passwordHash, undefined);
    assert.equal(reg.body.tenant.planId, 'trial');
    assert.equal(reg.body.tenant.balanceKzt, 10000);
    assert.equal(reg.body.tenant.name, 'Coffee House Almaty');

    // Verify starter device exists in tenant state
    const state = await srv.request('/api/state', { token: reg.body.token });
    assert.equal(state.status, 200);
    assert.equal(state.body.devices.length, 1);
    assert.equal(state.body.devices[0].tenantId, reg.body.tenant.id);
    assert.equal(state.body.tenants, undefined);
  });

  it('POST /api/auth/register rejects duplicate email with 409 and invalid input with 400', async () => {
    const dup = await srv.request('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'newowner@coffee.kz',
        password: 'Password123!',
        name: 'Duplicate User',
      },
    });
    assert.equal(dup.status, 409);

    const shortPw = await srv.request('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'shortpw@coffee.kz',
        password: '123',
        name: 'Short Pw',
      },
    });
    assert.equal(shortPw.status, 400);
  });

  it('POST /api/auth/login works for seeded Superadmin and Client, rejects wrong password with 401', async () => {
    const superLogin = await srv.login('superadmin@utel.cc', 'AdminUtel!');
    assert.ok(superLogin.token);
    assert.equal(superLogin.user.role, 'superadmin');
    assert.equal(superLogin.user.tenantId, null);

    const clientLogin = await srv.login('client@utel.cc', 'ClientUtel!');
    assert.ok(clientLogin.token);
    assert.equal(clientLogin.user.role, 'tenant_admin');
    assert.equal(clientLogin.tenant.id, 'tenant-utel-demo');

    const badLogin = await srv.request('/api/auth/login', {
      method: 'POST',
      body: { email: 'client@utel.cc', password: 'WrongPassword!' },
    });
    assert.equal(badLogin.status, 401);
  });

  it('GET /api/auth/me returns user and tenant info, PATCH /api/auth/me updates profile', async () => {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');

    const me = await srv.request('/api/auth/me', { token: client.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'client@utel.cc');
    assert.equal(me.body.user.passwordHash, undefined);
    assert.equal(me.body.tenant.id, 'tenant-utel-demo');

    const updated = await srv.request('/api/auth/me', {
      method: 'PATCH',
      token: client.token,
      body: { name: 'Тлеукабыл (Updated)', language: 'en' },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.user.name, 'Тлеукабыл (Updated)');
    assert.equal(updated.body.user.language, 'en');
  });

  it('Regular tenant_admin receives 403 on all Superadmin endpoints', async () => {
    const client = await srv.login('client@utel.cc', 'ClientUtel!');

    const r1 = await srv.request('/api/superadmin/overview', { token: client.token });
    assert.equal(r1.status, 403);

    const r2 = await srv.request('/api/superadmin/tenants/tenant-astana-plaza', {
      method: 'PATCH',
      token: client.token,
      body: { status: 'suspended' },
    });
    assert.equal(r2.status, 403);

    const r3 = await srv.request('/api/superadmin/users', {
      method: 'POST',
      token: client.token,
      body: {
        email: 'hack@utel.cc',
        password: 'Password123!',
        name: 'Hacker',
        role: 'superadmin',
      },
    });
    assert.equal(r3.status, 403);

    const r4 = await srv.request('/api/superadmin/plans/starter', {
      method: 'PUT',
      token: client.token,
      body: { priceMonthlyKzt: 1 },
    });
    assert.equal(r4.status, 403);
  });

  it('Superadmin accesses overview, creates users, suspends/activates tenant, adjusts balance, updates plan pricing', async () => {
    const admin = await srv.login('superadmin@utel.cc', 'AdminUtel!');

    // 1. Overview
    const overview = await srv.request('/api/superadmin/overview', { token: admin.token });
    assert.equal(overview.status, 200);
    assert.ok(overview.body.totalTenants >= 2);
    assert.ok(overview.body.totalDevices >= 3);
    assert.ok(overview.body.totalUsers >= 3);
    assert.ok(overview.body.totalMrrKzt > 0);

    // 2. Create user under tenant-astana-plaza
    const createdUser = await srv.request('/api/superadmin/users', {
      method: 'POST',
      token: admin.token,
      body: {
        email: 'operator@astana.kz',
        password: 'Operator123!',
        name: 'Оператор Астана',
        role: 'operator',
        tenantId: 'tenant-astana-plaza',
        language: 'ru',
      },
    });
    assert.equal(createdUser.status, 201);
    assert.equal(createdUser.body.user.role, 'operator');
    assert.equal(createdUser.body.user.tenantId, 'tenant-astana-plaza');

    // Verify new operator can log in
    const opLogin = await srv.login('operator@astana.kz', 'Operator123!');
    assert.equal(opLogin.user.role, 'operator');

    // 3. Suspend tenant-astana-plaza -> client login blocked with 403
    const suspended = await srv.request('/api/superadmin/tenants/tenant-astana-plaza', {
      method: 'PATCH',
      token: admin.token,
      body: { status: 'suspended' },
    });
    assert.equal(suspended.status, 200);
    assert.equal(suspended.body.tenant.status, 'suspended');

    const blockedLogin = await srv.request('/api/auth/login', {
      method: 'POST',
      body: { email: 'astana@wifi.kz', password: 'ClientUtel!' },
    });
    assert.equal(blockedLogin.status, 403);

    // 4. Reactivate tenant + adjust balance (+50000 KZT)
    const reactivated = await srv.request('/api/superadmin/tenants/tenant-astana-plaza', {
      method: 'PATCH',
      token: admin.token,
      body: {
        status: 'active',
        adjustBalanceKzt: 50000,
        adjustmentNote: 'Бонус за годовую оплату',
      },
    });
    assert.equal(reactivated.status, 200);
    assert.equal(reactivated.body.tenant.status, 'active');
    assert.equal(reactivated.body.tenant.balanceKzt, 125000);
    assert.equal(reactivated.body.transaction.type, 'admin_adjustment');
    assert.equal(reactivated.body.transaction.amountKzt, 50000);

    // 5. Update plan pricing
    const updatedPlan = await srv.request('/api/superadmin/plans/starter', {
      method: 'PUT',
      token: admin.token,
      body: {
        priceMonthlyKzt: 24900,
        priceMonthlyUsd: 52,
        maxDevices: 3,
      },
    });
    assert.equal(updatedPlan.status, 200);
    assert.equal(updatedPlan.body.plan.priceMonthlyKzt, 24900);
    assert.equal(updatedPlan.body.plan.priceMonthlyUsd, 52);
    assert.equal(updatedPlan.body.plan.maxDevices, 3);
  });

  it('Superadmin impersonates any tenant via X-Tenant-Id header', async () => {
    const admin = await srv.login('superadmin@utel.cc', 'AdminUtel!');

    const state1 = await srv.request('/api/state', {
      token: admin.token,
      tenantId: 'tenant-utel-demo',
    });
    assert.equal(state1.status, 200);
    assert.equal(state1.body.tenant.id, 'tenant-utel-demo');
    assert.ok(Array.isArray(state1.body.tenants));
    assert.ok(state1.body.devices.every((d: any) => d.tenantId === 'tenant-utel-demo'));

    const state2 = await srv.request('/api/state', {
      token: admin.token,
      tenantId: 'tenant-astana-plaza',
    });
    assert.equal(state2.status, 200);
    assert.equal(state2.body.tenant.id, 'tenant-astana-plaza');
    assert.ok(state2.body.devices.every((d: any) => d.tenantId === 'tenant-astana-plaza'));
    assert.ok(state2.body.devices.some((d: any) => d.id === 'dev-astana-plaza-rb5009'));
  });
});

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Eye,
  Landmark,
  Lock,
  PlusCircle,
  RefreshCw,
  Router,
  Save,
  Shield,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../i18n';
import type {
  AccountStatus,
  PaymentGatewayConfig,
  PlanId,
  PublicUser,
  SaaSPlan,
  SecurityStatusSummary,
  SuperadminOverview,
  TenantSummary,
  UserLanguage,
  UserRole,
} from '../types';

export interface SuperadminViewProps {
  currentUserId: string;
  impersonatedTenantId: string | null;
  onImpersonateTenant: (tenantId: string, tenantName: string) => Promise<void> | void;
  onRefreshState: () => Promise<void> | void;
  notify: (message: string, isError?: boolean) => void;
}

type SuperadminTab = 'tenants' | 'users' | 'plans' | 'gateways';

function formatKzt(value: number): string {
  return `${Math.round(value).toLocaleString('ru-RU')} ₸`;
}

export function SuperadminView({
  currentUserId,
  impersonatedTenantId,
  onImpersonateTenant,
  onRefreshState,
  notify,
}: SuperadminViewProps) {
  const { t } = useI18n();

  const [tab, setTab] = useState<SuperadminTab>('tenants');
  const [overview, setOverview] = useState<SuperadminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Payment Gateways & Security Posture state
  const [gateways, setGateways] = useState<PaymentGatewayConfig | null>(null);
  const [fpSecretInput, setFpSecretInput] = useState('');
  const [bccSecretInput, setBccSecretInput] = useState('');
  const [securityStatus, setSecurityStatus] = useState<SecurityStatusSummary | null>(null);

  // Balance adjustment modal state
  const [adjustTarget, setAdjustTarget] = useState<TenantSummary | null>(null);
  const [adjustDelta, setAdjustDelta] = useState<number>(50000);
  const [adjustNote, setAdjustNote] = useState<string>('');

  // Create user form state
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('tenant_admin');
  const [newUserTenantId, setNewUserTenantId] = useState('');
  const [newUserLang, setNewUserLang] = useState<UserLanguage>('ru');

  // Plan edit drafts
  const [planDrafts, setPlanDrafts] = useState<Record<string, SaaSPlan>>({});

  const applyOverview = useCallback((data: SuperadminOverview) => {
    setOverview(data);
    const drafts: Record<string, SaaSPlan> = {};
    for (const p of data.plans) {
      drafts[p.id] = { ...p };
    }
    setPlanDrafts(drafts);
    if (data.tenants.length > 0) {
      setNewUserTenantId((prev) => prev || data.tenants[0].id);
    }
  }, []);

  const loadGatewaysAndSecurity = useCallback(async () => {
    try {
      const [gwRes, secRes] = await Promise.all([
        api.getPaymentGateways(),
        api.getSecurityStatus(),
      ]);
      setGateways(gwRes.paymentGateways);
      setSecurityStatus(secRes);
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    }
  }, [notify, t]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [data, gwRes, secRes] = await Promise.all([
        api.getSuperadminOverview(),
        api.getPaymentGateways(),
        api.getSecurityStatus(),
      ]);
      applyOverview(data);
      setGateways(gwRes.paymentGateways);
      setSecurityStatus(secRes);
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setLoading(false);
    }
  }, [applyOverview, notify, t]);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getSuperadminOverview(),
      api.getPaymentGateways(),
      api.getSecurityStatus(),
    ])
      .then(([data, gwRes, secRes]) => {
        if (active) {
          applyOverview(data);
          setGateways(gwRes.paymentGateways);
          setSecurityStatus(secRes);
        }
      })
      .catch((err) => {
        if (active) {
          notify(err instanceof Error ? err.message : t('common.error'), true);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [applyOverview, notify, t]);

  const handleSaveGateways = async (e: FormEvent) => {
    e.preventDefault();
    if (!gateways) return;
    setBusyKey('save-gateways');
    try {
      const res = await api.savePaymentGateways({
        freedompay: {
          enabled: gateways.freedompay.enabled,
          merchantId: gateways.freedompay.merchantId,
          testMode: gateways.freedompay.testMode,
          callbackUrl: gateways.freedompay.callbackUrl,
          ...(fpSecretInput.trim() ? { secretKey: fpSecretInput.trim() } : {}),
        },
        bcc: {
          enabled: gateways.bcc.enabled,
          merchantId: gateways.bcc.merchantId,
          terminalId: gateways.bcc.terminalId,
          testMode: gateways.bcc.testMode,
          callbackUrl: gateways.bcc.callbackUrl,
          ...(bccSecretInput.trim() ? { secretKey: bccSecretInput.trim() } : {}),
        },
      });
      setGateways(res.paymentGateways);
      setFpSecretInput('');
      setBccSecretInput('');
      await onRefreshState();
      notify('Настройки платёжных шлюзов Freedom Pay и БЦК сохранены.');
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleTenantStatus = async (tenant: TenantSummary) => {
    const nextStatus: AccountStatus = tenant.status === 'active' ? 'suspended' : 'active';
    setBusyKey(`tenant-status-${tenant.id}`);
    try {
      await api.updateTenantAdmin(tenant.id, { status: nextStatus });
      await loadOverview();
      await onRefreshState();
      notify(
        `Организация «${tenant.name}»: ${nextStatus === 'active' ? 'активирована' : 'приостановлена'}`,
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleChangeTenantPlan = async (tenant: TenantSummary, planId: PlanId) => {
    setBusyKey(`tenant-plan-${tenant.id}`);
    try {
      await api.updateTenantAdmin(tenant.id, { planId });
      await loadOverview();
      await onRefreshState();
      notify(`Тариф «${tenant.name}» изменён на ${planId}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAdjustBalanceSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    if (!Number.isFinite(adjustDelta) || adjustDelta === 0) {
      notify('Укажите ненулевую сумму корректировки.', true);
      return;
    }
    setBusyKey(`tenant-balance-${adjustTarget.id}`);
    try {
      await api.updateTenantAdmin(adjustTarget.id, {
        adjustBalanceKzt: adjustDelta,
        adjustmentNote: adjustNote.trim() || undefined,
      });
      await loadOverview();
      await onRefreshState();
      notify(
        `Баланс «${adjustTarget.name}» изменён на ${adjustDelta > 0 ? '+' : ''}${formatKzt(adjustDelta)}`,
      );
      setAdjustTarget(null);
      setAdjustNote('');
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setBusyKey('create-user');
    try {
      const res = await api.createUserAdmin({
        name: newUserName,
        email: newUserEmail,
        password: newUserPassword,
        role: newUserRole,
        tenantId: newUserRole === 'superadmin' ? null : newUserTenantId,
        language: newUserLang,
      });
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      await loadOverview();
      notify(`Пользователь ${res.user.email} создан`);
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleUserStatus = async (user: PublicUser) => {
    const nextStatus: AccountStatus = user.status === 'active' ? 'suspended' : 'active';
    setBusyKey(`user-status-${user.id}`);
    try {
      await api.updateUserAdmin(user.id, { status: nextStatus });
      await loadOverview();
      notify(
        `Пользователь ${user.email}: ${nextStatus === 'active' ? 'активирован' : 'приостановлен'}`,
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSavePlan = async (planId: PlanId) => {
    const draft = planDrafts[planId];
    if (!draft) return;
    setBusyKey(`save-plan-${planId}`);
    try {
      await api.updatePlanAdmin(planId, {
        name: draft.name,
        priceMonthlyKzt: Number(draft.priceMonthlyKzt),
        priceMonthlyUsd: Number(draft.priceMonthlyUsd),
        maxDevices: Number(draft.maxDevices),
        maxAps: Number(draft.maxAps),
        aiIncluded: draft.aiIncluded,
        egovIncluded: draft.egovIncluded,
        slaLabel: draft.slaLabel,
      });
      await loadOverview();
      await onRefreshState();
      notify(`Тариф «${draft.name}» обновлён`);
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setBusyKey(null);
    }
  };

  const tenantNameMap = new Map(
    (overview?.tenants ?? []).map((item) => [item.id, item.name]),
  );

  if (loading && !overview) {
    return (
      <div className="card" style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
        {t('common.loading')}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* 4 KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>{t('superadmin.mrr')}</span>
            <TrendingUp size={17} style={{ color: 'var(--success)' }} />
          </div>
          <div className="kpi-value">{formatKzt(overview?.totalMrrKzt ?? 0)}</div>
          <div className="kpi-meta">
            Суммарный баланс клиентов: {formatKzt(overview?.totalBalanceKzt ?? 0)}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>{t('superadmin.totalTenants')}</span>
            <Building2 size={17} style={{ color: 'var(--brand)' }} />
          </div>
          <div className="kpi-value">
            {overview?.activeTenants ?? 0} / {overview?.totalTenants ?? 0}
          </div>
          <div className="kpi-meta">Активные организации SaaS</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>{t('superadmin.totalDevices')}</span>
            <Router size={17} style={{ color: 'var(--info)' }} />
          </div>
          <div className="kpi-value">{overview?.totalDevices ?? 0}</div>
          <div className="kpi-meta">Всего MikroTik CHR / Hardware</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>{t('superadmin.totalUsers')}</span>
            <Users size={17} style={{ color: 'var(--navy)' }} />
          </div>
          <div className="kpi-value">{overview?.totalUsers ?? 0}</div>
          <div className="kpi-meta">Суперадмины, админы и операторы</div>
        </div>
      </div>

      {/* Sub-tabs Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div className="tabs-bar" style={{ borderBottom: 'none', paddingBottom: 0 }}>
          <button
            type="button"
            className={`tab-btn ${tab === 'tenants' ? 'active' : ''}`}
            onClick={() => setTab('tenants')}
          >
            <Building2 size={15} />
            {t('superadmin.tenantsTab')} ({overview?.tenants.length ?? 0})
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'users' ? 'active' : ''}`}
            onClick={() => setTab('users')}
          >
            <Users size={15} />
            {t('superadmin.usersTab')} ({overview?.users.length ?? 0})
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'plans' ? 'active' : ''}`}
            onClick={() => setTab('plans')}
          >
            <CreditCard size={15} />
            {t('superadmin.plansTab')} ({overview?.plans.length ?? 0})
          </button>
          <button
            id="sa-tab-gateways"
            type="button"
            className={`tab-btn ${tab === 'gateways' ? 'active' : ''}`}
            onClick={() => {
              setTab('gateways');
              void loadGatewaysAndSecurity();
            }}
          >
            <ShieldCheck size={15} />
            Платёжные шлюзы и Безопасность
          </button>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={loading}
          onClick={() => void loadOverview()}
        >
          <RefreshCw size={14} />
          {t('common.refresh')}
        </button>
      </div>

      {/* TAB 1: TENANTS */}
      {tab === 'tenants' && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Организации (Tenants)</h2>
              <p className="card-desc">
                Управление клиентами, смена тарифа, ручная корректировка баланса и режим просмотра от лица клиента
              </p>
            </div>
            <Shield size={18} style={{ color: 'var(--brand)' }} />
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Организация</th>
                  <th>Тариф</th>
                  <th>Баланс SaaS / SMS</th>
                  <th>Устройства</th>
                  <th>Статус</th>
                  <th>Действия</th>
                </tr>
              </thead>
              <tbody>
                {(overview?.tenants ?? []).map((tenant) => {
                  const isImpersonated = impersonatedTenantId === tenant.id;
                  return (
                    <tr key={tenant.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{tenant.name}</div>
                        <div className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {tenant.domain} · {tenant.id}
                        </div>
                      </td>
                      <td>
                        <select
                          className="select"
                          style={{ padding: '5px 8px', fontSize: 12.5, minWidth: 125 }}
                          value={tenant.planId}
                          disabled={busyKey === `tenant-plan-${tenant.id}`}
                          onChange={(e) =>
                            void handleChangeTenantPlan(tenant, e.target.value as PlanId)
                          }
                        >
                          {(overview?.plans ?? []).map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({formatKzt(p.priceMonthlyKzt)})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{formatKzt(tenant.balanceKzt)}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          SMS: {formatKzt(tenant.smsBalanceKzt)}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{tenant.deviceCount} шт.</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {tenant.activeUsers} онлайн · {tenant.userCount} польз.
                        </div>
                      </td>
                      <td>
                        <span
                          className={`badge ${tenant.status === 'active' ? 'badge-success' : 'badge-danger'}`}
                        >
                          {tenant.status === 'active' ? 'Активна' : 'Приостановлена'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          <button
                            type="button"
                            className={`btn btn-sm ${isImpersonated ? 'btn-primary' : 'btn-dark'}`}
                            onClick={() => void onImpersonateTenant(tenant.id, tenant.name)}
                          >
                            <Eye size={13} />
                            {isImpersonated ? 'Активен' : t('superadmin.impersonate')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            onClick={() => {
                              setAdjustTarget(tenant);
                              setAdjustDelta(50000);
                              setAdjustNote('');
                            }}
                          >
                            <Wallet size={13} />
                            {t('superadmin.adjustBalance')}
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${tenant.status === 'active' ? 'btn-danger' : 'btn-secondary'}`}
                            disabled={busyKey === `tenant-status-${tenant.id}`}
                            onClick={() => void handleToggleTenantStatus(tenant)}
                          >
                            {tenant.status === 'active'
                              ? t('superadmin.suspend')
                              : t('superadmin.activate')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: USERS & RBAC */}
      {tab === 'users' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Create User Card */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">{t('superadmin.createUser')}</h2>
                <p className="card-desc">
                  Добавление суперадминов, администраторов организаций и операторов (RBAC)
                </p>
              </div>
              <UserPlus size={18} style={{ color: 'var(--brand)' }} />
            </div>

            <form onSubmit={handleCreateUser} className="form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="sa-user-name">
                  {t('auth.fullName')}
                </label>
                <input
                  id="sa-user-name"
                  className="input"
                  required
                  placeholder="Иван Петров"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="sa-user-email">
                  {t('auth.email')}
                </label>
                <input
                  id="sa-user-email"
                  type="email"
                  className="input"
                  required
                  placeholder="operator@company.kz"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="sa-user-password">
                  {t('auth.password')}
                </label>
                <input
                  id="sa-user-password"
                  type="password"
                  minLength={6}
                  className="input"
                  required
                  placeholder="Минимум 6 символов"
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="sa-user-role">
                  Роль (RBAC)
                </label>
                <select
                  id="sa-user-role"
                  className="select"
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                >
                  <option value="tenant_admin">tenant_admin (Админ клиента)</option>
                  <option value="operator">operator (Оператор сети)</option>
                  <option value="superadmin">superadmin (Суперадмин SaaS)</option>
                </select>
              </div>

              {newUserRole !== 'superadmin' && (
                <div className="form-field">
                  <label className="form-label" htmlFor="sa-user-tenant">
                    Организация
                  </label>
                  <select
                    id="sa-user-tenant"
                    className="select"
                    value={newUserTenantId}
                    onChange={(e) => setNewUserTenantId(e.target.value)}
                  >
                    {(overview?.tenants ?? []).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.domain})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="form-field">
                <label className="form-label" htmlFor="sa-user-lang">
                  {t('topbar.language')}
                </label>
                <select
                  id="sa-user-lang"
                  className="select"
                  value={newUserLang}
                  onChange={(e) => setNewUserLang(e.target.value as UserLanguage)}
                >
                  <option value="ru">Русский (RU)</option>
                  <option value="kk">Қазақша (KK)</option>
                  <option value="en">English (EN)</option>
                  <option value="tr">Türkçe (TR)</option>
                  <option value="es">Español (ES)</option>
                </select>
              </div>

              <div className="form-field full">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busyKey === 'create-user'}
                  style={{ alignSelf: 'flex-start' }}
                >
                  <PlusCircle size={15} />
                  {busyKey === 'create-user' ? t('common.loading') : t('superadmin.createUser')}
                </button>
              </div>
            </form>
          </section>

          {/* Users Table */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Пользователи платформы</h2>
                <p className="card-desc">Управление доступом и статусами учётных записей</p>
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Пользователь</th>
                    <th>Email</th>
                    <th>Роль</th>
                    <th>Организация</th>
                    <th>Язык</th>
                    <th>Статус</th>
                    <th>Действие</th>
                  </tr>
                </thead>
                <tbody>
                  {(overview?.users ?? []).map((u) => {
                    const isSelf = u.id === currentUserId;
                    return (
                      <tr key={u.id}>
                        <td style={{ fontWeight: 600 }}>
                          {u.name} {isSelf && <span className="badge badge-info">Вы</span>}
                        </td>
                        <td className="mono">{u.email}</td>
                        <td>
                          <span
                            className={`badge ${
                              u.role === 'superadmin'
                                ? 'badge-warning'
                                : u.role === 'tenant_admin'
                                  ? 'badge-info'
                                  : 'badge-neutral'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td>
                          {u.tenantId
                            ? tenantNameMap.get(u.tenantId) || u.tenantId
                            : 'Платформа utel.cc'}
                        </td>
                        <td style={{ textTransform: 'uppercase', fontSize: 12 }}>{u.language}</td>
                        <td>
                          <span
                            className={`badge ${u.status === 'active' ? 'badge-success' : 'badge-danger'}`}
                          >
                            {u.status === 'active' ? 'Активен' : 'Заблокирован'}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`btn btn-sm ${u.status === 'active' ? 'btn-danger' : 'btn-secondary'}`}
                            disabled={isSelf || busyKey === `user-status-${u.id}`}
                            onClick={() => void handleToggleUserStatus(u)}
                          >
                            {u.status === 'active'
                              ? t('superadmin.suspend')
                              : t('superadmin.activate')}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: SAAS PLANS */}
      {tab === 'plans' && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Редактор тарифов SaaS</h2>
              <p className="card-desc">
                Изменения цен (KZT / USD) и лимитов устройств применяются в реальном времени для всех клиентов
              </p>
            </div>
            <CreditCard size={18} style={{ color: 'var(--brand)' }} />
          </div>

          <div className="grid-2">
            {(overview?.plans ?? []).map((plan) => {
              const draft = planDrafts[plan.id] ?? plan;
              const updateDraft = (patch: Partial<SaaSPlan>) =>
                setPlanDrafts((prev) => ({
                  ...prev,
                  [plan.id]: { ...(prev[plan.id] ?? plan), ...patch },
                }));

              return (
                <div
                  key={plan.id}
                  style={{
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: 16,
                    background: 'var(--bg-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="badge badge-neutral mono">{plan.id}</span>
                    <strong style={{ fontSize: 15 }}>{draft.name}</strong>
                  </div>

                  <div className="form-grid">
                    <div className="form-field">
                      <label className="form-label">Название</label>
                      <input
                        className="input"
                        value={draft.name}
                        onChange={(e) => updateDraft({ name: e.target.value })}
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">SLA</label>
                      <input
                        className="input"
                        value={draft.slaLabel}
                        onChange={(e) => updateDraft({ slaLabel: e.target.value })}
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Цена (₸ / мес)</label>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        className="input"
                        value={draft.priceMonthlyKzt}
                        onChange={(e) => updateDraft({ priceMonthlyKzt: Number(e.target.value) })}
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Цена ($ USD / мес)</label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        className="input"
                        value={draft.priceMonthlyUsd}
                        onChange={(e) => updateDraft({ priceMonthlyUsd: Number(e.target.value) })}
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Макс. роутеров MikroTik</label>
                      <input
                        type="number"
                        min={1}
                        className="input"
                        value={draft.maxDevices}
                        onChange={(e) => updateDraft({ maxDevices: Number(e.target.value) })}
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Макс. точек доступа (AP)</label>
                      <input
                        type="number"
                        min={1}
                        className="input"
                        value={draft.maxAps}
                        onChange={(e) => updateDraft({ maxAps: Number(e.target.value) })}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={draft.aiIncluded}
                        onChange={(e) => updateDraft({ aiIncluded: e.target.checked })}
                      />
                      <span>OpenRouter AI включён</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={draft.egovIncluded}
                        onChange={(e) => updateDraft({ egovIncluded: e.target.checked })}
                      />
                      <span>eGov Mobile QR включён</span>
                    </label>
                  </div>

                  <button
                    type="button"
                    className="btn btn-dark btn-sm"
                    disabled={busyKey === `save-plan-${plan.id}`}
                    onClick={() => void handleSavePlan(plan.id)}
                    style={{ alignSelf: 'flex-start' }}
                  >
                    <Save size={14} />
                    {busyKey === `save-plan-${plan.id}` ? t('common.loading') : t('common.save')}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 4: PAYMENT GATEWAYS (FREEDOM PAY & БЦК) & CYBERSECURITY POSTURE */}
      {tab === 'gateways' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <form onSubmit={handleSaveGateways} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="grid-2">
              {/* Freedom Pay Card */}
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="card-header" style={{ marginBottom: 0 }}>
                  <div>
                    <h2 className="card-title">Freedom Pay (РК)</h2>
                    <p className="card-desc">
                      Эквайринг банковских карт Visa/Mastercard, Apple Pay, Google Pay · HMAC-SHA256
                    </p>
                  </div>
                  <ShieldCheck size={18} style={{ color: 'var(--brand)' }} />
                </div>

                {gateways && (
                  <>
                    <div className="toggle-row">
                      <div>
                        <div className="toggle-title">Включить Freedom Pay</div>
                        <div className="toggle-sub">Показывать Freedom Pay на странице биллинга</div>
                      </div>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={gateways.freedompay.enabled}
                          onChange={(e) =>
                            setGateways({
                              ...gateways,
                              freedompay: { ...gateways.freedompay, enabled: e.target.checked },
                            })
                          }
                        />
                        <span className="switch-slider" />
                      </label>
                    </div>

                    <div className="form-field">
                      <label className="form-label" htmlFor="sa-fp-merchant">
                        Merchant ID (pg_merchant_id)
                      </label>
                      <input
                        id="sa-fp-merchant"
                        className="input mono"
                        value={gateways.freedompay.merchantId}
                        onChange={(e) =>
                          setGateways({
                            ...gateways,
                            freedompay: { ...gateways.freedompay, merchantId: e.target.value },
                          })
                        }
                      />
                    </div>

                    <div className="form-field">
                      <label className="form-label" htmlFor="sa-fp-secret">
                        Secret Key (HMAC-SHA256){' '}
                        {gateways.freedompay.hasSecretKey && (
                          <span className="badge badge-success" style={{ marginLeft: 6 }}>
                            Настроен ({gateways.freedompay.secretKey})
                          </span>
                        )}
                      </label>
                      <input
                        id="sa-fp-secret"
                        type="password"
                        className="input mono"
                        placeholder="Оставьте пустым, чтобы не менять текущий ключ"
                        value={fpSecretInput}
                        onChange={(e) => setFpSecretInput(e.target.value)}
                      />
                    </div>

                    <div className="form-field">
                      <label className="form-label" htmlFor="sa-fp-webhook">
                        Webhook Callback URL
                      </label>
                      <input
                        id="sa-fp-webhook"
                        className="input mono"
                        value={gateways.freedompay.callbackUrl}
                        onChange={(e) =>
                          setGateways({
                            ...gateways,
                            freedompay: { ...gateways.freedompay, callbackUrl: e.target.value },
                          })
                        }
                      />
                    </div>

                    <div className="toggle-row">
                      <div>
                        <div className="toggle-title">Тестовый режим (Sandbox)</div>
                        <div className="toggle-sub">
                          Разрешает интерактивное подтверждение платежей без реального списания
                        </div>
                      </div>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={gateways.freedompay.testMode}
                          onChange={(e) =>
                            setGateways({
                              ...gateways,
                              freedompay: { ...gateways.freedompay, testMode: e.target.checked },
                            })
                          }
                        />
                        <span className="switch-slider" />
                      </label>
                    </div>
                  </>
                )}
              </section>

              {/* Банк ЦентрКредит (БЦК) Card */}
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="card-header" style={{ marginBottom: 0 }}>
                  <div>
                    <h2 className="card-title">Банк ЦентрКредит (БЦК / ePay)</h2>
                    <p className="card-desc">
                      Интернет-эквайринг BCC.kz · 3-D Secure и защищённые HMAC-вебхуки
                    </p>
                  </div>
                  <Landmark size={18} style={{ color: 'var(--info)' }} />
                </div>

                {gateways && (
                  <>
                    <div className="toggle-row">
                      <div>
                        <div className="toggle-title">Включить Банк ЦентрКредит (БЦК)</div>
                        <div className="toggle-sub">Показывать БЦК в доступных способах оплаты</div>
                      </div>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={gateways.bcc.enabled}
                          onChange={(e) =>
                            setGateways({
                              ...gateways,
                              bcc: { ...gateways.bcc, enabled: e.target.checked },
                            })
                          }
                        />
                        <span className="switch-slider" />
                      </label>
                    </div>

                    <div className="form-grid">
                      <div className="form-field">
                        <label className="form-label" htmlFor="sa-bcc-merchant">
                          Merchant ID
                        </label>
                        <input
                          id="sa-bcc-merchant"
                          className="input mono"
                          value={gateways.bcc.merchantId}
                          onChange={(e) =>
                            setGateways({
                              ...gateways,
                              bcc: { ...gateways.bcc, merchantId: e.target.value },
                            })
                          }
                        />
                      </div>

                      <div className="form-field">
                        <label className="form-label" htmlFor="sa-bcc-terminal">
                          Terminal ID
                        </label>
                        <input
                          id="sa-bcc-terminal"
                          className="input mono"
                          value={gateways.bcc.terminalId}
                          onChange={(e) =>
                            setGateways({
                              ...gateways,
                              bcc: { ...gateways.bcc, terminalId: e.target.value },
                            })
                          }
                        />
                      </div>
                    </div>

                    <div className="form-field">
                      <label className="form-label" htmlFor="sa-bcc-secret">
                        Secret Key (HMAC-SHA256){' '}
                        {gateways.bcc.hasSecretKey && (
                          <span className="badge badge-success" style={{ marginLeft: 6 }}>
                            Настроен ({gateways.bcc.secretKey})
                          </span>
                        )}
                      </label>
                      <input
                        id="sa-bcc-secret"
                        type="password"
                        className="input mono"
                        placeholder="Оставьте пустым, чтобы не менять текущий ключ"
                        value={bccSecretInput}
                        onChange={(e) => setBccSecretInput(e.target.value)}
                      />
                    </div>

                    <div className="form-field">
                      <label className="form-label" htmlFor="sa-bcc-webhook">
                        Webhook Callback URL
                      </label>
                      <input
                        id="sa-bcc-webhook"
                        className="input mono"
                        value={gateways.bcc.callbackUrl}
                        onChange={(e) =>
                          setGateways({
                            ...gateways,
                            bcc: { ...gateways.bcc, callbackUrl: e.target.value },
                          })
                        }
                      />
                    </div>

                    <div className="toggle-row">
                      <div>
                        <div className="toggle-title">Тестовый режим (Sandbox)</div>
                        <div className="toggle-sub">
                          Песочница БЦК для безопасной проверки зачислений
                        </div>
                      </div>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={gateways.bcc.testMode}
                          onChange={(e) =>
                            setGateways({
                              ...gateways,
                              bcc: { ...gateways.bcc, testMode: e.target.checked },
                            })
                          }
                        />
                        <span className="switch-slider" />
                      </label>
                    </div>
                  </>
                )}
              </section>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                id="btn-save-gateways"
                type="submit"
                className="btn btn-primary"
                disabled={busyKey === 'save-gateways' || !gateways}
              >
                <Save size={15} />
                {busyKey === 'save-gateways'
                  ? t('common.loading')
                  : 'Сохранить настройки Freedom Pay и БЦК'}
              </button>
            </div>
          </form>

          {/* Live Security Posture from /api/security/status */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Статус кибербезопасности платформы (/api/security/status)</h2>
                <p className="card-desc">
                  Заголовки HTTP, защита от brute-force, подпись вебхуков и изоляция тенантов
                </p>
              </div>
              <Lock size={18} style={{ color: 'var(--success)' }} />
            </div>

            {securityStatus ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                  gap: 14,
                }}
              >
                <div className="toggle-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                    <CheckCircle2 size={15} color="var(--success)" />
                    HTTP Security Headers
                  </div>
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    X-Content-Type-Options: {securityStatus.headers.xContentTypeOptions}
                    <br />
                    X-Frame-Options: {securityStatus.headers.xFrameOptions}
                    <br />
                    CSP: {securityStatus.headers.contentSecurityPolicy ? 'Active' : 'Off'} · X-Powered-By:{' '}
                    {securityStatus.headers.xPoweredByDisabled ? 'Hidden' : 'Exposed'}
                  </div>
                </div>

                <div className="toggle-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                    <CheckCircle2 size={15} color="var(--success)" />
                    Auth Brute-Force Rate Limit
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Логин: {securityStatus.rateLimiting.loginMaxAttempts} попыток /{' '}
                    {securityStatus.rateLimiting.windowMinutes} мин
                    <br />
                    Регистрация: {securityStatus.rateLimiting.registerMaxAttempts} /{' '}
                    {securityStatus.rateLimiting.windowMinutes} мин
                    <br />
                    Заблокировано попыток:{' '}
                    <strong className="mono">{securityStatus.rateLimiting.recentBlockedAuthAttempts}</strong>
                  </div>
                </div>

                <div className="toggle-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                    <CheckCircle2 size={15} color="var(--success)" />
                    Аутентификация и Вебхуки
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Пароли: {securityStatus.authentication.passwordHashing}
                    <br />
                    Токены: {securityStatus.authentication.tokenSigning}
                    <br />
                    Вебхуки: {securityStatus.webhooks.hmacAlgorithm} ·{' '}
                    {securityStatus.webhooks.idempotentCrediting ? 'Idempotent' : 'Non-idempotent'}
                  </div>
                </div>

                <div className="toggle-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                    <CheckCircle2 size={15} color="var(--success)" />
                    Изоляция и RouterOS Sanitizer
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Tenant Isolation:{' '}
                    <strong>{securityStatus.tenantIsolation.enforced ? 'Enforced' : 'Off'}</strong>
                    <br />
                    Prototype Pollution Guard:{' '}
                    <strong>
                      {securityStatus.tenantIsolation.prototypePollutionProtection ? 'Active' : 'Off'}
                    </strong>
                    <br />
                    RouterOS .rsc Sanitizer:{' '}
                    <strong>
                      {securityStatus.tenantIsolation.routerOsScriptSanitizer ? 'Active' : 'Off'}
                    </strong>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>{t('common.loading')}</div>
            )}
          </section>
        </div>
      )}

      {/* Balance Adjustment Modal */}
      {adjustTarget && (
        <div
          className="modal-backdrop"
          onClick={() => setAdjustTarget(null)}
        >
          <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <h3 className="card-title" style={{ marginBottom: 4 }}>
              {t('superadmin.adjustBalance')}: {adjustTarget.name}
            </h3>
            <p className="card-desc" style={{ marginBottom: 16 }}>
              Текущий баланс: <strong>{formatKzt(adjustTarget.balanceKzt)}</strong>. Укажите положительную сумму для пополнения или отрицательную для списания.
            </p>

            <form onSubmit={handleAdjustBalanceSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[25000, 50000, 100000, -25000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => setAdjustDelta(preset)}
                  >
                    {preset > 0 ? '+' : ''}
                    {formatKzt(preset)}
                  </button>
                ))}
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="sa-adjust-delta">
                  Сумма корректировки (₸)
                </label>
                <input
                  id="sa-adjust-delta"
                  type="number"
                  className="input"
                  required
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(Number(e.target.value))}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="sa-adjust-note">
                  Комментарий (опционально)
                </label>
                <input
                  id="sa-adjust-note"
                  className="input"
                  placeholder="Оплата по договору / бонус"
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setAdjustTarget(null)}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busyKey === `tenant-balance-${adjustTarget.id}`}
                >
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

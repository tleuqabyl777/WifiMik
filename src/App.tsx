import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  CreditCard,
  Crown,
  FileCheck2,
  Globe,
  LogOut,
  Router,
  ShieldCheck,
  Sliders,
  Wallet,
  Wand2,
  Wifi,
} from 'lucide-react';
import { api, type AppStateResponse, type AuthResponse } from './api';
import { AiOpenRouterView } from './components/AiOpenRouterView';
import { AlertsBackupsView } from './components/AlertsBackupsView';
import { AuditSmsView } from './components/AuditSmsView';
import { AuthView } from './components/AuthView';
import { BillingView } from './components/BillingView';
import { ConfigEditorView } from './components/ConfigEditorView';
import { DevicesView } from './components/DevicesView';
import { LandingView } from './components/LandingView';
import { MonitoringView } from './components/MonitoringView';
import { OnboardingWizardView } from './components/OnboardingWizardView';
import { SuperadminView } from './components/SuperadminView';
import { useI18n, type LanguageCode } from './i18n';

type ActiveTab =
  | 'wizard'
  | 'monitoring'
  | 'devices'
  | 'config'
  | 'audit'
  | 'alerts'
  | 'billing'
  | 'ai'
  | 'superadmin';

export function App() {
  const { lang, setLang, t, languages } = useI18n();

  const [state, setState] = useState<AppStateResponse | null>(null);
  const [authenticated, setAuthenticated] = useState<boolean>(() => Boolean(api.getToken()));
  const [loading, setLoading] = useState<boolean>(() => Boolean(api.getToken()));
  const [publicView, setPublicView] = useState<'landing' | 'auth'>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [guideCollapsed, setGuideCollapsed] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('monitoring');
  const [configSubTab, setConfigSubTab] = useState<'qos' | 'lists' | 'portal' | 'script'>('qos');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [impersonatedTenantId, setImpersonatedTenantId] = useState<string | null>(() =>
    api.getTenantId()
  );
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<{ msg: string; isError: boolean } | null>(null);

  const showToast = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  }, []);

  const refreshState = useCallback(async () => {
    const token = api.getToken();
    if (!token) {
      setAuthenticated(false);
      setState(null);
      setLoading(false);
      return;
    }

    try {
      const data = await api.getState();
      setState(data);
      setAuthenticated(true);
      setSelectedDeviceId((prev) => {
        if (prev && data.devices.some((d) => d.id === prev)) return prev;
        return data.devices[0]?.id || '';
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Не удалось загрузить данные API';
      if (
        message.includes('401') ||
        message.toLowerCase().includes('auth') ||
        message.toLowerCase().includes('token') ||
        message.toLowerCase().includes('unauthorized') ||
        message.toLowerCase().includes('авториз')
      ) {
        api.clearSession();
        setAuthenticated(false);
        setState(null);
        setImpersonatedTenantId(null);
      } else {
        showToast(message, true);
      }
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (api.getToken()) {
      refreshState();
    } else {
      setLoading(false);
    }
  }, [refreshState]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

  const handleAuthenticated = async (authRes: AuthResponse) => {
    setLoading(true);
    setAuthenticated(true);
    if (authRes.user.language) {
      setLang(authRes.user.language);
    }
    if (authRes.user.role === 'superadmin') {
      setActiveTab('superadmin');
    } else {
      setImpersonatedTenantId(null);
      setActiveTab('monitoring');
    }
    await refreshState();
  };

  const handleLogout = async () => {
    await api.logout();
    setAuthenticated(false);
    setState(null);
    setImpersonatedTenantId(null);
    setSelectedDeviceId('');
    setActiveTab('monitoring');
    setPublicView('landing');
    showToast('Вы вышли из системы.');
  };

  const handleLanguageChange = (nextLang: LanguageCode) => {
    setLang(nextLang);
    if (authenticated && api.getToken()) {
      api.updateMe({ language: nextLang }).catch(() => {
        // Non-blocking preference sync
      });
    }
  };

  const handleImpersonateTenant = async (tenantId: string, tenantName?: string) => {
    api.setTenantId(tenantId);
    setImpersonatedTenantId(tenantId);
    await refreshState();
    if (activeTab === 'superadmin') {
      setActiveTab('monitoring');
    }
    if (tenantName) {
      showToast(t('topbar.impersonating', { name: tenantName }));
    }
  };

  const handleExitImpersonation = async () => {
    api.setTenantId(null);
    setImpersonatedTenantId(null);
    await refreshState();
    setActiveTab('superadmin');
  };

  const handleSync = async (deviceId: string) => {
    setSyncing(true);
    try {
      const res = await api.syncDevice(deviceId);
      await refreshState();
      showToast(res.syncMessage);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка синхронизации', true);
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnectSession = async (sessionId: string) => {
    try {
      const res = await api.disconnectSession(sessionId);
      await refreshState();
      showToast(res.message);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка сброса сессии', true);
    }
  };

  const handleApplyAiScript = async (script: string) => {
    const targetDevice =
      state?.devices.find((d) => d.id === selectedDeviceId) || state?.devices[0];
    if (!targetDevice) return;
    try {
      const res = await api.updateConfig(
        targetDevice.id,
        { rawScript: script },
        'rawScript',
        false
      );
      await refreshState();
      setConfigSubTab('script');
      setActiveTab('config');
      showToast(`Скрипт ИИ загружен в «${targetDevice.name}». ${res.pushResult.message}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка переноса скрипта', true);
    }
  };

  if (!authenticated && !loading) {
    return (
      <>
        {publicView === 'landing' ? (
          <LandingView
            onOpenAuth={(mode) => {
              setAuthMode(mode);
              setPublicView('auth');
              window.scrollTo({ top: 0, behavior: 'instant' });
            }}
          />
        ) : (
          <AuthView
            initialMode={authMode}
            onBackToLanding={() => {
              setPublicView('landing');
              window.scrollTo({ top: 0, behavior: 'instant' });
            }}
            onAuthenticated={handleAuthenticated}
            notify={showToast}
          />
        )}
        {toast && (
          <div className={`toast ${toast.isError ? 'error' : ''}`} role="status">
            {toast.msg}
          </div>
        )}
      </>
    );
  }

  if (loading || !state) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>
        {t('common.loading')}
      </div>
    );
  }

  const selectedDevice = state.devices.find((d) => d.id === selectedDeviceId) || state.devices[0];
  const isSuperadmin = state.user.role === 'superadmin';
  const totalOnlineUsers = state.devices.reduce((acc, d) => acc + d.activeUsers, 0);

  const tabMeta: Record<ActiveTab, { title: string; subtitle: string }> = {
    wizard: { title: t('wizard.title'), subtitle: t('wizard.subtitle') },
    monitoring: { title: t('monitoring.title'), subtitle: t('monitoring.subtitle') },
    devices: { title: t('devices.title'), subtitle: t('devices.subtitle') },
    config: { title: t('config.title'), subtitle: t('config.subtitle') },
    audit: { title: t('audit.title'), subtitle: t('audit.subtitle') },
    alerts: { title: t('alerts.title'), subtitle: t('alerts.subtitle') },
    billing: { title: t('billing.title'), subtitle: t('billing.subtitle') },
    ai: { title: t('ai.title'), subtitle: t('ai.subtitle') },
    superadmin: { title: t('superadmin.title'), subtitle: t('superadmin.subtitle') },
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-header">
          <div className="brand-mark">
            <Wifi size={20} strokeWidth={2.5} />
          </div>
          <div>
            <div className="brand-title">14.kz · WifiMik</div>
            <div className="brand-sub">{state.tenant.name}</div>
          </div>
        </div>

        <div className="nav-section-label">Быстрый старт</div>
        <nav className="nav-list">
          <button
            id="nav-wizard"
            className={`nav-item ${activeTab === 'wizard' ? 'active' : ''}`}
            onClick={() => setActiveTab('wizard')}
          >
            <Wand2 size={17} />
            {t('nav.wizard')}
          </button>
        </nav>

        <div className="nav-section-label" style={{ marginTop: 10 }}>
          Управление сетью
        </div>
        <nav className="nav-list">
          <button
            id="nav-monitoring"
            className={`nav-item ${activeTab === 'monitoring' ? 'active' : ''}`}
            onClick={() => setActiveTab('monitoring')}
          >
            <Activity size={17} />
            {t('nav.monitoring')}
            <span className="nav-badge">{totalOnlineUsers}</span>
          </button>

          <button
            id="nav-devices"
            className={`nav-item ${activeTab === 'devices' ? 'active' : ''}`}
            onClick={() => setActiveTab('devices')}
          >
            <Router size={17} />
            {t('nav.devices')}
            <span className="nav-badge">{state.devices.length}</span>
          </button>

          <button
            id="nav-config"
            className={`nav-item ${activeTab === 'config' ? 'active' : ''}`}
            onClick={() => setActiveTab('config')}
          >
            <Sliders size={17} />
            {t('nav.config')}
          </button>

          <button
            id="nav-audit"
            className={`nav-item ${activeTab === 'audit' ? 'active' : ''}`}
            onClick={() => setActiveTab('audit')}
          >
            <FileCheck2 size={17} />
            {t('nav.audit')}
          </button>

          <button
            id="nav-alerts"
            className={`nav-item ${activeTab === 'alerts' ? 'active' : ''}`}
            onClick={() => setActiveTab('alerts')}
          >
            <Bell size={17} />
            {t('nav.alerts')}
          </button>
        </nav>

        <div className="nav-section-label" style={{ marginTop: 10 }}>
          SaaS и Интеллект
        </div>
        <nav className="nav-list">
          <button
            id="nav-billing"
            className={`nav-item ${activeTab === 'billing' ? 'active' : ''}`}
            onClick={() => setActiveTab('billing')}
          >
            <CreditCard size={17} />
            {t('nav.billing')}
          </button>

          <button
            id="nav-ai"
            className={`nav-item ${activeTab === 'ai' ? 'active' : ''}`}
            onClick={() => setActiveTab('ai')}
          >
            <Bot size={17} />
            {t('nav.ai')}
          </button>

          {isSuperadmin && (
            <button
              id="nav-superadmin"
              className={`nav-item ${activeTab === 'superadmin' ? 'active' : ''}`}
              onClick={() => setActiveTab('superadmin')}
            >
              <Crown size={17} />
              {t('nav.superadmin')}
            </button>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-box">
            <div style={{ minWidth: 0 }}>
              <div className="sidebar-user-name">{state.user.name}</div>
              <div className="sidebar-user-email">{state.user.email}</div>
            </div>
            <button
              id="btn-logout"
              type="button"
              className="sidebar-logout-btn"
              onClick={handleLogout}
              title={t('nav.logout')}
            >
              <LogOut size={15} />
            </button>
          </div>

          <div className="compliance-box">
            <div className="compliance-box-title">
              <ShieldCheck size={14} color="#f59e0b" />
              Приказ № 322/НҚ РК
            </div>
            <div className="compliance-box-desc">
              ИП «14.kz» · SMS 25 ₸ / eGov QR · Хранение логов 1–2 года в РК
            </div>
          </div>
        </div>
      </aside>

      <div className="main-area">
        {isSuperadmin && (
          <div className="superadmin-banner">
            <div className="superadmin-banner-left">
              <Crown size={15} color="#f59e0b" />
              <strong>{t('topbar.superadminMode')}</strong>
              <span style={{ opacity: 0.65 }}>·</span>
              <span>
                {impersonatedTenantId
                  ? t('topbar.impersonating', { name: state.tenant.name })
                  : `Активный тенант: ${state.tenant.name}`}
              </span>
            </div>
            <div className="superadmin-banner-actions">
              {state.tenants && state.tenants.length > 0 && (
                <select
                  aria-label="Переключить клиента"
                  className="superadmin-tenant-select"
                  value={state.tenant.id}
                  onChange={(e) => {
                    const target = state.tenants?.find((tn) => tn.id === e.target.value);
                    if (target) {
                      handleImpersonateTenant(target.id, target.name);
                    }
                  }}
                >
                  {state.tenants.map((tn) => (
                    <option key={tn.id} value={tn.id}>
                      {tn.name} ({tn.planId})
                    </option>
                  ))}
                </select>
              )}
              {impersonatedTenantId && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleExitImpersonation}
                >
                  {t('topbar.exitImpersonation')}
                </button>
              )}
            </div>
          </div>
        )}

        <header className="topbar">
          <div className="topbar-left">
            <div>
              <h1>{tabMeta[activeTab].title}</h1>
              <div className="topbar-subtitle">{tabMeta[activeTab].subtitle}</div>
            </div>
          </div>

          <div className="topbar-actions">
            {state.devices.length > 0 && activeTab !== 'superadmin' && (
              <div className="device-selector">
                <span className={`status-dot ${selectedDevice?.status || 'offline'}`} />
                <select
                  aria-label={t('topbar.selectDevice')}
                  value={selectedDevice?.id || ''}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                >
                  {state.devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              id="topbar-balance-pill"
              type="button"
              className="balance-pill"
              onClick={() => setActiveTab('billing')}
              title={t('topbar.topUp')}
            >
              <Wallet size={14} color="#d97706" />
              <span>{t('topbar.balance')}:</span>
              <strong className="mono">{state.tenant.balanceKzt.toLocaleString('ru-RU')} ₸</strong>
            </button>

            <div className="lang-switcher" role="group" aria-label={t('topbar.language')}>
              <Globe size={13} style={{ color: 'var(--text-muted)', marginLeft: 4 }} />
              {languages.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  className={`lang-btn ${lang === item.code ? 'active' : ''}`}
                  onClick={() => handleLanguageChange(item.code)}
                  title={item.label}
                >
                  {item.short}
                </button>
              ))}
            </div>

            <button
              className="btn btn-primary btn-sm"
              onClick={() => setActiveTab('ai')}
            >
              <Bot size={14} />
              {t('topbar.askAi')}
            </button>
          </div>
        </header>

        <main className="content-wrap">
          {activeTab !== 'superadmin' && (() => {
            const hasMikrotik = state.devices.length > 0;
            const hasApsOrEq = state.devices.some(
              (d) => (d.accessPoints?.length ?? 0) > 0 || (d.equipment?.length ?? 0) > 0
            );
            const hasWifiMode = Boolean(
              selectedDevice?.config.hotspot.accessMode ||
                selectedDevice?.config.portal.egovOptionEnabled
            );
            const hasBillingOrAi = state.tenant.balanceKzt > 0 || state.openrouter.hasApiKey;

            const guideSteps: Array<{
              num: number;
              label: string;
              done: boolean;
              tab: ActiveTab;
            }> = [
              { num: 1, label: 'Привяжите MikroTik', done: hasMikrotik, tab: 'devices' },
              { num: 2, label: 'Добавьте точки доступа', done: hasApsOrEq, tab: 'devices' },
              { num: 3, label: 'Настройте режим Wi-Fi', done: hasWifiMode, tab: 'wizard' },
              { num: 4, label: 'Пополните баланс / ИИ', done: hasBillingOrAi, tab: 'billing' },
            ];
            const completedCount = guideSteps.filter((s) => s.done).length;
            const nextStep = guideSteps.find((s) => !s.done);

            return (
              <div className="beginner-guide-bar" id="beginner-guide-bar">
                <div className="beginner-guide-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Compass size={16} color="var(--brand)" />
                    <strong style={{ fontSize: 13 }}>
                      Навигатор запуска сети ({completedCount}/4)
                    </strong>
                    {nextStep ? (
                      <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        Следующий шаг: <strong>{nextStep.label}</strong>
                      </span>
                    ) : (
                      <span className="badge badge-success">
                        Все базовые шаги готовы!
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setGuideCollapsed((prev) => !prev)}
                  >
                    {guideCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                    {guideCollapsed ? 'Показать шаги' : 'Свернуть'}
                  </button>
                </div>

                {!guideCollapsed && (
                  <div className="beginner-guide-steps">
                    {guideSteps.map((s) => (
                      <button
                        key={s.num}
                        type="button"
                        className={`beginner-guide-step ${s.done ? 'done' : ''} ${nextStep?.num === s.num ? 'next' : ''}`}
                        onClick={() => setActiveTab(s.tab)}
                      >
                        <span className="beginner-guide-num">
                          {s.done ? <CheckCircle2 size={14} /> : s.num}
                        </span>
                        <span>{s.num}. {s.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {activeTab === 'wizard' && (
            <OnboardingWizardView
              devices={state.devices}
              selectedDevice={selectedDevice}
              tenant={state.tenant}
              smsLedger={state.smsLedger}
              openrouter={state.openrouter}
              onSelectDevice={(id) => setSelectedDeviceId(id)}
              onRefreshState={refreshState}
              onNavigate={(tab) => setActiveTab(tab)}
              onToast={showToast}
            />
          )}

          {activeTab === 'monitoring' && (
            <MonitoringView
              device={selectedDevice}
              sessions={state.activeSessions}
              smsLedger={state.smsLedger}
              syncing={syncing}
              onSync={handleSync}
              onDisconnectSession={handleDisconnectSession}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'devices' && (
            <DevicesView
              devices={state.devices}
              selectedDeviceId={selectedDevice?.id || ''}
              onSelectDevice={(id) => setSelectedDeviceId(id)}
              onOpenConfig={(id) => {
                setSelectedDeviceId(id);
                setConfigSubTab('qos');
                setActiveTab('config');
              }}
              onAskAi={(prompt) => {
                setActiveTab('ai');
                if (prompt) {
                  showToast('Переход к ИИ-инженеру OpenRouter — задайте вопрос по оборудованию.');
                }
              }}
              onRefreshState={refreshState}
              onToast={showToast}
            />
          )}

          {activeTab === 'config' && (
            <ConfigEditorView
              device={selectedDevice}
              initialSubTab={configSubTab}
              onRefreshState={refreshState}
              onToast={showToast}
            />
          )}

          {activeTab === 'audit' && (
            <AuditSmsView
              devices={state.devices}
              auditLogs={state.auditLogs}
              smsLedger={state.smsLedger}
              onRefreshState={refreshState}
              onToast={showToast}
            />
          )}

          {activeTab === 'alerts' && (
            <AlertsBackupsView
              device={selectedDevice}
              alertSettings={state.tenant.alertSettings}
              snapshots={state.snapshots}
              onRefreshState={refreshState}
              onToast={showToast}
            />
          )}

          {activeTab === 'billing' && (
            <BillingView
              tenant={state.tenant}
              plans={state.plans}
              smsLedger={state.smsLedger}
              transactions={state.transactions}
              onRefreshState={refreshState}
              notify={showToast}
            />
          )}

          {activeTab === 'ai' && (
            <AiOpenRouterView
              device={selectedDevice}
              settings={state.openrouter}
              popularModels={state.popularModels}
              onRefreshState={refreshState}
              onApplyScriptToConfig={handleApplyAiScript}
              onToast={showToast}
            />
          )}

          {activeTab === 'superadmin' && isSuperadmin && (
            <SuperadminView
              currentUserId={state.user.id}
              impersonatedTenantId={impersonatedTenantId}
              onImpersonateTenant={handleImpersonateTenant}
              onRefreshState={refreshState}
              notify={showToast}
            />
          )}
        </main>
      </div>

      {toast && (
        <div className={`toast ${toast.isError ? 'error' : ''}`} role="status">
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default App;

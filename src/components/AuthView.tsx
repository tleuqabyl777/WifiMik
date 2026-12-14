import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Globe,
  KeyRound,
  Mail,
  Router,
  ShieldCheck,
  Sparkles,
  User,
  Wifi,
} from 'lucide-react';
import { api, type AuthResponse } from '../api';
import { useI18n } from '../i18n';

export interface AuthViewProps {
  initialMode?: 'login' | 'register';
  onBackToLanding?: () => void;
  onAuthenticated: (result: AuthResponse) => Promise<void> | void;
  notify?: (message: string, isError?: boolean) => void;
}

type AuthMode = 'login' | 'register';

export function AuthView({
  initialMode = 'login',
  onBackToLanding,
  onAuthenticated,
  notify,
}: AuthViewProps) {
  const { lang, setLang, t, languages } = useI18n();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState(initialMode === 'login' ? 'client@utel.cc' : '');
  const [password, setPassword] = useState(initialMode === 'login' ? 'ClientUtel!' : '');
  const [fullName, setFullName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    if (initialMode === 'register') {
      setEmail('');
      setPassword('');
    }
  }, [initialMode]);

  const handleLogin = async (targetEmail: string, targetPassword: string) => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.login({ email: targetEmail, password: targetPassword });
      notify?.(`${t('common.success')}: ${res.user.name}`);
      await onAuthenticated(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('common.error');
      setError(msg);
      notify?.(msg, true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'login') {
      await handleLogin(email, password);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await api.register({
        email,
        password,
        name: fullName,
        orgName,
        language: lang,
      });
      notify?.(`${t('common.success')}: ${res.tenant?.name || res.user.name}`);
      await onAuthenticated(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('common.error');
      setError(msg);
      notify?.(msg, true);
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    if (nextMode === 'register') {
      setEmail('');
      setPassword('');
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-app)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top Bar with Brand & Language Switcher */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 28px',
          background: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border-subtle)',
          gap: 16,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          {onBackToLanding && (
            <button
              id="btn-back-to-landing"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onBackToLanding}
            >
              <ArrowLeft size={14} />
              {t('landing.backToLanding')}
            </button>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="brand-mark">
              <Wifi size={20} />
            </div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                utel.cc · WifiMik SaaS
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                MikroTik Public Wi-Fi Cloud Control Plane
              </div>
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-sm)',
            padding: '4px 6px',
          }}
        >
          <Globe size={14} style={{ color: 'var(--text-muted)', marginLeft: 4 }} />
          {languages.map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => setLang(item.code)}
              title={item.label}
              style={{
                border: 'none',
                borderRadius: 4,
                padding: '4px 8px',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                background: lang === item.code ? 'var(--navy)' : 'transparent',
                color: lang === item.code ? '#ffffff' : 'var(--text-secondary)',
                fontFamily: 'inherit',
              }}
            >
              {item.short}
            </button>
          ))}
        </div>
      </header>

      {/* Main Split Container */}
      <main
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '32px 20px',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 1020,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
            gap: 24,
            alignItems: 'stretch',
          }}
        >
          {/* Left SaaS Value Panel */}
          <section
            style={{
              background: 'var(--bg-sidebar)',
              color: 'var(--text-inverse)',
              borderRadius: 'var(--radius-lg)',
              padding: '32px 28px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 24,
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <span
                className="badge"
                style={{
                  alignSelf: 'flex-start',
                  background: 'rgba(245, 158, 11, 0.16)',
                  color: '#fbbf24',
                }}
              >
                SaaS · Multi-Tenant · RouterOS v7
              </span>
              <h1
                style={{
                  margin: 0,
                  fontSize: 26,
                  lineHeight: 1.22,
                  fontWeight: 800,
                  letterSpacing: '-0.025em',
                  color: '#ffffff',
                }}
              >
                utel.cc WifiMik Control Plane
              </h1>
              <p style={{ margin: 0, fontSize: 14, color: '#cbd5e1', lineHeight: 1.6 }}>
                {t('auth.tagline')}
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                    padding: '12px 14px',
                    background: 'var(--bg-sidebar-elevated)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <Router size={18} style={{ color: 'var(--brand)', flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13.5, color: '#f8fafc' }}>
                      RouterOS v7 REST API &amp; CHR
                    </div>
                    <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                      1-клик настройка HotSpot, QoS, VLAN, WireGuard VPN и мгновенные снапшоты.
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                    padding: '12px 14px',
                    background: 'var(--bg-sidebar-elevated)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <ShieldCheck
                    size={18}
                    style={{ color: '#34d399', flexShrink: 0, marginTop: 2 }}
                  />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13.5, color: '#f8fafc' }}>
                      Приказ № 322/НҚ РК · SMS &amp; eGov QR
                    </div>
                    <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                      Автоматический журнал аудита CSV/XLSX, антифрод и предоплата 25 ₸ / SMS.
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                    padding: '12px 14px',
                    background: 'var(--bg-sidebar-elevated)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <Sparkles size={18} style={{ color: '#38bdf8', flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13.5, color: '#f8fafc' }}>
                      OpenRouter AI &amp; 24/7 Telegram Alerts
                    </div>
                    <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                      ИИ-генерация .rsc скриптов, диагностика нагрузки и алерты при сбоях.
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div
              style={{
                borderTop: '1px solid rgba(255,255,255,0.08)',
                paddingTop: 14,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12,
                color: '#94a3b8',
              }}
            >
              <span>utel.cc · Казахстан</span>
              <span className="mono">TLS 1.3 · SLA 99.9%</span>
            </div>
          </section>

          {/* Right Auth Form Card */}
          <section className="card" style={{ padding: '28px 28px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Mode Switcher */}
            <div className="tabs-bar" style={{ paddingBottom: 12 }}>
              <button
                type="button"
                className={`tab-btn ${mode === 'login' ? 'active' : ''}`}
                onClick={() => switchMode('login')}
              >
                <KeyRound size={15} />
                {t('auth.login')}
              </button>
              <button
                type="button"
                className={`tab-btn ${mode === 'register' ? 'active' : ''}`}
                onClick={() => switchMode('register')}
              >
                <Building2 size={15} />
                {t('auth.register')}
              </button>
            </div>

            {error && (
              <div
                style={{
                  background: 'var(--danger-soft)',
                  color: 'var(--danger)',
                  border: '1px solid #fecaca',
                  borderRadius: 'var(--radius-sm)',
                  padding: '10px 12px',
                  fontSize: 13,
                  fontWeight: 500,
                }}
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {mode === 'register' && (
                <>
                  <div className="form-field">
                    <label className="form-label" htmlFor="auth-fullname">
                      {t('auth.fullName')}
                    </label>
                    <div style={{ position: 'relative' }}>
                      <User
                        size={15}
                        style={{
                          position: 'absolute',
                          left: 11,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          color: 'var(--text-muted)',
                        }}
                      />
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        className="input"
                        style={{ paddingLeft: 34 }}
                        placeholder="Алихан Сериков"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="auth-org">
                      {t('auth.orgName')}
                    </label>
                    <div style={{ position: 'relative' }}>
                      <Building2
                        size={15}
                        style={{
                          position: 'absolute',
                          left: 11,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          color: 'var(--text-muted)',
                        }}
                      />
                      <input
                        id="auth-org"
                        type="text"
                        required
                        className="input"
                        style={{ paddingLeft: 34 }}
                        placeholder="Coffee Boom · Астана"
                        value={orgName}
                        onChange={(e) => setOrgName(e.target.value)}
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="form-field">
                <label className="form-label" htmlFor="auth-email">
                  {t('auth.email')}
                </label>
                <div style={{ position: 'relative' }}>
                  <Mail
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 11,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-muted)',
                    }}
                  />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    className="input"
                    style={{ paddingLeft: 34 }}
                    placeholder="name@company.kz"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="auth-password">
                  {t('auth.password')}
                </label>
                <div style={{ position: 'relative' }}>
                  <KeyRound
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 11,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-muted)',
                    }}
                  />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    className="input"
                    style={{ paddingLeft: 34 }}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              </div>

              {mode === 'register' && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '9px 12px',
                    background: 'var(--success-soft)',
                    color: 'var(--success)',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: 12.5,
                    fontWeight: 500,
                  }}
                >
                  <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
                  <span>
                    Автоматически создаётся организация, стартовый баланс 10 000 ₸ (Trial) и демо-роутер MikroTik.
                  </span>
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
                style={{ width: '100%', padding: '11px 16px', fontSize: 14, marginTop: 4 }}
              >
                {submitting
                  ? t('common.loading')
                  : mode === 'login'
                    ? t('auth.signIn')
                    : t('auth.createAccount')}
              </button>
            </form>

            <div style={{ textAlign: 'center' }}>
              <button
                type="button"
                onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--info)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {mode === 'login' ? t('auth.switchToRegister') : t('auth.switchToLogin')}
              </button>
            </div>

            {/* Quick Demo Login Buttons */}
            <div
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--text-muted)',
                }}
              >
                Быстрый демо-вход (1 клик)
              </div>

              <button
                type="button"
                className="btn btn-dark"
                disabled={submitting}
                onClick={() => handleLogin('superadmin@utel.cc', 'AdminUtel!')}
                style={{ width: '100%', justifyContent: 'space-between' }}
              >
                <span>Войти как Суперадмин ({t('auth.demoSuperadmin')})</span>
                <span className="mono" style={{ fontSize: 11, opacity: 0.8 }}>
                  superadmin@utel.cc
                </span>
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                disabled={submitting}
                onClick={() => handleLogin('client@utel.cc', 'ClientUtel!')}
                style={{ width: '100%', justifyContent: 'space-between' }}
              >
                <span>Войти как Клиент (utel.cc Demo)</span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  client@utel.cc
                </span>
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                disabled={submitting}
                onClick={() => handleLogin('astana@wifi.kz', 'ClientUtel!')}
                style={{ width: '100%', justifyContent: 'space-between' }}
              >
                <span>Войти как Клиент 2 (Astana Plaza)</span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  astana@wifi.kz
                </span>
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

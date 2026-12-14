import { useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileText,
  Globe,
  Landmark,
  Lock,
  MessageSquare,
  QrCode,
  Receipt,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../i18n';
import type {
  BillingTransaction,
  CheckoutSession,
  PaymentMethod,
  PlanId,
  PublicTenant,
  SaaSPlan,
  SmsLedger,
} from '../types';

export interface BillingViewProps {
  tenant: PublicTenant;
  plans: SaaSPlan[];
  smsLedger: SmsLedger;
  transactions: BillingTransaction[];
  onRefreshState: () => Promise<void> | void;
  notify: (message: string, isError?: boolean) => void;
}

const TOPUP_PRESETS = [10000, 50000, 150000, 400000];
const SMS_TRANSFER_PRESETS = [5000, 15000, 50000];

function formatKzt(value: number): string {
  return `${Math.round(value).toLocaleString('ru-RU')} ₸`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function BillingView({
  tenant,
  plans,
  smsLedger,
  transactions,
  onRefreshState,
  notify,
}: BillingViewProps) {
  const { t } = useI18n();

  const [topupAmount, setTopupAmount] = useState<number>(50000);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('freedompay');
  const [smsTransferAmount, setSmsTransferAmount] = useState<number>(15000);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [activeCheckout, setActiveCheckout] = useState<CheckoutSession | null>(null);

  const activePlan = plans.find((p) => p.id === tenant.planId) ?? plans[0];
  const smsUnitPrice = Math.max(1, smsLedger.pricePerSms || 25);
  const remainingSms = Math.floor(smsLedger.balanceKzt / smsUnitPrice);
  const previewSmsCount = Math.floor(Math.max(0, smsTransferAmount) / smsUnitPrice);

  const paymentOptions: Array<{
    id: PaymentMethod;
    label: string;
    sub: string;
    badge?: string;
    icon: typeof QrCode;
  }> = [
    {
      id: 'freedompay',
      label: t('billing.payFreedomPay'),
      sub: 'HMAC-SHA256 · РК эквайринг',
      badge: 'РК №1',
      icon: ShieldCheck,
    },
    {
      id: 'bcc',
      label: t('billing.payBcc'),
      sub: 'ePay БЦК · 3-D Secure',
      badge: 'БЦК',
      icon: Landmark,
    },
    { id: 'kaspi', label: t('billing.payKaspi'), sub: 'Мгновенно · 0%', icon: QrCode },
    { id: 'card', label: t('billing.payCard'), sub: 'Visa / Mastercard', icon: CreditCard },
    { id: 'stripe', label: t('billing.payStripe'), sub: 'Global USD / EUR', icon: Globe },
    { id: 'invoice', label: t('billing.payInvoice'), sub: 'Безнал + ЭСФ', icon: FileText },
  ];

  const handleTopup = async () => {
    if (!Number.isFinite(topupAmount) || topupAmount <= 0) {
      notify('Укажите сумму пополнения больше 0 ₸.', true);
      return;
    }
    setBusyAction('topup');
    try {
      const isKazakhGateway = paymentMethod === 'freedompay' || paymentMethod === 'bcc';
      const res = await api.createCheckout({
        gateway: paymentMethod,
        amountKzt: topupAmount,
        confirmImmediately: !isKazakhGateway,
      });
      await onRefreshState();
      if (res.session.status === 'pending') {
        setActiveCheckout(res.session);
        notify(`Создан платёжный счёт ${res.session.invoiceNumber}. Подтвердите оплату в окне шлюза.`);
      } else {
        notify(
          `Баланс пополнен на ${formatKzt(res.transaction.amountKzt)} (Счёт ${res.transaction.invoiceNumber})`,
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmCheckout = async () => {
    if (!activeCheckout) return;
    setBusyAction('confirm-checkout');
    try {
      const res = await api.confirmCheckout(activeCheckout.paymentId);
      await onRefreshState();
      setActiveCheckout(null);
      notify(
        res.alreadyCompleted
          ? `Платёж ${res.transaction.invoiceNumber} уже подтверждён.`
          : `Оплата подтверждена! Зачислено ${formatKzt(res.transaction.amountKzt)} (Счёт ${res.transaction.invoiceNumber})`,
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleTransferToSms = async () => {
    if (!Number.isFinite(smsTransferAmount) || smsTransferAmount <= 0) {
      notify('Укажите сумму перевода больше 0 ₸.', true);
      return;
    }
    setBusyAction('sms');
    try {
      const res = await api.transferToSms(smsTransferAmount);
      await onRefreshState();
      notify(
        `Переведено ${formatKzt(smsTransferAmount)} на SMS-шлюз (баланс SMS: ${formatKzt(res.smsLedger.balanceKzt)})`,
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubscribe = async (planId: PlanId) => {
    setBusyAction(`plan-${planId}`);
    try {
      const res = await api.subscribePlan(planId);
      await onRefreshState();
      notify(`Подключён тариф «${res.plan.name}» (Счёт ${res.transaction.invoiceNumber})`);
    } catch (err) {
      notify(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setBusyAction(null);
    }
  };

  const txTypeLabel = (type: BillingTransaction['type']) => {
    switch (type) {
      case 'topup':
        return { label: 'Пополнение', cls: 'badge-success' };
      case 'subscription':
        return { label: 'Подписка SaaS', cls: 'badge-info' };
      case 'sms_transfer':
        return { label: 'Перевод на SMS', cls: 'badge-warning' };
      case 'admin_adjustment':
        return { label: 'Корректировка', cls: 'badge-neutral' };
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Top 3 Balance & Plan KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 16,
        }}
      >
        <div className="kpi-card">
          <div className="kpi-top">
            <span>{t('billing.currentBalance')}</span>
            <Wallet size={17} style={{ color: 'var(--brand)' }} />
          </div>
          <div className="kpi-value">{formatKzt(tenant.balanceKzt)}</div>
          <div className="kpi-meta">
            {tenant.name} · <span className="mono">{tenant.domain}</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>{t('audit.smsBalanceTitle')}</span>
            <MessageSquare size={17} style={{ color: 'var(--info)' }} />
          </div>
          <div className="kpi-value">{formatKzt(smsLedger.balanceKzt)}</div>
          <div className="kpi-meta">
            ≈ {remainingSms.toLocaleString('ru-RU')} SMS · {smsUnitPrice} ₸ / SMS
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>{t('billing.currentPlan')}</span>
            <Sparkles size={17} style={{ color: 'var(--success)' }} />
          </div>
          <div
            className="kpi-value"
            style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}
          >
            <span>{activePlan?.name || tenant.planId}</span>
            <span className="badge badge-success">{t('billing.activePlanBadge')}</span>
          </div>
          <div className="kpi-meta">
            {activePlan
              ? `${formatKzt(activePlan.priceMonthlyKzt)}/мес · до ${activePlan.maxDevices} роутеров · ${activePlan.slaLabel}`
              : 'Активная подписка'}
          </div>
        </div>
      </div>

      {/* Top-Up & SMS Transfer */}
      <div className="grid-2">
        {/* Top-up Balance Card */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">{t('billing.topupTitle')}</h2>
              <p className="card-desc">
                Мгновенное зачисление на лицевой счёт организации с формированием счёта
              </p>
            </div>
            <Wallet size={18} style={{ color: 'var(--brand)' }} />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {TOPUP_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`btn btn-sm ${topupAmount === preset ? 'btn-dark' : 'btn-secondary'}`}
                onClick={() => setTopupAmount(preset)}
              >
                {formatKzt(preset)}
              </button>
            ))}
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="billing-topup-amount">
              Сумма пополнения (₸)
            </label>
            <input
              id="billing-topup-amount"
              type="number"
              min={1000}
              step={1000}
              className="input"
              value={topupAmount}
              onChange={(e) => setTopupAmount(Number(e.target.value))}
            />
          </div>

          <div className="form-field">
            <span className="form-label">Способ оплаты</span>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 8,
              }}
            >
              {paymentOptions.map((opt) => {
                const Icon = opt.icon;
                const selected = paymentMethod === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPaymentMethod(opt.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-sm)',
                      border: `1.5px solid ${selected ? 'var(--brand)' : 'var(--border-subtle)'}`,
                      background: selected ? 'var(--warning-soft)' : 'var(--bg-subtle)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontFamily: 'inherit',
                    }}
                  >
                    <Icon
                      size={17}
                      style={{
                        color: selected ? 'var(--brand-ink)' : 'var(--text-secondary)',
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 600,
                          color: 'var(--text-primary)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                        }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {opt.label}
                        </span>
                        {opt.badge && (
                          <span className="badge badge-warning" style={{ fontSize: 10, padding: '1px 6px' }}>
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{opt.sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={busyAction !== null || topupAmount <= 0}
            onClick={handleTopup}
            style={{ width: '100%', padding: '10px 16px' }}
          >
            {busyAction === 'topup'
              ? t('common.loading')
              : `${t('topbar.topUp')} ${formatKzt(Math.max(0, topupAmount))}`}
          </button>
        </section>

        {/* Transfer to SMS Balance Card */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">{t('billing.transferSmsTitle')}</h2>
              <p className="card-desc">
                Мгновенный перевод с основного SaaS-баланса на SMS-шлюз ({smsUnitPrice} ₸ / SMS)
              </p>
            </div>
            <ArrowRightLeft size={18} style={{ color: 'var(--info)' }} />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {SMS_TRANSFER_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`btn btn-sm ${smsTransferAmount === preset ? 'btn-dark' : 'btn-secondary'}`}
                onClick={() => setSmsTransferAmount(preset)}
              >
                {formatKzt(preset)} ({Math.floor(preset / smsUnitPrice)} SMS)
              </button>
            ))}
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="billing-sms-amount">
              Сумма перевода (₸)
            </label>
            <input
              id="billing-sms-amount"
              type="number"
              min={500}
              step={500}
              className="input"
              value={smsTransferAmount}
              onChange={(e) => setSmsTransferAmount(Number(e.target.value))}
            />
          </div>

          <div
            style={{
              padding: '12px 14px',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              fontSize: 13,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Будет зачислено SMS:</span>
              <strong>+{previewSmsCount.toLocaleString('ru-RU')} SMS</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Доступно на SaaS-балансе:</span>
              <strong>{formatKzt(tenant.balanceKzt)}</strong>
            </div>
          </div>

          {smsTransferAmount > tenant.balanceKzt && (
            <div
              style={{
                fontSize: 12.5,
                color: 'var(--danger)',
                background: 'var(--danger-soft)',
                padding: '8px 10px',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              Недостаточно средств на основном балансе. Сначала пополните счёт слева.
            </div>
          )}

          <button
            type="button"
            className="btn btn-dark"
            disabled={
              busyAction !== null ||
              smsTransferAmount <= 0 ||
              smsTransferAmount > tenant.balanceKzt
            }
            onClick={handleTransferToSms}
            style={{ width: '100%', padding: '10px 16px', marginTop: 'auto' }}
          >
            <ArrowRightLeft size={15} />
            {busyAction === 'sms'
              ? t('common.loading')
              : `Перевести ${formatKzt(Math.max(0, smsTransferAmount))} на SMS`}
          </button>
        </section>
      </div>

      {/* SaaS Plans Grid */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{t('billing.plansTitle')}</h2>
            <p className="card-desc">
              Выберите тариф под количество маршрутизаторов MikroTik и точек доступа. Списание с баланса.
            </p>
          </div>
          <Building2 size={18} style={{ color: 'var(--text-muted)' }} />
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 14,
          }}
        >
          {plans.map((plan) => {
            const isCurrent = plan.id === tenant.planId;
            const canAfford = tenant.balanceKzt >= plan.priceMonthlyKzt;
            const isBusy = busyAction === `plan-${plan.id}`;
            return (
              <div
                key={plan.id}
                style={{
                  border: isCurrent
                    ? '2px solid var(--brand)'
                    : '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: 18,
                  background: isCurrent ? '#fffdf7' : 'var(--bg-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {plan.name}
                  </div>
                  {isCurrent && (
                    <span className="badge badge-warning">{t('billing.activePlanBadge')}</span>
                  )}
                </div>

                <div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)' }}>
                    {plan.priceMonthlyKzt === 0 ? 'Бесплатно' : formatKzt(plan.priceMonthlyKzt)}
                    {plan.priceMonthlyKzt > 0 && (
                      <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)' }}>
                        {' '}
                        / мес
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    ≈ ${plan.priceMonthlyUsd} USD / мес
                  </div>
                </div>

                <ul
                  style={{
                    listStyle: 'none',
                    padding: 0,
                    margin: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 7,
                    fontSize: 12.5,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <li style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Check size={14} style={{ color: 'var(--success)', flexShrink: 0 }} />
                    <span>До {plan.maxDevices} устройств MikroTik</span>
                  </li>
                  <li style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Check size={14} style={{ color: 'var(--success)', flexShrink: 0 }} />
                    <span>До {plan.maxAps} точек доступа (AP)</span>
                  </li>
                  <li style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <ShieldCheck
                      size={14}
                      style={{
                        color: plan.egovIncluded ? 'var(--success)' : 'var(--text-muted)',
                        flexShrink: 0,
                      }}
                    />
                    <span>
                      eGov Mobile QR: {plan.egovIncluded ? 'включено' : 'опционально'}
                    </span>
                  </li>
                  <li style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Sparkles
                      size={14}
                      style={{
                        color: plan.aiIncluded ? 'var(--brand)' : 'var(--text-muted)',
                        flexShrink: 0,
                      }}
                    />
                    <span>
                      ИИ-инженер OpenRouter: {plan.aiIncluded ? 'включён' : 'базовый'}
                    </span>
                  </li>
                  <li style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Check size={14} style={{ color: 'var(--info)', flexShrink: 0 }} />
                    <span>{plan.slaLabel}</span>
                  </li>
                </ul>

                <button
                  type="button"
                  className={`btn ${isCurrent ? 'btn-secondary' : 'btn-primary'}`}
                  disabled={isCurrent || busyAction !== null || !canAfford}
                  onClick={() => handleSubscribe(plan.id)}
                  style={{ width: '100%', marginTop: 'auto' }}
                >
                  {isCurrent
                    ? t('billing.activePlanBadge')
                    : isBusy
                      ? t('common.loading')
                      : !canAfford
                        ? 'Пополните баланс'
                        : t('billing.subscribeBtn')}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Transactions & Invoices Table */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{t('billing.historyTitle')}</h2>
            <p className="card-desc">
              Все пополнения, списания за подписку SaaS и переводы на SMS-шлюз
            </p>
          </div>
          <Receipt size={18} style={{ color: 'var(--text-muted)' }} />
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Дата</th>
                <th>Номер счёта</th>
                <th>Тип операции</th>
                <th>Описание</th>
                <th>Способ</th>
                <th>Сумма</th>
                <th>Статус</th>
              </tr>
            </thead>
            <tbody>
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>
                    Операций пока нет
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => {
                  const typeMeta = txTypeLabel(tx.type);
                  const positive = tx.amountKzt >= 0;
                  return (
                    <tr key={tx.id}>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                        {formatDate(tx.createdAt)}
                      </td>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {tx.invoiceNumber}
                      </td>
                      <td>
                        <span className={`badge ${typeMeta.cls}`}>{typeMeta.label}</span>
                      </td>
                      <td>{tx.description}</td>
                      <td style={{ textTransform: 'uppercase', fontSize: 12, color: 'var(--text-muted)' }}>
                        {tx.paymentMethod}
                      </td>
                      <td
                        style={{
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          color: positive ? 'var(--success)' : 'var(--text-primary)',
                        }}
                      >
                        {positive ? '+' : ''}
                        {formatKzt(tx.amountKzt)}
                      </td>
                      <td>
                        <span
                          className={`badge ${tx.status === 'completed' ? 'badge-success' : 'badge-warning'}`}
                        >
                          {tx.status === 'completed' ? 'Выполнено' : 'В обработке'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Interactive Freedom Pay / BCC Checkout & Sandbox Confirmation Modal */}
      {activeCheckout && (
        <div className="modal-backdrop" onClick={() => setActiveCheckout(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <div>
                <h2 className="card-title">{t('billing.checkoutTitle')}</h2>
                <p className="card-desc">
                  Защищённая платёжная сессия ·{' '}
                  <strong>
                    {activeCheckout.gateway === 'freedompay'
                      ? 'Freedom Pay (РК)'
                      : activeCheckout.gateway === 'bcc'
                        ? 'Банк ЦентрКредит (БЦК)'
                        : activeCheckout.gateway.toUpperCase()}
                  </strong>
                  {activeCheckout.testMode && ' · Sandbox'}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setActiveCheckout(null)}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: 10,
                  padding: '12px 14px',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Номер счёта
                  </div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: 14, marginTop: 2 }}>
                    {activeCheckout.invoiceNumber}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Сумма к оплате
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--brand-ink)', marginTop: 2 }}>
                    {formatKzt(activeCheckout.amountKzt)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    ID платежа
                  </div>
                  <div className="mono" style={{ fontSize: 12, marginTop: 3 }}>
                    {activeCheckout.paymentId}
                  </div>
                </div>
              </div>

              <div
                style={{
                  padding: '10px 12px',
                  background: 'var(--info-soft)',
                  border: '1px solid #bae6fd',
                  borderRadius: 'var(--radius-sm)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--info)' }}>
                  <Lock size={13} />
                  Подпись сессии HMAC-SHA256 (X-Signature)
                </div>
                <div
                  className="mono"
                  style={{
                    fontSize: 11,
                    wordBreak: 'break-all',
                    color: 'var(--text-primary)',
                    background: 'rgba(255,255,255,0.75)',
                    padding: '6px 8px',
                    borderRadius: 4,
                  }}
                >
                  {activeCheckout.signature}
                </div>
                <a
                  href={activeCheckout.checkoutUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 12,
                    color: 'var(--info)',
                    fontWeight: 600,
                    textDecoration: 'none',
                  }}
                >
                  <ExternalLink size={12} />
                  {activeCheckout.checkoutUrl}
                </a>
              </div>

              {activeCheckout.instructions.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
                    Инструкция оплаты:
                  </div>
                  <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {activeCheckout.instructions.map((stepText, idx) => (
                      <li key={idx}>{stepText}</li>
                    ))}
                  </ol>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setActiveCheckout(null)}
                >
                  {t('common.close')}
                </button>
                <button
                  id="btn-confirm-checkout"
                  type="button"
                  className="btn btn-primary"
                  disabled={busyAction === 'confirm-checkout'}
                  onClick={() => void handleConfirmCheckout()}
                >
                  <CheckCircle2 size={15} />
                  {busyAction === 'confirm-checkout'
                    ? t('common.loading')
                    : t('billing.confirmPayment')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  Bell,
  Camera,
  CheckCircle2,
  History,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Webhook,
} from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../i18n';
import type { AlertSettings, ConfigSnapshot, MikroTikDevice } from '../types';

export interface AlertsBackupsViewProps {
  device: MikroTikDevice | undefined;
  alertSettings: AlertSettings;
  snapshots: ConfigSnapshot[];
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}

export function AlertsBackupsView({
  device,
  alertSettings,
  snapshots,
  onRefreshState,
  onToast,
}: AlertsBackupsViewProps) {
  const { t } = useI18n();

  const [botTokenInput, setBotTokenInput] = useState('');
  const [chatId, setChatId] = useState(alertSettings.telegramChatId);
  const [webhookUrl, setWebhookUrl] = useState(alertSettings.webhookUrl);
  const [emailAlerts, setEmailAlerts] = useState(alertSettings.emailAlerts);
  const [cpuThresholdPct, setCpuThresholdPct] = useState(alertSettings.cpuThresholdPct);
  const [lowBalanceThresholdKzt, setLowBalanceThresholdKzt] = useState(
    alertSettings.lowBalanceThresholdKzt
  );
  const [notifyDeviceOffline, setNotifyDeviceOffline] = useState(
    alertSettings.notifyDeviceOffline
  );
  const [notifyAntifraud, setNotifyAntifraud] = useState(alertSettings.notifyAntifraud);

  const [savingAlerts, setSavingAlerts] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);

  // Snapshots state
  const [snapLabel, setSnapLabel] = useState('');
  const [creatingSnap, setCreatingSnap] = useState(false);
  const [restoringSnapId, setRestoringSnapId] = useState<string | null>(null);

  useEffect(() => {
    setChatId(alertSettings.telegramChatId);
    setWebhookUrl(alertSettings.webhookUrl);
    setEmailAlerts(alertSettings.emailAlerts);
    setCpuThresholdPct(alertSettings.cpuThresholdPct);
    setLowBalanceThresholdKzt(alertSettings.lowBalanceThresholdKzt);
    setNotifyDeviceOffline(alertSettings.notifyDeviceOffline);
    setNotifyAntifraud(alertSettings.notifyAntifraud);
  }, [alertSettings]);

  const handleSaveAlerts = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAlerts(true);
    try {
      await api.saveAlertSettings({
        telegramBotToken: botTokenInput.trim() || undefined,
        telegramChatId: chatId.trim(),
        webhookUrl: webhookUrl.trim(),
        emailAlerts: emailAlerts.trim(),
        cpuThresholdPct,
        lowBalanceThresholdKzt,
        notifyDeviceOffline,
        notifyAntifraud,
      });
      await onRefreshState();
      setBotTokenInput('');
      onToast('Настройки уведомлений 24/7 сохранены.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setSavingAlerts(false);
    }
  };

  const handleTestAlert = async () => {
    setTestingAlert(true);
    try {
      const res = await api.testAlert('all');
      onToast(res.message);
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setTestingAlert(false);
    }
  };

  const handleCreateSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!device) {
      onToast('Выберите устройство MikroTik для создания снапшота.', true);
      return;
    }
    setCreatingSnap(true);
    try {
      const label =
        snapLabel.trim() || `Снапшот ${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
      await api.createSnapshot(device.id, label);
      await onRefreshState();
      setSnapLabel('');
      onToast(`Снапшот «${label}» создан для ${device.name}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setCreatingSnap(false);
    }
  };

  const handleRestoreSnapshot = async (snap: ConfigSnapshot) => {
    if (
      !window.confirm(
        `Откатить конфигурацию MikroTik к снапшоту «${snap.label}» от ${snap.createdAt}?`
      )
    ) {
      return;
    }
    setRestoringSnapId(snap.id);
    try {
      const res = await api.restoreSnapshot(snap.deviceId, snap.id);
      await onRefreshState();
      onToast(`Конфигурация восстановлена из «${snap.label}». ${res.pushResult.message}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setRestoringSnapId(null);
    }
  };

  const deviceSnapshots = device
    ? snapshots.filter((s) => s.deviceId === device.id)
    : snapshots;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <form onSubmit={handleSaveAlerts} className="grid-2">
        {/* Left: Telegram & Webhook */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card-header" style={{ marginBottom: 4 }}>
            <div>
              <h2 className="card-title">{t('alerts.telegramTitle')} &amp; {t('alerts.webhookTitle')}</h2>
              <p className="card-desc">
                Мгновенная отправка инцидентов в Telegram-чат, Slack, Discord, CRM или Zabbix.
              </p>
            </div>
            <Bell size={18} color="#d97706" />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="alert-tg-token">
              Telegram Bot Token
            </label>
            <input
              id="alert-tg-token"
              type="password"
              className="input mono"
              placeholder={
                alertSettings.hasTelegramBotToken
                  ? `Токен сохранён (${alertSettings.telegramBotToken})`
                  : '123456789:AAH...'
              }
              value={botTokenInput}
              onChange={(e) => setBotTokenInput(e.target.value)}
            />
            {alertSettings.hasTelegramBotToken && (
              <span style={{ fontSize: 11.5, color: 'var(--success)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <CheckCircle2 size={12} /> Telegram-бот подключён
              </span>
            )}
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="alert-tg-chat">
              Telegram Chat ID (или ID группы)
            </label>
            <input
              id="alert-tg-chat"
              className="input mono"
              placeholder="-1001234567890"
              value={chatId}
              onChange={(e) => setChatId(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="alert-webhook">
              <Webhook size={12} style={{ verticalAlign: -1, marginRight: 4 }} />
              Webhook URL (Slack / Discord / Zabbix / CRM)
            </label>
            <input
              id="alert-webhook"
              className="input mono"
              placeholder="https://hooks.slack.com/services/..."
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="alert-email">
              Резервный Email для отчётов и алертов
            </label>
            <input
              id="alert-email"
              type="email"
              className="input"
              placeholder="noc@company.kz"
              value={emailAlerts}
              onChange={(e) => setEmailAlerts(e.target.value)}
            />
          </div>
        </section>

        {/* Right: Thresholds & Toggles */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card-header" style={{ marginBottom: 4 }}>
            <div>
              <h2 className="card-title">{t('alerts.thresholdsTitle')}</h2>
              <p className="card-desc">
                Условия срабатывания критических уведомлений 24/7.
              </p>
            </div>
            <ShieldAlert size={18} color="#dc2626" />
          </div>

          <div className="form-grid">
            <div className="form-field">
              <label className="form-label" htmlFor="alert-cpu-pct">
                Порог загрузки CPU (%)
              </label>
              <input
                id="alert-cpu-pct"
                type="number"
                min={30}
                max={100}
                className="input mono"
                value={cpuThresholdPct}
                onChange={(e) => setCpuThresholdPct(Number(e.target.value))}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="alert-sms-min">
                Низкий SMS-баланс (₸)
              </label>
              <input
                id="alert-sms-min"
                type="number"
                min={500}
                step={1000}
                className="input mono"
                value={lowBalanceThresholdKzt}
                onChange={(e) => setLowBalanceThresholdKzt(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="toggle-row">
            <div>
              <div className="toggle-title">Офлайн MikroTik / обрыв WireGuard</div>
              <div className="toggle-sub">
                Мгновенный алерт, если роутер не отвечает более 60 секунд
              </div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={notifyDeviceOffline}
                onChange={(e) => setNotifyDeviceOffline(e.target.checked)}
              />
              <span className="switch-slider" />
            </label>
          </div>

          <div className="toggle-row">
            <div>
              <div className="toggle-title">Всплеск антифрода SMS (Redis Rate-Limit)</div>
              <div className="toggle-sub">
                Уведомлять при массовой атаке OTP-запросов с одного MAC/IP
              </div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={notifyAntifraud}
                onChange={(e) => setNotifyAntifraud(e.target.checked)}
              />
              <span className="switch-slider" />
            </label>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 'auto', paddingTop: 6, flexWrap: 'wrap' }}>
            <button
              id="btn-save-alerts"
              type="submit"
              className="btn btn-primary"
              disabled={savingAlerts}
            >
              <Save size={15} />
              {savingAlerts ? 'Сохранение...' : t('alerts.saveSettings')}
            </button>
            <button
              id="btn-test-alert"
              type="button"
              className="btn btn-dark"
              disabled={testingAlert}
              onClick={handleTestAlert}
            >
              <Send size={14} />
              {testingAlert ? 'Отправка...' : t('alerts.testAlert')}
            </button>
          </div>
        </section>
      </form>

      {/* Snapshots / Config Backups */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {t('alerts.snapshotsTitle')} {device ? `· ${device.name}` : ''}
            </h2>
            <p className="card-desc">
              Резервные копии конфигураций HotSpot, QoS, VLAN, Walled Garden и Captive Portal с мгновенным откатом.
            </p>
          </div>
          <History size={18} color="#475569" />
        </div>

        <form
          onSubmit={handleCreateSnapshot}
          style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap' }}
        >
          <input
            id="snapshot-label-input"
            className="input"
            style={{ flex: '1 1 280px' }}
            placeholder="Подпись снапшота (например: Перед изменением QoS и VLAN)"
            value={snapLabel}
            onChange={(e) => setSnapLabel(e.target.value)}
            disabled={!device}
          />
          <button
            id="btn-create-snapshot"
            type="submit"
            className="btn btn-primary"
            disabled={!device || creatingSnap}
          >
            <Camera size={15} />
            {creatingSnap ? 'Создание...' : t('alerts.createSnapshot')}
          </button>
        </form>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Название снапшота</th>
                <th>Дата и автор</th>
                <th>Параметры (QoS / VLAN)</th>
                <th>Действие</th>
              </tr>
            </thead>
            <tbody>
              {deviceSnapshots.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    Для выбранного устройства пока нет сохранённых снапшотов. Создайте первую резервную копию выше.
                  </td>
                </tr>
              ) : (
                deviceSnapshots.map((snap) => (
                  <tr key={snap.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{snap.label}</div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {snap.id}
                      </div>
                    </td>
                    <td>
                      <div className="mono" style={{ fontSize: 12 }}>
                        {new Date(snap.createdAt).toLocaleString('ru-RU')}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {snap.createdBy}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-neutral" style={{ marginRight: 6 }}>
                        QoS {snap.config.hotspot.rateLimitDownMbps}/{snap.config.hotspot.rateLimitUpMbps}M
                      </span>
                      <span className="badge badge-info">
                        VLAN {snap.config.vlan.guestVlanId}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={restoringSnapId === snap.id}
                        onClick={() => handleRestoreSnapshot(snap)}
                      >
                        <RotateCcw size={13} />
                        {restoringSnapId === snap.id ? 'Откат...' : t('alerts.restoreSnapshot')}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

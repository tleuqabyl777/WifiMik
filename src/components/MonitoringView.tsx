import {
  Activity,
  Cpu,
  MessageSquare,
  PowerOff,
  Radio,
  RefreshCw,
  ShieldCheck,
  Users,
  Wifi,
} from 'lucide-react';
import { useI18n } from '../i18n';
import type { ActiveSession, MikroTikDevice, SmsLedger } from '../types';

interface MonitoringViewProps {
  device: MikroTikDevice | undefined;
  sessions: ActiveSession[];
  smsLedger: SmsLedger;
  syncing: boolean;
  onSync: (deviceId: string) => void;
  onDisconnectSession: (sessionId: string) => void;
  onNavigate: (tab: 'devices' | 'config' | 'audit' | 'ai') => void;
}

export function MonitoringView({
  device,
  sessions,
  smsLedger,
  syncing,
  onSync,
  onDisconnectSession,
  onNavigate,
}: MonitoringViewProps) {
  const { t } = useI18n();

  if (!device) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 48 }}>
        <h2 className="card-title">Нет привязанных устройств MikroTik</h2>
        <p className="card-desc" style={{ marginBottom: 18 }}>
          Привяжите аппаратный MikroTik или сервер с MikroTik CHR, чтобы начать мониторинг 24/7.
        </p>
        <button className="btn btn-primary" onClick={() => onNavigate('devices')}>
          {t('devices.bindDevice')}
        </button>
      </div>
    );
  }

  const deviceSessions = sessions.filter((s) => s.deviceId === device.id);
  const onlineAps = device.accessPoints.filter((ap) => ap.status === 'online').length;
  const maxTraffic = Math.max(
    100,
    ...device.trafficHistory.map((p) => Math.max(p.rxMbps, p.txMbps))
  );
  const smsRemaining = Math.floor(smsLedger.balanceKzt / smsLedger.pricePerSms);
  const memPct = Math.round((device.memoryUsedMb / Math.max(1, device.memoryTotalMb)) * 100);

  return (
    <>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>{t('monitoring.activeSessions')}</span>
            <Users size={16} />
          </div>
          <div className="kpi-value">{device.activeUsers}</div>
          <div className="kpi-meta">
            DAU {device.dau.toLocaleString('ru-RU')} · Ср. сессия {device.avgSessionMin} мин
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>{t('monitoring.wanLoad')}</span>
            <Activity size={16} />
          </div>
          <div className="kpi-value">{device.wanRxMbps} Мбит/с</div>
          <div className="kpi-meta">
            Исходящий TX: {device.wanTxMbps} Мбит/с · QoS {device.config.hotspot.rateLimitDownMbps}M/устр.
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>{t('monitoring.coreResources')} ({device.architecture === 'chr' ? 'CHR' : 'Hardware'})</span>
            <Cpu size={16} />
          </div>
          <div className="kpi-value">CPU {device.cpuLoad}%</div>
          <div className="kpi-meta">
            RAM {device.memoryUsedMb}/{device.memoryTotalMb} МБ ({memPct}%) · Uptime {device.uptime}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>{t('monitoring.smsBalance')} (25 ₸ / SMS)</span>
            <MessageSquare size={16} />
          </div>
          <div className="kpi-value">{smsLedger.balanceKzt.toLocaleString('ru-RU')} ₸</div>
          <div className="kpi-meta">
            Хватит на ~{smsRemaining.toLocaleString('ru-RU')} SMS · Антифрод: {smsLedger.blockedByAntifraud} блок.
          </div>
        </div>
      </div>

      <div className="grid-main-aside">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Трафик и нагрузка канала · {device.name}</h2>
              <p className="card-desc">
                {device.model} · RouterOS {device.routerOsVersion} · WireGuard{' '}
                <span className="mono">{device.wireguardIp}</span>
              </p>
            </div>
            <button
              id="btn-sync-telemetry"
              className="btn btn-secondary btn-sm"
              disabled={syncing}
              onClick={() => onSync(device.id)}
            >
              <RefreshCw size={14} />
              {syncing ? t('common.loading') : t('monitoring.pollNow')}
            </button>
          </div>

          <div style={{ width: '100%', overflowX: 'auto' }}>
            <svg viewBox="0 0 640 210" style={{ width: '100%', height: 210, display: 'block' }}>
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 175 - ratio * 145;
                return (
                  <g key={ratio}>
                    <line x1="42" y1={y} x2="625" y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                    <text x="6" y={y + 4} fontSize="10" fill="#64748b">
                      {Math.round(maxTraffic * ratio)}M
                    </text>
                  </g>
                );
              })}

              {device.trafficHistory.length > 1 && (() => {
                const step = 570 / (device.trafficHistory.length - 1);
                const rxPoints = device.trafficHistory
                  .map((p, i) => `${48 + i * step},${175 - (p.rxMbps / maxTraffic) * 145}`)
                  .join(' ');
                const txPoints = device.trafficHistory
                  .map((p, i) => `${48 + i * step},${175 - (p.txMbps / maxTraffic) * 145}`)
                  .join(' ');
                const rxArea = `48,175 ${rxPoints} ${48 + (device.trafficHistory.length - 1) * step},175`;

                return (
                  <>
                    <polygon points={rxArea} fill="rgba(245, 158, 11, 0.14)" />
                    <polyline
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                      points={rxPoints}
                    />
                    <polyline
                      fill="none"
                      stroke="#0284c7"
                      strokeWidth="2"
                      strokeLinejoin="round"
                      points={txPoints}
                    />
                    {device.trafficHistory.map((p, i) => {
                      const cx = 48 + i * step;
                      const cy = 175 - (p.rxMbps / maxTraffic) * 145;
                      return (
                        <g key={p.time + i}>
                          <circle cx={cx} cy={cy} r="3.5" fill="#0f172a" stroke="#f59e0b" strokeWidth="2" />
                          <text x={cx} y="196" textAnchor="middle" fontSize="10" fill="#64748b">
                            {p.time}
                          </text>
                        </g>
                      );
                    })}
                  </>
                );
              })()}
            </svg>
          </div>

          <div style={{ display: 'flex', gap: 18, marginTop: 10, fontSize: 12, color: 'var(--text-muted)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 12, height: 3, background: '#f59e0b', display: 'inline-block' }} />
              Входящий RX (Мбит/с)
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 12, height: 3, background: '#0284c7', display: 'inline-block' }} />
              Исходящий TX (Мбит/с)
            </span>
            <span style={{ marginLeft: 'auto' }}>
              Домен портала: <strong className="mono">https://{device.portalDomain}</strong> (TLS 1.3 до {device.sslValidUntil})
            </span>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">{t('monitoring.complianceTitle')}</h2>
              <p className="card-desc">Контур безопасности и SLA utel.cc</p>
            </div>
            <ShieldCheck size={18} color="#059669" />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="toggle-row">
              <div>
                <div className="toggle-title">Запрет автовхода (SMS / eGov)</div>
                <div className="toggle-sub">Обязательная идентификация абонента</div>
              </div>
              <span className={`badge ${device.config.hotspot.autoLoginDisabled ? 'badge-success' : 'badge-danger'}`}>
                {device.config.hotspot.autoLoginDisabled ? 'Соблюдено' : 'Нарушение'}
              </span>
            </div>

            <div className="toggle-row">
              <div>
                <div className="toggle-title">Изоляция VLAN {device.config.vlan.guestVlanId} / L2</div>
                <div className="toggle-sub">Отделение гостей от Mgmt VLAN {device.config.vlan.mgmtVlanId}</div>
              </div>
              <span className={`badge ${device.config.vlan.l2ClientIsolation ? 'badge-success' : 'badge-warning'}`}>
                {device.config.vlan.l2ClientIsolation ? 'Активна' : 'Выкл.'}
              </span>
            </div>

            <div className="toggle-row">
              <div>
                <div className="toggle-title">WireGuard VPN (Мониторинг 24/7)</div>
                <div className="toggle-sub mono">{device.wireguardIp}</div>
              </div>
              <span className={`badge ${device.wireguardStatus === 'connected' ? 'badge-success' : 'badge-danger'}`}>
                {device.wireguardStatus === 'connected' ? 'Туннель OK' : 'Нет связи'}
              </span>
            </div>

            <div className="toggle-row">
              <div>
                <div className="toggle-title">Аудитория объекта</div>
                <div className="toggle-sub">
                  WAU {device.wau.toLocaleString('ru-RU')} · MAU {device.mau.toLocaleString('ru-RU')}
                </div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('ai')}>
                Аудит ИИ
              </button>
            </div>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {t('monitoring.heatmapTitle')} ({onlineAps}/{device.accessPoints.length})
            </h2>
            <p className="card-desc">
              Распределение посетителей по зонам объекта и питание PoE-коммутаторов (единый тариф без доплат за AP)
            </p>
          </div>
          <Radio size={18} color="#475569" />
        </div>

        <div className="heatmap-grid">
          {device.accessPoints.map((ap) => {
            const barColor =
              ap.status === 'offline'
                ? '#dc2626'
                : ap.loadPercent >= 85
                  ? '#dc2626'
                  : ap.loadPercent >= 60
                    ? '#f59e0b'
                    : '#059669';
            return (
              <div className="ap-tile" key={ap.id}>
                <div className="ap-tile-head">
                  <span className="mono" style={{ fontWeight: 700, fontSize: 12 }}>
                    {ap.id}
                  </span>
                  <span className={`badge ${ap.status === 'online' ? 'badge-success' : 'badge-danger'}`}>
                    <span className={`status-dot ${ap.status}`} />
                    {ap.status === 'online' ? t('devices.online') : t('devices.offline')}
                  </span>
                </div>
                <div>
                  <div className="ap-tile-name">{ap.name}</div>
                  <div className="ap-tile-zone">
                    {ap.zone} · {ap.switchName}
                  </div>
                </div>
                <div className="meter-track">
                  <div
                    className="meter-fill"
                    style={{ width: `${ap.loadPercent}%`, background: barColor }}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)' }}>
                  <span>
                    <Wifi size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                    {ap.clients} гостей ({ap.loadPercent}%)
                  </span>
                  <span className="mono">{ap.poeWatts}W PoE</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{t('monitoring.activeSessionsTitle')} (CoA)</h2>
            <p className="card-desc">
              Контроль подключённых гостей в реальном времени с принудительным разрывом через RADIUS CoA (порт {device.config.vlan.coaPort})
            </p>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('audit')}>
            {t('nav.audit')}
          </button>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Телефон / ИИН</th>
                <th>Вход</th>
                <th>MAC / IP адрес</th>
                <th>Точка доступа</th>
                <th>Длительность</th>
                <th>Трафик (RX / TX)</th>
                <th>QoS</th>
                <th>Действие</th>
              </tr>
            </thead>
            <tbody>
              {deviceSessions.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>
                    На выбранном устройстве нет активных сессий в локальном списке.
                  </td>
                </tr>
              ) : (
                deviceSessions.map((sess) => (
                  <tr key={sess.id}>
                    <td style={{ fontWeight: 600 }}>{sess.phoneOrIin}</td>
                    <td>
                      <span className={`badge ${sess.authMethod === 'eGov' ? 'badge-info' : 'badge-warning'}`}>
                        {sess.authMethod}
                      </span>
                    </td>
                    <td>
                      <div className="mono">{sess.macAddress}</div>
                      <div className="mono" style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                        {sess.ipAddress}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{sess.apId}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{sess.apZone}</div>
                    </td>
                    <td>{sess.durationMin} мин</td>
                    <td className="mono">
                      {sess.rxMb} / {sess.txMb} МБ
                    </td>
                    <td className="mono">{sess.speedLimit}</td>
                    <td>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => onDisconnectSession(sess.id)}
                      >
                        <PowerOff size={13} />
                        {t('monitoring.resetCoa')}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

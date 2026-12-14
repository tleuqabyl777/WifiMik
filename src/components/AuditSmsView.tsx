import { useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Plus,
  Search,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../i18n';
import type { AuditLogEntry, MikroTikDevice, SmsLedger } from '../types';

interface AuditSmsViewProps {
  devices: MikroTikDevice[];
  auditLogs: AuditLogEntry[];
  smsLedger: SmsLedger;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}

export function AuditSmsView({
  devices,
  auditLogs,
  smsLedger,
  onRefreshState,
  onToast,
}: AuditSmsViewProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [method, setMethod] = useState('all');
  const [deviceId, setDeviceId] = useState('all');
  const [topupAmount, setTopupAmount] = useState(25000);
  const [toppingUp, setToppingUp] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return auditLogs.filter((e) => {
      if (method !== 'all' && e.authMethod !== method) return false;
      if (deviceId !== 'all' && e.deviceId !== deviceId) return false;
      if (!q) return true;
      return (
        e.phoneOrIin.toLowerCase().includes(q) ||
        e.macAddress.toLowerCase().includes(q) ||
        e.ipAddress.toLowerCase().includes(q) ||
        e.apId.toLowerCase().includes(q) ||
        e.apZone.toLowerCase().includes(q) ||
        e.deviceName.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, query, method, deviceId]);

  const exportUrl = (format: 'csv' | 'xlsx') =>
    api.getAuditExportUrl({
      format,
      q: query,
      method,
      deviceId,
    });

  const handleTopup = async () => {
    setToppingUp(true);
    try {
      await api.topupSms(topupAmount);
      await onRefreshState();
      onToast(`SMS-баланс пополнен на ${topupAmount.toLocaleString('ru-RU')} ₸.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка пополнения', true);
    } finally {
      setToppingUp(false);
    }
  };

  const smsRemaining = Math.floor(smsLedger.balanceKzt / smsLedger.pricePerSms);

  return (
    <>
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{t('audit.title')}</h2>
            <p className="card-desc">
              {t('audit.subtitle')}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a
              id="btn-export-csv"
              className="btn btn-secondary btn-sm"
              href={exportUrl('csv')}
              download
            >
              <Download size={14} />
              {t('audit.exportCsv')}
            </a>
            <a
              id="btn-export-xlsx"
              className="btn btn-primary btn-sm"
              href={exportUrl('xlsx')}
              download
            >
              <FileSpreadsheet size={14} />
              {t('audit.exportXlsx')}
            </a>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(220px, 1.4fr) 1fr 180px',
            gap: 10,
            marginBottom: 16,
          }}
        >
          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-muted)' }}
            />
            <input
              id="audit-search-input"
              className="input"
              style={{ paddingLeft: 32 }}
              placeholder={t('audit.searchPlaceholder')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            className="select"
            value={deviceId}
            onChange={(e) => setDeviceId(e.target.value)}
          >
            <option value="all">Все объекты</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            className="select"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
          >
            <option value="all">Все способы входа</option>
            <option value="SMS">SMS-код</option>
            <option value="eGov">eGov QR / ЭЦП</option>
          </select>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Телефон / ИИН</th>
                <th>Начало и конец сессии</th>
                <th>MAC-адрес</th>
                <th>IP-адрес</th>
                <th>Точка доступа (AP)</th>
                <th>Способ входа</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{row.phoneOrIin}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{row.deviceName}</div>
                  </td>
                  <td className="mono" style={{ fontSize: 12 }}>
                    <div>{row.startedAt}</div>
                    <div style={{ color: row.endedAt === 'Активна' ? 'var(--success)' : 'var(--text-muted)' }}>
                      → {row.endedAt}
                    </div>
                  </td>
                  <td className="mono">{row.macAddress}</td>
                  <td className="mono">{row.ipAddress}</td>
                  <td>
                    <span style={{ fontWeight: 600 }}>{row.apId}</span>{' '}
                    <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>({row.apZone})</span>
                  </td>
                  <td>
                    <span className={`badge ${row.authMethod === 'eGov' ? 'badge-info' : 'badge-warning'}`}>
                      {row.authMethod}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">{t('audit.smsBalanceTitle')} (25 ₸ / SMS)</h3>
              <p className="card-desc">Списание по факту отправки OTP-кода (доставка 3–5 сек)</p>
            </div>
            <Wallet size={18} color="#d97706" />
          </div>

          <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, marginBottom: 14 }}>
            <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em' }}>
              {smsLedger.balanceKzt.toLocaleString('ru-RU')} ₸
            </div>
            <span className="badge badge-success">~{smsRemaining.toLocaleString('ru-RU')} SMS</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
            <div className="toggle-row">
              <div>
                <div className="toggle-sub">Отправлено сегодня</div>
                <div className="toggle-title">{smsLedger.sentToday} SMS ({(smsLedger.sentToday * smsLedger.pricePerSms).toLocaleString('ru-RU')} ₸)</div>
              </div>
            </div>
            <div className="toggle-row">
              <div>
                <div className="toggle-sub">За месяц</div>
                <div className="toggle-title">{smsLedger.sentMonth.toLocaleString('ru-RU')} SMS</div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="number"
              className="input mono"
              step={5000}
              min={1000}
              value={topupAmount}
              onChange={(e) => setTopupAmount(Number(e.target.value))}
            />
            <button
              className="btn btn-primary"
              disabled={toppingUp}
              onClick={handleTopup}
            >
              <Plus size={15} />
              {t('audit.topupBtn')}
            </button>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">{t('audit.antifraudTitle')}</h3>
              <p className="card-desc">{smsLedger.rateLimitRule}</p>
            </div>
            <ShieldAlert size={18} color="#dc2626" />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {smsLedger.antifraudEvents.map((ev) => (
              <div key={ev.id} className="toggle-row" style={{ alignItems: 'flex-start' }}>
                <div>
                  <div className="toggle-title">
                    {ev.phone} · <span className="mono">{ev.mac}</span>
                  </div>
                  <div className="toggle-sub">{ev.reason}</div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    {ev.timestamp} · IP {ev.ip}
                  </div>
                </div>
                <span className="badge badge-danger">Блок</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

import { useState } from 'react';
import {
  CheckCircle2,
  Plus,
  RefreshCw,
  Router,
  Server,
  Sliders,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../i18n';
import type { MikroTikDevice } from '../types';

interface DevicesViewProps {
  devices: MikroTikDevice[];
  selectedDeviceId: string;
  onSelectDevice: (id: string) => void;
  onOpenConfig: (id: string) => void;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}

export function DevicesView({
  devices,
  selectedDeviceId,
  onSelectDevice,
  onOpenConfig,
  onRefreshState,
  onToast,
}: DevicesViewProps) {
  const { t } = useI18n();
  const [showModal, setShowModal] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [form, setForm] = useState({
    name: '',
    location: 'г. Павлодар, РК',
    architecture: 'chr' as 'chr' | 'hardware',
    model: 'Сервер с MikroTik CHR (3×NIC)',
    host: '10.14.2.1',
    port: 443,
    protocol: 'https' as 'https' | 'http',
    username: 'admin-14kz',
    password: '',
    mode: 'demo' as 'demo' | 'live',
    wireguardIp: '10.14.254.25',
    portalDomain: 'wifi-object.kz',
    guestVlanId: 100,
    mgmtVlanId: 10,
    egovOptionEnabled: false,
  });

  const handleTest = async () => {
    setTesting(true);
    setTestFeedback(null);
    try {
      const res = await api.testDevice({
        host: form.host,
        port: Number(form.port),
        protocol: form.protocol,
        username: form.username,
        password: form.password,
        mode: form.mode,
      });
      setTestFeedback({ ok: res.reachable, text: res.message });
    } catch (err) {
      setTestFeedback({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.host.trim()) {
      onToast('Укажите название объекта и IP/хост MikroTik.', true);
      return;
    }
    setSaving(true);
    try {
      const res = await api.addDevice(form);
      await onRefreshState();
      onSelectDevice(res.device.id);
      setShowModal(false);
      setTestFeedback(null);
      setForm((prev) => ({ ...prev, name: '', password: '' }));
      onToast(`Устройство «${res.device.name}» привязано. ${res.connectionTest.message}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка привязки устройства', true);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (dev: MikroTikDevice) => {
    if (!window.confirm(`Отвязать устройство «${dev.name}» из панели?`)) return;
    try {
      await api.deleteDevice(dev.id);
      await onRefreshState();
      onToast(`Устройство «${dev.name}» удалено.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка удаления', true);
    }
  };

  const handleSync = async (dev: MikroTikDevice) => {
    try {
      const res = await api.syncDevice(dev.id);
      await onRefreshState();
      onToast(res.syncMessage);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка синхронизации', true);
    }
  };

  return (
    <>
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{t('devices.title')}</h2>
            <p className="card-desc">
              {t('devices.subtitle')}
            </p>
          </div>
          <button
            id="btn-open-bind-device"
            className="btn btn-primary"
            onClick={() => setShowModal(true)}
          >
            <Plus size={16} />
            {t('devices.bindDevice')}
          </button>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Объект и модель</th>
                <th>Архитектура</th>
                <th>REST API / WireGuard</th>
                <th>Портал (.kz)</th>
                <th>Статус и нагрузка</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((dev) => {
                const isSelected = dev.id === selectedDeviceId;
                return (
                  <tr
                    key={dev.id}
                    style={{ background: isSelected ? '#fffbeb' : undefined }}
                  >
                    <td>
                      <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                        {dev.name}
                        {isSelected && <span className="badge badge-warning">Выбрано</span>}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {dev.location} · {dev.model}
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${dev.architecture === 'chr' ? 'badge-info' : 'badge-neutral'}`}>
                        {dev.architecture === 'chr' ? <Server size={12} /> : <Router size={12} />}
                        {dev.architecture === 'chr' ? 'Сервер CHR' : 'Аппаратный'}
                      </span>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                        {dev.mode === 'live' ? 'Live REST API' : 'Демо-режим'}
                      </div>
                    </td>
                    <td>
                      <div className="mono">
                        {dev.protocol}://{dev.host}:{dev.port}
                      </div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        WG: {dev.wireguardIp}
                      </div>
                    </td>
                    <td>
                      <div className="mono" style={{ fontWeight: 600 }}>
                        {dev.portalDomain}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        TLS 1.3 до {dev.sslValidUntil}
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${dev.status === 'online' ? 'badge-success' : 'badge-danger'}`}>
                        <span className={`status-dot ${dev.status}`} />
                        {dev.status === 'online' ? 'Онлайн' : 'Офлайн'}
                      </span>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                        CPU {dev.cpuLoad}% · {dev.activeUsers} гостей · {dev.accessPoints.length} AP
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleSync(dev)}
                          title="Опросить телеметрию"
                        >
                          <RefreshCw size={13} />
                        </button>
                        <button
                          className="btn btn-dark btn-sm"
                          onClick={() => onOpenConfig(dev.id)}
                        >
                          <Sliders size={13} />
                          Конфиг
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDelete(dev)}
                          title="Удалить устройство"
                        >
                          <Trash2 size={13} />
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

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Вариант 1 · Аппаратный MikroTik + Сервер ПО</h3>
              <p className="card-desc">400 000 ₸ / мес · пусконаладка 450 000 ₸ (по КП 14.kz)</p>
            </div>
            <Router size={18} color="#475569" />
          </div>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13 }}>
            Классическая связка маршрутизатора MikroTik RouterOS v7 (HotSpot, VLAN, QoS, RADIUS Client + CoA) и выделенного сервера с FreeRADIUS, PostgreSQL и Captive Portal. Управление идёт по защищённому WireGuard-туннелю и RouterOS REST API.
          </p>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Вариант 2 · Единый сервер с MikroTik CHR</h3>
              <p className="card-desc">400 000 ₸ / мес · пусконаладка + CHR 520 000 ₸ (без доп. роутера)</p>
            </div>
            <Server size={18} color="#475569" />
          </div>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13 }}>
            В один физический сервер устанавливаются несколько сетевых карт (NIC1 WAN, NIC2 Guest VLAN, NIC3 Mgmt). На гипервизоре работают VM1 MikroTik CHR и VM2 Сервер ПО/ЛК. Полностью заменяет отдельный маршрутизатор.
          </p>
        </div>
      </div>

      {showModal && (
        <div className="modal-backdrop" onClick={() => setShowModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <div>
                <h2 className="card-title">Привязать устройство MikroTik / CHR</h2>
                <p className="card-desc">
                  Подключение по RouterOS v7 REST API (<span className="mono">/rest/system/resource</span>) или в демо-режиме.
                </p>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowModal(false)}>
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleCreate} className="form-grid">
              <div className="form-field full">
                <label className="form-label" htmlFor="dev-name">
                  Название объекта / маршрутизатора *
                </label>
                <input
                  id="dev-name"
                  className="input"
                  placeholder="Например: Центральный парк · CHR-02"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="dev-location">
                  Адрес / локация
                </label>
                <input
                  id="dev-location"
                  className="input"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="dev-arch">
                  Архитектура ядра (по КП)
                </label>
                <select
                  id="dev-arch"
                  className="select"
                  value={form.architecture}
                  onChange={(e) => {
                    const arch = e.target.value as 'chr' | 'hardware';
                    setForm({
                      ...form,
                      architecture: arch,
                      model:
                        arch === 'chr'
                          ? 'Сервер с MikroTik CHR (3×NIC)'
                          : 'MikroTik CCR2004-1G-12S+2XS',
                    });
                  }}
                >
                  <option value="chr">Сервер с MikroTik CHR (несколько NIC)</option>
                  <option value="hardware">Аппаратный MikroTik RouterOS v7</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="dev-mode">
                  Режим подключения
                </label>
                <select
                  id="dev-mode"
                  className="select"
                  value={form.mode}
                  onChange={(e) => setForm({ ...form, mode: e.target.value as 'live' | 'demo' })}
                >
                  <option value="live">Live · Реальный MikroTik REST API</option>
                  <option value="demo">Демо-режим (симуляция RouterOS v7)</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="dev-host">
                  IP / Хост (или WireGuard IP) *
                </label>
                <input
                  id="dev-host"
                  className="input mono"
                  value={form.host}
                  onChange={(e) => setForm({ ...form, host: e.target.value })}
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="dev-protocol">
                  Протокол и порт REST API
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    id="dev-protocol"
                    className="select"
                    style={{ width: 110 }}
                    value={form.protocol}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        protocol: e.target.value as 'https' | 'http',
                        port: e.target.value === 'https' ? 443 : 80,
                      })
                    }
                  >
                    <option value="https">HTTPS</option>
                    <option value="http">HTTP</option>
                  </select>
                  <input
                    className="input mono"
                    type="number"
                    value={form.port}
                    onChange={(e) => setForm({ ...form, port: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="dev-user">
                  Логин RouterOS
                </label>
                <input
                  id="dev-user"
                  className="input mono"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="dev-pass">
                  Пароль RouterOS
                </label>
                <input
                  id="dev-pass"
                  type="password"
                  className="input"
                  placeholder="••••••••"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="dev-domain">
                  Отдельный домен портала (.kz)
                </label>
                <input
                  id="dev-domain"
                  className="input mono"
                  value={form.portalDomain}
                  onChange={(e) => setForm({ ...form, portalDomain: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="dev-vlans">
                  Гостевой VLAN / Mgmt VLAN
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="dev-vlans"
                    className="input mono"
                    type="number"
                    value={form.guestVlanId}
                    onChange={(e) => setForm({ ...form, guestVlanId: Number(e.target.value) })}
                    title="Guest VLAN ID"
                  />
                  <input
                    className="input mono"
                    type="number"
                    value={form.mgmtVlanId}
                    onChange={(e) => setForm({ ...form, mgmtVlanId: Number(e.target.value) })}
                    title="Mgmt VLAN ID"
                  />
                </div>
              </div>

              {testFeedback && (
                <div
                  className="form-field full"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: testFeedback.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                    color: testFeedback.ok ? 'var(--success)' : 'var(--danger)',
                    fontSize: 12.5,
                    fontWeight: 500,
                  }}
                >
                  {testFeedback.text}
                </div>
              )}

              <div
                className="form-field full"
                style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 6 }}
              >
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={testing}
                  onClick={handleTest}
                >
                  <Wifi size={14} />
                  {testing ? 'Проверка...' : 'Проверить подключение'}
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowModal(false)}
                  >
                    Отмена
                  </button>
                  <button
                    id="btn-submit-bind-device"
                    type="submit"
                    className="btn btn-primary"
                    disabled={saving}
                  >
                    <CheckCircle2 size={15} />
                    {saving ? 'Привязка...' : 'Привязать устройство'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

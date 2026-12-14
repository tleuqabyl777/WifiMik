import { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Cpu,
  Lightbulb,
  Network,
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
import type {
  EquipmentRole,
  EquipmentVendor,
  MikroTikDevice,
} from '../types';

interface DevicesViewProps {
  devices: MikroTikDevice[];
  selectedDeviceId: string;
  onSelectDevice: (id: string) => void;
  onOpenConfig: (id: string) => void;
  onAskAi?: (prompt?: string) => void;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}

const VENDOR_OPTIONS: Array<{
  id: EquipmentVendor;
  label: string;
  defaultRole: EquipmentRole;
  example: string;
}> = [
  { id: 'ubiquiti', label: 'Ubiquiti UniFi (U6 / UAP)', defaultRole: 'ap', example: 'UniFi U6 Pro · Зал 1' },
  { id: 'tplink_omada', label: 'TP-Link Omada (EAP)', defaultRole: 'ap', example: 'TP-Link EAP650 · Холл' },
  { id: 'ruijie', label: 'Ruijie / Reyee', defaultRole: 'ap', example: 'Ruijie RG-RAP2260 · Терраса' },
  { id: 'keenetic', label: 'Keenetic (режим ТД)', defaultRole: 'ap', example: 'Keenetic Speedster · Кафе' },
  { id: 'cisco_aruba', label: 'Cisco / Aruba Instant', defaultRole: 'ap', example: 'Aruba AP-505 · Этаж 2' },
  { id: 'poe_switch', label: 'PoE-коммутатор (L2 Managed)', defaultRole: 'switch', example: 'TP-Link TL-SG2210P PoE' },
  { id: 'cctv_pos', label: 'Камеры / Кассы / POS', defaultRole: 'cctv_pos', example: 'Касса iiko + Видеонаблюдение' },
  { id: 'other', label: 'Другое оборудование', defaultRole: 'ap', example: 'Точка доступа / Роутер' },
];

export function DevicesView({
  devices,
  selectedDeviceId,
  onSelectDevice,
  onOpenConfig,
  onAskAi,
  onRefreshState,
  onToast,
}: DevicesViewProps) {
  const { t } = useI18n();
  const [showModal, setShowModal] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const selectedDevice = devices.find((d) => d.id === selectedDeviceId) || devices[0];

  // Non-MikroTik Equipment Smart Advisor state
  const [eqVendor, setEqVendor] = useState<EquipmentVendor>('ubiquiti');
  const [eqRole, setEqRole] = useState<EquipmentRole>('ap');
  const [eqName, setEqName] = useState('');
  const [eqIp, setEqIp] = useState('');
  const [eqHints, setEqHints] = useState<string[]>([]);
  const [loadingHints, setLoadingHints] = useState(false);
  const [savingEq, setSavingEq] = useState(false);

  const guestVlanId = selectedDevice?.config.vlan.guestVlanId ?? 100;
  const mgmtVlanId = selectedDevice?.config.vlan.mgmtVlanId ?? 10;

  useEffect(() => {
    let cancelled = false;
    setLoadingHints(true);
    api
      .previewEquipmentHints({
        vendor: eqVendor,
        role: eqRole,
        guestVlanId,
        mgmtVlanId,
      })
      .then((res) => {
        if (!cancelled) setEqHints(res.hints);
      })
      .catch(() => {
        if (!cancelled) setEqHints([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingHints(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eqVendor, eqRole, guestVlanId, mgmtVlanId]);

  const handleAddEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDevice) {
      onToast('Сначала привяжите маршрутизатор MikroTik.', true);
      return;
    }
    const vendorMeta = VENDOR_OPTIONS.find((v) => v.id === eqVendor);
    const finalName = eqName.trim() || vendorMeta?.example || 'Сетевое устройство';
    setSavingEq(true);
    try {
      await api.addEquipment(selectedDevice.id, {
        vendor: eqVendor,
        name: finalName,
        role: eqRole,
        ipAddress: eqIp.trim() || undefined,
        vlanId: eqRole === 'cctv_pos' ? mgmtVlanId : guestVlanId,
      });
      await onRefreshState();
      setEqName('');
      setEqIp('');
      onToast(`Устройство «${finalName}» добавлено к «${selectedDevice.name}» с пошаговыми подсказками.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setSavingEq(false);
    }
  };

  const handleDeleteEquipment = async (eqId: string, name: string) => {
    if (!selectedDevice) return;
    try {
      await api.deleteEquipment(selectedDevice.id, eqId);
      await onRefreshState();
      onToast(`Оборудование «${name}» удалено.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('common.error'), true);
    }
  };

  const [form, setForm] = useState({
    name: '',
    location: 'г. Павлодар, РК',
    architecture: 'chr' as 'chr' | 'hardware',
    model: 'Сервер с MikroTik CHR (3×NIC)',
    host: '10.14.2.1',
    port: 443,
    protocol: 'https' as 'https' | 'http',
    username: 'admin-utel',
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

      {/* Non-MikroTik Equipment Smart Advisor */}
      <section className="card" id="devices-equipment-advisor">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Другое сетевое оборудование (UniFi, TP-Link Omada, Ruijie, Keenetic, PoE, Камеры/Кассы)
            </h2>
            <p className="card-desc">
              Выберите любое оборудование, которое у вас уже есть — система сразу выдаст понятную пошаговую инструкцию, как подключить его к MikroTik (VLAN {guestVlanId} / Mgmt {mgmtVlanId}, порты, Client Isolation).
            </p>
          </div>
          <Network size={18} style={{ color: 'var(--brand)' }} />
        </div>

        <div className="grid-2" style={{ alignItems: 'start' }}>
          {/* Left: Vendor picker & Add form */}
          <form onSubmit={handleAddEquipment} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="form-field">
              <span className="form-label">1. Выберите бренд / тип вашего оборудования</span>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 8,
                }}
              >
                {VENDOR_OPTIONS.map((v) => {
                  const selected = eqVendor === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setEqVendor(v.id);
                        setEqRole(v.defaultRole);
                      }}
                      style={{
                        padding: '9px 10px',
                        borderRadius: 'var(--radius-sm)',
                        border: `1.5px solid ${selected ? 'var(--brand)' : 'var(--border-subtle)'}`,
                        background: selected ? 'var(--warning-soft)' : 'var(--bg-subtle)',
                        color: 'var(--text-primary)',
                        fontSize: 12.5,
                        fontWeight: selected ? 700 : 500,
                        textAlign: 'left',
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                    >
                      {v.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="dev-eq-name">
                  Название / зона установки
                </label>
                <input
                  id="dev-eq-name"
                  className="input"
                  placeholder={VENDOR_OPTIONS.find((v) => v.id === eqVendor)?.example}
                  value={eqName}
                  onChange={(e) => setEqName(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="dev-eq-ip">
                  IP-адрес (опционально)
                </label>
                <input
                  id="dev-eq-ip"
                  className="input mono"
                  placeholder="10.14.10.21"
                  value={eqIp}
                  onChange={(e) => setEqIp(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                id="btn-add-equipment"
                type="submit"
                className="btn btn-primary"
                disabled={savingEq || !selectedDevice}
              >
                <Plus size={15} />
                {savingEq ? 'Сохранение...' : t('wizard.addEquipment')}
              </button>
              {onAskAi && (
                <button
                  type="button"
                  className="btn btn-dark"
                  onClick={() => {
                    const vendorLabel = VENDOR_OPTIONS.find((v) => v.id === eqVendor)?.label || eqVendor;
                    onAskAi(
                      `Помоги пошагово подключить ${vendorLabel} к нашему MikroTik (${selectedDevice?.name || 'RouterOS v7'}): какой порт, Guest VLAN ${guestVlanId}, Mgmt VLAN ${mgmtVlanId} и как включить Client Isolation?`,
                    );
                  }}
                >
                  <Bot size={15} />
                  Спросить ИИ-инженера про это устройство
                </button>
              )}
            </div>
          </form>

          {/* Right: Instant Smart Hints */}
          <div
            style={{
              padding: 16,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13.5 }}>
                <Lightbulb size={16} color="var(--brand)" />
                Пошаговая подсказка подключения к MikroTik
              </div>
              <span className="badge badge-info mono">
                VLAN {eqRole === 'cctv_pos' ? mgmtVlanId : guestVlanId}
              </span>
            </div>

            {loadingHints ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Подбираем рекомендации...</div>
            ) : (
              <ol
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  lineHeight: 1.45,
                }}
              >
                {eqHints.map((hint, idx) => (
                  <li key={idx}>{hint}</li>
                ))}
              </ol>
            )}
          </div>
        </div>

        {/* Saved Equipment List on Selected MikroTik */}
        {selectedDevice && (selectedDevice.equipment?.length ?? 0) > 0 && (
          <div style={{ marginTop: 18, borderTop: '1px solid var(--border-subtle)', paddingTop: 16 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 10 }}>
              Подключённое оборудование к «{selectedDevice.name}» ({selectedDevice.equipment.length} шт.)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
              {selectedDevice.equipment.map((eq) => (
                <div
                  key={eq.id}
                  style={{
                    padding: 12,
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-surface)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Cpu size={14} color="var(--brand)" />
                        {eq.name}
                      </div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                        {eq.vendor} · VLAN {eq.vlanId}
                        {eq.ipAddress ? ` · ${eq.ipAddress}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => void handleDeleteEquipment(eq.id, eq.name)}
                      title="Удалить оборудование"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  {eq.hints.length > 0 && (
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      {eq.hints[0]}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Вариант 1 · Аппаратный MikroTik + Сервер ПО</h3>
              <p className="card-desc">400 000 ₸ / мес · пусконаладка 450 000 ₸ (по КП utel.cc)</p>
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

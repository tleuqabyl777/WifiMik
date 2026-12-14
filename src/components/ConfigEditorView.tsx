import { useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Globe,
  Play,
  Plus,
  Save,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../i18n';
import type { BlacklistRule, DeviceConfig, MikroTikDevice } from '../types';

interface ConfigEditorViewProps {
  device: MikroTikDevice | undefined;
  initialSubTab?: 'qos' | 'lists' | 'portal' | 'script';
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}

export function ConfigEditorView({
  device,
  initialSubTab = 'qos',
  onRefreshState,
  onToast,
}: ConfigEditorViewProps) {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<'qos' | 'lists' | 'portal' | 'script'>(initialSubTab);
  const [draft, setDraft] = useState<DeviceConfig | null>(device ? device.config : null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const [newWgHost, setNewWgHost] = useState('');
  const [newWgComment, setNewWgComment] = useState('');
  const [newBlDomain, setNewBlDomain] = useState('');
  const [newBlCategory, setNewBlCategory] =
    useState<BlacklistRule['category']>('Торренты / P2P');

  useEffect(() => {
    setDraft(device ? structuredClone(device.config) : null);
  }, [device]);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  if (!device || !draft) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 40 }}>
        <p style={{ color: 'var(--text-muted)' }}>Выберите устройство MikroTik для редактирования конфигурации.</p>
      </div>
    );
  }

  const saveSection = async (section: string, regenerateScript = true) => {
    setSaving(true);
    try {
      const res = await api.updateConfig(device.id, draft, section, regenerateScript);
      await onRefreshState();
      onToast(res.pushResult.message, !res.pushResult.ok);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка сохранения конфигурации', true);
    } finally {
      setSaving(false);
    }
  };

  const addWalledGarden = () => {
    const host = newWgHost.trim();
    if (!host) return;
    setDraft({
      ...draft,
      walledGarden: [
        ...draft.walledGarden,
        {
          id: `wg-${Date.now()}`,
          dstHost: host,
          comment: newWgComment.trim() || 'Добавлено администратором',
          enabled: true,
        },
      ],
    });
    setNewWgHost('');
    setNewWgComment('');
  };

  const addBlacklist = () => {
    const domain = newBlDomain.trim();
    if (!domain) return;
    setDraft({
      ...draft,
      blacklist: [
        ...draft.blacklist,
        {
          id: `bl-${Date.now()}`,
          domain,
          category: newBlCategory,
          comment: 'Блокировка ресурса',
          enabled: true,
        },
      ],
    });
    setNewBlDomain('');
  };

  const copyScript = async () => {
    await navigator.clipboard.writeText(draft.rawScript);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
    onToast('Скрипт RouterOS (.rsc) скопирован в буфер обмена.');
  };

  const downloadScript = () => {
    const blob = new Blob([draft.rawScript], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${device.id}.rsc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ctr =
    draft.portal.impressions > 0
      ? ((draft.portal.clicks / draft.portal.impressions) * 100).toFixed(2)
      : '0.00';

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">{t('config.title')} · {device.name}</h2>
          <p className="card-desc">
            Изменения сохраняются в профиле устройства и отправляются на RouterOS v7 ({device.mode === 'live' ? `Live REST API ${device.host}` : 'Демо-режим'}).
          </p>
        </div>
        <button
          id="btn-save-config"
          className="btn btn-primary"
          disabled={saving}
          onClick={() => saveSection(subTab === 'script' ? 'rawScript' : 'all', subTab !== 'script')}
        >
          <Save size={15} />
          {saving ? t('common.loading') : t('config.applyBtn')}
        </button>
      </div>

      <div className="tabs-bar" style={{ marginBottom: 20 }}>
        <button
          className={`tab-btn ${subTab === 'qos' ? 'active' : ''}`}
          onClick={() => setSubTab('qos')}
        >
          <Sliders size={14} />
          {t('config.tabQos')}
        </button>
        <button
          className={`tab-btn ${subTab === 'lists' ? 'active' : ''}`}
          onClick={() => setSubTab('lists')}
        >
          <Shield size={14} />
          {t('config.tabLists')}
        </button>
        <button
          className={`tab-btn ${subTab === 'portal' ? 'active' : ''}`}
          onClick={() => setSubTab('portal')}
        >
          <Globe size={14} />
          {t('config.tabPortal')}
        </button>
        <button
          id="tab-routeros-script"
          className={`tab-btn ${subTab === 'script' ? 'active' : ''}`}
          onClick={() => setSubTab('script')}
        >
          <Code2 size={14} />
          {t('config.tabScript')}
        </button>
      </div>

      {subTab === 'qos' && (
        <div className="grid-2">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h3 className="card-title">Профиль HotSpot и QoS (Queues)</h3>
            <div className="form-grid">
              <div className="form-field">
                <label className="form-label">Скорость загрузки (Мбит/с)</label>
                <input
                  type="number"
                  className="input mono"
                  min={1}
                  max={500}
                  value={draft.hotspot.rateLimitDownMbps}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      hotspot: { ...draft.hotspot, rateLimitDownMbps: Number(e.target.value) },
                    })
                  }
                />
              </div>
              <div className="form-field">
                <label className="form-label">Скорость отдачи (Мбит/с)</label>
                <input
                  type="number"
                  className="input mono"
                  min={1}
                  max={500}
                  value={draft.hotspot.rateLimitUpMbps}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      hotspot: { ...draft.hotspot, rateLimitUpMbps: Number(e.target.value) },
                    })
                  }
                />
              </div>
              <div className="form-field">
                <label className="form-label">Таймаут сессии (мин)</label>
                <input
                  type="number"
                  className="input mono"
                  value={draft.hotspot.sessionTimeoutMin}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      hotspot: { ...draft.hotspot, sessionTimeoutMin: Number(e.target.value) },
                    })
                  }
                />
              </div>
              <div className="form-field">
                <label className="form-label">Idle-таймаут (мин)</label>
                <input
                  type="number"
                  className="input mono"
                  value={draft.hotspot.idleTimeoutMin}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      hotspot: { ...draft.hotspot, idleTimeoutMin: Number(e.target.value) },
                    })
                  }
                />
              </div>
            </div>

            <div className="toggle-row">
              <div>
                <div className="toggle-title">Запрет «автовхода» (Приказ № 322/НҚ)</div>
                <div className="toggle-sub">Отключает mac-cookie и требует явный ввод SMS или eGov QR</div>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={draft.hotspot.autoLoginDisabled}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      hotspot: { ...draft.hotspot, autoLoginDisabled: e.target.checked },
                    })
                  }
                />
                <span className="switch-slider" />
              </label>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h3 className="card-title">VLAN, L2-изоляция и FreeRADIUS</h3>
            <div className="form-grid">
              <div className="form-field">
                <label className="form-label">Гостевой VLAN ID</label>
                <input
                  type="number"
                  className="input mono"
                  value={draft.vlan.guestVlanId}
                  onChange={(e) =>
                    setDraft({ ...draft, vlan: { ...draft.vlan, guestVlanId: Number(e.target.value) } })
                  }
                />
              </div>
              <div className="form-field">
                <label className="form-label">Служебный Mgmt VLAN</label>
                <input
                  type="number"
                  className="input mono"
                  value={draft.vlan.mgmtVlanId}
                  onChange={(e) =>
                    setDraft({ ...draft, vlan: { ...draft.vlan, mgmtVlanId: Number(e.target.value) } })
                  }
                />
              </div>
              <div className="form-field">
                <label className="form-label">Подсеть гостей (CIDR)</label>
                <input
                  className="input mono"
                  value={draft.vlan.guestSubnet}
                  onChange={(e) =>
                    setDraft({ ...draft, vlan: { ...draft.vlan, guestSubnet: e.target.value } })
                  }
                />
              </div>
              <div className="form-field">
                <label className="form-label">FreeRADIUS IP / CoA порт</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input mono"
                    value={draft.vlan.radiusServerIp}
                    onChange={(e) =>
                      setDraft({ ...draft, vlan: { ...draft.vlan, radiusServerIp: e.target.value } })
                    }
                  />
                  <input
                    type="number"
                    className="input mono"
                    style={{ width: 92 }}
                    value={draft.vlan.coaPort}
                    onChange={(e) =>
                      setDraft({ ...draft, vlan: { ...draft.vlan, coaPort: Number(e.target.value) } })
                    }
                  />
                </div>
              </div>
            </div>

            <div className="toggle-row">
              <div>
                <div className="toggle-title">L2 Client Isolation (Bridge Horizon)</div>
                <div className="toggle-sub">Гости не видят друг друга (защита от сканирования и ARP-спуфинга)</div>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={draft.vlan.l2ClientIsolation}
                  onChange={(e) =>
                    setDraft({ ...draft, vlan: { ...draft.vlan, l2ClientIsolation: e.target.checked } })
                  }
                />
                <span className="switch-slider" />
              </label>
            </div>
          </div>
        </div>
      )}

      {subTab === 'lists' && (
        <div className="grid-2">
          <div>
            <h3 className="card-title" style={{ marginBottom: 4 }}>
              Walled Garden («Белый список» до входа)
            </h3>
            <p className="card-desc" style={{ marginBottom: 14 }}>
              Домены, доступные гостю до авторизации (домен портала, eGov, городские сервисы).
            </p>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input
                className="input mono"
                placeholder="*.egov.kz или site.kz"
                value={newWgHost}
                onChange={(e) => setNewWgHost(e.target.value)}
              />
              <input
                className="input"
                placeholder="Комментарий"
                value={newWgComment}
                onChange={(e) => setNewWgComment(e.target.value)}
              />
              <button className="btn btn-dark" onClick={addWalledGarden}>
                <Plus size={15} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {draft.walledGarden.map((rule) => (
                <div key={rule.id} className="toggle-row">
                  <div>
                    <div className="toggle-title mono">{rule.dstHost}</div>
                    <div className="toggle-sub">{rule.comment}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            walledGarden: draft.walledGarden.map((r) =>
                              r.id === rule.id ? { ...r, enabled: e.target.checked } : r
                            ),
                          })
                        }
                      />
                      <span className="switch-slider" />
                    </label>
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          walledGarden: draft.walledGarden.filter((r) => r.id !== rule.id),
                        })
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="card-title" style={{ marginBottom: 4 }}>
              Чёрный список (DNS / Firewall блокировка)
            </h3>
            <p className="card-desc" style={{ marginBottom: 14 }}>
              Блокировка торрентов, фишинга и нежелательных ресурсов на уровне маршрутизатора.
            </p>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input
                className="input mono"
                placeholder="example-torrent.org"
                value={newBlDomain}
                onChange={(e) => setNewBlDomain(e.target.value)}
              />
              <select
                className="select"
                style={{ maxWidth: 185 }}
                value={newBlCategory}
                onChange={(e) => setNewBlCategory(e.target.value as BlacklistRule['category'])}
              >
                <option value="Торренты / P2P">Торренты / P2P</option>
                <option value="Фишинг / Вредоносные">Фишинг / Вредоносные</option>
                <option value="Нежелательный контент">Нежелательный контент</option>
                <option value="Другое">Другое</option>
              </select>
              <button className="btn btn-dark" onClick={addBlacklist}>
                <Plus size={15} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {draft.blacklist.map((rule) => (
                <div key={rule.id} className="toggle-row">
                  <div>
                    <div className="toggle-title mono">{rule.domain}</div>
                    <div className="toggle-sub">{rule.category}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            blacklist: draft.blacklist.map((r) =>
                              r.id === rule.id ? { ...r, enabled: e.target.checked } : r
                            ),
                          })
                        }
                      />
                      <span className="switch-slider" />
                    </label>
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          blacklist: draft.blacklist.filter((r) => r.id !== rule.id),
                        })
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'portal' && (
        <div className="grid-main-aside">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h3 className="card-title">Настройки Captive Portal и медиа-блока</h3>
            <div className="form-grid">
              <div className="form-field full">
                <label className="form-label">Заголовок портала</label>
                <input
                  className="input"
                  value={draft.portal.title}
                  onChange={(e) =>
                    setDraft({ ...draft, portal: { ...draft.portal, title: e.target.value } })
                  }
                />
              </div>
              <div className="form-field full">
                <label className="form-label">Текст промо-баннера / ролика</label>
                <input
                  className="input"
                  value={draft.portal.promoTitle}
                  onChange={(e) =>
                    setDraft({ ...draft, portal: { ...draft.portal, promoTitle: e.target.value } })
                  }
                />
              </div>
              <div className="form-field">
                <label className="form-label">Длительность промо (5–10 сек)</label>
                <input
                  type="number"
                  min={0}
                  max={15}
                  className="input mono"
                  value={draft.portal.promoDurationSec}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      portal: { ...draft.portal, promoDurationSec: Number(e.target.value) },
                    })
                  }
                />
              </div>
              <div className="form-field">
                <label className="form-label">Эффективность медиа (CTR)</label>
                <div className="input" style={{ background: 'var(--bg-subtle)', fontWeight: 600 }}>
                  {draft.portal.impressions.toLocaleString('ru-RU')} показов · {draft.portal.clicks.toLocaleString('ru-RU')} кликов ({ctr}%)
                </div>
              </div>
            </div>

            <div className="toggle-row">
              <div>
                <div className="toggle-title">Вход через eGov Mobile QR (Smart Bridge)</div>
                <div className="toggle-sub">Доп. опция с фиксацией ИИН (по КП utel.cc)</div>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={draft.portal.egovOptionEnabled}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      portal: { ...draft.portal, egovOptionEnabled: e.target.checked },
                    })
                  }
                />
                <span className="switch-slider" />
              </label>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {(
                [
                  ['showPosterBtn', 'Кнопка «Афиша»'],
                  ['showMapBtn', 'Кнопка «Карта»'],
                  ['showServicesBtn', 'Кнопка «Сервисы»'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-subtle)',
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={draft.portal[key]}
                    onChange={(e) =>
                      setDraft({ ...draft, portal: { ...draft.portal, [key]: e.target.checked } })
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <div>
            <div style={{ textAlign: 'center', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 10 }}>
              ЖИВОЙ ПРЕДПРОСМОТР (iOS CNA / ANDROID)
            </div>
            <div className="phone-preview">
              <div className="phone-status-bar">
                <span>9:41</span>
                <span>Wi-Fi · LTE</span>
              </div>
              <div className="phone-url-bar">https://{device.portalDomain}</div>
              <div className="phone-body">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700 }}>{draft.portal.title}</span>
                  <span className="badge badge-warning" style={{ fontSize: 10 }}>FREE</span>
                </div>
                <div className="phone-banner">
                  <div className="phone-promo-tag">
                    <Play size={9} style={{ verticalAlign: -1, marginRight: 3 }} />
                    ПРОМО · {draft.portal.promoDurationSec}с
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.35 }}>
                    {draft.portal.promoTitle}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Вход в интернет по закону РК (Приказ № 322/НҚ)
                </div>
                <div
                  className="mono"
                  style={{
                    border: '1px solid var(--border-strong)',
                    borderRadius: 7,
                    padding: '7px 10px',
                    fontSize: 12,
                    color: 'var(--text-muted)',
                  }}
                >
                  +7 (700) ___ - __ - __
                </div>
                <div className="phone-cta">Получить SMS-код</div>
                {draft.portal.egovOptionEnabled && (
                  <div className="phone-egov">Войти через eGov QR</div>
                )}
                <div className="phone-footer-btns">
                  {draft.portal.showPosterBtn && <div className="phone-footer-btn">Афиша</div>}
                  {draft.portal.showMapBtn && <div className="phone-footer-btn">Карта</div>}
                  {draft.portal.showServicesBtn && <div className="phone-footer-btn">Сервисы</div>}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'script' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 className="card-title">Скрипт RouterOS v7 (.rsc)</h3>
              <p className="card-desc">
                Автоматически генерируется из параметров выше или переносится из чата ИИ-инженера OpenRouter.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-secondary btn-sm" onClick={copyScript}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? 'Скопировано' : 'Копировать'}
              </button>
              <button className="btn btn-secondary btn-sm" onClick={downloadScript}>
                <Download size={14} />
                Скачать .rsc
              </button>
            </div>
          </div>

          <textarea
            id="routeros-script-editor"
            className="textarea code-editor"
            value={draft.rawScript}
            onChange={(e) => setDraft({ ...draft, rawScript: e.target.value })}
          />
        </div>
      )}
    </div>
  );
}

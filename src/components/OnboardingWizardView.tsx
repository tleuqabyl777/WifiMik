import { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  Coffee,
  Copy,
  CreditCard,
  Lightbulb,
  Network,
  Play,
  Plus,
  Router,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Terminal,
  Trees,
  Wand2,
} from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../i18n';
import type {
  EquipmentRole,
  EquipmentVendor,
  MikroTikDevice,
  OpenRouterSettings,
  ProvisionScenario,
  ProvisionScriptResponse,
  PublicTenant,
  SmsLedger,
  WalledGardenRule,
  WifiAccessMode,
} from '../types';

export interface OnboardingWizardViewProps {
  devices: MikroTikDevice[];
  selectedDevice: MikroTikDevice | undefined;
  tenant: PublicTenant;
  smsLedger: SmsLedger;
  openrouter: OpenRouterSettings;
  onSelectDevice: (id: string) => void;
  onRefreshState: () => Promise<void>;
  onNavigate: (tab: 'monitoring' | 'devices' | 'config' | 'audit' | 'alerts' | 'billing' | 'ai') => void;
  onToast: (msg: string, isError?: boolean) => void;
}

interface ScenarioPresetMeta {
  id: ProvisionScenario;
  titleKey: 'wizard.scenarioCafe' | 'wizard.scenarioPark' | 'wizard.scenarioMall' | 'wizard.scenarioOffice';
  icon: typeof Coffee;
  downMbps: number;
  upMbps: number;
  sessionMin: number;
  vlanId: number;
  portalTitle: string;
  promoTitle: string;
  desc: string;
}

const SCENARIOS: ScenarioPresetMeta[] = [
  {
    id: 'cafe',
    titleKey: 'wizard.scenarioCafe',
    icon: Coffee,
    downMbps: 15,
    upMbps: 10,
    sessionMin: 180,
    vlanId: 100,
    portalTitle: 'Free Wi-Fi · Кафе и Ресторан',
    promoTitle: 'Скидка 10% на десерт при заказе с кофе сегодня!',
    desc: 'Оптимально для гостей за столиками: 15/10 Мбит/с, сессия 3 часа, защита от торрентов.',
  },
  {
    id: 'park',
    titleKey: 'wizard.scenarioPark',
    icon: Trees,
    downMbps: 10,
    upMbps: 5,
    sessionMin: 120,
    vlanId: 110,
    portalTitle: 'Free Wi-Fi · Парк и Набережная',
    promoTitle: 'Городская афиша и карта маршрутов парка',
    desc: 'Высокая плотность подключений на улице: 10/5 Мбит/с, строгий QoS и L2-изоляция.',
  },
  {
    id: 'mall',
    titleKey: 'wizard.scenarioMall',
    icon: ShoppingBag,
    downMbps: 20,
    upMbps: 10,
    sessionMin: 240,
    vlanId: 120,
    portalTitle: 'Free Wi-Fi · ТРЦ и Бизнес-центр',
    promoTitle: 'Новые акции и навигация по этажам торгового центра',
    desc: 'Быстрый роуминг между AP: 20/10 Мбит/с, сессия 4 часа, рекламный медиа-блок.',
  },
  {
    id: 'office',
    titleKey: 'wizard.scenarioOffice',
    icon: Building2,
    downMbps: 30,
    upMbps: 20,
    sessionMin: 720,
    vlanId: 130,
    portalTitle: 'Guest Wi-Fi · Офис и Гостиница',
    promoTitle: 'Добро пожаловать! Высокоскоростной гостевой Wi-Fi',
    desc: 'Комфорт для видеозвонков и гостей отеля: 30/20 Мбит/с, сессия 12 часов, полная изоляция от корп. сети.',
  },
];

interface AccessModePreset {
  id: WifiAccessMode;
  titleKey: 'wizard.modeFreeSms' | 'wizard.modeEgovOsms' | 'wizard.modePaid' | 'wizard.modeHybrid';
  desc: string;
  walledGardenHosts: string[];
  badge: string;
  paidTariffKzt?: number;
  paidDurationHours?: number;
  freePromoMinutes?: number;
  osmsWalledGardenEnabled?: boolean;
}

const ACCESS_MODES: AccessModePreset[] = [
  {
    id: 'free_sms',
    titleKey: 'wizard.modeFreeSms',
    desc: 'Классический бесплатный Wi-Fi с SMS-авторизацией по Приказу № 322/НҚ РК (25 ₸ / SMS).',
    walledGardenHosts: ['utel.cc', '*.utel.cc'],
    badge: '322/НҚ',
  },
  {
    id: 'free_egov_osms',
    titleKey: 'wizard.modeEgovOsms',
    desc: 'Вход через eGov Mobile QR без затрат на SMS + бесплатный доступ к egov.kz и ОСМС (fms.kz).',
    walledGardenHosts: ['egov.kz', '*.egov.kz', 'fms.kz', '*.fms.kz'],
    badge: 'eGov + ОСМС',
    osmsWalledGardenEnabled: true,
  },
  {
    id: 'paid_portal',
    titleKey: 'wizard.modePaid',
    desc: 'Монетизация гостевого Wi-Fi: оплата картами через Freedom Pay и Банк ЦентрКредит (БЦК).',
    walledGardenHosts: ['freedompay.kz', 'api.freedompay.kz', 'bcc.kz', 'epay.bcc.kz'],
    badge: 'Freedom Pay / БЦК',
    paidTariffKzt: 500,
    paidDurationHours: 24,
  },
  {
    id: 'hybrid_freemium',
    titleKey: 'wizard.modeHybrid',
    desc: '30 мин бесплатно за просмотр промо + безлимитный VIP-тариф через Freedom Pay / БЦК и eGov/ОСМС.',
    walledGardenHosts: ['egov.kz', 'fms.kz', 'freedompay.kz', 'bcc.kz'],
    badge: 'Промо + VIP',
    paidTariffKzt: 500,
    paidDurationHours: 24,
    freePromoMinutes: 30,
    osmsWalledGardenEnabled: true,
  },
];

const WIZARD_VENDORS: Array<{
  id: EquipmentVendor;
  label: string;
  role: EquipmentRole;
  sampleName: string;
}> = [
  { id: 'ubiquiti', label: 'Ubiquiti UniFi', role: 'ap', sampleName: 'UniFi U6 Pro' },
  { id: 'tplink_omada', label: 'TP-Link Omada', role: 'ap', sampleName: 'TP-Link EAP650' },
  { id: 'ruijie', label: 'Ruijie / Reyee', role: 'ap', sampleName: 'Ruijie RAP2260' },
  { id: 'keenetic', label: 'Keenetic', role: 'ap', sampleName: 'Keenetic ТД' },
  { id: 'cisco_aruba', label: 'Cisco / Aruba', role: 'ap', sampleName: 'Aruba AP-505' },
  { id: 'poe_switch', label: 'PoE-коммутатор', role: 'switch', sampleName: 'PoE Switch L2' },
  { id: 'cctv_pos', label: 'Камеры / Кассы', role: 'cctv_pos', sampleName: 'Касса / CCTV' },
];

export function OnboardingWizardView({
  devices,
  selectedDevice,
  tenant,
  smsLedger,
  openrouter,
  onSelectDevice,
  onRefreshState,
  onNavigate,
  onToast,
}: OnboardingWizardViewProps) {
  const { t } = useI18n();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [scenario, setScenario] = useState<ProvisionScenario>('cafe');
  const [accessMode, setAccessMode] = useState<WifiAccessMode>(
    selectedDevice?.config.hotspot.accessMode || 'free_egov_osms'
  );
  const [paidTariffKzt, setPaidTariffKzt] = useState<number>(
    selectedDevice?.config.hotspot.paidTariffKzt ?? 500
  );
  const [bindTab, setBindTab] = useState<'terminal' | 'form'>('terminal');

  // Provisioning script state
  const [provision, setProvision] = useState<ProvisionScriptResponse | null>(null);
  const [loadingScript, setLoadingScript] = useState(false);
  const [applyingPreset, setApplyingPreset] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [showFullRsc, setShowFullRsc] = useState(false);

  // Step 2 Non-MikroTik Equipment Advisor state
  const [eqVendor, setEqVendor] = useState<EquipmentVendor>('ubiquiti');
  const [eqRole, setEqRole] = useState<EquipmentRole>('ap');
  const [eqHints, setEqHints] = useState<string[]>([]);
  const [loadingEqHints, setLoadingEqHints] = useState(false);
  const [addingEq, setAddingEq] = useState(false);

  // Quick device bind form
  const [newDevName, setNewDevName] = useState('');
  const [newDevHost, setNewDevHost] = useState('10.14.2.1');
  const [newDevUser, setNewDevUser] = useState('admin-utel');
  const [newDevPass, setNewDevPass] = useState('');
  const [newDevMode, setNewDevMode] = useState<'demo' | 'live'>('demo');
  const [bindingDev, setBindingDev] = useState(false);

  // Step 3 branding & compliance
  const activePreset = SCENARIOS.find((s) => s.id === scenario) || SCENARIOS[0];
  const activeAccessPreset = ACCESS_MODES.find((m) => m.id === accessMode) || ACCESS_MODES[0];
  const [portalTitle, setPortalTitle] = useState(
    selectedDevice?.config.portal.title || activePreset.portalTitle
  );
  const [promoTitle, setPromoTitle] = useState(
    selectedDevice?.config.portal.promoTitle || activePreset.promoTitle
  );
  const [speedMbps, setSpeedMbps] = useState(
    selectedDevice?.config.hotspot.rateLimitDownMbps || activePreset.downMbps
  );
  const [egovEnabled, setEgovEnabled] = useState(
    selectedDevice?.config.portal.egovOptionEnabled ?? true
  );
  const [savingBranding, setSavingBranding] = useState(false);

  const handleSelectScenario = (next: ProvisionScenario) => {
    setScenario(next);
    const preset = SCENARIOS.find((s) => s.id === next);
    if (preset) {
      setPortalTitle(preset.portalTitle);
      setPromoTitle(preset.promoTitle);
      setSpeedMbps(preset.downMbps);
    }
  };

  const handleSelectAccessMode = (next: WifiAccessMode) => {
    setAccessMode(next);
    if (next === 'free_egov_osms' || next === 'hybrid_freemium') {
      setEgovEnabled(true);
    }
  };

  useEffect(() => {
    if (step !== 2 || !selectedDevice) return;
    let cancelled = false;
    setLoadingScript(true);
    api
      .getProvisionScript(selectedDevice.id, scenario, false, accessMode)
      .then((res) => {
        if (!cancelled) setProvision(res);
      })
      .catch(() => {
        if (!cancelled) setProvision(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingScript(false);
      });
    return () => {
      cancelled = true;
    };
  }, [step, selectedDevice?.id, scenario, accessMode]);

  useEffect(() => {
    if (step !== 2) return;
    let cancelled = false;
    setLoadingEqHints(true);
    api
      .previewEquipmentHints({
        vendor: eqVendor,
        role: eqRole,
        guestVlanId: activePreset.vlanId,
        mgmtVlanId: selectedDevice?.config.vlan.mgmtVlanId ?? 10,
      })
      .then((res) => {
        if (!cancelled) setEqHints(res.hints);
      })
      .catch(() => {
        if (!cancelled) setEqHints([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingEqHints(false);
      });
    return () => {
      cancelled = true;
    };
  }, [step, eqVendor, eqRole, activePreset.vlanId, selectedDevice?.config.vlan.mgmtVlanId]);

  const handleQuickAddEquipment = async () => {
    if (!selectedDevice) {
      onToast('Сначала привяжите устройство MikroTik.', true);
      return;
    }
    const vendorMeta = WIZARD_VENDORS.find((v) => v.id === eqVendor);
    setAddingEq(true);
    try {
      await api.addEquipment(selectedDevice.id, {
        vendor: eqVendor,
        name: vendorMeta?.sampleName || eqVendor,
        role: eqRole,
        vlanId: eqRole === 'cctv_pos' ? selectedDevice.config.vlan.mgmtVlanId : activePreset.vlanId,
      });
      await onRefreshState();
      onToast(`Оборудование «${vendorMeta?.label || eqVendor}» добавлено к «${selectedDevice.name}»!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setAddingEq(false);
    }
  };

  const fallbackOneLiner = `/tool fetch url="https://${tenant.domain || 'panel.utel.cc'}/provision/${scenario}.rsc" mode=https dst-path=utel-setup.rsc; /import utel-setup.rsc`;
  const terminalCommand = provision?.oneLiner || fallbackOneLiner;

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(terminalCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2000);
      onToast(t('common.copied'));
    } catch {
      onToast('Не удалось скопировать команду', true);
    }
  };

  const handleApplyPresetToDevice = async () => {
    if (!selectedDevice) {
      onToast('Сначала привяжите устройство MikroTik.', true);
      return;
    }
    setApplyingPreset(true);
    try {
      const res = await api.getProvisionScript(selectedDevice.id, scenario, true, accessMode);
      setProvision(res);
      await onRefreshState();
      onToast(
        `Пресет «${t(activePreset.titleKey)}» (${t(activeAccessPreset.titleKey)}) применён к «${selectedDevice.name}».`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setApplyingPreset(false);
    }
  };

  const handleQuickBind = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDevName.trim() || !newDevHost.trim()) {
      onToast('Укажите название объекта и IP-адрес MikroTik.', true);
      return;
    }
    setBindingDev(true);
    try {
      const res = await api.addDevice({
        name: newDevName.trim(),
        location: tenant.name,
        architecture: 'hardware',
        model: 'MikroTik RouterOS v7',
        host: newDevHost.trim(),
        port: 443,
        protocol: 'https',
        username: newDevUser.trim() || 'admin',
        password: newDevPass,
        mode: newDevMode,
        portalDomain: tenant.domain || 'wifi.utel.cc',
        guestVlanId: activePreset.vlanId,
        mgmtVlanId: 10,
        egovOptionEnabled: egovEnabled,
      });
      await onRefreshState();
      onSelectDevice(res.device.id);
      setNewDevName('');
      setNewDevPass('');
      setBindTab('terminal');
      onToast(`MikroTik «${res.device.name}» привязан!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('common.error'), true);
    } finally {
      setBindingDev(false);
    }
  };

  const handleSaveBrandingAndNext = async () => {
    if (selectedDevice) {
      setSavingBranding(true);
      try {
        const existingWg = selectedDevice.config.walledGarden || [];
        const existingHosts = new Set(existingWg.map((w) => w.dstHost.toLowerCase()));
        const extraWg: WalledGardenRule[] = [];
        for (const host of activeAccessPreset.walledGardenHosts) {
          if (!existingHosts.has(host.toLowerCase())) {
            extraWg.push({
              id: `wg-mode-${host.replace(/[^a-z0-9]/gi, '-')}`,
              dstHost: host,
              comment: `Auto: ${activeAccessPreset.badge}`,
              enabled: true,
            });
          }
        }

        await api.updateConfig(
          selectedDevice.id,
          {
            hotspot: {
              ...selectedDevice.config.hotspot,
              rateLimitDownMbps: speedMbps,
              rateLimitUpMbps: Math.max(5, Math.round(speedMbps * 0.6)),
              sessionTimeoutMin: activePreset.sessionMin,
              autoLoginDisabled: true,
              accessMode,
              paidTariffKzt:
                accessMode === 'paid_portal' || accessMode === 'hybrid_freemium'
                  ? paidTariffKzt
                  : undefined,
              paidDurationHours: activeAccessPreset.paidDurationHours,
              freePromoMinutes: activeAccessPreset.freePromoMinutes,
              osmsWalledGardenEnabled: Boolean(activeAccessPreset.osmsWalledGardenEnabled),
            },
            walledGarden: [...existingWg, ...extraWg],
            portal: {
              ...selectedDevice.config.portal,
              title: portalTitle.trim() || activePreset.portalTitle,
              promoTitle: promoTitle.trim() || activePreset.promoTitle,
              egovOptionEnabled: egovEnabled,
            },
          },
          'all',
          true
        );
        await onRefreshState();
        onToast(
          `Режим «${t(activeAccessPreset.titleKey)}», Walled Garden и QoS (${speedMbps} Мбит/с) сохранены!`,
        );
      } catch (err) {
        onToast(err instanceof Error ? err.message : t('common.error'), true);
      } finally {
        setSavingBranding(false);
      }
    }
    setStep(4);
  };

  const stepsMeta = [
    { num: 1 as const, label: t('wizard.step1') },
    { num: 2 as const, label: t('wizard.step2') },
    { num: 3 as const, label: t('wizard.step3') },
    { num: 4 as const, label: t('wizard.step4') },
  ];

  const isMikrotikReady = devices.length > 0;
  const isBalanceReady = tenant.balanceKzt > 0 || smsLedger.balanceKzt > 0;
  const isAlertsReady = Boolean(
    tenant.alertSettings.hasTelegramBotToken ||
      tenant.alertSettings.telegramChatId ||
      tenant.alertSettings.webhookUrl
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Stepper Header */}
      <section className="card">
        <div className="card-header" style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="brand-mark" style={{ width: 34, height: 34 }}>
              <Wand2 size={18} />
            </div>
            <div>
              <h2 className="card-title">{t('wizard.title')}</h2>
              <p className="card-desc">{t('wizard.subtitle')}</p>
            </div>
          </div>
          <span className="badge badge-warning">Шаг {step} / 4</span>
        </div>

        <div className="wizard-stepper">
          {stepsMeta.map((s) => {
            const isActive = step === s.num;
            const isDone = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                className={`wizard-step-btn ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}`}
                onClick={() => setStep(s.num)}
              >
                <span className="wizard-step-num">
                  {isDone ? <Check size={13} /> : s.num}
                </span>
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* STEP 1: Scenario Picker */}
      {step === 1 && (
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">{t('wizard.step1')}</h3>
              <p className="card-desc">
                Выберите тип вашей площадки — мы автоматически подберём оптимальный QoS, таймаут сессии, VLAN-изоляцию и шаблон Captive Portal по Приказу № 322/НҚ РК.
              </p>
            </div>
          </div>

          <div className="wizard-scenario-grid">
            {SCENARIOS.map((item) => {
              const Icon = item.icon;
              const selected = scenario === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`wizard-scenario-card ${selected ? 'selected' : ''}`}
                  onClick={() => handleSelectScenario(item.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                    <div className={`wizard-scenario-icon ${selected ? 'selected' : ''}`}>
                      <Icon size={20} />
                    </div>
                    {selected && <span className="badge badge-warning">Выбрано</span>}
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {t(item.titleKey)}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    {item.desc}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto', paddingTop: 6 }}>
                    <span className="badge badge-neutral">
                      QoS {item.downMbps}/{item.upMbps}M
                    </span>
                    <span className="badge badge-neutral">
                      Сессия {item.sessionMin} мин
                    </span>
                    <span className="badge badge-info">VLAN {item.vlanId}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 1-Click Wi-Fi Access Mode Picker */}
          <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ marginBottom: 12 }}>
              <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                Режим раздачи Wi-Fi (настройка Walled Garden и тарифов в 1 клик)
              </h4>
              <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--text-muted)' }}>
                Выберите модель доступа — система автоматически откроет нужные домены (<span className="mono">egov.kz</span>, <span className="mono">fms.kz</span> ОСМС, <span className="mono">freedompay.kz</span>, <span className="mono">bcc.kz</span>) без ручной настройки RouterOS.
              </p>
            </div>

            <div className="wizard-scenario-grid">
              {ACCESS_MODES.map((mode) => {
                const selected = accessMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    className={`wizard-scenario-card ${selected ? 'selected' : ''}`}
                    onClick={() => handleSelectAccessMode(mode.id)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                      <span className={`badge ${selected ? 'badge-warning' : 'badge-neutral'}`}>
                        {mode.badge}
                      </span>
                      {selected && <CheckCircle2 size={16} color="var(--brand)" />}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                      {t(mode.titleKey)}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                      {mode.desc}
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--info)', marginTop: 'auto', paddingTop: 4 }}>
                      WG: {mode.walledGardenHosts.join(', ')}
                    </div>
                  </button>
                );
              })}
            </div>

            {(accessMode === 'paid_portal' || accessMode === 'hybrid_freemium') && (
              <div
                className="toggle-row"
                style={{ marginTop: 12, background: 'var(--warning-soft)', borderColor: 'var(--brand)' }}
              >
                <div>
                  <div className="toggle-title">Стоимость платного VIP-доступа (24 часа)</div>
                  <div className="toggle-sub">
                    Оплата через Freedom Pay / Банк ЦентрКредит (БЦК) прямо на Captive Portal
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="number"
                    min={100}
                    step={100}
                    className="input mono"
                    style={{ width: 110 }}
                    value={paidTariffKzt}
                    onChange={(e) => setPaidTariffKzt(Number(e.target.value))}
                  />
                  <span style={{ fontWeight: 700 }}>₸</span>
                </div>
              </div>
            )}
          </div>

          <div className="wizard-footer">
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Шаблон: <strong>{t(activePreset.titleKey)}</strong> · Режим: <strong>{t(activeAccessPreset.titleKey)}</strong> · Приказ № 322/НҚ включён.
            </div>
            <button
              id="wizard-next-1"
              type="button"
              className="btn btn-primary"
              onClick={() => setStep(2)}
            >
              {t('wizard.nextStep')} →
            </button>
          </div>
        </section>
      )}

      {/* STEP 2: 1-Click MikroTik Provisioning */}
      {step === 2 && (
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">{t('wizard.step2')}</h3>
              <p className="card-desc">
                Просто скопируйте одну команду в <strong>WinBox → New Terminal</strong> на вашем MikroTik или привяжите роутер через форму.
              </p>
            </div>
            <div className="tabs-bar" style={{ borderBottom: 'none', paddingBottom: 0 }}>
              <button
                type="button"
                className={`tab-btn ${bindTab === 'terminal' ? 'active' : ''}`}
                onClick={() => setBindTab('terminal')}
              >
                <Terminal size={14} />
                Команда в 1 клик
              </button>
              <button
                type="button"
                className={`tab-btn ${bindTab === 'form' ? 'active' : ''}`}
                onClick={() => setBindTab('form')}
              >
                <Plus size={14} />
                Добавить новый MikroTik
              </button>
            </div>
          </div>

          {bindTab === 'terminal' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {selectedDevice ? (
                <div className="toggle-row">
                  <div>
                    <div className="toggle-title">
                      Выбранный роутер: {selectedDevice.name}
                    </div>
                    <div className="toggle-sub">
                      {selectedDevice.model} · <span className="mono">{selectedDevice.host}</span> · Пресет: <strong>{t(activePreset.titleKey)}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-dark btn-sm"
                    disabled={applyingPreset}
                    onClick={handleApplyPresetToDevice}
                  >
                    <Sparkles size={13} />
                    {applyingPreset ? 'Применение...' : 'Применить пресет на роутер'}
                  </button>
                </div>
              ) : (
                <div className="toggle-row" style={{ borderColor: 'var(--brand)', background: 'var(--warning-soft)' }}>
                  <div>
                    <div className="toggle-title">Пока нет привязанных устройств</div>
                    <div className="toggle-sub">
                      Перейдите на вкладку «Добавить новый MikroTik» или используйте универсальную команду ниже.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setBindTab('form')}
                  >
                    <Plus size={13} />
                    Добавить MikroTik
                  </button>
                </div>
              )}

              <div className="wizard-terminal-box">
                <div className="wizard-terminal-header">
                  <span className="mono" style={{ fontSize: 12, color: '#94a3b8' }}>
                    WinBox → New Terminal (RouterOS v7)
                  </span>
                  <button
                    id="wizard-copy-cmd"
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleCopyCommand}
                  >
                    {copiedCmd ? <Check size={13} /> : <Copy size={13} />}
                    {copiedCmd ? t('common.copied') : t('wizard.copyCommand')}
                  </button>
                </div>
                <pre className="wizard-terminal-code">
                  {loadingScript ? '# Генерация команды RouterOS v7...' : terminalCommand}
                </pre>
              </div>

              {provision?.rscScript && (
                <div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowFullRsc((prev) => !prev)}
                  >
                    {showFullRsc ? 'Скрыть полный скрипт .rsc' : 'Показать полный скрипт .rsc'}
                  </button>
                  {showFullRsc && (
                    <textarea
                      className="textarea code-editor"
                      style={{ marginTop: 10, minHeight: 220 }}
                      readOnly
                      value={provision.rscScript}
                    />
                  )}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleQuickBind} className="form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="wiz-dev-name">
                  Название объекта / роутера *
                </label>
                <input
                  id="wiz-dev-name"
                  className="input"
                  placeholder="Например: Кофейня Aroma · hEX S"
                  value={newDevName}
                  onChange={(e) => setNewDevName(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="wiz-dev-host">
                  IP-адрес или WireGuard IP *
                </label>
                <input
                  id="wiz-dev-host"
                  className="input mono"
                  value={newDevHost}
                  onChange={(e) => setNewDevHost(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="wiz-dev-user">
                  Логин RouterOS
                </label>
                <input
                  id="wiz-dev-user"
                  className="input mono"
                  value={newDevUser}
                  onChange={(e) => setNewDevUser(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="wiz-dev-pass">
                  Пароль RouterOS
                </label>
                <input
                  id="wiz-dev-pass"
                  type="password"
                  className="input"
                  placeholder="••••••••"
                  value={newDevPass}
                  onChange={(e) => setNewDevPass(e.target.value)}
                />
              </div>
              <div className="form-field full">
                <label className="form-label" htmlFor="wiz-dev-mode">
                  Режим подключения
                </label>
                <select
                  id="wiz-dev-mode"
                  className="select"
                  value={newDevMode}
                  onChange={(e) => setNewDevMode(e.target.value as 'demo' | 'live')}
                >
                  <option value="demo">Демо-режим (безопасная проверка без реального роутера)</option>
                  <option value="live">Live REST API (реальный MikroTik RouterOS v7)</option>
                </select>
              </div>
              <div className="form-field full" style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary" disabled={bindingDev}>
                  <Router size={15} />
                  {bindingDev ? 'Привязка...' : t('devices.bindDevice')}
                </button>
              </div>
            </form>
          )}

          {/* Non-MikroTik Equipment Smart Advisor (Step 2) */}
          <div
            style={{
              marginTop: 22,
              paddingTop: 18,
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Network size={16} color="var(--brand)" />
                  {t('wizard.equipmentTitle')} (UniFi, TP-Link Omada, Ruijie, Keenetic, PoE, Камеры/Кассы)
                </h4>
                <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Нажмите на ваше оборудование — сразу покажем, в какой порт и VLAN подключить его к MikroTik.
                </p>
              </div>
              <span className="badge badge-info mono">
                Guest VLAN {activePreset.vlanId}
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {WIZARD_VENDORS.map((v) => {
                const selected = eqVendor === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    className={`btn btn-sm ${selected ? 'btn-dark' : 'btn-secondary'}`}
                    onClick={() => {
                      setEqVendor(v.id);
                      setEqRole(v.role);
                    }}
                  >
                    {v.label}
                  </button>
                );
              })}
            </div>

            <div
              style={{
                padding: 14,
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700 }}>
                <Lightbulb size={15} color="var(--brand)" />
                Пошаговая инструкция подключения ({WIZARD_VENDORS.find((v) => v.id === eqVendor)?.label})
              </div>
              {loadingEqHints ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Загружаем подсказки...</div>
              ) : (
                <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {eqHints.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ol>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={addingEq || !selectedDevice}
                  onClick={() => void handleQuickAddEquipment()}
                >
                  <Plus size={13} />
                  {addingEq ? 'Сохранение...' : t('wizard.addEquipment')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onNavigate('ai')}
                >
                  <Bot size={13} />
                  Спросить ИИ-инженера про это устройство
                </button>
              </div>
            </div>
          </div>

          <div className="wizard-footer">
            <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>
              ← {t('wizard.prevStep')}
            </button>
            <button
              id="wizard-next-2"
              type="button"
              className="btn btn-primary"
              onClick={() => setStep(3)}
            >
              {t('wizard.nextStep')} →
            </button>
          </div>
        </section>
      )}

      {/* STEP 3: Captive Portal Branding & Law Compliance */}
      {step === 3 && (
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">{t('wizard.step3')}</h3>
              <p className="card-desc">
                Настройте внешний вид приветственного экрана Wi-Fi, лимит скорости на гостя и способы входа по Приказу № 322/НҚ РК.
              </p>
            </div>
          </div>

          <div className="grid-main-aside">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-field">
                <label className="form-label" htmlFor="wiz-portal-title">
                  Название Wi-Fi сети / Заголовок портала
                </label>
                <input
                  id="wiz-portal-title"
                  className="input"
                  value={portalTitle}
                  onChange={(e) => setPortalTitle(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="wiz-promo-title">
                  Текст промо-баннера для гостей
                </label>
                <input
                  id="wiz-promo-title"
                  className="input"
                  value={promoTitle}
                  onChange={(e) => setPromoTitle(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="wiz-speed-slider">
                  Ограничение скорости на 1 гостя: <strong className="mono">{speedMbps} Мбит/с</strong>
                </label>
                <input
                  id="wiz-speed-slider"
                  type="range"
                  min={2}
                  max={100}
                  step={1}
                  value={speedMbps}
                  onChange={(e) => setSpeedMbps(Number(e.target.value))}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-muted)' }}>
                  <span>2 Мбит/с (эконом)</span>
                  <span>15 Мбит/с (оптимум)</span>
                  <span>100 Мбит/с (максимум)</span>
                </div>
              </div>

              <div className="toggle-row">
                <div>
                  <div className="toggle-title">Вход через eGov Mobile QR (Smart Bridge)</div>
                  <div className="toggle-sub">
                    Гость может авторизоваться без SMS-затрат, отсканировав QR-код в eGov
                  </div>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={egovEnabled}
                    onChange={(e) => setEgovEnabled(e.target.checked)}
                  />
                  <span className="switch-slider" />
                </label>
              </div>

              <div className="toggle-row">
                <div>
                  <div className="toggle-title">Соответствие Приказу № 322/НҚ РК</div>
                  <div className="toggle-sub">
                    Запрет автовхода (mac-cookie выкл.) и журналирование сессий активны автоматически
                  </div>
                </div>
                <span className="badge badge-success">
                  <ShieldCheck size={12} />
                  Включено
                </span>
              </div>
            </div>

            <div>
              <div style={{ textAlign: 'center', fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 10 }}>
                ЖИВОЙ ПРЕДПРОСМОТР НА СМАРТФОНЕ
              </div>
              <div className="phone-preview">
                <div className="phone-status-bar">
                  <span>9:41</span>
                  <span>Wi-Fi · {speedMbps}M</span>
                </div>
                <div className="phone-url-bar">
                  https://{selectedDevice?.portalDomain || tenant.domain || 'wifi.utel.cc'}
                </div>
                <div className="phone-body">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700 }}>{portalTitle}</span>
                    <span className="badge badge-warning" style={{ fontSize: 10 }}>FREE</span>
                  </div>
                  <div className="phone-banner">
                    <div className="phone-promo-tag">
                      <Play size={9} style={{ verticalAlign: -1, marginRight: 3 }} />
                      ПРОМО · 5с
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.35 }}>
                      {promoTitle}
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Идентификация по закону РК (Приказ № 322/НҚ)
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
                  {egovEnabled && (
                    <div className="phone-egov">Войти через eGov QR</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="wizard-footer">
            <button type="button" className="btn btn-secondary" onClick={() => setStep(2)}>
              ← {t('wizard.prevStep')}
            </button>
            <button
              id="wizard-next-3"
              type="button"
              className="btn btn-primary"
              disabled={savingBranding}
              onClick={handleSaveBrandingAndNext}
            >
              {savingBranding ? 'Сохранение...' : `${t('wizard.nextStep')} →`}
            </button>
          </div>
        </section>
      )}

      {/* STEP 4: Ready to Launch Checklist */}
      {step === 4 && (
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">{t('wizard.step4')}</h3>
              <p className="card-desc">
                Проверьте чек-лист готовности вашей сети. Всё настроено для стабильной работы 24/7.
              </p>
            </div>
            <span className="badge badge-success">
              <CheckCircle2 size={13} />
              Готово
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
            <div className="toggle-row">
              <div>
                <div className="toggle-title">1. Маршрутизатор MikroTik привязан</div>
                <div className="toggle-sub">
                  {isMikrotikReady
                    ? `Активно устройств: ${devices.length} (${selectedDevice?.name})`
                    : 'Рекомендуется добавить хотя бы один роутер'}
                </div>
              </div>
              <span className={`badge ${isMikrotikReady ? 'badge-success' : 'badge-warning'}`}>
                {isMikrotikReady ? 'Готово' : 'Требует внимания'}
              </span>
            </div>

            <div className="toggle-row">
              <div>
                <div className="toggle-title">2. Баланс SaaS и SMS-шлюз готовы</div>
                <div className="toggle-sub">
                  SaaS-счёт: {tenant.balanceKzt.toLocaleString('ru-RU')} ₸ · SMS-баланс: {smsLedger.balanceKzt.toLocaleString('ru-RU')} ₸
                </div>
              </div>
              <span className={`badge ${isBalanceReady ? 'badge-success' : 'badge-warning'}`}>
                {isBalanceReady ? 'Активно' : 'Пополнить'}
              </span>
            </div>

            <div className="toggle-row">
              <div>
                <div className="toggle-title">3. ИИ-инженер OpenRouter (опционально)</div>
                <div className="toggle-sub">
                  {openrouter.hasApiKey
                    ? `Ключ подключён (${openrouter.model})`
                    : 'Работает в демо-режиме; можно добавить ключ OpenRouter в любое время'}
                </div>
              </div>
              <span className={`badge ${openrouter.hasApiKey ? 'badge-success' : 'badge-info'}`}>
                {openrouter.hasApiKey ? 'Подключён' : 'Опционально'}
              </span>
            </div>

            <div className="toggle-row">
              <div>
                <div className="toggle-title">4. Уведомления 24/7 (Telegram / Webhook)</div>
                <div className="toggle-sub">
                  {isAlertsReady
                    ? 'Канал алертов настроен — вы узнаете об офлайне или низком балансе мгновенно'
                    : 'Настройте Telegram-бота, чтобы получать алерты 24/7'}
                </div>
              </div>
              <span className={`badge ${isAlertsReady ? 'badge-success' : 'badge-neutral'}`}>
                {isAlertsReady ? 'Настроено' : 'Можно настроить'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate('monitoring')}
            >
              <Activity size={15} />
              {t('nav.monitoring')}
            </button>
            <button
              type="button"
              className="btn btn-dark"
              onClick={() => onNavigate('billing')}
            >
              <CreditCard size={15} />
              {t('nav.billing')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate('alerts')}
            >
              <Bell size={15} />
              {t('nav.alerts')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate('ai')}
            >
              <Bot size={15} />
              {t('nav.ai')}
            </button>
          </div>

          <div className="wizard-footer">
            <button type="button" className="btn btn-secondary" onClick={() => setStep(3)}>
              ← {t('wizard.prevStep')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate('monitoring')}
            >
              <CheckCircle2 size={15} />
              {t('wizard.finishWizard')}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

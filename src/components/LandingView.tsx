import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Building2,
  Check,
  CreditCard,
  FileSpreadsheet,
  Lock,
  Menu,
  Network,
  Pause,
  Play,
  Radio,
  Router,
  Server,
  ShieldCheck,
  Smartphone,
  Terminal,
  User,
  Wifi,
  X,
  Bell,
} from 'lucide-react';
import { useI18n, type LanguageCode } from '../i18n';
import '../landing.css';

export interface LandingViewProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
}

type ArchVariant = 'v1' | 'v2' | 'v3';
type FlowFilter = 'all' | 'guest' | 'walled' | 'audit' | 'staff';
type PortalTab = 'sms' | 'egov' | 'vip';

interface ArchSpec {
  id: ArchVariant;
  code: string;
  title: string;
  subtitle: string;
  badge: string;
  coreLabel: string;
  serverLabel: string;
  bestFor: string;
}

const ARCH_VARIANTS: readonly ArchSpec[] = [
  {
    id: 'v1',
    code: 'Вариант 01',
    title: 'Аппаратный MikroTik + Сервер',
    subtitle: 'Роутер RB5009 / CCR + локальный сервер FreeRADIUS / PostgreSQL в вашем здании.',
    badge: 'ON-PREMISE · ЖЕЛЕЗО + СЕРВЕР',
    coreLabel: 'MikroTik RB5009 / CCR',
    serverLabel: 'Локальный сервер (РК)',
    bestFor: 'ТРЦ, отели, клиники, бизнес-центры',
  },
  {
    id: 'v2',
    code: 'Вариант 02',
    title: 'Сервер с MikroTik CHR (без роутера)',
    subtitle: 'Один сервер (Proxmox / VMware): виртуальный MikroTik CHR + сервер авторизации.',
    badge: 'ALL-IN-ONE · MIKROTIK CHR',
    coreLabel: 'MikroTik CHR (VM)',
    serverLabel: 'Единый гипервизор',
    bestFor: 'Объекты с готовой серверной стойкой',
  },
  {
    id: 'v3',
    code: 'Вариант 03',
    title: 'Облако utel.cc (Ваш MikroTik + наш ЦОД)',
    subtitle: 'Только ваш MikroTik на объекте — биллинг, аудит 322/НҚ и ИИ работают в ЦОД utel.cc.',
    badge: 'SAAS CLOUD · ЦОД UTEL.CC В РК',
    coreLabel: 'Ваш MikroTik',
    serverLabel: 'ЦОД utel.cc (Павлодар / Астана)',
    bestFor: 'Кафе, рестораны, магазины, сети филиалов',
  },
];

const VIP_TARIFFS = [
  { id: '1h', duration: '1 час', price: '200 ₸', speed: '50 Мбит/с' },
  { id: '24h', duration: 'Сутки', price: '500 ₸', speed: '50 Мбит/с' },
  { id: '30d', duration: 'Месяц', price: '2 500 ₸', speed: '100 Мбит/с' },
] as const;

const VIP_PAY_PROVIDERS = ['Freedom Pay', 'БЦК (BCC.kz)', 'Kaspi Pay'] as const;
const CURRENT_YEAR = new Date().getFullYear();

export function LandingView({ onOpenAuth }: LandingViewProps) {
  const { lang, setLang, t, languages } = useI18n();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [arch, setArch] = useState<ArchVariant>('v1');
  const [flowFilter, setFlowFilter] = useState<FlowFilter>('all');
  const [animatePackets, setAnimatePackets] = useState(true);

  // Interactive Captive Portal simulator state
  const [portalTab, setPortalTab] = useState<PortalTab>('sms');
  const [phoneInput, setPhoneInput] = useState('+7 (700) 100-11-01');
  const [smsStep, setSmsStep] = useState<'idle' | 'code_sent' | 'connected'>('idle');
  const [egovConnected, setEgovConnected] = useState(false);
  const [vipTariff, setVipTariff] = useState<(typeof VIP_TARIFFS)[number]['id']>('24h');
  const [vipProvider, setVipProvider] = useState<(typeof VIP_PAY_PROVIDERS)[number]>('Freedom Pay');
  const [vipConnected, setVipConnected] = useState(false);

  const label = (key: string, fallback: string) => {
    const val = t(key);
    return val && val !== key ? val : fallback;
  };

  const activeArch = ARCH_VARIANTS.find((item) => item.id === arch) ?? ARCH_VARIANTS[0];
  const activeVipTariff = VIP_TARIFFS.find((item) => item.id === vipTariff) ?? VIP_TARIFFS[1];

  const isFlowVisible = (kind: Exclude<FlowFilter, 'all'>) =>
    flowFilter === 'all' || flowFilter === kind;

  const flowOpacity = (kind: Exclude<FlowFilter, 'all'>) =>
    isFlowVisible(kind) ? 1 : 0.16;

  return (
    <div className="lp-root">
      {/* ================================================================
          Header / Top Navbar
         ================================================================ */}
      <header className="lp-header">
        <div className="lp-container lp-header-inner">
          <a href="#topology" className="lp-brand" aria-label="utel.cc WifiMik">
            <span className="lp-brand-mark lp-mono">14</span>
            <span className="lp-brand-text">
              <span className="lp-brand-name">utel.cc · WifiMik</span>
              <span className="lp-brand-sub">utel.cc · MikroTik SaaS</span>
            </span>
          </a>

          <nav className="lp-nav" aria-label="Навигация">
            <a href="#topology" className="lp-nav-link">
              {label('landing.navTopology', 'Топология')}
            </a>
            <a href="#smart-wifi" className="lp-nav-link">
              {label('landing.navSmartWifi', 'Умный интернет')}
            </a>
            <a href="#how-it-works" className="lp-nav-link">
              {label('landing.navHowItWorks', 'Как это работает')}
            </a>
            <a href="#pricing" className="lp-nav-link">
              {label('landing.navPricing', 'Тарифы')}
            </a>
          </nav>

          <div className="lp-header-actions">
            <select
              aria-label="Language"
              className="lp-lang-select"
              value={lang}
              onChange={(e) => setLang(e.target.value as LanguageCode)}
            >
              {languages.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.short}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="lp-btn lp-btn-ghost"
              onClick={() => onOpenAuth('login')}
            >
              {label('landing.btnLogin', 'Вход')}
            </button>
            <button
              type="button"
              className="lp-btn lp-btn-primary"
              onClick={() => onOpenAuth('register')}
            >
              {label('landing.btnRegister', 'Регистрация')}
            </button>
          </div>

          <button
            type="button"
            className="lp-mobile-toggle"
            aria-label="Открыть меню"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        <div className={`lp-mobile-drawer ${mobileMenuOpen ? 'open' : ''}`}>
          <div className="lp-mobile-links">
            <a
              href="#topology"
              className="lp-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              {label('landing.navTopology', 'Топология')}
            </a>
            <a
              href="#smart-wifi"
              className="lp-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              {label('landing.navSmartWifi', 'Умный интернет')}
            </a>
            <a
              href="#how-it-works"
              className="lp-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              {label('landing.navHowItWorks', 'Как это работает')}
            </a>
            <a
              href="#pricing"
              className="lp-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              {label('landing.navPricing', 'Тарифы')}
            </a>
          </div>
          <div className="lp-mobile-actions">
            <select
              aria-label="Language"
              className="lp-lang-select"
              value={lang}
              onChange={(e) => setLang(e.target.value as LanguageCode)}
            >
              {languages.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.short} · {item.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="lp-btn lp-btn-ghost"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAuth('login');
              }}
            >
              {label('landing.btnLogin', 'Вход')}
            </button>
            <button
              type="button"
              className="lp-btn lp-btn-primary"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAuth('register');
              }}
            >
              {label('landing.btnRegister', 'Регистрация')}
            </button>
          </div>
        </div>
      </header>

      {/* ================================================================
          Section 1: Hero + Live Interactive Building & Network Topology
         ================================================================ */}
      <section id="topology" className="lp-hero">
        <div className="lp-container">
          <div className="lp-hero-top">
            <div className="lp-kicker">
              <span className="lp-kicker-bar" />
              <span>UTEL.CC · ПЛАТФОРМА ПУБЛИЧНОГО WI-FI · ПРИКАЗ № 322/НҚ РК</span>
            </div>
            <h1 className="lp-h1">
              Публичный Wi-Fi на MikroTik по закону РК — прозрачная схема и запуск за 10 минут
            </h1>
            <p className="lp-lead">
              Умное разделение интернет-канала для кафе, клиник, отелей, ТРЦ и офисов. Гости
              входят по SMS, eGov QR или платному тарифу (Freedom Pay / БЦК / Kaspi), госсервисы
              открываются бесплатно, а кассы и камеры полностью изолированы в служебном VLAN.
            </p>
            <div className="lp-hero-cta">
              <button
                type="button"
                className="lp-btn lp-btn-primary lp-btn-lg"
                onClick={() => onOpenAuth('register')}
              >
                <span>Начать бесплатно (14 дней)</span>
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="lp-btn lp-btn-ghost lp-btn-lg"
                onClick={() => onOpenAuth('login')}
              >
                Войти в кабинет
              </button>
            </div>
          </div>

          <div className="lp-spec-strip">
            <div className="lp-spec-item">
              <div className="lp-spec-key">Приказ № 322/НҚ</div>
              <div className="lp-spec-val">Хранение логов в РК · CSV / XLSX</div>
            </div>
            <div className="lp-spec-item">
              <div className="lp-spec-key">VLAN 100 / VLAN 10</div>
              <div className="lp-spec-val">Жёсткая изоляция гостей от касс</div>
            </div>
            <div className="lp-spec-item">
              <div className="lp-spec-key">Freedom Pay · БЦК · Kaspi</div>
              <div className="lp-spec-val">Оплата SaaS и платный VIP Wi-Fi</div>
            </div>
            <div className="lp-spec-item">
              <div className="lp-spec-key">OpenRouter AI · 24/7</div>
              <div className="lp-spec-val">ИИ-инженер и алерты в Telegram</div>
            </div>
          </div>

          {/* Interactive Architecture Stage */}
          <div className="lp-topo-shell">
            {/* 3 KP Architecture Tabs */}
            <div className="lp-topo-tabs" role="tablist" aria-label="Варианты архитектуры сети">
              {ARCH_VARIANTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={arch === item.id}
                  className={`lp-topo-tab ${arch === item.id ? 'active' : ''}`}
                  onClick={() => setArch(item.id)}
                >
                  <div className="lp-topo-tab-num">{item.code}</div>
                  <div className="lp-topo-tab-title">{item.title}</div>
                  <div className="lp-topo-tab-sub">{item.subtitle}</div>
                </button>
              ))}
            </div>

            <div className="lp-topo-stage">
              {/* Left: Custom Architectural Building Cross-Section SVG */}
              <div className="lp-diagram-pane">
                <div className="lp-diagram-header">
                  <div className="lp-diagram-title">
                    <Building2 size={16} />
                    <span>Интерактивная схема здания и потоков трафика</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="lp-diagram-tag">{activeArch.badge}</span>
                    <button
                      type="button"
                      className="lp-legend-btn"
                      onClick={() => setAnimatePackets((v) => !v)}
                      title={animatePackets ? 'Пауза анимации' : 'Запустить анимацию'}
                    >
                      {animatePackets ? <Pause size={12} /> : <Play size={12} />}
                      <span>{animatePackets ? 'Пауза' : 'Старт'}</span>
                    </button>
                  </div>
                </div>

                <div className="lp-diagram-svg-wrap">
                  <svg
                    viewBox="0 0 820 470"
                    className="lp-diagram-svg"
                    role="img"
                    aria-label={`Схема сети в здании: ${activeArch.title}`}
                  >
                    <defs>
                      {/* Wireless coverage arc clip/styles */}
                      <marker
                        id="lp-arrow-slate"
                        viewBox="0 0 10 10"
                        refX="8"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto-start-reverse"
                      >
                        <path d="M 0 1 L 8 5 L 0 9 z" fill="#64748b" />
                      </marker>
                      <marker
                        id="lp-arrow-sky"
                        viewBox="0 0 10 10"
                        refX="8"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto-start-reverse"
                      >
                        <path d="M 0 1 L 8 5 L 0 9 z" fill="#0284c7" />
                      </marker>

                      {/* Traffic Paths for animated packets */}
                      {/* Guest Traffic (Amber): AP-1 -> PoE -> Core -> ISP WAN */}
                      <path
                        id="path-guest-ap1"
                        d="M 275 186 L 275 292 L 385 292 L 385 332 L 245 332 L 105 332 L 22 332"
                      />
                      {/* Guest Traffic (Amber): AP-2 -> PoE -> Core -> ISP WAN */}
                      <path
                        id="path-guest-ap2"
                        d="M 525 186 L 525 292 L 385 292 L 385 332 L 245 332 L 22 332"
                      />
                      {/* Walled Garden Free (Emerald): AP-3 -> PoE -> Core -> ISP WAN */}
                      <path
                        id="path-walled-ap3"
                        d="M 410 92 L 410 142 L 385 142 L 385 332 L 245 332 L 22 332"
                      />
                      {/* Audit Log (Sky): Core -> Local Server (v1/v2) OR Cloud utel.cc (v3) */}
                      <path
                        id="path-audit-local"
                        d="M 225 362 L 225 408 L 320 408"
                      />
                      <path
                        id="path-audit-cloud"
                        d="M 190 315 L 190 120 L 118 120"
                      />
                    </defs>

                    {/* Ground baseline */}
                    <line x1="10" y1="454" x2="810" y2="454" stroke="#cbd5e1" strokeWidth="1.5" />

                    {/* ==========================================
                        LEFT COLUMN: ISP FIBER & OPTIONAL CLOUD UTEL.CC
                       ========================================== */}
                    {/* ISP Fiber Entry */}
                    <g>
                      <rect
                        x="14"
                        y="296"
                        width="112"
                        height="72"
                        rx="6"
                        fill="#f8fafc"
                        stroke="#94a3b8"
                        strokeWidth="1.2"
                      />
                      <text
                        x="70"
                        y="318"
                        textAnchor="middle"
                        fontSize="10.5"
                        fontWeight="700"
                        fill="#0f172a"
                        fontFamily="Inter, sans-serif"
                      >
                        ISP Оптика (WAN)
                      </text>
                      <text
                        x="70"
                        y="334"
                        textAnchor="middle"
                        fontSize="9.5"
                        fill="#475569"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        1 Гбит/с · РК
                      </text>
                      <rect x="26" y="344" width="88" height="15" rx="3" fill="#ecfdf5" stroke="#a7f3d0" />
                      <text
                        x="70"
                        y="354.5"
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight="600"
                        fill="#059669"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        eGov · ОСМС · Net
                      </text>
                    </g>

                    {/* Variant 3: Elevated utel.cc Cloud Data Center */}
                    {arch === 'v3' && (
                      <g>
                        <rect
                          x="14"
                          y="46"
                          width="136"
                          height="130"
                          rx="8"
                          fill="#f0f9ff"
                          stroke="#0284c7"
                          strokeWidth="1.6"
                        />
                        <rect x="14" y="46" width="136" height="24" rx="8" fill="#0284c7" />
                        <rect x="14" y="62" width="136" height="8" fill="#0284c7" />
                        <text
                          x="82"
                          y="62"
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="700"
                          fill="#ffffff"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          ЦОД UTEL.CC (РК)
                        </text>
                        <text
                          x="82"
                          y="88"
                          textAnchor="middle"
                          fontSize="10.5"
                          fontWeight="700"
                          fill="#0f172a"
                          fontFamily="Inter, sans-serif"
                        >
                          Облачный сервер
                        </text>
                        <text
                          x="82"
                          y="104"
                          textAnchor="middle"
                          fontSize="9"
                          fill="#334155"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          FreeRADIUS + Auth
                        </text>
                        <text
                          x="82"
                          y="119"
                          textAnchor="middle"
                          fontSize="9"
                          fill="#334155"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          PostgreSQL (322/НҚ)
                        </text>
                        <text
                          x="82"
                          y="134"
                          textAnchor="middle"
                          fontSize="9"
                          fill="#334155"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          OpenRouter AI · 24/7
                        </text>
                        <rect x="26" y="146" width="112" height="19" rx="4" fill="#ffffff" stroke="#bae6fd" />
                        <text
                          x="82"
                          y="158.5"
                          textAnchor="middle"
                          fontSize="8.5"
                          fontWeight="600"
                          fill="#0369a1"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          WireGuard / TLS
                        </text>

                        {/* Encrypted tunnel line from MikroTik to Cloud */}
                        <path
                          d="M 190 302 L 190 120 L 150 120"
                          fill="none"
                          stroke="#0284c7"
                          strokeWidth="2"
                          strokeDasharray="5 4"
                          opacity={flowOpacity('audit')}
                          markerEnd="url(#lp-arrow-sky)"
                        />
                      </g>
                    )}

                    {/* ==========================================
                        MAIN ARCHITECTURAL BUILDING CROSS-SECTION
                       ========================================== */}
                    {/* Outer Building Shell */}
                    <rect
                      x="166"
                      y="32"
                      width="636"
                      height="422"
                      rx="4"
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth="1.8"
                    />
                    {/* Roof Parapet */}
                    <rect x="160" y="24" width="648" height="10" rx="2" fill="#0f172a" />
                    <text
                      x="792"
                      y="18"
                      textAnchor="end"
                      fontSize="9.5"
                      fontWeight="600"
                      fill="#64748b"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      ЗДАНИЕ ОБЪЕКТА · РАЗРЕЗ СЕТИ
                    </text>

                    {/* Floor 2 Slab (y = 148) */}
                    <line x1="166" y1="148" x2="802" y2="148" stroke="#cbd5e1" strokeWidth="2.5" />
                    {/* Floor 1 / Technical Basement Slab (y = 264) */}
                    <line x1="166" y1="264" x2="802" y2="264" stroke="#94a3b8" strokeWidth="2.5" />
                    {/* Floor 1 Divider Wall (Hall vs Cafe) */}
                    <line x1="418" y1="148" x2="418" y2="264" stroke="#e2e8f0" strokeWidth="1.5" />

                    {/* ==========================================
                        FLOOR 2: ЗАЛ / ТЕРРАСА (AP-3)
                       ========================================== */}
                    <rect x="174" y="42" width="620" height="98" rx="3" fill="#fcfdff" />
                    <text
                      x="186"
                      y="59"
                      fontSize="10"
                      fontWeight="700"
                      fill="#475569"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      ЭТАЖ 2 · ЗАЛ / УЛИЦА / ТЕРРАСА
                    </text>
                    <text
                      x="784"
                      y="59"
                      textAnchor="end"
                      fontSize="9.5"
                      fill="#059669"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      VLAN 100 + Walled Garden
                    </text>

                    {/* AP-3 Coverage Arcs */}
                    <g opacity={isFlowVisible('walled') || isFlowVisible('guest') ? 0.9 : 0.25}>
                      <path d="M 358 106 A 58 58 0 0 1 462 106" fill="none" stroke="#059669" strokeWidth="1.4" strokeDasharray="3 3" />
                      <path d="M 332 118 A 84 84 0 0 1 488 118" fill="none" stroke="#f59e0b" strokeWidth="1.2" strokeDasharray="4 4" />
                    </g>
                    {/* AP-3 Hardware Node */}
                    <rect x="372" y="70" width="76" height="28" rx="5" fill="#0f172a" />
                    <text x="410" y="88" textAnchor="middle" fontSize="10" fontWeight="700" fill="#ffffff" fontFamily="JetBrains Mono, monospace">
                      AP-3 · Wi-Fi
                    </text>

                    {/* ==========================================
                        FLOOR 1 LEFT: ХОЛЛ / РЕСЕПШН (AP-1)
                       ========================================== */}
                    <rect x="174" y="156" width="236" height="100" rx="3" fill="#fffdf7" />
                    <text
                      x="186"
                      y="173"
                      fontSize="10"
                      fontWeight="700"
                      fill="#475569"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      ЭТАЖ 1 · ХОЛЛ / РЕСЕПШН
                    </text>
                    <g opacity={flowOpacity('guest')}>
                      <path d="M 230 222 A 50 50 0 0 1 320 222" fill="none" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="3 3" />
                      <path d="M 208 236 A 72 72 0 0 1 342 236" fill="none" stroke="#f59e0b" strokeWidth="1.2" strokeDasharray="4 4" />
                    </g>
                    <rect x="237" y="184" width="76" height="28" rx="5" fill="#0f172a" />
                    <text x="275" y="202" textAnchor="middle" fontSize="10" fontWeight="700" fill="#ffffff" fontFamily="JetBrains Mono, monospace">
                      AP-1 · Wi-Fi
                    </text>

                    {/* ==========================================
                        FLOOR 1 RIGHT: КАФЕ / ФУДКОРТ (AP-2)
                       ========================================== */}
                    <rect x="426" y="156" width="368" height="100" rx="3" fill="#fffdf7" />
                    <text
                      x="438"
                      y="173"
                      fontSize="10"
                      fontWeight="700"
                      fill="#475569"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      ЭТАЖ 1 · КАФЕ / ФУДКОРТ
                    </text>
                    <text
                      x="784"
                      y="173"
                      textAnchor="end"
                      fontSize="9"
                      fill="#92400e"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      QoS 15 Мбит/с · L2 Isolation
                    </text>
                    <g opacity={flowOpacity('guest')}>
                      <path d="M 480 222 A 50 50 0 0 1 570 222" fill="none" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="3 3" />
                      <path d="M 458 236 A 72 72 0 0 1 592 236" fill="none" stroke="#f59e0b" strokeWidth="1.2" strokeDasharray="4 4" />
                    </g>
                    <rect x="487" y="184" width="76" height="28" rx="5" fill="#0f172a" />
                    <text x="525" y="202" textAnchor="middle" fontSize="10" fontWeight="700" fill="#ffffff" fontFamily="JetBrains Mono, monospace">
                      AP-2 · Wi-Fi
                    </text>

                    {/* ==========================================
                        BASEMENT / SERVER ROOM & ISOLATED STAFF ZONE
                       ========================================== */}
                    <text
                      x="182"
                      y="282"
                      fontSize="9.5"
                      fontWeight="700"
                      fill="#64748b"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      СЕРВЕРНАЯ / ТЕХНИЧЕСКИЙ УЗЕЛ
                    </text>

                    {/* Structured Cabling Lines */}
                    {/* ISP -> Core */}
                    <line
                      x1="126"
                      y1="332"
                      x2="180"
                      y2="332"
                      stroke="#0f172a"
                      strokeWidth="2.2"
                    />
                    {/* Core -> PoE Switch */}
                    <line
                      x1="312"
                      y1="332"
                      x2="364"
                      y2="332"
                      stroke="#f59e0b"
                      strokeWidth="2"
                      opacity={flowOpacity('guest')}
                    />
                    {/* PoE Switch -> AP-1, AP-2, AP-3 */}
                    <path
                      d="M 385 304 L 385 292 L 275 292 L 275 212"
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="1.8"
                      opacity={flowOpacity('guest')}
                    />
                    <path
                      d="M 385 292 L 525 292 L 525 212"
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="1.8"
                      opacity={flowOpacity('guest')}
                    />
                    <path
                      d="M 410 304 L 410 98"
                      fill="none"
                      stroke="#059669"
                      strokeWidth="1.8"
                      opacity={flowOpacity('walled')}
                    />

                    {/* Central Core Node (Adapts cleanly to v1, v2, v3) */}
                    {arch === 'v1' && (
                      <g>
                        {/* Hardware MikroTik */}
                        <rect
                          x="180"
                          y="302"
                          width="132"
                          height="58"
                          rx="6"
                          fill="#0f172a"
                          stroke="#f59e0b"
                          strokeWidth="1.8"
                        />
                        <text x="246" y="324" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#ffffff" fontFamily="Inter, sans-serif">
                          MikroTik RB5009 / CCR
                        </text>
                        <text x="246" y="340" textAnchor="middle" fontSize="9" fill="#fcd34d" fontFamily="JetBrains Mono, monospace">
                          HotSpot · VLAN · QoS
                        </text>
                        <text x="246" y="352" textAnchor="middle" fontSize="8.5" fill="#94a3b8" fontFamily="JetBrains Mono, monospace">
                          Аппаратный шлюз
                        </text>

                        {/* Local Processing Server */}
                        <path
                          d="M 225 360 L 225 408 L 318 408"
                          fill="none"
                          stroke="#0284c7"
                          strokeWidth="1.8"
                          markerEnd="url(#lp-arrow-sky)"
                          opacity={flowOpacity('audit')}
                        />
                        <rect
                          x="320"
                          y="378"
                          width="206"
                          height="62"
                          rx="6"
                          fill="#f0f9ff"
                          stroke="#0284c7"
                          strokeWidth="1.5"
                        />
                        <text x="423" y="398" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#0f172a" fontFamily="Inter, sans-serif">
                          Локальный сервер обработки
                        </text>
                        <text x="423" y="414" textAnchor="middle" fontSize="9" fill="#0369a1" fontFamily="JetBrains Mono, monospace">
                          FreeRADIUS · PostgreSQL (322/НҚ)
                        </text>
                        <text x="423" y="429" textAnchor="middle" fontSize="8.5" fill="#475569" fontFamily="JetBrains Mono, monospace">
                          OpenRouter AI · Биллинг · Логи в РК
                        </text>
                      </g>
                    )}

                    {arch === 'v2' && (
                      <g>
                        {/* Unified Hypervisor Server with MikroTik CHR */}
                        <rect
                          x="180"
                          y="300"
                          width="156"
                          height="136"
                          rx="7"
                          fill="#f8fafc"
                          stroke="#0f172a"
                          strokeWidth="1.8"
                        />
                        <rect x="180" y="300" width="156" height="22" rx="6" fill="#0f172a" />
                        <text x="258" y="314.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="#fcd34d" fontFamily="JetBrains Mono, monospace">
                          СЕРВЕР PROXMOX / VMWARE
                        </text>
                        {/* VM 1: MikroTik CHR */}
                        <rect x="190" y="330" width="136" height="44" rx="5" fill="#0f172a" stroke="#f59e0b" strokeWidth="1.4" />
                        <text x="258" y="349" textAnchor="middle" fontSize="10" fontWeight="700" fill="#ffffff" fontFamily="Inter, sans-serif">
                          MikroTik CHR (VM)
                        </text>
                        <text x="258" y="364" textAnchor="middle" fontSize="8.5" fill="#fcd34d" fontFamily="JetBrains Mono, monospace">
                          Без отдельного роутера
                        </text>
                        {/* VM 2: FreeRADIUS + PostgreSQL + AI */}
                        <rect x="190" y="382" width="136" height="45" rx="5" fill="#f0f9ff" stroke="#0284c7" strokeWidth="1.4" />
                        <text x="258" y="400" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#0f172a" fontFamily="Inter, sans-serif">
                          FreeRADIUS + PostgreSQL
                        </text>
                        <text x="258" y="415" textAnchor="middle" fontSize="8.5" fill="#0369a1" fontFamily="JetBrains Mono, monospace">
                          322/НҚ · OpenRouter AI
                        </text>
                        {/* Bridge line to PoE */}
                        <line x1="336" y1="332" x2="364" y2="332" stroke="#f59e0b" strokeWidth="2" />
                      </g>
                    )}

                    {arch === 'v3' && (
                      <g>
                        {/* Compact On-site MikroTik only */}
                        <rect
                          x="180"
                          y="302"
                          width="132"
                          height="58"
                          rx="6"
                          fill="#0f172a"
                          stroke="#f59e0b"
                          strokeWidth="1.8"
                        />
                        <text x="246" y="324" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#ffffff" fontFamily="Inter, sans-serif">
                          Ваш MikroTik (на месте)
                        </text>
                        <text x="246" y="340" textAnchor="middle" fontSize="9" fill="#fcd34d" fontFamily="JetBrains Mono, monospace">
                          hAP ax³ / RB5009 / CCR
                        </text>
                        <text x="246" y="352" textAnchor="middle" fontSize="8.5" fill="#94a3b8" fontFamily="JetBrains Mono, monospace">
                          1-клик скрипт подключения
                        </text>
                        <rect
                          x="180"
                          y="378"
                          width="310"
                          height="50"
                          rx="6"
                          fill="#f8fafc"
                          stroke="#cbd5e1"
                          strokeDasharray="4 3"
                        />
                        <text x="335" y="400" textAnchor="middle" fontSize="10" fontWeight="600" fill="#334155" fontFamily="Inter, sans-serif">
                          Локальный сервер не требуется
                        </text>
                        <text x="335" y="416" textAnchor="middle" fontSize="9" fill="#64748b" fontFamily="JetBrains Mono, monospace">
                          Вся обработка и аудит 322/НҚ идут в ЦОД utel.cc в РК
                        </text>
                      </g>
                    )}

                    {/* PoE Switch */}
                    <rect
                      x="364"
                      y="304"
                      width="134"
                      height="56"
                      rx="6"
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth="1.5"
                    />
                    <text x="431" y="325" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#0f172a" fontFamily="Inter, sans-serif">
                      PoE+ Коммутатор
                    </text>
                    <text x="431" y="341" textAnchor="middle" fontSize="9" fill="#475569" fontFamily="JetBrains Mono, monospace">
                      802.3at · VLAN Trunk
                    </text>
                    <text x="431" y="353" textAnchor="middle" fontSize="8.5" fill="#64748b" fontFamily="JetBrains Mono, monospace">
                      UniFi / Omada / Ruijie / MT
                    </text>

                    {/* ==========================================
                        ISOLATED STAFF / CCTV / POS ZONE (VLAN 10)
                       ========================================== */}
                    <g opacity={flowOpacity('staff')}>
                      <rect
                        x="548"
                        y="278"
                        width="244"
                        height="164"
                        rx="7"
                        fill="#f8fafc"
                        stroke="#475569"
                        strokeWidth="2"
                        strokeDasharray="6 4"
                      />
                      <rect x="560" y="288" width="220" height="22" rx="4" fill="#0f172a" />
                      <text
                        x="670"
                        y="302.5"
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight="700"
                        fill="#ffffff"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        VLAN 10 · 100% ИЗОЛЯЦИЯ ОТ ГОСТЕЙ
                      </text>

                      {/* Staff / POS / CCTV sub-blocks */}
                      <rect x="562" y="320" width="104" height="46" rx="5" fill="#ffffff" stroke="#cbd5e1" />
                      <text x="614" y="340" textAnchor="middle" fontSize="10" fontWeight="700" fill="#0f172a" fontFamily="Inter, sans-serif">
                        Кассы / POS
                      </text>
                      <text x="614" y="355" textAnchor="middle" fontSize="8.5" fill="#64748b" fontFamily="JetBrains Mono, monospace">
                        1C · Эквайринг
                      </text>

                      <rect x="676" y="320" width="104" height="46" rx="5" fill="#ffffff" stroke="#cbd5e1" />
                      <text x="728" y="340" textAnchor="middle" fontSize="10" fontWeight="700" fill="#0f172a" fontFamily="Inter, sans-serif">
                        Камеры CCTV
                      </text>
                      <text x="728" y="355" textAnchor="middle" fontSize="8.5" fill="#64748b" fontFamily="JetBrains Mono, monospace">
                        NVR · Охрана
                      </text>

                      <rect x="562" y="376" width="218" height="52" rx="5" fill="#f1f5f9" stroke="#cbd5e1" />
                      <text x="671" y="397" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#0f172a" fontFamily="Inter, sans-serif">
                        Служебная сеть и Firewall Drop
                      </text>
                      <text x="671" y="413" textAnchor="middle" fontSize="8.5" fill="#475569" fontFamily="JetBrains Mono, monospace">
                        Гости из VLAN 100 не видят VLAN 10
                      </text>

                      {/* Isolated trunk link from PoE Switch */}
                      <line
                        x1="498"
                        y1="332"
                        x2="548"
                        y2="332"
                        stroke="#475569"
                        strokeWidth="1.8"
                        strokeDasharray="4 3"
                        markerEnd="url(#lp-arrow-slate)"
                      />
                    </g>

                    {/* ==========================================
                        ANIMATED TRAFFIC PACKETS
                       ========================================== */}
                    {animatePackets && isFlowVisible('guest') && (
                      <g>
                        <circle r="4.5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.2">
                          <animateMotion dur="3.6s" repeatCount="indefinite">
                            <mpath href="#path-guest-ap1" />
                          </animateMotion>
                        </circle>
                        <circle r="4.5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.2">
                          <animateMotion dur="4.2s" begin="1.4s" repeatCount="indefinite">
                            <mpath href="#path-guest-ap2" />
                          </animateMotion>
                        </circle>
                      </g>
                    )}

                    {animatePackets && isFlowVisible('walled') && (
                      <g>
                        <circle r="4.5" fill="#059669" stroke="#ffffff" strokeWidth="1.2">
                          <animateMotion dur="3.9s" begin="0.5s" repeatCount="indefinite">
                            <mpath href="#path-walled-ap3" />
                          </animateMotion>
                        </circle>
                      </g>
                    )}

                    {animatePackets && isFlowVisible('audit') && (
                      <g>
                        <rect x="-4" y="-4" width="8" height="8" rx="2" fill="#0284c7" stroke="#ffffff" strokeWidth="1.2">
                          <animateMotion dur="2.6s" repeatCount="indefinite">
                            <mpath href={arch === 'v3' ? '#path-audit-cloud' : '#path-audit-local'} />
                          </animateMotion>
                        </rect>
                      </g>
                    )}
                  </svg>
                </div>

                {/* Interactive Legend / Flow Filter */}
                <div className="lp-legend-bar" role="group" aria-label="Фильтр потоков трафика">
                  <button
                    type="button"
                    className={`lp-legend-btn ${flowFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setFlowFilter('all')}
                  >
                    Все потоки
                  </button>
                  <button
                    type="button"
                    className={`lp-legend-btn ${flowFilter === 'guest' ? 'active' : ''}`}
                    onClick={() => setFlowFilter(flowFilter === 'guest' ? 'all' : 'guest')}
                  >
                    <span className="lp-legend-swatch" style={{ background: '#f59e0b' }} />
                    <span>Гостевой Wi-Fi (VLAN 100 · 15 Мбит/с)</span>
                  </button>
                  <button
                    type="button"
                    className={`lp-legend-btn ${flowFilter === 'walled' ? 'active' : ''}`}
                    onClick={() => setFlowFilter(flowFilter === 'walled' ? 'all' : 'walled')}
                  >
                    <span className="lp-legend-swatch" style={{ background: '#059669' }} />
                    <span>Walled Garden (eGov · ОСМС fms.kz · utel.cc)</span>
                  </button>
                  <button
                    type="button"
                    className={`lp-legend-btn ${flowFilter === 'audit' ? 'active' : ''}`}
                    onClick={() => setFlowFilter(flowFilter === 'audit' ? 'all' : 'audit')}
                  >
                    <span className="lp-legend-swatch" style={{ background: '#0284c7' }} />
                    <span>Аудит 322/НҚ → PostgreSQL (РК)</span>
                  </button>
                  <button
                    type="button"
                    className={`lp-legend-btn ${flowFilter === 'staff' ? 'active' : ''}`}
                    onClick={() => setFlowFilter(flowFilter === 'staff' ? 'all' : 'staff')}
                  >
                    <span className="lp-legend-swatch dashed" />
                    <span>Служебная VLAN 10 (Кассы / CCTV)</span>
                  </button>
                </div>
              </div>

              {/* Right: Visitor holding Smartphone — Interactive Live Captive Portal Simulator */}
              <div className="lp-portal-pane">
                <div>
                  <div className="lp-visitor-head">
                    <div className="lp-visitor-avatar" aria-hidden="true">
                      <User size={18} />
                    </div>
                    <div>
                      <div className="lp-visitor-title">Симулятор входа посетителя</div>
                      <div className="lp-visitor-sub">AP-1 · Холл · SSID: Free_WiFi_utel</div>
                    </div>
                  </div>

                  {/* 3 Portal Mode Tabs */}
                  <div className="lp-portal-tabs" role="tablist" aria-label="Режимы Captive Portal">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={portalTab === 'sms'}
                      className={`lp-portal-tab ${portalTab === 'sms' ? 'active' : ''}`}
                      onClick={() => setPortalTab('sms')}
                    >
                      SMS-вход (25 ₸)
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={portalTab === 'egov'}
                      className={`lp-portal-tab ${portalTab === 'egov' ? 'active' : ''}`}
                      onClick={() => setPortalTab('egov')}
                    >
                      eGov QR / ОСМС
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={portalTab === 'vip'}
                      className={`lp-portal-tab ${portalTab === 'vip' ? 'active' : ''}`}
                      onClick={() => setPortalTab('vip')}
                    >
                      Платный VIP
                    </button>
                  </div>
                </div>

                {/* Smartphone Frame */}
                <div className="lp-phone-frame">
                  <div className="lp-phone-status">
                    <span>14:30</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Wifi size={11} />
                      <span>Captive Portal</span>
                    </span>
                  </div>

                  <div className="lp-phone-body">
                    <div className="lp-phone-brand">
                      <span className="lp-phone-ssid">Free_WiFi_utel</span>
                      <span className="lp-phone-badge">322/НҚ РК</span>
                    </div>

                    {/* TAB 1: SMS Auth */}
                    {portalTab === 'sms' && (
                      <>
                        <div>
                          <div className="lp-phone-label">Номер телефона (Казахстан)</div>
                          <input
                            type="tel"
                            className="lp-phone-input"
                            value={phoneInput}
                            onChange={(e) => {
                              setPhoneInput(e.target.value);
                              if (smsStep !== 'idle') setSmsStep('idle');
                            }}
                            aria-label="Номер телефона для SMS-входа"
                          />
                        </div>

                        {smsStep === 'idle' && (
                          <button
                            type="button"
                            className="lp-phone-action"
                            onClick={() => setSmsStep('code_sent')}
                          >
                            Получить SMS-код (25 ₸)
                          </button>
                        )}

                        {smsStep === 'code_sent' && (
                          <>
                            <div className="lp-phone-result" style={{ background: '#fffbeb', borderColor: '#fcd34d', color: '#92400e' }}>
                              SMS отправлено на <span className="lp-mono">{phoneInput}</span>. Демо-код:{' '}
                              <strong className="lp-mono">4829</strong>
                            </div>
                            <button
                              type="button"
                              className="lp-phone-action lp-phone-action-dark"
                              onClick={() => setSmsStep('connected')}
                            >
                              Ввести 4829 и подключиться
                            </button>
                          </>
                        )}

                        {smsStep === 'connected' && (
                          <div className="lp-phone-result">
                            <strong>Интернет открыт · 15 Мбит/с</strong>
                            <div style={{ marginTop: 4 }}>
                              Сессия <span className="lp-mono">{phoneInput}</span> записана в журнал Приказа № 322/НҚ ({activeArch.serverLabel}).
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {/* TAB 2: eGov QR / ОСМС */}
                    {portalTab === 'egov' && (
                      <>
                        <div className="lp-qr-box">
                          <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
                            <rect width="64" height="64" fill="#ffffff" />
                            <rect x="4" y="4" width="18" height="18" fill="none" stroke="#0f172a" strokeWidth="3" />
                            <rect x="9" y="9" width="8" height="8" fill="#0f172a" />
                            <rect x="42" y="4" width="18" height="18" fill="none" stroke="#0f172a" strokeWidth="3" />
                            <rect x="47" y="9" width="8" height="8" fill="#0f172a" />
                            <rect x="4" y="42" width="18" height="18" fill="none" stroke="#0f172a" strokeWidth="3" />
                            <rect x="9" y="47" width="8" height="8" fill="#0f172a" />
                            <rect x="28" y="8" width="6" height="6" fill="#059669" />
                            <rect x="28" y="20" width="8" height="8" fill="#0f172a" />
                            <rect x="10" y="28" width="10" height="6" fill="#0f172a" />
                            <rect x="28" y="34" width="6" height="12" fill="#0f172a" />
                            <rect x="40" y="28" width="16" height="6" fill="#059669" />
                            <rect x="42" y="42" width="14" height="14" fill="#0f172a" />
                          </svg>
                          <div style={{ fontSize: 11.5, color: '#334155', lineHeight: 1.4 }}>
                            <strong>eGov Mobile QR</strong>
                            <div style={{ marginTop: 3 }}>
                              Идентификация без затрат на SMS. Порталы <strong>eGov.kz</strong> и{' '}
                              <strong>ОСМС (fms.kz)</strong> открыты всегда.
                            </div>
                          </div>
                        </div>

                        {!egovConnected ? (
                          <button
                            type="button"
                            className="lp-phone-action lp-phone-action-dark"
                            onClick={() => setEgovConnected(true)}
                          >
                            Симулировать вход по eGov QR
                          </button>
                        ) : (
                          <div className="lp-phone-result">
                            <strong>Верифицировано через eGov Mobile</strong>
                            <div style={{ marginTop: 4 }}>
                              Доступ открыт (0 ₸ за SMS) · Лог 322/НҚ сохранён · QoS 15 Мбит/с.
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {/* TAB 3: Paid VIP Wi-Fi */}
                    {portalTab === 'vip' && (
                      <>
                        <div>
                          <div className="lp-phone-label">Выберите скоростной VIP-тариф</div>
                          <div className="lp-vip-tariffs">
                            {VIP_TARIFFS.map((plan) => (
                              <button
                                key={plan.id}
                                type="button"
                                className={`lp-vip-tariff ${vipTariff === plan.id ? 'active' : ''}`}
                                onClick={() => {
                                  setVipTariff(plan.id);
                                  setVipConnected(false);
                                }}
                              >
                                <div className="lp-vip-tariff-dur">{plan.duration}</div>
                                <div className="lp-vip-tariff-price">{plan.price}</div>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="lp-phone-label">Способ оплаты</div>
                          <div className="lp-pay-methods">
                            {VIP_PAY_PROVIDERS.map((prov) => (
                              <button
                                key={prov}
                                type="button"
                                className="lp-pay-chip"
                                style={
                                  vipProvider === prov
                                    ? {
                                        borderColor: '#0f172a',
                                        background: '#0f172a',
                                        color: '#ffffff',
                                        cursor: 'pointer',
                                      }
                                    : { cursor: 'pointer' }
                                }
                                onClick={() => {
                                  setVipProvider(prov);
                                  setVipConnected(false);
                                }}
                              >
                                {prov}
                              </button>
                            ))}
                          </div>
                        </div>

                        {!vipConnected ? (
                          <button
                            type="button"
                            className="lp-phone-action"
                            onClick={() => setVipConnected(true)}
                          >
                            Оплатить {activeVipTariff.price} ({vipProvider})
                          </button>
                        ) : (
                          <div className="lp-phone-result">
                            <strong>VIP-доступ активирован · {activeVipTariff.speed}</strong>
                            <div style={{ marginTop: 4 }}>
                              Оплата {activeVipTariff.price} через {vipProvider} подтверждена (HMAC-SHA256).
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {/* Walled Garden Footer inside Phone */}
                    <div className="lp-phone-wg">
                      <div>Бесплатно до входа (Walled Garden):</div>
                      <div className="lp-phone-wg-links">
                        <span className="lp-phone-wg-chip">eGov.kz</span>
                        <span className="lp-phone-wg-chip">ОСМС · fms.kz</span>
                        <span className="lp-phone-wg-chip">utel.cc</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          Section 2: «Умный интернет» — Traffic Splitting & 322/НҚ
         ================================================================ */}
      <section id="smart-wifi" className="lp-section lp-section-alt">
        <div className="lp-container">
          <div className="lp-section-head">
            <div className="lp-kicker">
              <span className="lp-kicker-bar" />
              <span>УМНЫЙ ИНТЕРНЕТ И ПРИКАЗ № 322/НҚ РК</span>
            </div>
            <h2 className="lp-h2">
              Один кабель провайдера — четыре изолированных контура трафика
            </h2>
            <p className="lp-section-desc">
              Вам не нужно тянуть отдельные линии для гостей, терминалов и камер. MikroTik
              автоматически разделяет сеть по правилам, которые генерирует платформа utel.cc.
            </p>
          </div>

          <div className="lp-split-grid">
            <article className="lp-split-col amber">
              <div className="lp-split-code">01 · VLAN 100 · QOS 15 МБИТ/С</div>
              <h3 className="lp-split-title">Гостевой Wi-Fi</h3>
              <p className="lp-split-desc">
                Стабильный интернет для посетителей с изоляцией клиентов (L2 Isolation) и защитой
                от перегрузки канала торрентами.
              </p>
              <ul className="lp-split-list">
                <li>
                  <Check size={14} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Честный лимит скорости на устройство</span>
                </li>
                <li>
                  <Check size={14} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Гости не видят смартфоны друг друга</span>
                </li>
                <li>
                  <Check size={14} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Автосброс неактивных сессий</span>
                </li>
              </ul>
            </article>

            <article className="lp-split-col emerald">
              <div className="lp-split-code">02 · WALLED GARDEN · 0 ₸</div>
              <h3 className="lp-split-title">Бесплатный доступ до входа</h3>
              <p className="lp-split-desc">
                Социально значимые и государственные ресурсы открываются мгновенно ещё до SMS-кода
                или оплаты тарифа.
              </p>
              <ul className="lp-split-list">
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Портал eGov.kz и eGov Mobile</span>
                </li>
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>ОСМС (fms.kz) — важно для клиник</span>
                </li>
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Свой сайт компании и utel.cc</span>
                </li>
              </ul>
            </article>

            <article className="lp-split-col sky">
              <div className="lp-split-code">03 · МОНЕТИЗАЦИЯ И ТАРИФЫ</div>
              <h3 className="lp-split-title">Платные и бесплатные режимы</h3>
              <p className="lp-split-desc">
                Гибкая настройка: бесплатный Wi-Fi, платный VIP-доступ или гибрид (30 минут
                бесплатно + скоростной тариф).
              </p>
              <ul className="lp-split-list">
                <li>
                  <Check size={14} color="#0284c7" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Freedom Pay (карты, Apple/Google Pay)</span>
                </li>
                <li>
                  <Check size={14} color="#0284c7" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Банк ЦентрКредит (БЦК / BCC.kz)</span>
                </li>
                <li>
                  <Check size={14} color="#0284c7" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Kaspi Pay и безналичный расчёт</span>
                </li>
              </ul>
            </article>

            <article className="lp-split-col slate">
              <div className="lp-split-code">04 · VLAN 10 · ZERO-TRUST</div>
              <h3 className="lp-split-title">Служебная сеть бизнеса</h3>
              <p className="lp-split-desc">
                Кассовые аппараты, POS-терминалы, камеры видеонаблюдения и серверы 1С полностью
                отделены от гостевого сегмента.
              </p>
              <ul className="lp-split-list">
                <li>
                  <Check size={14} color="#0f172a" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Физическая и логическая изоляция VLAN</span>
                </li>
                <li>
                  <Check size={14} color="#0f172a" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Приоритет полосы для касс и эквайринга</span>
                </li>
                <li>
                  <Check size={14} color="#0f172a" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Запрет сканирования локальной сети</span>
                </li>
              </ul>
            </article>
          </div>

          <div className="lp-compliance-bar">
            <div>
              <div className="lp-compliance-title">
                Полное соответствие Приказу № 322/НҚ РК (идентификация и хранение логов в РК)
              </div>
              <div className="lp-compliance-text">
                Каждое подключение фиксируется в PostgreSQL на территории Казахстана. При проверке
                вы выгружаете готовый журнал в CSV или XLSX за 1 клик.
              </div>
            </div>
            <div className="lp-compliance-fields">
              <span className="lp-field-tag">Телефон / ИИН</span>
              <span className="lp-field-tag">MAC-адрес</span>
              <span className="lp-field-tag">Внутренний / NAT IP</span>
              <span className="lp-field-tag">Старт / Стоп сессии</span>
              <span className="lp-field-tag">CSV / XLSX экспорт</span>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          Section 3: Пошаговая схема «От А до Я»
         ================================================================ */}
      <section id="how-it-works" className="lp-section">
        <div className="lp-container">
          <div className="lp-section-head">
            <div className="lp-kicker">
              <span className="lp-kicker-bar" />
              <span>ПОШАГОВЫЙ МАРШРУТ «ОТ А ДО Я»</span>
            </div>
            <h2 className="lp-h2">Как настраивается и работает платформа</h2>
            <p className="lp-section-desc">
              Спроектировано для владельцев бизнеса и начинающих администраторов: никаких сложных
              команд вручную — каждый шаг сопровождается понятной подсказкой.
            </p>
          </div>

          <div className="lp-steps">
            <div className="lp-step">
              <div className="lp-step-top">
                <span className="lp-step-num">01</span>
                <Terminal size={18} className="lp-step-icon" />
              </div>
              <h3 className="lp-step-title">Подключение MikroTik в 1 клик</h3>
              <p className="lp-step-desc">
                Скопируйте готовый `.rsc`-скрипт из мастера и вставьте в терминал WinBox. Роутер
                сам настроит HotSpot, VLAN и защиту.
              </p>
              <div className="lp-step-meta">RouterOS v6 / v7 · 2 мин</div>
            </div>

            <div className="lp-step">
              <div className="lp-step-top">
                <span className="lp-step-num">02</span>
                <Radio size={18} className="lp-step-icon" />
              </div>
              <h3 className="lp-step-title">Добавление точек доступа</h3>
              <p className="lp-step-desc">
                Выберите ваши точки доступа (UniFi, TP-Link Omada, Ruijie, MikroTik) — система даст
                точные подсказки по портам и VLAN.
              </p>
              <div className="lp-step-meta">Умный советник оборудования</div>
            </div>

            <div className="lp-step">
              <div className="lp-step-top">
                <span className="lp-step-num">03</span>
                <Smartphone size={18} className="lp-step-icon" />
              </div>
              <h3 className="lp-step-title">Выбор режима Wi-Fi</h3>
              <p className="lp-step-desc">
                Включите нужный сценарий: Бесплатно по SMS, eGov QR + ОСМС, Платный VIP Wi-Fi или
                Гибридный (Промо + VIP).
              </p>
              <div className="lp-step-meta">Walled Garden настроен сразу</div>
            </div>

            <div className="lp-step">
              <div className="lp-step-top">
                <span className="lp-step-num">04</span>
                <CreditCard size={18} className="lp-step-icon" />
              </div>
              <h3 className="lp-step-title">Пополнение баланса</h3>
              <p className="lp-step-desc">
                Оплачивайте SaaS-тариф и SMS-пакеты онлайн через Freedom Pay, Банк ЦентрКредит
                (БЦК), Kaspi Pay или по счёту.
              </p>
              <div className="lp-step-meta">HMAC-защищённый биллинг</div>
            </div>

            <div className="lp-step">
              <div className="lp-step-top">
                <span className="lp-step-num">05</span>
                <Bot size={18} className="lp-step-icon" />
              </div>
              <h3 className="lp-step-title">Мониторинг 24/7 и ИИ</h3>
              <p className="lp-step-desc">
                Контроль нагрузки канала, журнал аудита 322/НҚ, Telegram-алерты, бэкапы конфигов и
                помощь ИИ-инженера OpenRouter.
              </p>
              <div className="lp-step-meta">Автопилот 24/7</div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          Section 4: Что даёт SaaS-платформа бизнесу
         ================================================================ */}
      <section className="lp-section lp-section-alt">
        <div className="lp-container">
          <div className="lp-section-head">
            <div className="lp-kicker">
              <span className="lp-kicker-bar" />
              <span>ВОЗМОЖНОСТИ SAAS-ПЛАТФОРМЫ</span>
            </div>
            <h2 className="lp-h2">Всё для стабильной сети и спокойствия владельца</h2>
            <p className="lp-section-desc">
              Пять инженерных модулей в одном личном кабинете — без найма штатного сетевого
              инженера.
            </p>
          </div>

          <div className="lp-cap-grid">
            <article className="lp-cap-card wide">
              <div className="lp-cap-head">
                <div className="lp-cap-icon">
                  <Router size={18} />
                </div>
                <span className="lp-cap-tag">1-CLICK WIZARD</span>
              </div>
              <h3 className="lp-cap-title">Мастер запуска для новичков и советник по железу</h3>
              <p className="lp-cap-desc">
                Генерирует чистый, защищённый от инъекций `.rsc`-скрипт под вашу модель MikroTik и
                подсказывает, как правильно подключить сторонние точки UniFi, Omada, Ruijie,
                Keenetic, PoE-коммутаторы и кассы.
              </p>
            </article>

            <article className="lp-cap-card wide">
              <div className="lp-cap-head">
                <div className="lp-cap-icon">
                  <Bot size={18} />
                </div>
                <span className="lp-cap-tag">OPENROUTER AI</span>
              </div>
              <h3 className="lp-cap-title">ИИ-инженер OpenRouter прямо в панели</h3>
              <p className="lp-cap-desc">
                Задайте вопрос простым языком: почему просел Wi-Fi в зале, как пробросить VLAN на
                TP-Link Omada или безопасно ли правило firewall. ИИ видит контекст вашего роутера и
                отвечает по делу.
              </p>
            </article>

            <article className="lp-cap-card">
              <div className="lp-cap-head">
                <div className="lp-cap-icon">
                  <CreditCard size={18} />
                </div>
                <span className="lp-cap-tag">BILLING KZ</span>
              </div>
              <h3 className="lp-cap-title">Freedom Pay + БЦК + Kaspi</h3>
              <p className="lp-cap-desc">
                Принимайте оплату за VIP Wi-Fi и пополняйте баланс SMS в тенге. Подписанные
                HMAC-вебхуки защищают от подделки и двойного списания.
              </p>
            </article>

            <article className="lp-cap-card">
              <div className="lp-cap-head">
                <div className="lp-cap-icon">
                  <FileSpreadsheet size={18} />
                </div>
                <span className="lp-cap-tag">DECREE 322/NK</span>
              </div>
              <h3 className="lp-cap-title">Аудит 322/НҚ (CSV / XLSX)</h3>
              <p className="lp-cap-desc">
                Поиск по номеру телефона, ИИН или MAC-адресу за секунду и мгновенная выгрузка
                таблицы для отчётности и проверок.
              </p>
            </article>

            <article className="lp-cap-card">
              <div className="lp-cap-head">
                <div className="lp-cap-icon">
                  <Bell size={18} />
                </div>
                <span className="lp-cap-tag">24/7 OPS</span>
              </div>
              <h3 className="lp-cap-title">Telegram-алерты и бэкапы</h3>
              <p className="lp-cap-desc">
                Мгновенные уведомления в Telegram при обрыве канала или перегрузке CPU плюс
                автоматические снимки конфигурации MikroTik с откатом.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* ================================================================
          Section 5: Тарифы и призыв к действию (CTA)
         ================================================================ */}
      <section id="pricing" className="lp-section">
        <div className="lp-container">
          <div className="lp-section-head">
            <div className="lp-kicker">
              <span className="lp-kicker-bar" />
              <span>ПРОЗРАЧНЫЕ ТАРИФЫ SAAS</span>
            </div>
            <h2 className="lp-h2">Выберите план под масштаб вашего объекта</h2>
            <p className="lp-section-desc">
              Начните с бесплатного 14-дневного Trial без привязки карты. Оплата в тенге через
              Freedom Pay, Банк ЦентрКредит (БЦК), Kaspi Pay или по безналичному счёту для ИП/ТОО.
            </p>
          </div>

          <div className="lp-pricing-grid">
            {/* Trial */}
            <div className="lp-plan">
              <div className="lp-plan-head">
                <span className="lp-plan-name">Trial</span>
                <span className="lp-mono" style={{ fontSize: 11, color: '#64748b' }}>
                  ТЕСТ
                </span>
              </div>
              <div className="lp-plan-price">0 ₸</div>
              <div className="lp-plan-period">14 дней бесплатно</div>
              <ul className="lp-plan-features">
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>1 маршрутизатор MikroTik / CHR</span>
                </li>
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Мастер настройки в 1 клик</span>
                </li>
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Walled Garden (eGov.kz + ОСМС)</span>
                </li>
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>50 тестовых SMS-идентификаций</span>
                </li>
              </ul>
              <button
                type="button"
                className="lp-btn lp-btn-ghost"
                onClick={() => onOpenAuth('register')}
              >
                Начать бесплатно
              </button>
            </div>

            {/* Starter */}
            <div className="lp-plan">
              <div className="lp-plan-head">
                <span className="lp-plan-name">Starter</span>
                <span className="lp-mono" style={{ fontSize: 11, color: '#64748b' }}>
                  МАЛЫЙ БИЗНЕС
                </span>
              </div>
              <div className="lp-plan-price">14 900 ₸</div>
              <div className="lp-plan-period">в месяц за организацию</div>
              <ul className="lp-plan-features">
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>До 3 роутеров MikroTik</span>
                </li>
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Полный аудит 322/НҚ (CSV / XLSX)</span>
                </li>
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>SMS-вход + eGov QR + ОСМС</span>
                </li>
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Мониторинг 24/7 и Telegram-алерты</span>
                </li>
              </ul>
              <button
                type="button"
                className="lp-btn lp-btn-ghost"
                onClick={() => onOpenAuth('register')}
              >
                Подключить Starter
              </button>
            </div>

            {/* Business (Featured) */}
            <div className="lp-plan featured">
              <div className="lp-plan-head">
                <span className="lp-plan-name">Business</span>
                <span className="lp-plan-badge">ПОПУЛЯРНЫЙ</span>
              </div>
              <div className="lp-plan-price">34 900 ₸</div>
              <div className="lp-plan-period">в месяц за организацию</div>
              <ul className="lp-plan-features">
                <li>
                  <Check size={14} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>До 15 роутеров и сеть филиалов</span>
                </li>
                <li>
                  <Check size={14} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Платный VIP Wi-Fi (Freedom Pay / БЦК / Kaspi)</span>
                </li>
                <li>
                  <Check size={14} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>ИИ-инженер OpenRouter 24/7</span>
                </li>
                <li>
                  <Check size={14} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Снимки конфигов .rsc и откат</span>
                </li>
              </ul>
              <button
                type="button"
                className="lp-btn lp-btn-primary"
                onClick={() => onOpenAuth('register')}
              >
                Выбрать Business
              </button>
            </div>

            {/* Enterprise */}
            <div className="lp-plan">
              <div className="lp-plan-head">
                <span className="lp-plan-name">Enterprise</span>
                <span className="lp-mono" style={{ fontSize: 11, color: '#64748b' }}>
                  ТРЦ / КЛИНИКИ
                </span>
              </div>
              <div className="lp-plan-price">По запросу</div>
              <div className="lp-plan-period">договор, ЭСФ, SLA 99.9%</div>
              <ul className="lp-plan-features">
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Неограниченно роутеров и точек AP</span>
                </li>
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Локальный сервер или выделенный ЦОД в РК</span>
                </li>
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Выездной монтаж и настройка под ключ</span>
                </li>
                <li>
                  <Check size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Персональный инженер utel.cc</span>
                </li>
              </ul>
              <button
                type="button"
                className="lp-btn lp-btn-ghost"
                onClick={() => onOpenAuth('register')}
              >
                Запросить внедрение
              </button>
            </div>
          </div>

          {/* High-Contrast Architectural CTA Banner */}
          <div className="lp-cta-banner">
            <div>
              <h3 className="lp-cta-title">
                Запустите законный и управляемый Wi-Fi на вашем объекте сегодня
              </h3>
              <p className="lp-cta-sub">
                Создайте аккаунт за 30 секунд, получите готовый скрипт для MikroTik и протестируйте
                Captive Portal с eGov, ОСМС, Freedom Pay и БЦК.
              </p>
            </div>
            <div className="lp-cta-actions">
              <button
                type="button"
                className="lp-btn lp-btn-amber"
                onClick={() => onOpenAuth('register')}
              >
                <span>Начать бесплатно (Регистрация)</span>
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="lp-btn lp-btn-outline-light"
                onClick={() => onOpenAuth('login')}
              >
                Войти в кабинет
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          Footer — utel.cc
         ================================================================ */}
      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer-grid">
            <div>
              <a href="#topology" className="lp-brand">
                <span className="lp-brand-mark lp-mono">14</span>
                <span className="lp-brand-text">
                  <span className="lp-brand-name">utel.cc · WifiMik</span>
                  <span className="lp-brand-sub">SaaS-платформа управления MikroTik и Wi-Fi</span>
                </span>
              </a>
              <p className="lp-footer-desc">
                Проектирование, автоматизация и круглосуточный мониторинг публичных Wi-Fi сетей в
                Казахстане с соблюдением Приказа № 322/НҚ.
              </p>
            </div>

            <div>
              <div className="lp-footer-col-title">Разделы</div>
              <ul className="lp-footer-list">
                <li>
                  <a href="#topology">{label('landing.navTopology', 'Топология')}</a>
                </li>
                <li>
                  <a href="#smart-wifi">{label('landing.navSmartWifi', 'Умный интернет')}</a>
                </li>
                <li>
                  <a href="#how-it-works">{label('landing.navHowItWorks', 'Как это работает')}</a>
                </li>
                <li>
                  <a href="#pricing">{label('landing.navPricing', 'Тарифы')}</a>
                </li>
              </ul>
            </div>

            <div>
              <div className="lp-footer-col-title">Контакты utel.cc</div>
              <ul className="lp-footer-list">
                <li>г. Павлодар, ул. Каирбаева, 90</li>
                <li>
                  <a href="tel:+77001001101" className="lp-mono">
                    +7 700 100-11-01
                  </a>
                </li>
                <li>
                  <a href="mailto:info@utel.cc" className="lp-mono">
                    info@utel.cc
                  </a>
                </li>
                <li style={{ display: 'flex', gap: 12, marginTop: 4 }}>
                  <button
                    type="button"
                    className="lp-btn lp-btn-ghost"
                    style={{ padding: '6px 12px', fontSize: 12.5 }}
                    onClick={() => onOpenAuth('login')}
                  >
                    {label('landing.btnLogin', 'Вход')}
                  </button>
                  <button
                    type="button"
                    className="lp-btn lp-btn-primary"
                    style={{ padding: '6px 12px', fontSize: 12.5 }}
                    onClick={() => onOpenAuth('register')}
                  >
                    {label('landing.btnRegister', 'Регистрация')}
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="lp-footer-bottom">
            <span>© {CURRENT_YEAR} utel.cc. Все права защищены.</span>
            <span className="lp-mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <ShieldCheck size={13} color="#059669" /> Приказ № 322/НҚ РК
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Lock size={13} color="#0284c7" /> VLAN Isolation
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Network size={13} color="#f59e0b" /> RouterOS v6/v7
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Server size={13} color="#475569" /> ЦОД РК
              </span>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default LandingView;

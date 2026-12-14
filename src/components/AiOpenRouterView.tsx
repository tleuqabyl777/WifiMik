import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  KeyRound,
  Send,
  Settings2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../i18n';
import type { ChatMessage, MikroTikDevice, OpenRouterSettings } from '../types';

interface AiOpenRouterViewProps {
  device: MikroTikDevice | undefined;
  settings: OpenRouterSettings;
  popularModels: Array<{ id: string; name: string; tag: string }>;
  onRefreshState: () => Promise<void>;
  onApplyScriptToConfig: (script: string) => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}

const QUICK_PROMPTS = [
  'Проверь текущую конфигурацию устройства на соответствие Приказу № 322/НҚ РК и укажи риски.',
  'Сгенерируй RouterOS v7 скрипт для QoS 15M/10M, L2 Client Isolation и блокировки торрентов.',
  'Подготовь скрипт первичной привязки сервера MikroTik CHR (3 NIC: WAN, Guest VLAN, Mgmt) + WireGuard.',
  'Проанализируй текущую нагрузку точек доступа, SMS-баланс и события антифрода. Что оптимизировать?',
];

export function AiOpenRouterView({
  device,
  settings,
  popularModels,
  onRefreshState,
  onApplyScriptToConfig,
  onToast,
}: AiOpenRouterViewProps) {
  const { t } = useI18n();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Здравствуйте! Я ИИ-инженер ИП «14.kz», работающий через OpenRouter. Я автоматически вижу телеметрию и конфиг выбранного MikroTik (${device?.name ?? 'не выбран'}), знаю требования Приказа № 322/НҚ РК и архитектуру вашего КП.\n\nВведите API-ключ OpenRouter в панели справа (или протестируйте превью прямо сейчас) и выберите задачу ниже.`,
      timestamp: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
      model: settings.hasApiKey ? settings.model : 'OpenRouter (ожидание ключа)',
    },
  ]);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [modelInput, setModelInput] = useState(settings.model);
  const [temperature, setTemperature] = useState(settings.temperature);
  const [includeContext, setIncludeContext] = useState(settings.includeDeviceContext);
  const [savingSettings, setSavingSettings] = useState(false);

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!text || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!promptOverride) setInput('');
    setSending(true);

    try {
      const apiMessages = nextMessages
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, content: m.content }));

      const reply = await api.chatWithAi(apiMessages, device?.id);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: reply.content,
          timestamp: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
          model: reply.model,
          extractedScript: reply.extractedScript,
        },
      ]);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      onToast(errMsg, true);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `Ошибка запроса к OpenRouter: ${errMsg}`,
          timestamp: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
          model: 'error',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await api.saveOpenRouterSettings({
        apiKey: apiKeyInput.trim() || undefined,
        model: modelInput.trim(),
        temperature,
        includeDeviceContext: includeContext,
      });
      await onRefreshState();
      setApiKeyInput('');
      onToast('Настройки OpenRouter сохранены.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка сохранения настроек OpenRouter', true);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleClearKey = async () => {
    try {
      await api.saveOpenRouterSettings({ clearApiKey: true });
      await onRefreshState();
      onToast('API-ключ OpenRouter удалён из локального хранилища.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка сброса ключа', true);
    }
  };

  return (
    <div className="ai-layout">
      <section className="card chat-card">
        <div
          style={{
            padding: '15px 20px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                background: 'var(--navy)',
                color: 'var(--brand)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <Bot size={18} />
            </div>
            <div>
              <h2 className="card-title">{t('ai.title')}</h2>
              <p className="card-desc">
                Контекст: <strong>{device?.name ?? 'нет устройства'}</strong> · {t('ai.modelLabel')}:{' '}
                <span className="mono">{settings.model}</span>
              </p>
            </div>
          </div>

          <span className={`badge ${settings.hasApiKey ? 'badge-success' : 'badge-warning'}`}>
            <Sparkles size={12} />
            {settings.hasApiKey ? t('ai.connected') : t('ai.keyMissing')}
          </span>
        </div>

        <div className="chat-messages">
          {messages.map((msg) => (
            <div key={msg.id} className={`chat-bubble ${msg.role}`}>
              <div>{msg.content}</div>
              {msg.extractedScript && device && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => onApplyScriptToConfig(msg.extractedScript!)}
                  >
                    {t('ai.transferScript')} («{device.name}»)
                    <ArrowRight size={13} />
                  </button>
                </div>
              )}
              <div className="chat-meta">
                <span>{msg.model || 'Вы'}</span>
                <span>{msg.timestamp}</span>
              </div>
            </div>
          ))}
          {sending && (
            <div className="chat-bubble assistant" style={{ color: 'var(--text-muted)' }}>
              ИИ-инженер анализирует конфигурацию MikroTik...
            </div>
          )}
        </div>

        <div className="chat-composer">
          <div className="quick-prompts">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                className="prompt-chip"
                onClick={() => handleSend(q)}
              >
                {q.length > 68 ? q.slice(0, 68) + '…' : q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            style={{ display: 'flex', gap: 8 }}
          >
            <input
              id="ai-chat-input"
              className="input"
              placeholder="Спросите про настройку RouterOS v7, Приказ 322/НҚ, VLAN, QoS или диагностику..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button
              id="btn-ai-send"
              type="submit"
              className="btn btn-primary"
              disabled={sending || !input.trim()}
            >
              <Send size={15} />
              {t('ai.sendBtn')}
            </button>
          </form>
        </div>
      </section>

      <aside className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">{t('ai.settingsTitle')}</h3>
            <p className="card-desc">Подключение любой LLM через openrouter.ai</p>
          </div>
          <Settings2 size={18} color="#475569" />
        </div>

        <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-field">
            <label className="form-label" htmlFor="or-api-key">
              {t('ai.apiKeyLabel')}
            </label>
            <input
              id="or-api-key"
              type="password"
              className="input mono"
              placeholder={settings.hasApiKey ? `Сохранён: ${settings.apiKeyPreview}` : 'sk-or-v1-...'}
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
            />
            {settings.hasApiKey && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <span style={{ fontSize: 11.5, color: 'var(--success)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <CheckCircle2 size={12} /> Ключ активен ({settings.apiKeyPreview})
                </span>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleClearKey}
                  style={{ padding: '3px 7px' }}
                >
                  <Trash2 size={11} />
                </button>
              </div>
            )}
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="or-model-select">
              Быстрый выбор модели
            </label>
            <select
              id="or-model-select"
              className="select"
              value={popularModels.some((m) => m.id === modelInput) ? modelInput : 'custom'}
              onChange={(e) => {
                if (e.target.value !== 'custom') setModelInput(e.target.value);
              }}
            >
              {popularModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.tag}
                </option>
              ))}
              <option value="custom">Другая модель (введите ID ниже)</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="or-model-id">
              ID модели OpenRouter
            </label>
            <input
              id="or-model-id"
              className="input mono"
              value={modelInput}
              onChange={(e) => setModelInput(e.target.value)}
              placeholder="anthropic/claude-3.5-sonnet"
            />
          </div>

          <div className="form-field">
            <label className="form-label">
              Температура генерации: <span className="mono">{temperature}</span>
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
            />
          </div>

          <div className="toggle-row">
            <div>
              <div className="toggle-title">Контекст MikroTik</div>
              <div className="toggle-sub">Передавать телеметрию, VLAN, QoS и SMS-баланс в промпт</div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={includeContext}
                onChange={(e) => setIncludeContext(e.target.checked)}
              />
              <span className="switch-slider" />
            </label>
          </div>

          <button
            id="btn-save-openrouter"
            type="submit"
            className="btn btn-dark"
            disabled={savingSettings}
          >
            <KeyRound size={15} />
            {savingSettings ? 'Сохранение...' : 'Сохранить настройки OpenRouter'}
          </button>
        </form>
      </aside>
    </div>
  );
}

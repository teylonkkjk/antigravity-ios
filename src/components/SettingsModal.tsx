import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Laptop,
  Plus,
  Trash2,
  Upload,
  X,
  AlertCircle,
} from 'lucide-react';
import { testGeminiApiKey } from '../services/geminiDirectClient';
import { checkPcHealth } from '../services/pcBridgeClient';
import { buildBackupJson, parseBackupJson } from '../storage/store';
import type { AppSettings, Conversation, FontSizeOption, ThemeMode } from '../types/antigravity';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  conversations: Conversation[];
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onRestoreBackup: (settings: AppSettings, conversations: Conversation[]) => void;
  onPcHealthUpdated: (ok: boolean) => void;
}

export function SettingsModal({
  open,
  settings,
  conversations,
  onClose,
  onUpdateSettings,
  onRestoreBackup,
  onPcHealthUpdated,
}: SettingsModalProps) {
  const [tab, setTab] = useState<'bridge' | 'gemini' | 'appearance'>('bridge');
  const [showKey, setShowKey] = useState(false);
  const [pcTestMsg, setPcTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [keyTestMsg, setKeyTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingPc, setTestingPc] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [newSnipTitle, setNewSnipTitle] = useState('');
  const [newSnipContent, setNewSnipContent] = useState('');

  if (!open) return null;

  const handleTestPc = async () => {
    setTestingPc(true);
    setPcTestMsg(null);
    try {
      const info = await checkPcHealth(settings.pcBridgeUrl, settings.pcBridgePin);
      onPcHealthUpdated(true);
      setPcTestMsg({
        ok: true,
        text: `Conectado em ${info.hostname} (${info.latencyMs}ms) · LAN ${info.lanIp}${
          info.tailscaleIp ? ` · Tailscale ${info.tailscaleIp}` : ''
        } · ${info.workspaceCount} projetos`,
      });
    } catch (err) {
      onPcHealthUpdated(false);
      setPcTestMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Falha ao conectar na Ponte PC.',
      });
    } finally {
      setTestingPc(false);
    }
  };

  const handleTestKey = async () => {
    setTestingKey(true);
    setKeyTestMsg(null);
    const res = await testGeminiApiKey(settings.geminiApiKey);
    setKeyTestMsg({ ok: res.ok, text: res.message });
    setTestingKey(false);
  };

  const handleExportBackup = () => {
    const json = buildBackupJson(settings, conversations);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `antigravity-ios-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      onRestoreBackup(parsed.settings, parsed.conversations);
      setPcTestMsg({ ok: true, text: 'Backup restaurado com sucesso!' });
    } catch (err) {
      setPcTestMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Falha ao importar backup.',
      });
    }
    e.target.value = '';
  };

  const handleAddSnippet = () => {
    if (!newSnipTitle.trim() || !newSnipContent.trim()) return;
    onUpdateSettings({
      savedSnippets: [
        ...settings.savedSnippets,
        {
          id: `snip_${Date.now()}`,
          title: newSnipTitle.trim(),
          content: newSnipContent.trim(),
        },
      ],
    });
    setNewSnipTitle('');
    setNewSnipContent('');
  };

  return (
    <div className="ag-backdrop">
      <div className="ag-modal-full">
        <div className="ag-modal-head">
          <strong style={{ fontSize: 17 }}>Ajustes do Antigravity</strong>
          <button type="button" className="ag-icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '10px 16px 0' }}>
          <div className="ag-segmented">
            <button
              type="button"
              className={tab === 'bridge' ? 'active' : ''}
              onClick={() => setTab('bridge')}
            >
              Ponte PC
            </button>
            <button
              type="button"
              className={tab === 'gemini' ? 'active' : ''}
              onClick={() => setTab('gemini')}
            >
              Gemini API
            </button>
            <button
              type="button"
              className={tab === 'appearance' ? 'active' : ''}
              onClick={() => setTab('appearance')}
            >
              Visual & Dados
            </button>
          </div>
        </div>

        <div className="ag-modal-body">
          {tab === 'bridge' && (
            <>
              <div className="ag-field-group">
                <div style={{ fontWeight: 700, fontSize: 14 }}>Modo de Operação</div>
                <div className="ag-segmented">
                  {(
                    [
                      ['hybrid', 'Híbrido'],
                      ['pc_only', 'Só PC'],
                      ['direct_only', 'Só Direto'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={settings.mode === val ? 'active' : ''}
                      onClick={() => onUpdateSettings({ mode: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  No modo <strong>Híbrido</strong>, o app usa seu notebook Windows quando online
                  (com acesso real aos arquivos e PowerShell) e alterna automaticamente para a Gemini
                  API direta no iPhone quando o PC estiver desligado.
                </div>
              </div>

              <div className="ag-field-group">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14 }}>
                  <Laptop size={16} style={{ color: 'var(--accent-2)' }} />
                  <span>Conexão com o Notebook</span>
                </div>

                <label className="ag-label">
                  Endereço da Ponte PC (Wi-Fi ou Tailscale)
                  <input
                    type="url"
                    className="ag-input"
                    placeholder="http://192.168.0.100:8787"
                    value={settings.pcBridgeUrl}
                    onChange={(e) => onUpdateSettings({ pcBridgeUrl: e.target.value })}
                  />
                </label>

                <label className="ag-label">
                  PIN de Segurança (6 dígitos)
                  <input
                    type="text"
                    inputMode="numeric"
                    className="ag-input"
                    placeholder="Ex: 482910"
                    value={settings.pcBridgePin}
                    onChange={(e) => onUpdateSettings({ pcBridgePin: e.target.value })}
                  />
                </label>

                <button
                  type="button"
                  className="ag-btn primary"
                  onClick={handleTestPc}
                  disabled={testingPc}
                >
                  {testingPc ? 'Testando conexão...' : 'Testar Ponte PC'}
                </button>

                {pcTestMsg && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      padding: 10,
                      borderRadius: 10,
                      fontSize: 12.5,
                      background: pcTestMsg.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                      color: pcTestMsg.ok ? 'var(--success)' : 'var(--danger)',
                    }}
                  >
                    {pcTestMsg.ok ? (
                      <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                    ) : (
                      <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                    )}
                    <span>{pcTestMsg.text}</span>
                  </div>
                )}
              </div>

              <div className="ag-field-group">
                <div style={{ fontWeight: 700, fontSize: 14 }}>Como iniciar no Windows</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  1. Abra <code>bridge/Iniciar-Antigravity-Bridge.bat</code> no seu notebook.
                  <br />
                  2. Copie o endereço IP (LAN ou Tailscale <code>100.x.x.x</code>) e o PIN exibidos
                  na janela.
                  <br />
                  3. Para usar fora de casa pelo 4G/5G, mantenha o <strong>Tailscale</strong>{' '}
                  conectado no Windows e no iPhone.
                </div>
              </div>
            </>
          )}

          {tab === 'gemini' && (
            <>
              <div className="ag-field-group">
                <label className="ag-label">
                  Gemini API Key (Google AI Studio)
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type={showKey ? 'text' : 'password'}
                      className="ag-input"
                      placeholder="AIza..."
                      value={settings.geminiApiKey}
                      onChange={(e) => onUpdateSettings({ geminiApiKey: e.target.value })}
                    />
                    <button
                      type="button"
                      className="ag-icon-btn"
                      onClick={() => setShowKey((s) => !s)}
                      aria-label="Mostrar ou ocultar chave"
                    >
                      {showKey ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </label>

                <button
                  type="button"
                  className="ag-btn primary"
                  onClick={handleTestKey}
                  disabled={testingKey}
                >
                  {testingKey ? 'Validando...' : 'Testar Gemini API Key'}
                </button>

                {keyTestMsg && (
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      fontSize: 12.5,
                      background: keyTestMsg.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                      color: keyTestMsg.ok ? 'var(--success)' : 'var(--danger)',
                    }}
                  >
                    {keyTestMsg.text}
                  </div>
                )}
              </div>

              <div className="ag-field-group">
                <label className="ag-label">
                  Instrução de Sistema (System Prompt)
                  <textarea
                    className="ag-textarea-field"
                    value={settings.systemInstruction}
                    onChange={(e) => onUpdateSettings({ systemInstruction: e.target.value })}
                  />
                </label>
              </div>
            </>
          )}

          {tab === 'appearance' && (
            <>
              <div className="ag-field-group">
                <div style={{ fontWeight: 700, fontSize: 14 }}>Tema do App</div>
                <div className="ag-segmented">
                  {(
                    [
                      ['antigravity-dark', 'Dark'],
                      ['oled', 'OLED'],
                      ['light', 'Claro'],
                    ] as [ThemeMode, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={settings.theme === val ? 'active' : ''}
                      onClick={() => onUpdateSettings({ theme: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div style={{ fontWeight: 700, fontSize: 14, marginTop: 4 }}>Tamanho da Fonte</div>
                <div className="ag-segmented">
                  {(
                    [
                      ['sm', 'Compacto'],
                      ['md', 'Padrão'],
                      ['lg', 'Grande'],
                    ] as [FontSizeOption, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={settings.fontSize === val ? 'active' : ''}
                      onClick={() => onUpdateSettings({ fontSize: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ag-field-group">
                <div style={{ fontWeight: 700, fontSize: 14 }}>Snippets para @menções</div>
                {settings.savedSnippets.map((snip) => (
                  <div
                    key={snip.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'var(--bg-app)',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{snip.title}</div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--text-secondary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {snip.content}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="ag-mini-btn"
                      onClick={() =>
                        onUpdateSettings({
                          savedSnippets: settings.savedSnippets.filter((s) => s.id !== snip.id),
                        })
                      }
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}

                <input
                  type="text"
                  className="ag-input"
                  placeholder="Título do snippet"
                  value={newSnipTitle}
                  onChange={(e) => setNewSnipTitle(e.target.value)}
                />
                <textarea
                  className="ag-textarea-field"
                  placeholder="Conteúdo do snippet..."
                  value={newSnipContent}
                  onChange={(e) => setNewSnipContent(e.target.value)}
                />
                <button type="button" className="ag-btn" onClick={handleAddSnippet}>
                  <Plus size={15} />
                  <span>Adicionar Snippet</span>
                </button>
              </div>

              <div className="ag-field-group">
                <div style={{ fontWeight: 700, fontSize: 14 }}>Backup de Conversas & Ajustes</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="ag-btn"
                    style={{ flex: 1 }}
                    onClick={handleExportBackup}
                  >
                    <Download size={15} />
                    <span>Exportar JSON</span>
                  </button>
                  <label className="ag-btn" style={{ flex: 1, cursor: 'pointer' }}>
                    <Upload size={15} />
                    <span>Importar JSON</span>
                    <input
                      type="file"
                      accept="application/json"
                      style={{ display: 'none' }}
                      onChange={handleImportBackup}
                    />
                  </label>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

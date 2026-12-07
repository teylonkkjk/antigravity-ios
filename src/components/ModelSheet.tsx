import { Check, Cloud, Cpu, Globe, Laptop, Terminal, X } from 'lucide-react';
import { MODEL_OPTIONS, type AppSettings, type ModelId } from '../types/antigravity';

interface ModelSheetProps {
  open: boolean;
  activeModel: ModelId;
  settings: AppSettings;
  onClose: () => void;
  onSelectModel: (model: ModelId) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export function ModelSheet({
  open,
  activeModel,
  settings,
  onClose,
  onSelectModel,
  onUpdateSettings,
}: ModelSheetProps) {
  if (!open) return null;

  return (
    <div className="ag-backdrop" onClick={onClose}>
      <div className="ag-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <strong style={{ fontSize: 16 }}>Modelo & Ferramentas</strong>
          <button type="button" className="ag-icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {MODEL_OPTIONS.map((m) => {
            const selected = m.id === activeModel;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onSelectModel(m.id);
                  onClose();
                }}
                style={{
                  textAlign: 'left',
                  padding: '11px 12px',
                  borderRadius: 14,
                  border: selected
                    ? '1px solid var(--accent)'
                    : '1px solid var(--border-subtle)',
                  background: selected ? 'var(--accent-soft)' : 'var(--bg-app)',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 10,
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  {m.isManagedAgent ? (
                    <Cloud size={18} style={{ color: '#c084fc', marginTop: 2, flexShrink: 0 }} />
                  ) : (
                    <Cpu size={18} style={{ color: 'var(--accent-2)', marginTop: 2, flexShrink: 0 }} />
                  )}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>{m.label}</span>
                      <span
                        style={{
                          fontSize: 10.5,
                          padding: '2px 6px',
                          borderRadius: 6,
                          background: 'var(--bg-elevated)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {m.badge} · {m.contextWindow}
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                      {m.description}
                    </div>
                  </div>
                </div>
                {selected && <Check size={18} style={{ color: 'var(--accent-2)', flexShrink: 0 }} />}
              </button>
            );
          })}
        </div>

        <div className="ag-field-group">
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
            Capacidades Ativas
          </div>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 13.5,
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Laptop size={15} style={{ color: 'var(--success)' }} />
              Ferramentas do PC (arquivos & PowerShell)
            </span>
            <input
              type="checkbox"
              checked={settings.enablePcTools}
              onChange={(e) => onUpdateSettings({ enablePcTools: e.target.checked })}
            />
          </label>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 13.5,
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Globe size={15} style={{ color: 'var(--accent-2)' }} />
              Google Search (modo Gemini direto)
            </span>
            <input
              type="checkbox"
              checked={settings.enableGoogleSearch}
              onChange={(e) => onUpdateSettings({ enableGoogleSearch: e.target.checked })}
            />
          </label>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 13.5,
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Terminal size={15} style={{ color: 'var(--warning)' }} />
              Code Execution (sandbox Gemini direto)
            </span>
            <input
              type="checkbox"
              checked={settings.enableCodeExecution}
              onChange={(e) => onUpdateSettings({ enableCodeExecution: e.target.checked })}
            />
          </label>
        </div>
      </div>
    </div>
  );
}

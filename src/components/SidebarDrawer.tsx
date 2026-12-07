import { useMemo, useState } from 'react';
import {
  Folder,
  Laptop,
  MessageSquare,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  ConnectionMode,
  Conversation,
  LocalAntigravityConversation,
  PcHealthInfo,
  WorkspaceEntry,
} from '../types/antigravity';

interface SidebarDrawerProps {
  open: boolean;
  settings: AppSettings;
  pcHealth: PcHealthInfo | null;
  workspaces: WorkspaceEntry[];
  activeWorkspace: string;
  conversations: Conversation[];
  activeConversationId: string;
  localAntigravityConvs: LocalAntigravityConversation[];
  onClose: () => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onTogglePinConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onSelectWorkspace: (workspace: string) => void;
  onChangeMode: (mode: ConnectionMode) => void;
  onRefreshPc: () => void;
  onOpenSettings: () => void;
}

export function SidebarDrawer({
  open,
  settings,
  pcHealth,
  workspaces,
  activeWorkspace,
  conversations,
  activeConversationId,
  localAntigravityConvs,
  onClose,
  onNewChat,
  onSelectConversation,
  onTogglePinConversation,
  onDeleteConversation,
  onSelectWorkspace,
  onChangeMode,
  onRefreshPc,
  onOpenSettings,
}: SidebarDrawerProps) {
  const [search, setSearch] = useState('');

  const filteredConvs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...conversations].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
    if (!q) return sorted;
    return sorted.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.workspace.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, search]);

  if (!open) return null;

  return (
    <div className="ag-backdrop" onClick={onClose}>
      <aside className="ag-drawer" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <strong style={{ fontSize: 16 }}>Antigravity</strong>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="ag-icon-btn"
              onClick={() => {
                onNewChat();
                onClose();
              }}
              aria-label="Nova conversa"
            >
              <Plus size={18} />
            </button>
            <button type="button" className="ag-icon-btn" onClick={onClose} aria-label="Fechar">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="ag-segmented">
          {(
            [
              ['hybrid', 'Híbrido'],
              ['pc_only', 'PC'],
              ['direct_only', 'Direto'],
            ] as const
          ).map(([modeVal, label]) => (
            <button
              key={modeVal}
              type="button"
              className={settings.mode === modeVal ? 'active' : ''}
              onClick={() => onChangeMode(modeVal)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* PC Status + Workspaces */}
        <div className="ag-field-group" style={{ padding: 11, gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700 }}>
              <Laptop size={14} style={{ color: pcHealth?.ok ? 'var(--success)' : 'var(--text-muted)' }} />
              {pcHealth?.ok ? `${pcHealth.hostname} (${pcHealth.latencyMs}ms)` : 'Ponte PC offline'}
            </span>
            <button
              type="button"
              className="ag-mini-btn"
              onClick={onRefreshPc}
              title="Reconectar Ponte PC"
            >
              <RefreshCw size={12} />
            </button>
          </div>

          {pcHealth?.ok && (
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              CPU {Math.round(pcHealth.cpuPercent)}% · RAM {Math.round(pcHealth.ramPercent)}% ·{' '}
              {pcHealth.workspaceCount} projetos
            </div>
          )}

          {workspaces.length > 0 && (
            <label className="ag-label" style={{ fontSize: 11.5 }}>
              Workspace Ativo
              <select
                className="ag-select"
                style={{ height: 36, fontSize: 13 }}
                value={activeWorkspace}
                onChange={(e) => onSelectWorkspace(e.target.value)}
              >
                <option value="">Nenhum selecionado</option>
                {workspaces.map((ws) => (
                  <option key={ws.name} value={ws.name}>
                    {ws.name} {ws.gitBranch ? `(${ws.gitBranch})` : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* Search */}
        <div style={{ position: 'relative' }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: 11,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            type="text"
            className="ag-input"
            style={{ height: 36, paddingLeft: 32, fontSize: 13 }}
            placeholder="Buscar conversas..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Conversations */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', padding: '2px 4px' }}>
            CONVERSAS ({filteredConvs.length})
          </div>
          {filteredConvs.map((conv) => {
            const active = conv.id === activeConversationId;
            return (
              <div
                key={conv.id}
                className={`ag-conv-item ${active ? 'active' : ''}`}
                onClick={() => {
                  onSelectConversation(conv.id);
                  onClose();
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 13,
                      fontWeight: active ? 700 : 500,
                    }}
                  >
                    {conv.pinned && <Pin size={11} style={{ color: 'var(--accent-2)', flexShrink: 0 }} />}
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {conv.title}
                    </span>
                  </div>
                  {conv.workspace && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 11,
                        color: 'var(--text-muted)',
                        marginTop: 2,
                      }}
                    >
                      <Folder size={10} />
                      <span>{conv.workspace}</span>
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="ag-mini-btn"
                    onClick={() => onTogglePinConversation(conv.id)}
                    title={conv.pinned ? 'Desafixar' : 'Fixar'}
                  >
                    <Pin size={11} />
                  </button>
                  <button
                    type="button"
                    className="ag-mini-btn"
                    onClick={() => onDeleteConversation(conv.id)}
                    title="Excluir"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            );
          })}

          {localAntigravityConvs.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', padding: '4px' }}>
                ANTIGRAVITY NO PC ({localAntigravityConvs.length})
              </div>
              {localAntigravityConvs.slice(0, 6).map((lc) => (
                <div
                  key={lc.id}
                  style={{
                    padding: '6px 8px',
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <MessageSquare size={12} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {lc.title || lc.summary || lc.id}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          className="ag-btn"
          onClick={() => {
            onClose();
            onOpenSettings();
          }}
        >
          <Settings size={16} />
          <span>Ajustes & Ponte PC</span>
        </button>
      </aside>
    </div>
  );
}

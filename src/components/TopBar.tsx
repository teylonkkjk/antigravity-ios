import { ChevronDown, Menu, SquarePen, Cpu, Cloud, Laptop, AlertTriangle } from 'lucide-react';
import type { RouteDecision } from '../services/hybridRouter';
import type { ModelId } from '../types/antigravity';
import { getModelOption } from '../types/antigravity';

interface TopBarProps {
  model: ModelId;
  route: RouteDecision;
  onOpenDrawer: () => void;
  onOpenModelSheet: () => void;
  onOpenSettings: () => void;
  onNewChat: () => void;
}

export function TopBar({
  model,
  route,
  onOpenDrawer,
  onOpenModelSheet,
  onOpenSettings,
  onNewChat,
}: TopBarProps) {
  const modelDef = getModelOption(model);

  const badgeClass =
    route.target === 'pc-bridge'
      ? 'pc'
      : route.target === 'gemini-direct'
      ? 'direct'
      : route.target === 'antigravity-cloud'
      ? 'cloud'
      : 'warn';

  const BadgeIcon =
    route.target === 'pc-bridge'
      ? Laptop
      : route.target === 'antigravity-cloud'
      ? Cloud
      : route.target === 'gemini-direct'
      ? Cpu
      : AlertTriangle;

  return (
    <header className="ag-topbar">
      <button
        type="button"
        className="ag-icon-btn"
        onClick={onOpenDrawer}
        aria-label="Abrir menu lateral"
      >
        <Menu size={19} />
      </button>

      <div className="ag-topbar-center">
        <button
          type="button"
          className="ag-model-pill"
          onClick={onOpenModelSheet}
          title={modelDef.label}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {modelDef.shortLabel}
          </span>
          <ChevronDown size={14} style={{ opacity: 0.7, flexShrink: 0 }} />
        </button>

        <button
          type="button"
          className={`ag-engine-badge ${badgeClass}`}
          onClick={onOpenSettings}
          title={route.reason}
        >
          <BadgeIcon size={12} />
          <span>{route.badgeLabel}</span>
        </button>
      </div>

      <button
        type="button"
        className="ag-icon-btn"
        onClick={onNewChat}
        aria-label="Nova conversa"
      >
        <SquarePen size={18} />
      </button>
    </header>
  );
}

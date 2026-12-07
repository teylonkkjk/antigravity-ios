import type { ConnectionMode, EngineKind, ModelId } from '../types/antigravity';
import { getModelOption } from '../types/antigravity';

export interface RouteDecision {
  target: EngineKind | 'unconfigured';
  badgeLabel: string;
  reason: string;
  isFallback: boolean;
}

export interface RouteInput {
  mode: ConnectionMode;
  pcOnline: boolean;
  hasPcServerKey: boolean;
  hasClientGeminiKey: boolean;
  model: ModelId;
}

export function resolveExecutionRoute({
  mode,
  pcOnline,
  hasPcServerKey,
  hasClientGeminiKey,
  model,
}: RouteInput): RouteDecision {
  const modelDef = getModelOption(model);

  if (modelDef.isManagedAgent) {
    if (hasClientGeminiKey) {
      return {
        target: 'antigravity-cloud',
        badgeLabel: 'Cloud VM',
        reason: 'Agente Antigravity Cloud em sandbox remoto via Gemini API.',
        isFallback: false,
      };
    }
    if (pcOnline && hasPcServerKey && mode !== 'direct_only') {
      return {
        target: 'pc-bridge',
        badgeLabel: 'PC Bridge',
        reason: 'Roteado via Ponte PC usando chave do servidor.',
        isFallback: false,
      };
    }
    return {
      target: 'unconfigured',
      badgeLabel: 'Configurar',
      reason: 'Configure sua Gemini API Key nos Ajustes para usar o Cloud Agent.',
      isFallback: false,
    };
  }

  if (mode === 'pc_only') {
    if (pcOnline) {
      return {
        target: 'pc-bridge',
        badgeLabel: 'PC Online',
        reason: 'Conectado aos workspaces reais do notebook Windows.',
        isFallback: false,
      };
    }
    return {
      target: 'unconfigured',
      badgeLabel: 'PC Offline',
      reason: 'Modo Somente PC ativo, mas a Ponte PC está offline.',
      isFallback: false,
    };
  }

  if (mode === 'direct_only') {
    if (hasClientGeminiKey) {
      return {
        target: 'gemini-direct',
        badgeLabel: 'Gemini API',
        reason: 'Executando direto no iPhone via Gemini Interactions API.',
        isFallback: false,
      };
    }
    return {
      target: 'unconfigured',
      badgeLabel: 'Configurar',
      reason: 'Informe sua Gemini API Key nos Ajustes.',
      isFallback: false,
    };
  }

  // Hybrid mode
  if (pcOnline && (hasPcServerKey || hasClientGeminiKey)) {
    return {
      target: 'pc-bridge',
      badgeLabel: 'PC Online',
      reason: 'Modo Híbrido ativo: usando Ponte PC com acesso a arquivos e terminal.',
      isFallback: false,
    };
  }

  if (hasClientGeminiKey) {
    return {
      target: 'gemini-direct',
      badgeLabel: 'Gemini API',
      reason: pcOnline
        ? 'Ponte PC sem chave Gemini; executando direto pelo iPhone.'
        : 'Notebook offline: alternado automaticamente para Gemini API direta.',
      isFallback: !pcOnline,
    };
  }

  return {
    target: 'unconfigured',
    badgeLabel: 'Configurar',
    reason: 'Conecte a Ponte PC ou informe uma Gemini API Key nos Ajustes.',
    isFallback: false,
  };
}

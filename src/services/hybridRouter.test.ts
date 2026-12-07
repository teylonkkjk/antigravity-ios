import { describe, expect, it } from 'vitest';
import { resolveExecutionRoute } from './hybridRouter';

describe('resolveExecutionRoute', () => {
  it('prefers pc-bridge in hybrid mode when PC is online', () => {
    const decision = resolveExecutionRoute({
      mode: 'hybrid',
      pcOnline: true,
      hasPcServerKey: false,
      hasClientGeminiKey: true,
      model: 'gemini-4-hydrogen',
    });
    expect(decision.target).toBe('pc-bridge');
    expect(decision.isFallback).toBe(false);
  });

  it('falls back to gemini-direct in hybrid mode when PC is offline', () => {
    const decision = resolveExecutionRoute({
      mode: 'hybrid',
      pcOnline: false,
      hasPcServerKey: false,
      hasClientGeminiKey: true,
      model: 'gemini-4-hydrogen',
    });
    expect(decision.target).toBe('gemini-direct');
    expect(decision.isFallback).toBe(true);
  });

  it('respects pc_only when PC is offline', () => {
    const decision = resolveExecutionRoute({
      mode: 'pc_only',
      pcOnline: false,
      hasPcServerKey: false,
      hasClientGeminiKey: true,
      model: 'gemini-4-hydrogen',
    });
    expect(decision.target).toBe('unconfigured');
  });

  it('routes antigravity-preview-09-2026 to antigravity-cloud', () => {
    const decision = resolveExecutionRoute({
      mode: 'hybrid',
      pcOnline: true,
      hasPcServerKey: true,
      hasClientGeminiKey: true,
      model: 'antigravity-preview-09-2026',
    });
    expect(decision.target).toBe('antigravity-cloud');
  });
});

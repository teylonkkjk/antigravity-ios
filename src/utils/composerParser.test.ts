import { describe, expect, it } from 'vitest';
import { detectComposerTrigger, expandSlashCommand } from './composerParser';

describe('composerParser', () => {
  it('detects leading slash commands', () => {
    const trig = detectComposerTrigger('/pl', 3);
    expect(trig).toEqual({
      type: 'slash',
      query: 'pl',
      startIndex: 0,
      endIndex: 3,
    });
  });

  it('detects @mention mid-sentence', () => {
    const input = 'Revise o arquivo @app.ts por favor';
    const trig = detectComposerTrigger(input, 24);
    expect(trig).toEqual({
      type: 'mention',
      query: 'app.ts',
      startIndex: 17,
      endIndex: 24,
    });
  });

  it('expands /plan and /review directives', () => {
    const res = expandSlashCommand('/plan criar tela de login');
    expect(res.command).toBe('/plan');
    expect(res.expandedPrompt).toContain('MODO PLANEJAMENTO');
    expect(res.expandedPrompt).toContain('criar tela de login');
  });
});

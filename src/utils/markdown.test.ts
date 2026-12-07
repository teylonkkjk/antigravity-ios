import { describe, expect, it } from 'vitest';
import { parseInlineMarkdown, parseMarkdownBlocks, sanitizeHref } from './markdown';

describe('markdown parser', () => {
  it('parses fenced code blocks and headings', () => {
    const md = '# Título\n\n```ts\nconst x = 1;\n```';
    const blocks = parseMarkdownBlocks(md);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual({ type: 'heading', level: 1, text: 'Título' });
    expect(blocks[1]).toEqual({ type: 'code', language: 'ts', code: 'const x = 1;' });
  });

  it('parses markdown tables and alerts', () => {
    const md = '> [!TIP]\n> Use `npm run build`\n\n| A | B |\n| --- | --- |\n| 1 | 2 |';
    const blocks = parseMarkdownBlocks(md);
    expect(blocks[0]).toEqual({
      type: 'blockquote',
      alertType: 'TIP',
      lines: ['Use `npm run build`'],
    });
    expect(blocks[1]).toEqual({
      type: 'table',
      headers: ['A', 'B'],
      rows: [['1', '2']],
    });
  });

  it('sanitizes unsafe javascript: links', () => {
    expect(sanitizeHref('javascript:alert(1)')).toBe('#');
    expect(sanitizeHref('https://antigravity.google')).toBe('https://antigravity.google');
    const inline = parseInlineMarkdown('Veja [doc](javascript:evil()) e **negrito**');
    expect(inline.some((s) => s.type === 'link' && s.href === '#')).toBe(true);
    expect(inline.some((s) => s.type === 'bold' && s.text === 'negrito')).toBe(true);
  });
});

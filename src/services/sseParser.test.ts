import { describe, expect, it } from 'vitest';
import { createSSEParser } from './sseParser';

describe('createSSEParser', () => {
  it('handles fragmented chunks and CRLF events', () => {
    const parser = createSSEParser();
    expect(parser.push('event: text\r\ndata: {"te')).toEqual([]);
    const events = parser.push('xt":"olá"}\r\n\r\nevent: done\r\ndata: [DONE]\r\n\r\n');
    expect(events).toEqual([
      { event: 'text', data: '{"text":"olá"}' },
      { event: 'done', data: '[DONE]' },
    ]);
  });

  it('flushes trailing data without ending blank line', () => {
    const parser = createSSEParser();
    parser.push('data: {"ok":true}');
    expect(parser.flush()).toEqual([{ event: 'message', data: '{"ok":true}' }]);
  });
});

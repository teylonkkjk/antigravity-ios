export interface SSEEvent {
  event: string;
  data: string;
}

export interface SSEParser {
  push: (chunk: string) => SSEEvent[];
  flush: () => SSEEvent[];
}

export function createSSEParser(): SSEParser {
  let buffer = '';
  let currentEvent = 'message';
  let dataLines: string[] = [];

  const flushEvent = (out: SSEEvent[]) => {
    if (dataLines.length === 0 && currentEvent === 'message') {
      return;
    }
    const data = dataLines.join('\n');
    if (data || currentEvent !== 'message') {
      out.push({ event: currentEvent, data });
    }
    currentEvent = 'message';
    dataLines = [];
  };

  const processLine = (rawLine: string, out: SSEEvent[]) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line === '') {
      flushEvent(out);
      return;
    }
    if (line.startsWith(':')) {
      return;
    }
    const colonIdx = line.indexOf(':');
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    let value = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (field === 'event') {
      currentEvent = value || 'message';
    } else if (field === 'data') {
      dataLines.push(value);
    }
  };

  return {
    push(chunk: string): SSEEvent[] {
      const out: SSEEvent[] = [];
      buffer += chunk;
      let nlIdx = buffer.indexOf('\n');
      while (nlIdx !== -1) {
        const line = buffer.slice(0, nlIdx);
        buffer = buffer.slice(nlIdx + 1);
        processLine(line, out);
        nlIdx = buffer.indexOf('\n');
      }
      return out;
    },
    flush(): SSEEvent[] {
      const out: SSEEvent[] = [];
      if (buffer.length > 0) {
        processLine(buffer, out);
        buffer = '';
      }
      flushEvent(out);
      return out;
    },
  };
}

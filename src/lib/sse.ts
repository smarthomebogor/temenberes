export interface SseEventMessage {
  event: string;
  data: string;
}

export interface SubscribeSseOptions {
  url: string;
  headers?: Record<string, string>;
  onEvent: (msg: SseEventMessage) => void;
  onStatusChange?: (status: 'connecting' | 'open' | 'reconnecting' | 'unauthorized') => void;
  signal: AbortSignal;
}

/**
 * Connects to an authenticated Server-Sent Events endpoint using fetch + ReadableStream
 * so tokens and private room keys stay strictly inside HTTP headers instead of URL query strings.
 */
export function subscribeSse({ url, headers, onEvent, onStatusChange, signal }: SubscribeSseOptions): void {
  let retryDelay = 1000;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  signal.addEventListener(
    'abort',
    () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    },
    { once: true }
  );

  const connect = async () => {
    if (signal.aborted) return;
    onStatusChange?.(retryDelay === 1000 ? 'connecting' : 'reconnecting');

    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          ...(headers || {}),
        },
        signal,
        cache: 'no-store',
      });

      if (res.status === 401 || res.status === 403 || res.status === 404) {
        onStatusChange?.('unauthorized');
        return;
      }

      if (!res.ok || !res.body) {
        throw new Error(`SSE HTTP ${res.status}`);
      }

      retryDelay = 1000;
      onStatusChange?.('open');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundaryIndex = buffer.indexOf('\n\n');
        while (boundaryIndex !== -1) {
          const rawBlock = buffer.slice(0, boundaryIndex);
          buffer = buffer.slice(boundaryIndex + 2);

          if (rawBlock && !rawBlock.startsWith(':')) {
            let eventName = 'message';
            const dataLines: string[] = [];
            for (const line of rawBlock.split('\n')) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).trimStart());
              }
            }
            if (dataLines.length > 0) {
              onEvent({ event: eventName, data: dataLines.join('\n') });
            }
          }
          boundaryIndex = buffer.indexOf('\n\n');
        }
      }
    } catch {
      if (signal.aborted) return;
    }

    if (!signal.aborted) {
      onStatusChange?.('reconnecting');
      const wait = retryDelay;
      retryDelay = Math.min(10000, Math.round(retryDelay * 1.6));
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void connect();
      }, wait);
    }
  };

  void connect();
}

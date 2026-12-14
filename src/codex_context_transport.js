import { codexMeterSession } from './codex_context.js';

// One registry per CDP socket. Route by both the originating execution context
// and the page's subscription ID. Closing an old page cannot close a new one.
export function createCdpContextStreams(bridge, evaluate, onDelivered) {
  const streams = new Map();
  function remove(stream) {
    if (!stream || streams.get(stream.key) !== stream) return;
    streams.delete(stream.key);
    stream.dispose?.();
  }
  function clear(contextId) {
    for (const stream of streams.values()) {
      if (contextId === undefined || stream.contextId === contextId) remove(stream);
    }
  }
  function handle(contextId, { method, params }) {
    if (method !== 'subscribeContextUsage' && method !== 'unsubscribeContextUsage') return false;
    const id = params?.subscriptionId;
    if (!Number.isInteger(contextId) || typeof id !== 'string' || !/^cm_ctx_\d+$/.test(id)) return true;
    const key = contextId + ':' + id;
    const previous = streams.get(key);
    if (method === 'unsubscribeContextUsage') {
      remove(previous);
      return true;
    }
    const sessionUid = params.sessionUid;
    if (previous?.sessionUid === sessionUid || !codexMeterSession(sessionUid)) return true;
    remove(previous);
    const stream = { key, contextId, sessionUid };
    streams.set(key, stream);
    try {
      stream.dispose = bridge.subscribeContextUsage({ sessionUid }, (data) => {
        if (streams.get(key) !== stream || data.sessionUid !== sessionUid) return;
        const expression = 'window.__crossmemCdpContext?.(' + JSON.stringify(id) + ',' + JSON.stringify(data) + ')';
        evaluate({ contextId, expression, returnByValue: true }).then(reply => {
          if (streams.get(key) !== stream) return;
          if (reply?.result?.result?.value !== true) remove(stream);
          else onDelivered?.(data);
        }).catch(() => remove(stream));
      });
    } catch { remove(stream); }
    return true;
  }
  return { handle, clear, get size() { return streams.size; } };
}

// Dedicated SSE sockets are deliberately separate from the Web UI broadcast
// stream. A consumer receives only the one requested Codex thread.
export function createContextSse() {
  const connections = new Set();
  function open({ res, urlObj, sendJson }, bridge) {
    const sessionUid = urlObj.searchParams.get('sessionUid');
    const host = urlObj.searchParams.get('hostSource') ?? 'codex';
    if (host !== 'codex' || !codexMeterSession(sessionUid)) {
      return sendJson(res, 400, { ok: false, error: 'codex-session-required' });
    }
    let unsubscribe;
    function dispose() {
      if (!connections.delete(dispose)) return;
      unsubscribe?.();
      if (!res.destroyed && !res.writableEnded) res.end();
    }
    if (res.destroyed || res.writableEnded) return;
    connections.add(dispose);
    res.once('close', dispose);
    res.once('error', dispose);
    try {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Content-Type-Options': 'nosniff',
        Connection: 'keep-alive',
      });
      res.flushHeaders();
      unsubscribe = bridge.subscribeContextUsage({ sessionUid }, data => {
        if (!connections.has(dispose) || data.sessionUid !== sessionUid) return;
        try {
          // A stalled loopback client can reconnect for a fresh snapshot.
          if (!res.write('data: ' + JSON.stringify(data) + '\n\n')) dispose();
        } catch { dispose(); }
      });
    } catch { dispose(); }
  }
  return {
    open,
    get size() { return connections.size; },
    close() { for (const dispose of connections) dispose(); },
  };
}

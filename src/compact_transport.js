// Renderer-side progress is scoped to the original request (one CDP ID or
// HTTP response). The deadline is a silence limit, not a total run time.
function watchCompactProgress(onProgress, onTimeout) {
  let timer, ended = false;
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { ended = true; onTimeout(); }, 180_000);
  };
  arm();
  return {
    progress(value) {
      if (ended || !value || typeof value.stage !== 'string' || !value.stage) return;
      arm();
      // A detached view must never break delivery to another subscriber.
      try { onProgress?.(value); } catch {}
    },
    close() { ended = true; clearTimeout(timer); },
  };
}

async function postCompactAnalysis(url, payload, onProgress, signal) {
  const abort = new AbortController();
  const stop = () => abort.abort();
  if (signal?.aborted) stop();
  else signal?.addEventListener('abort', stop, { once: true });
  let expired = false;
  const watch = watchCompactProgress(onProgress, () => { expired = true; stop(); });
  try {
    const response = await fetch(url, {
      method: 'POST', signal: abort.signal, credentials: 'omit', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify(payload),
    });
    // A previous Core/Features version returns an ordinary JSON result.
    // Never retry the paid analysis to negotiate another transport.
    const type = response.headers?.get?.('content-type') || '';
    if (!type.startsWith('application/x-ndjson')) {
      const result = await response.json();
      return response.ok ? result : { ok: false, error: result?.error || 'HTTP ' + response.status };
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let tail = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        tail += decoder.decode(value, { stream: !done });
        const lines = tail.split('\n');
        tail = done ? '' : lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          const frame = JSON.parse(line);
          if (frame.progress) watch.progress(frame.progress);
          else if (frame.result) return frame.result;
        }
        if (done) throw new Error('CrossMem compact stream ended before the result');
      }
    } finally { reader.releaseLock(); }
  } catch (error) {
    stop();
    if (expired) throw new Error('CrossMem bridge timeout: compactAnalyze');
    throw error;
  } finally {
    watch.close();
    signal?.removeEventListener('abort', stop);
  }
}

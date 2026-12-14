// Only new interactive clients request this response format. Keep every
// progress frame on its own response: the shared SSE bus has other chats,
// hosts and windows and must never receive a user's compact payload.
export async function streamCompactAnalysis(res, analyze) {
  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'X-Content-Type-Options': 'nosniff',
  });
  res.flushHeaders?.();
  const open = () => !res.destroyed && !res.writableEnded;
  const progress = data => {
    if (!open() || res.writableNeedDrain || !data?.stage) return;
    const { stage, done, total, elapsedMs, cached, ahead } = data;
    res.write(JSON.stringify({ progress: { stage, done, total, elapsedMs, cached, ahead } }) + '\n');
  };
  try {
    const result = await analyze(progress);
    if (open()) res.end(JSON.stringify({ result }) + '\n');
  } catch (err) {
    if (open()) res.end(JSON.stringify({ result: { ok: false, error: err.message || 'Compact failed' } }) + '\n');
  }
}

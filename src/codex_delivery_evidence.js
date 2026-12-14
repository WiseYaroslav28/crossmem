import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveCodexHome } from './config.js';
import { findCodexRollout } from './context_breakdown.js';

// Only on an explicit preview. Stay bounded even for multi-GB rollouts with images.
// A missing or older item is inconclusive, never proof of a failed injection.
const TAIL_BYTES = 4 * 1024 * 1024;

async function readTail(home, file, id) {
  if (!file || !path.isAbsolute(file) || !path.basename(file).endsWith('-' + id + '.jsonl')) return '';
  const [root, real] = await Promise.all([fs.realpath(home), fs.realpath(file)]);
  const folder = path.relative(root, real).split(path.sep)[0];
  if (!['sessions', 'archived_sessions'].includes(folder) || !path.basename(real).endsWith('-' + id + '.jsonl')) return '';
  const handle = await fs.open(real, 'r');
  try {
    const { size } = await handle.stat();
    const start = Math.max(0, size - TAIL_BYTES);
    const buffer = Buffer.alloc(size - start);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, start);
    const offset = start ? buffer.indexOf(10) + 1 : 0;
    return start && !offset ? '' : buffer.toString('utf8', offset, bytesRead);
  } finally {
    await handle.close();
  }
}

// Recognize only the host's head/tail truncation format. Do not follow paths
// from log text or return other hooks, prompts, paths or unrelated instructions.
function shortenedPreview(text, original) {
  const header = /^Warning: truncated output \(original token count: \d+\)\r?\n(?:Total output lines: \d+\r?\n)?\r?\n?/.exec(text);
  if (!header) return '';
  const end = text.lastIndexOf('\n\nFull hook output saved to: ');
  if (end < header[0].length) return '';
  const body = text.slice(header[0].length, end);
  const marker = /…\d+ tokens truncated…/.exec(body);
  if (!marker) return '';
  const head = body.slice(0, marker.index);
  const tail = body.slice(marker.index + marker[0].length);
  return head.length >= 32 && tail.length >= 32 && head.length + tail.length < original.length
    && original.startsWith(head) && original.endsWith(tail) ? body : '';
}

export async function readCodexHostEvidence(hit, { db, cfg }) {
  const unknown = { status: 'unverified', currentTurn: null };
  const id = /^codex:([a-zA-Z0-9_-]{1,200})$/.exec(hit.sessionUid)?.[1];
  if (!id || !hit.rendered || !hit.ts || !hit.projectKey ||
      createHash('sha256').update(hit.rendered).digest('hex') !== hit.contentSha256) return unknown;
  try {
    const home = resolveCodexHome(cfg);
    const file = findCodexRollout(home, id)?.rollout_path || db?.prepare(
      "SELECT file_path FROM sessions WHERE session_uid=? AND source='codex' AND project_key=?"
    ).get(hit.sessionUid, hit.projectKey)?.file_path;
    const lines = (await readTail(home, file, id)).split('\n');
    let latest = '', match;
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (!line.includes('"task_started"') && !line.includes('"hooks.additional_context"')) continue;
      let item;
      try { item = JSON.parse(line); } catch { continue; }
      const p = item?.payload;
      if (item?.type === 'event_msg' && p?.type === 'task_started') {
        latest ||= p.turn_id;
      } else if (!match && item?.type === 'response_item' && p?.type === 'message' &&
          p.role === 'developer' && Array.isArray(p.content)) {
        const meta = p.internal_chat_message_metadata_passthrough;
        const recordedAt = Date.parse(item.timestamp);
        // SessionStart can lack turn_id. Bind even identical payloads to
        // the narrow window immediately after this specific hook ran.
        if (!meta?.turn_id || (hit.turnId && hit.turnId !== meta.turn_id) ||
            !Number.isFinite(recordedAt) || recordedAt < hit.ts || recordedAt > hit.ts + 60_000) continue;
        for (const [index, part] of p.content.entries()) {
          const provenance = meta.content_item_metadata?.[index]?.provenance;
          if (meta.content_item_kinds?.[index] !== 'hooks.additional_context' ||
              provenance?.type !== 'harness' || provenance.hook !== true ||
              part?.type !== 'input_text' || typeof part.text !== 'string') continue;
          if (part.text === hit.rendered) {
            match = { status: 'matched', recordedAt, turn: meta.turn_id };
            break;
          }
          const previewText = shortenedPreview(part.text, hit.rendered);
          if (previewText) match = { status: 'partial', recordedAt, turn: meta.turn_id, previewText };
        }
      }
      if (latest && match) break;
    }
    if (!match) return unknown;
    const { turn, ...result } = match;
    return { ...result, currentTurn: latest ? latest === turn : null };
  } catch {
    return unknown;
  }
}

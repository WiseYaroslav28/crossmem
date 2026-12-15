# Declarative `memory_pipeline` & Multimodal `memory_media`

Read this reference when chaining multi-step memory lookups in a single tool call (`memory_pipeline`), reading large turns with `maxChars`, or working with screenshots, PDFs, audio recordings, and local docs (`memory_media`).

## 1. `memory_pipeline` (Server-Side JSON Batch — Zero `eval`)
Run up to **10 sequential steps** inside SQLite in one MCP call so intermediate search dumps stay out of model context.

### Supported Step `op` Types
- `search`: `{ "op": "search", "query": "auth token refresh", "workspace": "my-app", "scope": "project", "sources": ["agy", "codex", "claude", "opencode", "knowledge"], "limit": 6 }`
- `related`: `{ "op": "related", "fromPrev": true, "files": ["src/auth.ts"], "limit": 5 }`
- `filter`:
  - Structural filters (`0` API calls): `minScore`, `sources`, `role`, `limit`.
  - Semantic rubric filter (`0` output tokens via `gemini-decision-1` when `byok-gemini` is active):
    `{ "op": "filter", "question": "Does this hit explain why refresh tokens failed with 401?", "minDecisionScore": 0.55 }`
- `read_turns`: `{ "op": "read_turns", "topHits": 2, "window": 2, "maxChars": 4000 }` (or explicit `sessionUid`, `turnFrom`, `turnTo`)
- `showcase`: `{ "op": "showcase", "workspace": "my-app", "preset": "compact" }`
- `media_search`: `{ "op": "media_search", "query": "architecture diagram", "kind": "image", "limit": 5 }`
- `consolidate`: `{ "op": "consolidate", "workspace": "my-app", "deep": true, "dryRun": true }` (or `{ "op": "consolidate", "mode": "undo", "runId": "slp_..." }` / `{ "op": "consolidate", "mode": "list" }`)
- `project_fields`: `{ "op": "project_fields", "fields": ["sessionUid", "source", "title", "score", "snippet"] }`

### Direct `memory_read_turns` Budget Tip
- `memory_read_turns` accepts `maxChars` (`500..48000`, default `12000`). Raise `maxChars` to `24000..48000` when reading long architectural plans or stack traces; lower to `4000..6000` when scanning quick snippets.

## 2. `memory_media` (Lazy L0/L1 Index for Images, PDFs, Audio & Docs)
SHA-256 deduplicated multimodal memory across IDE folders and user attachments:
1. **`action: "search"`** — Fast offline SQLite FTS5 (`media_fts`) search over L0 summaries, extracted Markdown (`extracted_md`) of `.pdf`/`.docx`/`.xlsx`/`.pptx`/`.html`/`.csv`/`.tsv`, and filenames (`query`, `kind: "all" | "image" | "pdf" | "audio" | "video" | "doc"`, `workspace`, `limit`).
2. **`action: "get_l1"`** — Lazy drill-down by `sha256` (full hash or 12-char prefix): returns full L1 structure + `extractedMd` (pure-Node CPU Markdown text for Office/HTML/CSV/born-digital PDFs) + `needsVision` flag for scanned PDFs + local `file_path`.
3. **`action: "register"`** — Index a local file (`filePath`, `workspace`, `l0Summary`, optional `l1Structure`) and link its SHA-256 into `memory_save({ linkedMedia: [...] })`.
4. **`action: "scan"`** — Offline discovery (`0` API calls) of media anchors across IDE folders (`sources: ["agy", "codex", "claude", "opencode", "kiro"]`).
5. **`action: "enrich"`** — Opt-in batched Vision/PDF/Audio L0/L1 generation (`dryRun: true` first to preview pending files, `onlySince: "7d"`, `kinds: ["image", "pdf", "audio"]`, `limit: 10`).
6. **`action: "stats"`** — Counts of indexed vs pending media items by kind.

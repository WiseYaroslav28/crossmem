# `memory_pipeline` & Lazy Media L0/L1 Recipes

Read this reference when chaining multi-step cross-IDE searches or working with indexed screenshots, PDFs, audio, or docs.

## 1. Declarative `memory_pipeline` (1 Tool Call, Zero Context Bloat)
Instead of calling `memory_search` -> `memory_related` -> `memory_read_turns` separately and dumping raw transcripts into context, chain operations server-side in a single `memory_pipeline` call.

Supported ops: `search`, `related`, `read_turns`, `filter`, `showcase`, `media_search`, `project_fields`.

### Example A — Find a past fix across Codex + AntiGravity and read only key turns
```json
{
  "steps": [
    {
      "op": "search",
      "query": "sqlite busy_timeout WAL lock",
      "sources": ["agy", "codex"],
      "scope": "project",
      "limit": 8
    },
    {
      "op": "filter",
      "question": "Does this snippet explain the root cause or exact fix for SQLite locking?",
      "minScore": 0.65,
      "limit": 3
    },
    {
      "op": "read_turns",
      "window": 2,
      "maxChars": 4500
    },
    {
      "op": "project_fields",
      "fields": ["sessionUid", "source", "title", "turnIndex", "text"]
    }
  ]
}
```
> Note: `filter.question` uses the user's zero-output-token `gemini-decision-1` BYOK key automatically when configured (and safely falls back to lexical score if offline).

### Example B — Pull active Chronicle + recent related screenshots in one call
```json
{
  "steps": [
    { "op": "showcase", "preset": "compact" },
    { "op": "media_search", "query": "topbar error screenshot", "kind": "image", "limit": 5 }
  ]
}
```

## 2. Lazy Media Index (`memory_media`) — L0 -> L1 -> File
1. **Search `L0` first (tiny summary, <200 chars):**
   `memory_media({ action: "search", query: "billing diagram", kind: "image", limit: 6 })`
2. **Drill into `L1` structure only for the winning `sha256`:**
   `memory_media({ action: "get_l1", sha256: "<hash>" })` — returns headings/timestamps/OCR outline plus the exact local `file://` path.
3. **Open the original binary/image only if `L1` isn't enough.**
4. **Scanning & Enriching:**
   - `memory_media({ action: "scan" })` indexes newly uploaded IDE images/PDFs/audio locally with **0 API calls**.
   - `memory_media({ action: "enrich", limit: 6 })` runs batch Vision/doc summarization (1 batched API call for up to 6 images on Gemini) — invoke only when the user explicitly asks to enrich pending media.
   - `memory_media({ action: "register", filePath: "/abs/path/spec.md" })` registers an arbitrary local doc/image/PDF and deduplicates by SHA-256.

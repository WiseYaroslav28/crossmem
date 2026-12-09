---
description: Open the interactive CrossMem memory dashboard (search, Chronicle memory, Smart /compact, media & AI settings)
argument-hint: [chronicle|search|compact|media|settings]
---
Call the `memory_app_open` MCP tool (pass `tab: "$ARGUMENTS"` if one of `chronicle`, `search`, `compact`, `media`, `settings` was provided; otherwise `tab: "chronicle"`) to open the interactive CrossMem dashboard right inside this chat.
If the host client cannot render MCP Apps inline, inform the user they can also open the local Web UI at `http://127.0.0.1:39229` via `crossmem ui`.

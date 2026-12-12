---
description: Open the interactive CrossMem memory dashboard (search, Chronicle memory, Smart /compact, wizard, chat-settings & AI settings)
argument-hint: [chronicle|search|compact|media|settings|wizard|chat-settings]
---
Call the `memory_app_open` MCP tool with `tab: "$ARGUMENTS"` (default `"chronicle"` if empty or invalid) and pass your current workspace `cwd` if known so CrossMem binds immediately to the active multi-folder project and chat.
If the host client cannot render MCP Apps inline, inform the user they can also open the local Web UI at `http://127.0.0.1:39229` via `crossmem ui`.

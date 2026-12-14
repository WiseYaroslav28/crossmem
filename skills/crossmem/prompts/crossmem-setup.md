---
description: Open the interactive CrossMem Setup Wizard (enable auto-memory, connect free Gemini key or CLI/Ollama models, index local .md/Obsidian folders)
---
Call the `memory_app_open` MCP tool with `tab: "wizard"` (and pass your current workspace `cwd` if known) to launch the interactive step-by-step CrossMem Setup Wizard.
In GUI MCP App hosts it opens inline; in terminal hosts like Claude Code `memory_app_open` automatically starts the local Core Daemon and launches `http://127.0.0.1:39229/?view=wizard` in the user's browser (also available anytime via `crossmem wizard`).

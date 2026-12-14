---
name: smartcompact
description: Умное сжатие чата CrossMem в 1 клик с сохранением решений, закреплённых правил и медиа (1-click CrossMem Smart Compact preserving decisions, pinned rules, and media).
---

# CrossMem `/smartcompact`

When `/smartcompact` is invoked in a terminal or chat where UI interception did not already open Smart Compact directly, immediately call the `memory_app_open` MCP tool:

- `tab`: `"compact"`
- `cwd`: current active workspace path
- `sessionUid`: current session ID if known

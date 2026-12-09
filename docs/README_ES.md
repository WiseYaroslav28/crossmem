# 🧠 CrossMem — Un único cerebro local para todas tus apps de programación con IA

[![Version](https://img.shields.io/badge/version-v1.6.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml/badge.svg)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#instalación-rápida)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#privacidad-y-seguridad)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 Idiomas del README (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <strong>Español</strong> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_TR.md">Türkçe</a><br/>
  <a href="../INSTALL.md">🤖 Instalador por agente en 1 prompt (sin terminal)</a>
</p>

> **Búsqueda de memoria offline entre IDEs en `< 50 ms`, Memoria de Proyecto IA en 3 planos (Chronicle), Smart `/compact` e índice multimedia diferido (lazy) — compartidos entre AntiGravity 2.0, OpenAI Codex Desktop y Claude Desktop / Code.**
>
> - **100 % local y de solo lectura sobre los logs de tu IDE** — sin sincronización en la nube, sin telemetría y sin parchear binarios.
> - **Cero addons nativos de C++** — construido sobre el módulo nativo `node:sqlite` de Node.js (`>= 22.5.0`, modo `WAL`), con solo **2 dependencias de ejecución** (`@modelcontextprotocol/sdk` y `zod`).
> - **MCP App nativa (`ui://crossmem/dashboard.html`, SEP-1865) mediante `memory_app_open`** — muestra un panel interactivo de 5 pestañas (**Búsqueda · Chronicle · Smart `/compact` · Multimedia · Ajustes y claves API**) directamente **dentro** de **Codex Desktop**, **Claude Desktop**, **Cursor** y **AntiGravity** (en línea en el chat, panel lateral `+` y barra lateral izquierda), **sin necesidad de navegador**.
> - **Interfaz web local integrada (`EN / RU`) como respaldo** en `http://127.0.0.1:39229` para clientes CLI y uso independiente en **cualquier** IDE (¡sin necesidad de AntiGravity!).
>
> **🇬🇧 ¿Prefieres el original en inglés?** 👉 [**Leer el README en inglés**](../README.md) · **🇷🇺 Русская версия:** [**README_RU.md**](README_RU.md).  
> **🚀 ¿Usas Google AntiGravity 2.0 y quieres botones integrados en el IDE + interfaz en 12 idiomas + barras de cuota `5h/1w`?** CrossMem ya viene incluido dentro de [**AntiGravity Features (Toolkit) v5**](https://github.com/WiseYaroslav28/antigravity-features-v2).

---

## ⚡ Instalación rápida

### Opción 1 — Sin terminal (1 mensaje en cualquier chat de IA)
¿No eres programador o prefieres no abrir la terminal? Copia y pega **un solo mensaje** en **AntiGravity**, **Codex**, **Claude Code** o **Cursor**:

```text
Instala y configura CrossMem siguiendo la guía en https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

Tu agente de IA comprobará Node.js `>= 22.5`, instalará CrossMem en `~/.crossmem/app`, hará copia de seguridad y configurará tus IDEs detectados (`mcp_config.json` / `config.toml` / `claude_desktop_config.json`), instalará `SKILL.md` y creará el índice de búsqueda local automáticamente.

### Opción 2 — Instalación en 1 línea desde la terminal

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
*(También crea el lanzador de doble clic `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd` para abrir la interfaz web local.)*

**macOS y Linux (Terminal):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

**Requisito:** Node.js **`>= 22.5.0`** (incluye `node:sqlite` integrado). Después, reinicia tu IDE una vez para que cargue el servidor MCP `crossmem`.

---

## 🧩 Qué incluye (0 claves API vs. modelo de IA opcional)

Todo vive en **una única base de datos SQLite** (`~/.crossmem/memory.db`, modo `WAL`), sin necesidad de instalar plugins ni repositorios por separado:

| Función | ¿Funciona con **0 claves API**? | Por defecto | Dónde se usa |
| :--- | :---: | :---: | :--- |
| **MCP App nativa (`ui://crossmem/dashboard.html`, SEP-1865)** — panel interactivo de 5 pestañas (**Búsqueda · Chronicle · Smart `/compact` · Multimedia · Ajustes y claves API**) directamente **dentro** de Codex Desktop, Claude Desktop, Cursor y AntiGravity (inline, panel lateral `+` y barra lateral izquierda) — **sin navegador** | ✅ **Sí (100 % local)** | Lista | MCP (`memory_app_open`) |
| **Búsqueda rápida entre IDEs (`< 50 ms`)** — SQLite `FTS5 BM25+` (stemming RU/EN) en **AntiGravity + Codex + Claude** | ✅ **Sí (100 % offline)** | Activa | MCP (`memory_search`) + MCP App / Web UI (`🔍 Búsqueda`) + CLI |
| **Grafo de relaciones entre IDEs** — conecta chats relacionados entre distintos IDEs mediante archivos, símbolos y citas compartidas | ✅ **Sí (100 % offline)** | Activa | MCP (`memory_related`) |
| **Lector exacto de turnos y redactor de secretos** — enmascara claves API, contraseñas, credenciales en URL y bloques `base64` enormes | ✅ **Sí (100 % offline)** | Activa | MCP (`memory_read_turns`) |
| **Índice diferido de multimedia y docs (`L0/L1/L2`)** — capturas de pantalla, PDFs y audio deduplicados con SHA-256 | ✅ Metadatos offline · Visión opcional | Activa | MCP (`memory_media`) + MCP App / Web UI (`🖼️ Multimedia`) |
| **Preparación de Smart `/compact`** — revisa el chat activo antes de compactar y extrae tesis clave para que elijas qué conservar | 🤖 Modelo de IA opcional *(esqueleto offline sin clave)* | Lista | MCP App / Web UI (`✂️ Smart /compact`) + CLI (`compact-prep`) |
| **Memoria de Proyecto IA (Chronicle)** — tarjetas temáticas en 3 planos, revelación sin pérdida en 2 niveles, `PreInvocation` solo delta, alcance **Proyecto vs. Chat aislado** y filtro de IDEs externos, guardas anti-hijack al escribir, `undo` | 🤖 Requiere modelo de IA *(clave gratuita de Gemini API u Ollama local)* | **Desactivada** (`provider: off`) | MCP (`memory_showcase` / `memory_save`) + MCP App / Web UI (`🧠 Chronicle`) + Hooks |
| **Panel Web UI local (`127.0.0.1:39229`)** — respaldo para clientes CLI con 5 pestañas (`EN / RU`), gestor de claves, monitor de cuotas y autoconexión de IDEs | ✅ **Sí (100 % local)** | Lista | `node ~/.crossmem/app/bin/crossmem.js ui` |

> **¿Qué NO está en CrossMem?** Los parches de interfaz específicos del IDE —como la traducción a 12 idiomas de AntiGravity, la barra de cuotas `5h/1w` (`agy usage`), marcadores y Wrapped— viven exclusivamente en [**antigravity-features-v2**](https://github.com/WiseYaroslav28/antigravity-features-v2).

### 🖥️ MCP App nativa (SEP-1865) — directamente dentro de tu IDE, sin navegador

Desde **v1.1.0**, CrossMem incluye la herramienta `memory_app_open` respaldada por el recurso nativo `ui://crossmem/dashboard.html` (**SEP-1865**):

- **Integrada donde trabajas:** Se renderiza en línea dentro del chat, en el **panel lateral `+`** y en la **barra lateral izquierda** de **Codex Desktop**, **Claude Desktop**, **Cursor** y **AntiGravity**, sin abrir ningún navegador.
- **5 pestañas interactivas:** **Búsqueda · Chronicle · Smart `/compact` · Multimedia · Ajustes y claves API**.
- **Respaldo para clientes CLI:** Si trabajas desde terminal (por ejemplo, Claude Code CLI), abre la Web UI local en `http://127.0.0.1:39229` con `node ~/.crossmem/app/bin/crossmem.js ui`.

---

## 🏗️ Cómo funciona

```mermaid
flowchart LR
  AGY["Logs de AntiGravity 2.0\n(solo lectura)"] --> IDX["Parser incremental\n(byte_offset + redactor de secretos)"]
  CDX["Codex Desktop SQLite/JSONL\n(solo lectura)"] --> IDX
  CLD["Claude Desktop / Code\n(solo lectura)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 herramientas MCP explícitas\n(stdio · 0 eval)"]
  MCP --> APP["MCP App nativa (SEP-1865)\nui://crossmem/dashboard.html"]
  DB --> WEB["Web UI local (respaldo CLI)\n127.0.0.1:39229 (EN/RU)"]
  DB --> HOOK["Hook PreInvocation solo delta\n(0 tokens en turnos sin cambios)"]
  LLM["LLM opcional\nGemini · OpenAI-compat · Anthropic · Ollama"] -. opt-in .-> DB
```

### Proveedores de IA compatibles (para Chronicle y Smart `/compact`)
Configúralos directamente en la **MCP App nativa (`memory_app_open`)** o en **`http://127.0.0.1:39229` → `⚙️ Ajustes y claves API`** (las claves se guardan localmente con permisos `0600` y nunca se registran ni se filtran):
- `off` *(por defecto)* — 100 % offline, cero llamadas de red.
- `byok-gemini` — Pool de claves gratuitas de **Google AI Studio** con control de cuota RPD/RPM en hora del Pacífico (PT) + cascada automática (`gemini-3.5-flash-lite` → `3.1-flash-lite` → `gemma-4-31b-it`).
- `openai-compat` — OpenAI, OpenRouter, **NVIDIA NIM (Nemotron)**, DeepSeek, Groq, LM Studio, vLLM o cualquier servidor compatible con OpenAI.
- `anthropic` — API de Anthropic Claude.
- `ollama` — Modelos locales 100 % privados en tu PC (`4B–9B+`).

---

## 🛠️ 9 herramientas MCP explícitas

| Herramienta | Propósito |
| :--- | :--- |
| `memory_app_open` | Abre la **MCP App nativa (`ui://crossmem/dashboard.html`, SEP-1865)**: panel interactivo de 5 pestañas (**Búsqueda · Chronicle · Smart `/compact` · Multimedia · Ajustes y claves API**) directamente dentro de Codex Desktop, Claude Desktop, Cursor y AntiGravity (en línea, panel lateral `+` y barra lateral izquierda), sin navegador |
| `memory_search` | Búsqueda entre IDEs en `< 50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | Lee turnos exactos de diálogo de cualquier sesión indexada (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | Grafo de relaciones IDF entre IDEs (archivos/símbolos/citas compartidas) + chats activos en paralelo |
| `memory_showcase` | Vista Chronicle de 3 planos (`compact \| balanced \| deep`) o tarjeta individual L3 sin pérdida (`focusItemId`) |
| `memory_save` | Crea, enriquece, actualiza estado, `supersedesTopicId`, `pin` o `undo` de una tarjeta Chronicle versionada |
| `memory_media` | Índice multimodal diferido (`search`, `get_l1`, `register`) para imágenes, PDFs, audio y documentos |
| `memory_pipeline` | Lote JSON estrictamente declarativo (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Estadísticas de índice por IDE, apps de escritorio detectadas, estado del proveedor (sin secretos) y `reindex` |

---

## 💻 Referencia CLI

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Iniciar el servidor MCP por stdio
node ~/.crossmem/app/bin/crossmem.js ui              # Abrir la Web UI local en http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Previsualizar cambios en MCP y SKILL.md sin escribir
node ~/.crossmem/app/bin/crossmem.js setup           # Autoconfigurar AntiGravity, Codex y Claude (con backup)
node ~/.crossmem/app/bin/crossmem.js index           # Índice local incremental en todos los IDEs
node ~/.crossmem/app/bin/crossmem.js status          # Estadísticas de BD, IDEs detectados, resumen del proveedor
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

**Fragmento de configuración MCP manual (cualquier cliente MCP):**
```json
{
  "mcpServers": {
    "crossmem": {
      "command": "node",
      "args": ["/absolute/path/to/.crossmem/app/bin/crossmem.js"]
    }
  }
}
```

---

## 🔒 Privacidad y seguridad

- **Solo localhost:** La Web UI escucha estrictamente en `127.0.0.1` con Content-Security-Policy y protección CSRF cross-origin; la MCP App nativa (`ui://crossmem/dashboard.html`) se ejecuta localmente dentro de tu IDE anfitrión.
- **Sin telemetría ni base de datos en la nube:** Todo permanece en `~/.crossmem/`.
- **Redactor de secretos integrado:** Elimina `AIza...`, `sk-...`, `ghp_...`, credenciales en URL, claves privadas y payloads `base64` enormes antes de guardar o enviar fragmentos.
- **Cero primitivas de ejecución de código:** No hay `eval`, `new Function`, `node:vm` ni `shell: true` en todo el código base.
- **Verificado multiplataforma:** Suite automatizada en GitHub Actions (`27` pruebas, incluido MCP stdio en vivo) en **Linux, Windows y macOS** (Node 22 y 24).

---

---

## 💜 Apoyar el proyecto (Support & Donate)

Si **CrossMem** te ahorra tiempo cada día, deja una ⭐ **estrella en GitHub** o apoya su desarrollo:

- **💳 Tarjetas (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (Tarjetas y Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Cripto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`


## 📄 Licencia

[MIT](../LICENSE) — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))

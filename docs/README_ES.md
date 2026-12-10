# 🧠 CrossMem v1.8 — Un solo cerebro local para todas tus apps de programación con IA

[![Version](https://img.shields.io/badge/version-v1.8.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-instalación-rápida)
[![Languages](https://img.shields.io/badge/idiomas%20UI-12-8b5cf6.svg)](#-capacidades-clave-en-v18)
[![Zero Binary Patching](https://img.shields.io/badge/Binarios%20IDE-Solo%20lectura%20(Sin%20parches)-8b5cf6.svg)](#-privacidad-y-seguridad)
[![Donate Tribute](https://img.shields.io/badge/💜_Apoyar-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 Idiomas del README (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <strong>Español</strong> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_TR.md">Türkçe</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 Instalador en 1 mensaje para agentes (sin terminal)</a>
</p>

> **Búsqueda offline entre IDEs en `<50 ms`, Memoria de Proyecto IA en 3 planos («Chronicle»), Entidades Nativas de Proyecto, Ramas de chat con fusión de conflictos, Smart `/compact` e indexación perezosa de medios — compartidos entre AntiGravity 2.0, OpenAI Codex Desktop y Claude Desktop / Code.**
>
> - **100 % local y solo lectura en logs del IDE** — cero sincronización en la nube, cero telemetría, cero parcheo de binarios.
> - **Interfaz unificada 1:1 en cada IDE** — exactamente la misma barra superior fija que en [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2), integrada de forma nativa dentro de **Codex Desktop**, **Claude Desktop**, **Cursor** (SEP-1865 MCP App `ui://`), **AntiGravity Sidecar** y la WebUI local (`127.0.0.1:39229`), en **12 idiomas**.
> - **Vinculación estricta al chat activo** — al abrir CrossMem en Codex o Claude, se vincula estrictamente al chat y proyecto activos de ese IDE (cero fugas de sesiones de AntiGravity).
>
> **🚀 ¿Usas Google AntiGravity 2.0 y también quieres traducción del IDE a 12 idiomas + barras de cuota `5h/1w`?** CrossMem v1.8 ya viene incluido dentro de [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2).

---

## 🖼️ Vistas previas de la interfaz unificada 1:1 (v1.8)

*(Renderizadas en vivo sobre espacios de trabajo de demostración limpios y sintéticos — cero datos personales.)*

### Barra superior fija + Memoria del proyecto, proyectos nativos y ramas de chat (dentro de Codex)
![Interfaz unificada de CrossMem v1.7](../assets/previews/es/unified.webp)

### Búsqueda multi-IDE flexible (`Todos / Proyecto / Chat actual` + `AGY · Codex · Claude`)
![CrossMem v1.8 Search (es)](../assets/previews/es/search.webp)

### Centro de modelos, detección CLI en vivo, pool de Gemini API y tooltips enriquecidos `?`
<table><tr><td width="50%"><img src="../assets/previews/es/search-settings.webp" alt="CrossMem v1.8 Search Settings (es)" /></td><td width="50%"><img src="../assets/previews/es/models.webp" alt="Modelos y tooltips de CrossMem v1.7" /></td></tr></table>

---

## ⚡ Instalación rápida

### Opción 1 — Sin terminal (1 mensaje en cualquier chat de IA)
Pega esto en **Codex**, **Claude Code**, **Cursor** o **AntiGravity**:
```text
Instala y configura CrossMem siguiendo https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Opción 2 — Instalación en 1 línea desde la terminal
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS y Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Requisito:** Node.js **`>= 22.5.0`** (usa el módulo integrado `node:sqlite`, cero addons nativos de C++, solo 2 dependencias en tiempo de ejecución: `@modelcontextprotocol/sdk` y `zod`). Reinicia tu IDE una vez tras la instalación.

### ⚡ Inicio en 1 clic dentro de tu IDE
- **Codex Desktop / CLI:** haz clic en la tarjeta de skill **`$crossmem`**, escribe `/prompts:crossmem` o pide *«abre CrossMem»*.
- **Claude Code / Desktop:** escribe **`/crossmem`** o selecciona el prompt MCP `crossmem`.
- **Alternativa en navegador (cualquier cliente):** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`.

---

## 🧩 Qué incluye (0 claves API vs. motor de IA opcional)

Todo vive en una sola base de datos SQLite local (`~/.crossmem/memory.db`, modo WAL):

| Capacidad | ¿Funciona con **0 claves API**? | Por defecto | Dónde se usa |
| :--- | :---: | :---: | :--- |
| **Búsqueda flexible multi-IDE (`<50 ms`)** — `Todos / Proyecto / Chat actual` + multiselección `AGY · Codex · Claude` + `Tú / IA` + Subagentes + **Narrow-First** `SKILL.md` | ✅ **Sí (100 % offline)** | Activo | MCP (`memory_search`) · UI (`🔍`) · CLI |
| **Vectores semánticos y Rerank de precisión** — índice compartido del equipo (**ONNX CPU / Ollama GPU / Gemini API**) + Rerank por IDE (**Gemini Decision / Ollama offline / API LLM**) | ✅ **ONNX / Ollama 100 % offline** | Opcional | Ajustes (`🔍 Buscar`) · MCP · UI |
| **Grafo de relaciones entre IDEs** — enlaza sesiones por archivos editados, símbolos de código y citas compartidas | ✅ **Sí (100 % offline)** | Activo | MCP (`memory_related`) |
| **Lector exacto de turnos y redactor de secretos** — enmascara claves, contraseñas, credenciales en URL y bloques `base64` | ✅ **Sí (100 % offline)** | Activo | MCP (`memory_read_turns`) |
| **Índice perezoso de medios y documentos (`L0/L1/L2`)** — capturas, PDFs y audio deduplicados con SHA-256 | ✅ Metadatos offline · Vision opcional | Activo | MCP (`memory_media`) · UI (`🖼️`) |
| **UI unificada 1:1 (12 idiomas)** — barra superior fija, enlace estricto al chat del IDE y tooltips `?` enriquecidos | ✅ **Sí (100 % local)** | Activo | MCP App (`memory_app_open`) · Sidecar · WebUI |
| **Memoria de proyecto IA «Chronicle» (BETA)** — proyectos nativos AGY/Codex, aislamiento autónomo, **Ramas del chat y «↗ Fusionar rama»**, hooks delta | 🤖 Gemini API gratis (`0%` cuota IDE), CLI u Ollama | **Desactivado** *(opcional)* | UI (`📝`) · MCP (`memory_showcase`/`memory_save`) · Hooks |
| **Smart `/compact` (BETA)** — extrae tesis atómicas + medios `L0` para elegir `Completo / 1 línea / Omitir` | 🤖 Gemini API gratis, CLI, Ollama, OpenAI o Claude | Listo | UI (`✂️`) · CLI (`compact-prep`) |

---

## 🎯 Capacidades clave en `v1.8`

### 1. Búsqueda flexible multi-IDE, perfiles por IDE y Embeddings / Rerank conectables
- **Alcance exacto y combinaciones multi-IDE directamente en la UI de búsqueda:** filtra al instante por **`Todos los chats | Proyecto | Chat actual`**, activa cualquier combinación de IDEs (**`AGY · Codex · Claude`**) y acota por emisor (**`Todos | Tú | IA`**) o **`☑ Subagentes`**.
- **Skill de agente Narrow-First (`SKILL.md`):** los agentes buscan automáticamente de lo específico a lo amplio (`sessionUid` → `scope: "project"` + `sources` concretos → `scope: "all"`), evitando ruido de chats sin relación.
- **Perfiles de búsqueda por IDE + índice vectorial compartido en el PC:** activa o desactiva `BM25+`, `Grafo`, `Vectores IA` y `Rerank` de forma independiente por IDE (`profiles.agy | codex | claude`) con un botón de 1 clic **`Aplicar a todos los IDEs`**, compartiendo un único índice físico de embeddings en todo el equipo (cero modelos duplicados ni picos de RAM gracias al bloqueo entre procesos).
- **3 proveedores de Embeddings y 3 motores de Rerank:** elige **`ONNX · CPU`** (`e5-small` / `EmbeddingGemma 300M`), **`Ollama · GPU`** (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`) o **`Gemini API`** (`gemini-embedding-001`, 768d); reordena los 12 mejores resultados mediante **`Gemini Decision (~0.3s)`**, **`Ollama` 100 % offline** o un **`API LLM`** rápido (sin consumir nunca cuotas CLI `5h/1w`).

### 2. Entidades nativas de proyecto y vinculación automática entre IDEs
- Lee entidades reales de proyecto por su ID nativo desde **AntiGravity** (`agy:<uuid>` mediante `~/.gemini/config/projects/*.json`) y **Codex** (`codex:<uuid>` mediante `.codex-global-state.json`).
- Soporta **proyectos sin carpetas (0 carpetas)**, **proyectos multicarpeta** y **proyectos distintos que comparten la misma carpeta** (nunca fusiona dos proyectos separados dentro del mismo IDE).
- Oculta directorios temporales efímeros de Codex (`new-chat-*`, UUIDs sueltos) y agrupa duplicados de rutas heredadas en entradas de proyecto nativas y limpias.
- Vincula automáticamente proyectos equivalentes estrictamente **entre distintos IDEs** (`AGY ↔ Codex ↔ Claude`) por rutas compartidas o Git remote — además de controles manuales **Vincular / Desvincular** en la interfaz.

### 3. Aislamiento autónomo estricto, ramas del chat y «↗ Fusionar rama»
- **Los chats sin proyecto (`🔒 Chat autónomo`)** quedan aislados de forma estricta por conversación por defecto — cero fugas entre chats. Puedes vincular cualquier chat autónomo a un proyecto real o a uno personalizado de 0 carpetas (`manual_project_lock = 1`), o migrarlo sin pérdidas mediante un prompt Handoff.
- **Rama del chat** te permite experimentar en privado dentro de cualquier proyecto real sin contaminar la memoria compartida; cuando estés listo, pulsa **«↗ Fusionar rama (N)»** para revisar conflictos y elegir por tarjeta (`Reemplazar tarjeta del proyecto`, `Mantener ambas`, `Mantener tarjeta del proyecto`, `Omitir`) con historial de revisiones y enlaces `supersedes`.

### 4. Interfaz unificada 1:1 con barra superior fija y 12 idiomas
- Un único motor de interfaz (`src/unified_ui.js`) impulsa **MCP App (Codex/Claude/Cursor)**, **AntiGravity Sidecar** y **Localhost WebUI** — idéntico 1:1 a AntiGravity Features.
- La barra superior fija permanece siempre visible (`🔍 Buscar · 📝 Memoria · ✂️ /compact · 🖼️ Medios · ⚙️ Menú (Buscar / Modelos / IDEs / Info) · ✨ · 12 idiomas`).
- Cada ajuste de Chronicle y CLI incluye un tooltip **`?`** al pasar el cursor o enfocarlo que explica qué hace, su impacto en la cuota y sus requisitos.

### 5. Motores de IA flexibles, detección CLI en vivo y SSE Heartbeat
- **Google Gemini API gratis (`0%` cuota IDE):** pool multiclave, seguimiento de RPD/RPM en hora del Pacífico, streaming `:streamGenerateContent?alt=sse` con heartbeat en vivo, enfriamiento automático de modelos ante `408/503` y radar `gemini-decision-1` con 0 tokens de salida.
- **Compatibles con OpenAI / Ollama / Anthropic:** OpenRouter, NVIDIA NIM, DeepSeek, Ollama / LM Studio local, Claude API.
- **CLIs de suscripción (`agy`, `codex`, `claude`, `gemini`):** detección dinámica de modelos en vivo + pool warm broker + **Combo Tándem** (radar gratuito Gemini Decision + CLI/API potente solo en los turnos clave).

---

## 🏗️ Arquitectura y 9 herramientas MCP

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 logs y proyectos\n(solo lectura)"] --> IDX["Parser incremental\n(IDs nativos + Redactor de secretos)"]
  CDX["Codex Desktop SQLite y state\n(solo lectura)"] --> IDX
  CLD["Claude Desktop / Code\n(solo lectura)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Grafo · Chronicle · Medios")]
  DB --> MCP["9 herramientas MCP explícitas + SEP-1865 UI\n(aislamiento estricto del IDE anfitrión)"]
  DB --> WEB["UI unificada 1:1\nMCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Hooks delta PreInvocation y Stop\n(0 tokens en turnos sin cambios)"]
  LLM["IA opcional\nGemini SSE · Pool CLI · Ollama · OpenAI · Claude"] -. opcional .-> DB
```

| Herramienta MCP | Propósito |
| :--- | :--- |
| `memory_app_open` | Abre la UI nativa 1:1 de CrossMem MCP App (`ui://crossmem/dashboard.html`) vinculada estrictamente a tu IDE y chat actuales |
| `memory_search` | Búsqueda entre IDEs en `<50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | Lee turnos exactos de diálogo de cualquier sesión indexada (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | Grafo de relaciones IDF entre IDEs (archivos/símbolos/citas compartidos) + chats activos paralelos |
| `memory_showcase` | Vista Chronicle en 3 planos (`compact \| balanced \| deep`) o tarjeta individual L3 sin pérdidas con `focusItemId` |
| `memory_save` | Crea, enriquece, actualiza estado, `supersedesTopicId`, `pin` o `undo` de una tarjeta Chronicle versionada |
| `memory_media` | Índice multimodal perezoso (`search`, `get_l1`, `register`) para capturas, PDFs, audio y documentos |
| `memory_pipeline` | Lote JSON estrictamente declarativo (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Estadísticas del índice por IDE, apps de escritorio detectadas, estado de proveedores (cero secretos) y `reindex` |

<details>
<summary>💻 Referencia CLI y configuración manual de MCP</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Iniciar servidor MCP por stdio
node ~/.crossmem/app/bin/crossmem.js ui              # Abrir Web UI local en http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Previsualizar cambios en MCP y SKILL.md
node ~/.crossmem/app/bin/crossmem.js setup           # Autoconfigurar AntiGravity, Codex y Claude (con copia de seguridad)
node ~/.crossmem/app/bin/crossmem.js index           # Indexación local incremental en todos los IDEs
node ~/.crossmem/app/bin/crossmem.js status          # Estadísticas de BD, IDEs detectados y resumen de proveedores
node ~/.crossmem/app/bin/crossmem.js search "consulta" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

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

</details>

---

## 🔒 Privacidad y seguridad

- **Solo localhost:** la WebUI escucha estrictamente en `127.0.0.1` con Content-Security-Policy y protección CSRF entre orígenes.
- **Sin telemetría ni base de datos en la nube:** todo permanece en `~/.crossmem/` (claves API en `providers.json` con permisos `0600`, nunca devueltas en respuestas).
- **Redactor de secretos integrado:** enmascara `AIza...`, `sk-...`, `ghp_...`, credenciales en URL, claves privadas y cargas masivas en `base64`.
- **Cero primitivas de ejecución de código:** sin `eval`, `new Function`, `node:vm` ni `shell: true`.
- **Verificado multiplataforma:** `55+` pruebas unitarias automatizadas + E2E de interfaz en Chromium headless + auditoría de fugas de recursos en **Linux, Windows y macOS** (Node 22 y 24).

---

## 💜 Apoyar y donar

Si **CrossMem** te ahorra tiempo todos los días entre AntiGravity, Codex y Claude, dale al repositorio una ⭐ **Estrella en GitHub** o apoya su desarrollo:

[![Donar con Tribute Web](https://img.shields.io/badge/💳_Tarjetas_(Global)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![Donar con Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_y_tarjetas-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 Tarjetas bancarias (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (tarjetas y Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Cripto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Licencia

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))

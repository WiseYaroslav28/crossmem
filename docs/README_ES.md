# 🧠 CrossMem v1.8 — Un solo cerebro local para todas tus apps de programación con IA

[![Version](https://img.shields.io/badge/version-v1.12.15-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/plataforma-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-compatibilidad-de-plataformas-e-ides-estado-honesto)
[![Languages](https://img.shields.io/badge/idiomas%20UI-12-8b5cf6.svg)](#-4-marcadores-de-chat-barra-superior-zero-patch-para-codex-cuotas-5h1w-y-12-idiomas)
[![Zero Binary Patching](https://img.shields.io/badge/Binarios%20IDE-Solo%20lectura%20(Sin%20parches)-8b5cf6.svg)](#-privacidad-y-seguridad)
[![Donate Tribute](https://img.shields.io/badge/💜_Apoyar-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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
  <a href="../INSTALL.md">🤖 Instalador con 1 solo mensaje (sin terminal)</a>
</p>

> **Dale a AntiGravity 2.0, OpenAI Codex y Claude Code una memoria local ultrarrápida (`~/.crossmem/memory.db`) — búsqueda entre IDEs en `<50 ms`, Memoria de Proyecto estructurada («Chronicle»), Smart `/compact` interactivo y Marcadores de chat locales en una única interfaz en 12 idiomas. Sin nube, sin telemetría y sin parchear binarios.**

---

## 🧭 AntiGravity Features vs. CrossMem — ¿Cuál debes instalar?

- **¿Trabajas principalmente en Google AntiGravity 2.0?** Instala [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) — **CrossMem v1.8 ya viene integrado**, junto con la traducción de la interfaz de AntiGravity a 12 idiomas, barras duales de cuota `5h/1w`, ajustes de ancho de chat, Wrapped 2026 y Hot Backend Handoff sin reinicios.
- **¿Trabajas en OpenAI Codex Desktop / CLI, Claude Code / Desktop o Cursor** *(o quieres compartir memoria entre ellos y AntiGravity)*? Instala **CrossMem v1.8** más abajo. Ambas herramientas leen y escriben en exactamente la misma base de datos local (`~/.crossmem/memory.db`) y comparten la misma interfaz 1 a 1.

## 🖥️ Compatibilidad de plataformas e IDEs (Estado honesto)

| Objetivo | Estado | Detalles |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Verificado** | Probado a diario en uso real: Core Daemon, MCP, WebUI, además del acceso `Codex (CrossMem)` con barra superior Zero-Patch y HUD de cuotas `5h/1w`. |
| **macOS** | 🧪 **Probado en CI** | La suite de pruebas automatizadas pasa en `macos-latest` (Node 22/24). La barra superior de Codex Desktop se abre mediante el CLI `crossmem launch codex` *(¡se agradecen pruebas de UI en Mac real!)*. |
| **Linux** | 🧪 **Probado en CI** | La suite de pruebas automatizadas pasa en `ubuntu-latest` (Node 22/24). MCP, CLI y WebUI funcionan de forma nativa *(la app OpenAI Codex Desktop solo existe en Windows/macOS)*. |
| **Google AntiGravity 2.0** | ✅ **Verificado** | IDs nativos de proyecto, Sidecar UI, hooks y búsqueda verificados en vivo (también incluido en AntiGravity Features). |
| **OpenAI Codex Desktop y CLI** | ✅ **Verificado** | IDs nativos de proyecto, skill `$crossmem`, barra superior fija Zero-Patch + HUD de cuotas `5h/1w` verificados en vivo. |
| **Claude Desktop / Claude Code** | 🧪 **Beta — ¡Buscamos testers!** | El parser JSONL de sesiones, el servidor MCP (`memory_*`) y el skill `/crossmem` están implementados y probados con tests unitarios, **pero aún no se han probado en vivo con una suscripción de pago de Claude**. Si usas Claude Code / Desktop, ¡[abre un Issue](https://github.com/WiseYaroslav28/crossmem/issues) con tus comentarios! |

---

## ⚡ Instalación rápida

### Opción 1 — Sin terminal (1 mensaje en cualquier chat de IA)
Pega esto en **Codex**, **Claude Code**, **Cursor** o **AntiGravity**:
```text
Instala y configura CrossMem siguiendo https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Opción 2 — Instalación en 1 línea por terminal
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS y Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Requisito:** Node.js **`>= 22.5.0`** (usa `node:sqlite` integrado, cero addons nativos de C++, solo 2 dependencias de ejecución: `@modelcontextprotocol/sdk` y `zod`). Reinicia tu IDE una vez tras instalar.

<details>
<summary>⚡ Accesos rápidos en 1 clic (Codex Desktop, CLI, Claude y WebUI)</summary>

- **Codex Desktop (Barra superior Zero-Patch en Windows):** `install.ps1` crea un acceso directo **independiente** **`Codex (CrossMem)`** en el Escritorio y el Menú Inicio — tu acceso directo original de Codex y los archivos de `WindowsApps` **nunca se modifican**. Al abrirlo se inicia tu Codex oficial con la cabecera 1 a 1 (`[🔍][📝][🔖][██%][i]`) y el HUD de cuotas `5h/1w` abajo (manteniendo el `100%` del ancho del chat). *(Manual: `crossmem shortcut codex`, `crossmem launch codex`, o `crossmem setup --codexpp` para usuarios de Codex++.)*
- **Codex CLI / Panel de chat:** haz clic en la tarjeta del skill **`$crossmem`**, ejecuta `/prompts:crossmem` o pide *"abre CrossMem"*.
- **Claude Code / Desktop *(Beta)*:** escribe **`/crossmem`** o selecciona el prompt MCP `crossmem`.
- **Core Daemon compartido y WebUI:** `node ~/.crossmem/app/bin/crossmem.js daemon start` (o `ui`) → `http://127.0.0.1:39229`.

</details>

---

## 🔍 1. Búsqueda flexible entre IDEs (`<50 ms`) — Encuentra decisiones pasadas sin quemar tu cuota

**Por qué supera a la búsqueda integrada:** La búsqueda nativa del IDE solo ve una aplicación, y dejar que un agente de IA haga `grep` manual sobre archivos de transcripciones quema tu cuota de suscripción y llena tu ventana de contexto de ruido. CrossMem indexa tus logs locales una sola vez en SQLite y devuelve coincidencias limpias y con secretos redactados en **`<50 ms`**. Aún mejor: su **`SKILL.md` Narrow-First** integrado enseña a los agentes a buscar **primero en este chat → luego en este proyecto → y después en los IDEs externos seleccionados**, manteniendo resultados ultra precisos.

![Búsqueda de CrossMem v1.8 (es)](../assets/previews/es/search.webp)
*Búsqueda instantánea en `<50 ms` con alcance `Todos / Proyecto / Solo este chat`, selección múltiple `AGY · Codex · Claude`, filtro de autor (`Tú / IA`) y conmutador de subagentes.*

### Cómo potenciar y combinar capas de búsqueda
- **Funciona al instante (`0` claves, `100%` offline):** **SQLite `FTS5 BM25+`** (lematización morfológica) + **Grafo de relaciones (`~3 ms`)**, que conecta chats que editaron los mismos archivos, tocaron los mismos símbolos o se citaron entre sí.
- **Añade búsqueda semántica y por sinónimos (Vectores semánticos):** Activa un **índice vectorial compartido en tu PC** para todos los IDEs (sin modelos duplicados ni picos de RAM gracias al bloqueo entre procesos):
  - **100% offline en CPU:** `ONNX` (`EmbeddingGemma 2` `180 MB` rápido o `BGE-M3 1024d` `545 MB` preciso)
  - **100% offline en GPU:** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`)
  - **API en la nube:** `Gemini API` (`gemini-embedding-001`, 768d)
- **Añade impulso de precisión al top 12 (Rerank de precisión):** Reordena los mejores resultados usando **`Gemini Decision` gratis (`~0,3 s`, `0` tokens de salida)**, **`Ollama` 100% offline** o un **`API LLM`** rápido. El rerank **nunca** consume tus cuotas CLI de `5h/1w`.
- **Controla la privacidad y los límites por IDE:** Activa o desactiva cada capa de forma independiente por app (`profiles.agy | codex | claude`) o pulsa **`Aplicar a todos los IDEs`**. ¿Prefieres aislamiento estricto? Desmarca los IDEs externos en los ajustes de Búsqueda y mantén cada app dentro de su propia caja.

![Ajustes de búsqueda de CrossMem v1.8 (es)](../assets/previews/es/search-settings.webp)
*Interruptores de búsqueda por IDE (`BM25+`, `Grafo`, `Vectores IA`, `Rerank`), índice vectorial compartido intercambiable `ONNX / Ollama / Gemini` y controles estrictos de aislamiento de proyectos.*

---

## 🧠 2. Memoria de Proyecto «Chronicle» — Deja de repetir contexto entre chats e IDEs

**Por qué supera a empezar cada chat desde cero:** Los chats nuevos olvidan las restricciones de ayer, mientras que los chats largos entierran reglas críticas bajo miles de logs de herramientas. **Chronicle** organiza los objetivos activos, decisiones, bugs y enfoques descartados de tu proyecto en **3 planos compactos**:
- **`En foco`** — hechos L3 completos, restricciones y rutas de archivos enviados con total claridad al agente.
- **`En fondo`** — resumen de 1–2 líneas para contexto secundario.
- **`Pendientes` y `Archivo`** — solo título (`~0` tokens) o `0` tokens; **se recuperan automáticamente justo antes de tu prompt** en cuanto vuelves a mencionar un tema antiguo.

Un hook delta (`PreInvocation` + `Stop`) inyecta **0 tokens extra** en turnos sin cambios y actualiza tarjetas en segundo plano tras la respuesta final (los cristalizadores automáticos nunca pueden auto-fijar tareas temporales).

![Interfaz unificada de Memoria de Proyecto CrossMem v1.8 (es)](../assets/previews/es/unified.webp)
*Memoria de Proyecto 1 a 1 con barra superior fija dentro de Codex Desktop — proyectos nativos, planos En foco/En fondo/Pendientes, Ramas de chat aisladas y tooltips `?` en lenguaje claro.*

### Diseñado para flujos reales con múltiples proyectos e IDEs
- **Entidades nativas de proyecto por IDE (por ID de proyecto):** Lee proyectos reales de AntiGravity (`agy:<uuid>`) y Codex (`codex:<uuid>`). Maneja **proyectos sin carpetas**, **proyectos multicarpeta** y **varios proyectos distintos compartiendo un mismo directorio** sin mezclar nunca trabajo ajeno.
- **Aislamiento estricto para chats sueltos (`🔒 Chat autónomo`):** Los chats sin proyecto quedan estrictamente aislados por conversación — cero fugas entre chats. Vincula cualquier chat autónomo a un proyecto real o sin carpetas (`manual_project_lock = 1`) cuando quieras.
- **Ramas del chat y `↗ Fusionar rama (N)`:** Cambia cualquier chat dentro de un proyecto a una **Rama del chat** privada para probar ideas arriesgadas sin contaminar la memoria compartida. ¿Listo para integrar tus hallazgos? Pulsa **`↗ Fusionar rama`** para revisar conflictos y elegir por tarjeta (`Reemplazar tarjeta del proyecto`, `Mantener ambas`, `Mantener tarjeta del proyecto`, `Omitir`) con historial completo de revisiones y enlaces `supersedes`.
- **Memoria compartida entre IDEs o aislamiento total:** Vincula automáticamente repos coincidentes entre `AntiGravity ↔ Codex ↔ Claude` (además de Vincular/Desvincular manualmente), o desactiva los enlaces entre IDEs cuando un proyecto deba permanecer en un solo IDE.

### Cómo alimentar Chronicle (elige tu equilibrio de costo, privacidad y calidad)
- **Gratis y `0%` de cuota del IDE:** Conecta un pool gratuito de claves de Google Gemini API (radar rápido `gemini-decision-1` + streaming SSE con heartbeat en vivo + cooldown automático de modelos ante `408/503`).
- **100% privado / sin conexión externa:** Apunta Chronicle a **`Ollama` / `LM Studio`** local — ningún prompt sale de tu equipo.
- **Sin claves API (máximo razonamiento):** Usa tu **CLI de suscripción (`agy`, `codex`, `claude`, `gemini`)** con autodescubrimiento dinámico de modelos en vivo (sin listas obsoletas hardcodeadas).
- **Combo Tándem *(Mejor equilibrio)*:** Deja que `gemini-decision-1` gratis filtre los turnos rutinarios en `~0,4 s` (`0%` de cuota del IDE) y active tu modelo fuerte de CLI o API en la nube solo cuando haya decisiones reales.

---

## ✂️ 3. Smart `/compact` y Rayos X de contexto — Comprime chats largos sin amnesia ciega

**Por qué supera al `/compact` por defecto:** La compactación nativa del IDE es una caja negra — la ejecutas y cruzas los dedos para que no borre justo el caso límite de la API, la ruta de archivo o el enfoque descartado que necesitarás en cinco minutos.
- **Rayos X de contexto en vivo:** Medidor de contexto siempre visible (`██%`) en la barra superior fija que muestra el llenado exacto antes de que el IDE dispare la autocompactación.
- **Triaje interactivo de tesis:** Smart `/compact` extrae tesis atómicas **más descripciones diferidas `L0` de medios** (capturas, PDFs, audio deduplicados por SHA-256) para que **tú elijas `Completo / 1 línea / Omitir` en cada tema** con vista previa en vivo del ahorro de tokens (reducción del **`75–89%`**).
- **Opción de traspaso sin pérdidas (Handoff):** ¿Prefieres abrir una sesión limpia? Copia en 1 clic un resumen estructurado de Handoff con exactamente las tesis que seleccionaste.
- **Funciona con cualquier motor de IA conectado:** Gemini API gratuita (`0%` de cuota del IDE), Ollama 100% offline, API de OpenAI/Anthropic o CLI de suscripción.

---

## 🔖 4. Marcadores de chat, barra superior Zero-Patch para Codex, cuotas `5h/1w` y 12 idiomas

- **Marcadores locales por chat (`🔖`):** Marca cualquier prompt clave o respuesta del agente directamente en el diálogo con una etiqueta en línea junto al cursor — vuelve al instante a código o decisiones críticas sin hacer scroll infinito. Los marcadores se mantienen estrictamente locales en cada chat.
- **Barra superior fija 1 a 1 en todas partes (`12` idiomas):** Un único motor de interfaz (`src/unified_ui.js`) impulsa la **barra superior Zero-Patch de Codex Desktop**, la **MCP App (SEP-1865)**, el **Sidecar de AntiGravity** y la **WebUI local** (`127.0.0.1:39229`) con vinculación estricta al chat activo y tooltips `?` detallados en cada control — cambia al instante entre **12 idiomas** (`EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`).
- **HUD de cuotas `5h / 1w` siempre visible (Codex Desktop):** Consulta las barras reales de uso de 5 horas y semanal de Codex justo junto al cuadro de redacción, sin rebuscar en la configuración.

![Centro de Modelos y descubrimiento CLI en vivo de CrossMem v1.8 (es)](../assets/previews/es/models.webp)
*Centro de Modelos con pool gratuito de Gemini API, Ollama 100% offline, autodescubrimiento en vivo de CLI de suscripción, streaming SSE heartbeat y tooltips `?` en lenguaje claro.*

---

## ⚡ 4 configuraciones de motor listas para usar (Selección rápida)

| Preset | Qué conectas | Cuota de IDE usada | Qué obtienes |
| :--- | :--- | :---: | :--- |
| **1. Offline sin claves** *(Por defecto)* | Nada | `0%` | Búsqueda FTS5 + Grafo en `<50 ms`, vectores semánticos ONNX (opcional), Rayos X de contexto, Marcadores, metadatos de medios, UI en 12 idiomas. |
| **2. Nube gratuita (`0%` cuota IDE)** | Clave(s) gratuita(s) de Google Gemini API | **`0%`** | Todo lo anterior + Memoria de Proyecto Chronicle, Smart `/compact`, Decision Rerank en `~0,3 s`, SSE heartbeat en vivo y pool de múltiples claves. |
| **3. PC local 100% privado** | `Ollama` / `LM Studio` local | `0%` | Memoria IA completa, vectores semánticos en GPU (`bge-m3`/`qwen3-embedding`), Rerank offline y Smart `/compact` — **0 bytes salen de tu equipo**. |
| **4. Combo Tándem *(Recomendado)*** | `Gemini Decision` gratis + CLI de suscripción o API | Mínima | El radar gratuito de `0,4 s` filtra el ruido y reordena búsquedas; tu modelo más potente de CLI/API solo se activa en decisiones arquitectónicas clave. |

---

## 🏗️ Arquitectura, 9 herramientas MCP y referencia CLI

```mermaid
flowchart LR
  AGY["Logs y proyectos de AntiGravity 2.0\n(solo lectura)"] --> IDX["Parser incremental\n(IDs nativos + Redactor de secretos)"]
  CDX["SQLite y estado de Codex Desktop\n(solo lectura)"] --> IDX
  CLD["Claude Desktop / Code (Beta)\n(solo lectura)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Grafo · Chronicle · Medios")]
  DB --> MCP["9 herramientas MCP explícitas + UI SEP-1865\n(aislamiento estricto del IDE anfitrión)"]
  DB --> WEB["UI unificada 1 a 1\nBarra Codex · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Hooks delta PreInvocation y Stop\n(0 tokens en turnos sin cambios)"]
  LLM["IA opcional\nGemini SSE · Pool CLI · Ollama · OpenAI · Claude"] -. opcional .-> DB
```

| Herramienta MCP | Propósito |
| :--- | :--- |
| `memory_app_open` | Abre la UI nativa 1 a 1 de la MCP App de CrossMem (`ui://crossmem/dashboard.html`) vinculada estrictamente a tu IDE y chat actual |
| `memory_search` | Búsqueda entre IDEs en `<50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Lee turnos exactos del diálogo con presupuesto total estricto `maxChars` (por defecto `12,000` caracteres, evita desbordamientos MCP) |
| `memory_related` | Grafo de relaciones IDF entre IDEs (archivos/símbolos/citas compartidos) + chats activos en paralelo |
| `memory_showcase` | Vista de 3 planos de Chronicle (`compact \| balanced \| deep`) o tarjeta individual L3 sin pérdidas con `focusItemId` |
| `memory_save` | Crea, enriquece, cambia estado, `supersedesTopicId`, `pin` o `undo` de una tarjeta Chronicle versionada |
| `memory_media` | Índice multimodal diferido (`search`, `get_l1`, `register`) para capturas, PDFs, audio y documentos |
| `memory_pipeline` | Lote JSON estrictamente declarativo (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Estadísticas de índice por IDE, apps de escritorio detectadas, estado de proveedores (cero secretos) y `reindex` |

<details>
<summary>💻 Referencia CLI y configuración manual de MCP</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Iniciar servidor MCP por stdio
node ~/.crossmem/app/bin/crossmem.js ui              # Abrir Web UI local en http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Previsualizar cambios en MCP y SKILL.md
node ~/.crossmem/app/bin/crossmem.js setup           # Configurar automáticamente AntiGravity, Codex y OpenCode (con copia de seguridad)
node ~/.crossmem/app/bin/crossmem.js index           # Indexación local incremental en todos los IDEs
node ~/.crossmem/app/bin/crossmem.js status          # Estadísticas de BD, IDEs detectados y resumen de proveedores
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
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

- **Solo localhost:** WebUI y Core Daemon se enlazan estrictamente a `127.0.0.1` con Content-Security-Policy y validaciones CSRF cross-origin.
- **Sin telemetría ni base de datos en la nube:** todo permanece en `~/.crossmem/` (claves API en `providers.json` con permisos `0600`, nunca se devuelven en respuestas).
- **Redactor de secretos integrado:** enmascara `AIza...`, `sk-...`, `ghp_...`, credenciales en URLs, claves privadas y payloads enormes en `base64`.
- **Cero primitivas de ejecución de código:** sin `eval`, `new Function`, `node:vm` ni `shell: true`.
- **CI verificado:** `55+` pruebas unitarias automatizadas + E2E de interfaz en Chromium headless + auditoría de fugas de recursos en **Linux, Windows y macOS** (Node 22 y 24).

---

## 🤝 Colaboradores y comunidad

Agradecimientos especiales a **[@Vldmrkh](https://github.com/Vldmrkh)** ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1), [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)), **[@DiMaSta16](https://github.com/DiMaSta16)** ([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)), `@Soodoqie`, `Varim`, `Nilesh Sharma`, `@KvantMiloserdiya`, `ArkadiyShuvaev`, `Rub_paul`, `Kernell`, `Del137` y **Arseniy**.

---

## 💜 Apoyar y donar

Si **CrossMem** te ahorra tiempo cada día en AntiGravity, Codex y Claude, regálale una ⭐ **GitHub Star** al repositorio o apoya su desarrollo:

[![Donar vía Tribute Web](https://img.shields.io/badge/💳_Tarjetas_(Global_%26_CEI)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Donar vía Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_y_Tarjetas-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Tarjetas bancarias (Web):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (Tarjetas y Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Cripto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Licencia

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))

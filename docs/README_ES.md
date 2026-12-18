# 🧠 CrossMem — Un único cerebro local para todas tus apps de programación con IA

[![Release](https://img.shields.io/github/v/release/WiseYaroslav28/crossmem?color=10b981&label=release)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/WiseYaroslav28/crossmem/ci.yml?branch=main&label=CI%20tests&color=10b981)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-soporte-de-plataformas-e-ides-estado-real)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-5-marcadores-barra-superior-de-codex-sin-parches-cuotas-5h1w-y-diagnóstico)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-privacidad-y-seguridad)
[![Glama MCP](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem/badges/score.svg)](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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
  <a href="../INSTALL.md">🤖 Instalador por agente en 1 mensaje (sin terminal)</a>
</p>

> **Dale a Google AntiGravity 2.0, OpenAI Codex, Claude Code / Desktop, OpenCode y Kiro IDE una memoria local rápida (`~/.crossmem/memory.db`): búsqueda multi-IDE en `<50 ms` (chats, tarjetas de memoria y documentos locales PDF/DOCX/XLSX/Markdown), Memoria de Proyecto estructurada («Chronicle»), Smart `/compact` interactivo, Marcadores locales de chat y Autodiagnóstico en una sola interfaz en 12 idiomas. Cero bases de datos en la nube, cero telemetría, cero dependencia de proveedor.**

---

## 🧭 AntiGravity Features vs CrossMem — ¿Cuál deberías instalar?

- **¿Trabajas principalmente en Google AntiGravity 2.0?** Instala [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2): **CrossMem ya viene integrado**, además de traducción a 12 idiomas de la interfaz de AntiGravity, los **127 plugins del Marketplace y 71 README de plugins** (`11,196` claves + 11 paquetes offline de carga perezosa), selector en vivo entre Tema nativo del IDE / CrossMem por defecto, barras dobles de cuota `5h/1w`, preajustes de ancho de chat, Wrapped 2026 y traspaso en caliente del backend sin reiniciar.
- **¿Trabajas en OpenAI Codex Desktop / CLI, Claude Code / Desktop, OpenCode Desktop / CLI, Kiro IDE o Cursor** *(o compartes memoria entre ellos y AntiGravity)*? Instala **CrossMem** aquí abajo. Ambas herramientas comparten exactamente el mismo cerebro `~/.crossmem/memory.db` y la misma interfaz 1 en 1.

### ✨ Últimos destacados *(consulta el historial completo en [GitHub Releases](https://github.com/WiseYaroslav28/crossmem/releases))*
- **Day-1 `Gemini Decision 2` + doble cuota gratuita de 20K req/día y controles por IDE:** Actualiza Radar (`When2Call`), reordenamiento de búsqueda (top-24), Smart `/compact` (`choice` + `confidence` calibrada), **Media Gate** multimodal y auditorías en reposo de contradicciones/defectos obsoletos a **`gemini-decision-2`** (`665 ms` frente a `1,175 ms` en 106 tarjetas reales, `1.77x` más rápido) con respaldo automático a **`gemini-decision-1`** (hasta **20,000 req/día gratuitas por clave**); añade selectores de módulos por IDE + opción **`Off`** por tarea en 12 idiomas ([Issue #12](https://github.com/WiseYaroslav28/crossmem/issues/12) por [@Vldmrkh](https://github.com/Vldmrkh)), restauración de ventana desde la bandeja al volver a pulsar el acceso directo y autorreparación de `vectors.db`.
- **Detección de Codex dentro de `ChatGPT.app` en macOS y atajos nativos ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10) por [@MrRay57](https://github.com/MrRay57)):** Detecta y lanza compilaciones recientes de OpenAI Codex para macOS empaquetadas dentro de `ChatGPT.app`, refuerza el escape de nombres de aplicaciones en AppleScript, muestra los atajos nativos `⌘⇧F` en macOS en los 5 IDEs y añade una preferencia de tema del widget en 12 idiomas (`Tema del IDE / CrossMem por defecto`) sincronizada con AntiGravity Features.
- **Bróker local de inferencia ONNX, watchdog de CLI por streaming y UI 100% unificada en 12 idiomas:** Las búsquedas semánticas en paralelo entre los 5 IDEs comparten una única cola FIFO dentro del Core Daemon (`127.0.0.1:39229`, límite de 64 elementos y temporizadores pausados en cola para que las consultas en espera nunca caduquen), los proveedores CLI usan latidos de actividad en streaming en lugar de tiempos de espera fijos, Claude Code/Desktop pasa de Beta a Principal y los linters de CI garantizan cobertura del 100% en los 12 idiomas de la interfaz.
- **Activación en 60 segundos, consolidación en reposo («Tidy Memory»), Guardia de contradicciones y búsqueda offline en PDF/Office:** Al añadir una clave gratuita de Gemini API en cualquier lugar se activa automáticamente la memoria `every_turn` y el reordenamiento con `gemini-decision-2`; una Memoria de Proyecto vacía muestra una tarjeta de inicio rápido + el botón en 1 clic **«Construir desde los últimos 5 chats (~20s)»**; **Tidy Memory** archiva de forma segura planes obsoletos, fusiona duplicados, audita contradicciones/defectos obsoletos y marca archivos `linked_files` desaparecidos con **Deshacer en 1 clic**; la **Guardia de contradicciones** detecta infracciones de reglas fijadas (`~98–99%` de precisión); y el análisis offline en CPU indexa archivos **PDF, DOCX, XLSX, HTML, CSV y Markdown/Obsidian** sin ninguna clave API.
- **Impacto real medido (benchmarks A/B ciegos):** En proyectos reales multi-IDE, la Memoria de Proyecto de CrossMem elevó la precisión de recuperación factual del **0%** (alucinaciones sin asistencia) a **~90%**, y Smart `/compact` obtuvo **38.5/40 frente a 14/40** del `/compact` predeterminado, manteniendo la latencia de búsqueda por debajo de **`<50 ms`**.

<details>
<summary>📜 Hitos anteriores</summary>

- **EmbeddingGemma 2 (Gemma 4 · 8K) y BGE-M3 1024d:** Búsqueda semántica CPU offline predeterminada actualizada a `EmbeddingGemma 2` (`~180 MB` `q4`, `768d`, `8,192` tokens, preparado automáticamente en segundo plano) y `BGE-M3 568M` (`~545 MB` `q8`, `1,024d`), retirando `e5-small`.
- **Smart `/compact` con contexto completo y menú `/smartcompact` en vivo:** Entrega el prompt completo `KEEP / BRIEF / SILENTLY OMIT` curado por IA sin truncamiento, vuelca automáticamente los traspasos de Codex demasiado grandes en `.crossmem/compact-handoff.md` y admite búsqueda vectorial en GPU con Ollama sobre tarjetas de Chronicle ([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8) por [@Vldmrkh](https://github.com/Vldmrkh)).
- **Autodiagnóstico opcional y respuestas anónimas bidireccionales:** Autorreparación offline de 6 subsistemas + reportes de errores estrictamente opcionales y doblemente censurados con respuestas anónimas `#reportId` del desarrollador dentro de Ajustes del IDE.
- **Paridad entre 5 IDEs, parser de Kiro y espejo local de conocimiento:** Parser incremental para Kiro IDE ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)) y corrección del hook `Stop` de Claude ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)) por [@Vldmrkh](https://github.com/Vldmrkh), verificación en vivo de confianza de `hooks/list` en 4 estados para Codex, vigilancia en tiempo real de `.md` de Obsidian + espejo opcional Git/Obsidian (`_kb-index.md`), modo MCP + WebUI sin superposición (`--no-overlay`) e importadores de un solo paso para `claude-mem` / Markdown.

</details>

---

## ⚡ Instalación rápida

### Opción 1 — Sin terminal (1 mensaje en cualquier chat de IA)
Pega esto en **Codex**, **Claude Code**, **OpenCode**, **Cursor** o **AntiGravity**:
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Opción 2 — Instalación en 1 línea desde terminal
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS y Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Requisito:** Node.js **`>= 22.5.0`** (usa `node:sqlite` integrado, cero complementos nativos en C++ y solo 2 dependencias en tiempo de ejecución: `@modelcontextprotocol/sdk` y `zod`). Reinicia tu IDE una vez tras la instalación.

---

## 🚦 Algoritmo de primer inicio (qué funciona al instante vs configuración de IA en 60 segundos)

Para mantener expectativas 100% transparentes, CrossMem se divide claramente en **dos capas**:

| Capa | ¿Necesita clave API / IA? | Qué funciona |
| :--- | :---: | :--- |
| **Listo para usar (inmediato)** | **No (`0` claves)** | Búsqueda multi-IDE en `<50 ms` (`FTS5 BM25+` + Grafo de relaciones + vectores CPU locales `EmbeddingGemma 2`), indexación local de **PDF/DOCX/XLSX/Markdown**, Context X-Ray en vivo (`%`), Marcadores locales de chat, HUD de cuotas `5h/1w` de Codex, interfaz en 12 idiomas, Wrapped 2026 y Autodiagnóstico offline. |
| **Memoria IA y compactación (configuración en 60s)** | **Sí** *(Gemini API gratuita, CLI del IDE o Ollama local)* | **Memoria de Proyecto automática («Chronicle»)** que captura e inyecta tarjetas de proyecto, **Consolidación en reposo («Tidy Memory»)**, **Guardia proactiva de contradicciones**, **Smart `/compact` interactivo** y **Reordenamiento de precisión** en `~0.3 s` (`gemini-decision-2` + respaldo `gemini-decision-1`). |

### Primer arranque paso a paso
1. **Ejecuta el instalador una vez:** Detecta automáticamente los IDEs instalados (`AntiGravity`, `Codex`, `Claude`, `OpenCode`, `Kiro`), escribe las configuraciones MCP de solo lectura y hooks (con copias de seguridad), construye el índice SQLite offline inicial, inicia el Core Daemon local (`127.0.0.1:39229`) y abre el **Asistente de configuración** en una instalación nueva.
2. **Elige tu flujo de trabajo en el Asistente de configuración:**
   - **Memoria automática *(Recomendado)*:** Pega una **clave gratuita de Google Gemini API** (`0%` de cuota del IDE, desbloquea memoria automática + hasta `20,000 req/día` gratuitas mediante `gemini-decision-2` + respaldo `gemini-decision-1` para reordenamiento, Radar `When2Call` y guardia de contradicciones en 30 segundos), O elige tu **suscripción CLI del IDE** detectada (`agy`, `codex`, `claude`, `gemini`), O conecta **Ollama / LM Studio local** (`>= 8B` recomendado, 100% offline).
   - **Bajo demanda:** La memoria nunca se inyecta automáticamente; tu agente lee tarjetas solo cuando se lo pides explícitamente por MCP.
   - **Solo búsqueda y widgets (`0` claves):** Mantiene activos la búsqueda local por CPU `EmbeddingGemma 2` y los widgets de la barra superior mientras oculta los avisos de memoria IA para que nada te moleste.

![Asistente de primer inicio de CrossMem (es)](../assets/previews/es/wizard.webp)
*Paso 1 del Asistente de 3 pasos: selecciona tu IDE, elige tu idioma y escoge entre Memoria automática, Bajo demanda o Solo búsqueda y widgets.*

3. **Prepara un proyecto existente en 1 clic:** Abre **Memoria del proyecto** y pulsa **«Construir desde los últimos 5 chats (~20s)»** para que tu agente herede de inmediato decisiones anteriores, o simplemente empieza a chatear y observa cómo las tarjetas se crean automáticamente tras cada respuesta.
4. **Navega por todo desde un menú limpio:** Abre el **Menú de CrossMem** (icono `i` / deslizadores en la barra superior de tu IDE o `http://127.0.0.1:39229`) para comprobar el estado en vivo de la memoria automática, gestionar conexiones de IDEs, ajustar widgets, revisar Diagnóstico o abrir Wrapped 2026.

![Menú unificado de CrossMem (es)](../assets/previews/es/menu.webp)
*El rediseñado Menú de CrossMem: estado de conexión en vivo («Memoria automática activa»), Botones y widgets, Idioma, Modelos y claves, Búsqueda y fuentes, Diagnóstico, Actualizaciones, Wrapped 2026 y Asistente de configuración.*

<details>
<summary>⚡ Accesos directos de lanzamiento en 1 clic (Codex Desktop, CLI, Claude, OpenCode y WebUI)</summary>

- **Codex Desktop (barra superior sin parches en Windows):** `install.ps1` crea un acceso directo **independiente** **`Codex (CrossMem)`** en el Escritorio y Menú Inicio; tu acceso directo original de Codex y los archivos de `WindowsApps` **nunca se modifican**. En macOS, lánzalo mediante `crossmem launch codex` (compatible tanto con `Codex.app` independiente como con `ChatGPT.app`).
- **Codex CLI / Panel de chat:** haz clic en la tarjeta de habilidad **`$crossmem`**, ejecuta `/prompts:crossmem` o pide *"abrir CrossMem"*.
- **Claude Code / Desktop:** escribe **`/crossmem`** o **`/crossmem-chat`**, o elige el prompt MCP `crossmem`.
- **OpenCode Desktop / CLI:** widget nativo en la fila 2 de la barra superior + marcadores al pasar el cursor + HUD de límites en el compositor.
- **Core Daemon compartido y WebUI:** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229` (o desactiva por completo las superposiciones en el IDE con `crossmem config --overlay off`).

</details>

---

## 🔍 1. Búsqueda multi-IDE (`<50 ms`) e indexación local de documentos

**Por qué lo necesitas:** La búsqueda integrada del IDE solo ve una app, y dejar que un agente de IA use `grep` sobre transcripciones en bruto quema cuota de suscripción e inunda tu contexto de ruido. CrossMem indexa chats, tarjetas de Memoria del Proyecto y carpetas locales de **PDF, DOCX, XLSX, HTML, CSV y Markdown / Obsidian** en SQLite (`~/.crossmem/memory.db`) y devuelve resultados limpios y con secretos censurados en **`<50 ms`**. Su **`SKILL.md` Narrow-First** integrado enseña a los agentes a buscar primero en **este chat → este proyecto → IDEs externos seleccionados**.

![Búsqueda de CrossMem en 5 IDEs y documentos locales (es)](../assets/previews/es/search.webp)
*Búsqueda en `<50 ms` que abarca tarjetas de memoria, turnos de chat multi-IDE (`AntiGravity · Codex · Claude · OpenCode · Kiro`) y archivos locales `PDF / DOCX / Markdown` con filtros de alcance, interlocutor y fuente.*

### 4 capas de búsqueda combinables
- **Capa 1 — SQLite `FTS5 BM25+` (`0` claves, instantánea):** Coincidencia morfológica por palabras clave en todas las conversaciones, tarjetas y documentos indexados.
- **Capa 2 — Grafo de relaciones (`~3 ms`, `0` claves):** Conecta chats que editaron los mismos archivos, tocaron los mismos símbolos o se citaron entre sí.
- **Capa 3 — Vectores semánticos compartidos por IA (1 índice en el PC vía ONNX Broker):** Encuentra ideas por significado y sinónimos (por ejemplo, `"email"` coincide con `"correo"` / `"mail"`) sin picos de RAM duplicados:
  - **100% CPU offline (predeterminado):** `EmbeddingGemma 2` (`~180 MB` `q4`, `768d`, contexto `8K`, preparado automáticamente) o `BGE-M3 568M` (`~545 MB` `q8`, `1,024d`).
  - **100% GPU offline:** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`).
  - **API en la nube:** `Gemini API` (`gemini-embedding-001`, `768d`).
- **Capa 4 — Reordenamiento de precisión (Top-24 Boost):** Reordena los 24 mejores candidatos mediante **`gemini-decision-2` gratuito (`~0.3 s`, `0` tokens de salida, respaldo automático a `gemini-decision-1`)**, **`Ollama` offline** o un **LLM por API** rápido — sin gastar jamás cuotas CLI `5h/1w`.

---

## 🧠 2. Memoria de Proyecto «Chronicle», consolidación en reposo y ramas de chat

**Por qué lo necesitas:** Los chats nuevos olvidan las reglas de arquitectura de ayer, mientras que los hilos largos entierran restricciones críticas bajo miles de líneas de salida de herramientas. **Chronicle** mantiene tarjetas de conocimiento vivas y versionadas en **3 planos eficientes en tokens**:
- **`Focus`** — hechos completos L3, restricciones, justificación y rutas de archivos enviadas con claridad al agente.
- **`Background`** — resumen compacto de 1–2 líneas para contexto periférico.
- **`Later` y `Archive`** — solo título (`~0` tokens) o `0` tokens, **traídos automáticamente a la superficie justo antes de tu turno** en cuanto vuelves a mencionar un tema antiguo.

Los hooks delta (`PreInvocation` + `Stop`) inyectan **0 tokens adicionales** en turnos sin cambios y actualizan las tarjetas en segundo plano tras la respuesta final.

![Memoria de Proyecto Chronicle de CrossMem (es)](../assets/previews/es/memory.webp)
*Memoria de Proyecto rediseñada: estado en vivo «Memoria automática», vista previa «Qué ve la IA», selector `Proyecto / Este chat`, contadores de planos `Focus / Background / Later / Archive`, filtro de 5 IDEs, reglas fijadas y «Fusionar rama».*

### Diseñado para ingeniería real multiproyecto y multi-IDE
- **Entidades nativas de proyecto en cada IDE y aislamiento estricto de chats independientes:** Lee IDs reales de proyecto en `AntiGravity`, `Codex`, `Claude`, `OpenCode` y `Kiro` (manejando proyectos sin carpeta, multicarpeta y con carpetas compartidas). Los chats sin proyecto permanecen estrictamente aislados (`🔒 Chat independiente`) hasta que los vincules explícitamente.
- **Consolidación en reposo («Tidy Memory») con Deshacer en 1 clic:** Previsualiza y limpia la memoria de forma segura (archiva planes terminados, fusiona tarjetas duplicadas, ajusta resúmenes extensos y detecta archivos `linked_files` desaparecidos en disco) manualmente o de forma automática en tiempos de inactividad sin tocar las cuotas CLI de suscripción.
- **Guardia proactiva de contradicciones:** Usa `gemini-decision-2` (`~98–99%` de precisión, respaldo automático a `gemini-decision-1`) para avisar cuando una decisión nueva entra en conflicto con una regla fijada o repite un enfoque que ya falló.
- **Ramas privadas de chat y `↗ Fusionar rama`:** Experimenta en una **Rama de chat** privada sin contaminar la memoria compartida; cuando estés listo, revisa conflictos tarjeta por tarjeta (`Reemplazar`, `Mantener ambas`, `Mantener proyecto`, `Omitir`) con historial completo de revisiones.
- **Espejo opcional en Git / Obsidian:** Refleja automáticamente las tarjetas en Markdown limpio (`cards/*.md` + `_kb-index.md` con `[[wikilinks]]`, `crossmem kb mirror --target .crossmem-kb --auto on`) sin sobrescribir jamás tus notas escritas a mano.

---

## ✂️ 3. Smart `/compact` interactivo y Context X-Ray en vivo

**Por qué lo necesitas:** La compactación integrada del IDE es una caja negra ciega que a menudo elimina justo el detalle del bug, la ruta de archivo o la regla que aún necesitas.
- **Context X-Ray en vivo:** Un medidor siempre visible (`42%`) en la barra superior muestra el nivel de llenado y el desglose por categorías (`Base / Chat / Herramientas / Multimedia`) antes de que salte la autocompactación.
- **Triaje interactivo de tesis (`/smartcompact`) y justificación (`i`):** Extrae tesis atómicas **además de descripciones `L0` perezosas de multimedia** (capturas, PDFs y audio deduplicados por SHA-256), muestra una **insignia de justificación `i`** que explica *por qué* se recomienda `Keep / Brief / Drop` en cada elemento (con aviso en 1 clic de **«Recomendación incorrecta»**) y previsualiza en tiempo real el ahorro de tokens (**`75–89%`** de reducción).
- **Transferencia o compactación en 1 clic:** Inicia una sesión nueva con tu resumen de traspaso curado o envía limpiamente el comando conciso `/compact` (los traspasos de Codex demasiado grandes se vuelcan de forma segura en `<workspace>/.crossmem/compact-handoff.md`, ignorado automáticamente en `.git/info/exclude`).

![Smart Compact interactivo de CrossMem (es)](../assets/previews/es/compact.webp)
*Smart `/compact` interactivo: medidor en vivo `84.2k → 14.2k (≈−83%)`, modelo enrutado activo, etiquetas de color `Decision / Rule / Active / Noise`, botones `Keep / Brief / Drop` por tema y transferencia en 1 clic.*

---

## 🤖 4. Centro de modelos y 4 preajustes listos para usar

Abre **Modelos y claves** para combinar motores por IDE o en los 5 IDEs a la vez, activar o desactivar módulos en segundo plano por perfil de IDE o poner cualquier tarea individual en **`Off`** (12 idiomas). Todas las claves API permanecen estrictamente locales (permisos `0600` en `~/.crossmem/providers.json`).

![Centro de modelos y claves de CrossMem (es)](../assets/previews/es/models.webp)
*Centro de modelos y claves: selector «Ajustes compartidos para todos los IDEs / Solo Codex», cascada automática gratuita con Gemini API, servidor GPU local con Ollama y pool multiplexado en caliente de CLI de suscripción (`agy`, `codex`, `claude`, `gemini`).*

| Preajuste | Qué conectas | Cuota del IDE usada | Qué obtienes |
| :--- | :--- | :---: | :--- |
| **1. Offline sin claves** *(Predeterminado)* | Nada | `0%` | Búsqueda `<50 ms` FTS5 + Grafo + CPU `EmbeddingGemma 2`, indexación local PDF/DOCX/XLSX/Markdown, Context X-Ray, Marcadores e interfaz en 12 idiomas. |
| **2. Nube gratuita (`0%` cuota del IDE)** | Clave(s) gratuita(s) de Google Gemini API | **`0%`** | Todo lo anterior + Memoria de Proyecto Chronicle, Tidy Memory, Guardia de contradicciones, Smart `/compact`, reordenamiento `gemini-decision-2` en `~0.3 s` (hasta `20,000 req/día` con respaldo `gemini-decision-1`), latido en vivo SSE y rotación de múltiples claves. |
| **3. PC local 100% privado** | `Ollama` / `LM Studio` local (`>= 8B`) | `0%` | Memoria IA completa, vectores semánticos en GPU (`bge-m3` / `qwen3-embedding`), reordenamiento offline y Smart `/compact` — **0 bytes salen de tu equipo**. |
| **4. Tándem combinado *(Recomendado)*** | `Gemini Decision` gratuito + CLI de suscripción (`agy`/`codex`/`claude`) o API (`NVIDIA NIM` / OpenAI / Anthropic) | Mínima | El radar gratuito de `0.4 s` gestiona el filtrado y el reordenamiento; tu modelo más potente solo interviene en los turnos de arquitectura reales mediante un bróker CLI multiplexado en caliente (hasta 8 sesiones simultáneas). |

---

## 🔖 5. Marcadores, barra superior de Codex sin parches, cuotas `5h/1w` y diagnóstico

- **Marcadores locales por chat (`🔖`):** Marca cualquier prompt o respuesta clave dentro de la conversación para volver a ella en 1 clic (estrictamente por chat, con Deshacer instantáneo).
- **Barra superior de Codex sin parches y HUD de cuotas `5h/1w`:** La misma barra superior fija (`[🔍][📝][🔖][██%][i]`) y barras de uso en vivo de 5 horas / semanal de Codex justo al lado del compositor de chat, sin modificar jamás los binarios de Codex.
- **Autodiagnóstico integrado, comprobación de autenticación y reportes de errores opcionales:** Comprueba los 6 subsistemas en vivo (daemons, base SQLite, hooks de IDEs, estado real de inicio de sesión CLI / Ollama / autenticación de claves API, vectores con autorreparación en 1 clic de `vectors.db` y registros saneados), ejecuta **Autorreparación en 1 clic** localmente sin conexión o, de forma opcional, envía un informe doblemente censurado (cero claves, rutas ni texto del chat) y recibe respuestas anónimas `#reportId` dentro de Ajustes.
- **12 idiomas nativos de interfaz (`100%` protegidos por CI):** Cambio instantáneo entre `EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`.

---

## 🖥️ Soporte de plataformas e IDEs (estado real)

| Objetivo | Estado | Detalles |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Verificado** | Probado a diario en vivo: Core Daemon, MCP, WebUI, además de barra superior sin parches `Codex (CrossMem)` y HUD de cuotas `5h/1w`. |
| **macOS** | ✅ **Verificado y probado en CI** | La CI pasa en `macos-15` (Node 24). Compatible tanto con `Codex.app` independiente como con `ChatGPT.app` mediante `crossmem launch codex` ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10) por [@MrRay57](https://github.com/MrRay57)). |
| **Linux** | ✅ **Probado en CI** | Toda la suite automatizada pasa en `ubuntu-latest` (Node 22 y 24). MCP, CLI, Hooks y WebUI funcionan de forma nativa *(la app Codex Desktop solo existe para Win/macOS)*. |
| **Google AntiGravity 2.0** | ✅ **Principal** | IDs nativos de proyecto, interfaz Sidecar, hooks, búsqueda y soporte Remote-SSH `plugin://` MCP App (integrado en AntiGravity Features). |
| **OpenAI Codex Desktop y CLI** | ✅ **Principal** | IDs nativos de proyecto, habilidad `$crossmem`, barra superior sin parches + HUD de cuotas `5h/1w`, marcadores `.turn-action-controls` y verificación en vivo de confianza `hooks/list` en 4 estados. |
| **Claude Code / Claude Desktop** | ✅ **Principal** | Parser de sesiones JSONL, servidor MCP (`memory_*`), comandos `/crossmem` + `/crossmem-chat` y hooks `UserPromptSubmit` / `Stop` verificados en vivo ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1) por [@Vldmrkh](https://github.com/Vldmrkh)). |
| **OpenCode Desktop y CLI** | ✅ **Principal** | Parser SQLite nativo de `opencode.db`, MCP en `opencode.json`, hook de plugin, widget reversible en vivo en la barra superior + marcadores + HUD de límites y **cero dependencia de proveedor** entre más de 75 proveedores. |
| **Kiro IDE / CLI** | 🧪 **Beta** | Parser incremental para `~/.kiro/sessions/`, enlaces de subagentes `workflow-step`, censura de secretos y configuración de MCP y hooks ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2) por [@Vldmrkh](https://github.com/Vldmrkh)). |

---

## 🏗️ Arquitectura, 9 herramientas MCP y referencia CLI

```mermaid
flowchart LR
  AGY["AntiGravity 2.0\n(solo lectura)"] --> IDX["Parser incremental\n(IDs nativos + Redactor de secretos)"]
  CDX["Codex Desktop / CLI\n(solo lectura)"] --> IDX
  CLD["Claude Code / Desktop\n(solo lectura)"] --> IDX
  OC["OpenCode / Kiro / Docs locales\n(PDF, DOCX, XLSX, .md)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Grafo · Chronicle · Media")]
  DB --> MCP["9 herramientas MCP explícitas + UI SEP-1865\n(aislamiento estricto de host IDE)"]
  DB --> WEB["UI unificada 1 en 1 y Bróker ONNX\nBarra Codex · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Hooks solo delta PreInvocation y Stop\n(0 tokens en turnos sin cambios)"]
  LLM["IA opcional\nGemini SSE · Pool CLI en caliente · Ollama · NVIDIA NIM · OpenAI · Claude"] -. opcional .-> DB
```

<details>
<summary>🛠️ 9 herramientas MCP, referencia CLI y configuración MCP manual</summary>

| Herramienta MCP | Propiedad / Propósito |
| :--- | :--- |
| `memory_app_open` | Abre la interfaz nativa 1 en 1 de CrossMem MCP App (`ui://crossmem/dashboard.html`) vinculada estrictamente a tu IDE y chat actual |
| `memory_search` | Búsqueda multi-IDE en `<50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Lee turnos exactos del diálogo con presupuesto total estricto `maxChars` (`12,000` caracteres por defecto) |
| `memory_related` | Grafo de relaciones IDF multi-IDE (archivos/símbolos/citas compartidas) + chats activos paralelos |
| `memory_showcase` | Escaparate Chronicle de 3 planos (`compact \| balanced \| deep`) o tarjeta individual L3 sin pérdidas `focusItemId` |
| `memory_save` | Crea, enriquece, actualiza estado, `supersedesTopicId`, `pin` o `undo` de una tarjeta Chronicle versionada |
| `memory_media` | Índice multimodal perezoso (`search`, `get_l1`, `register`) para capturas de pantalla, PDFs, audio y documentos |
| `memory_pipeline` | Lote JSON estrictamente declarativo (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Estadísticas de índice por IDE, apps de escritorio detectadas, estado de proveedores (cero secretos) y `reindex` |

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Iniciar servidor MCP por stdio
node ~/.crossmem/app/bin/crossmem.js ui              # Abrir Web UI local en http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js wizard          # Reabrir el Asistente de configuración de 60s
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Previsualizar cambios en MCP y SKILL.md
node ~/.crossmem/app/bin/crossmem.js setup           # Autoconfigurar IDEs instalados (con copia de seguridad)
node ~/.crossmem/app/bin/crossmem.js index           # Índice local incremental de todos los IDEs y docs
node ~/.crossmem/app/bin/crossmem.js status          # Estadísticas de BD, IDEs detectados y resumen de proveedores
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js kb add --dir ~/notes
node ~/.crossmem/app/bin/crossmem.js import --from claude-mem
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

- **Solo localhost:** WebUI y Core Daemon escuchan estrictamente en `127.0.0.1` con Content-Security-Policy y comprobaciones CSRF entre orígenes.
- **Sin telemetría ni base de datos en la nube:** todo permanece en `~/.crossmem/` (claves API en `providers.json` con permisos `0600`, nunca devueltas en respuestas).
- **Redactor de secretos integrado:** enmascara `AIza...`, `sk-...`, `ghp_...`, credenciales en URLs, claves privadas y cargas gigantes en `base64`.
- **Cero primitivas de ejecución de código:** sin `eval`, `new Function`, `node:vm` ni `shell: true`.
- **CI verificada:** más de `610+` pruebas unitarias automatizadas + 6 suites E2E en Chromium headless con Playwright + auditoría de fugas de recursos en **Linux, Windows y macOS** (Node 22 y 24).

---

## 🤝 Colaboradores y comunidad

CrossMem crece gracias a los ingenieros que lo prueban en su trabajo diario, envían PRs y comparten diagnósticos precisos:

- **[@Vldmrkh](https://github.com/Vldmrkh)** — primer colaborador externo de código en CrossMem: corrigió el hook `Stop` de Claude Code (`session_id`, [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)), construyó el parser incremental de **Kiro IDE** ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)) e impulsó la búsqueda semántica de tarjetas + Radar GPU en Ollama ([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)).
- **Arseniy ([@MrRay57](https://github.com/MrRay57))** — detección de Codex Desktop para macOS dentro de `ChatGPT.app` ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)), paleta nativa del tema de AntiGravity y atajos `⌘⇧F` en macOS ([Features PR #30](https://github.com/WiseYaroslav28/antigravity-features-v2/pull/30)) e idea de Wrapped 2026.
- **[@DiMaSta16](https://github.com/DiMaSta16)** — identificó la causa raíz del filtrado loopback de `remoteWindowSecurity.js` en Remote-SSH de AntiGravity 2.40+ ([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)).
- **Ideas de la comunidad y diagnósticos de campo:** `@KvantMiloserdiya` (OpenCode y cero dependencia de proveedor), `ArkadiyShuvaev` (carpetas `.md` / Obsidian y espejo `_kb-index.md`), `Rub_paul` (modo MCP + Web UI sin superposición), `Kernell` (importador `claude-mem`), `Del137` (prueba de campo OpenCode + Basalt, `crossmem mcp` y `--no-patch`), `@Soodoqie` ([Features #22](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/22)) y `Varim` (fijación local de `OpenAI / Ollama` por tarea y enrutamiento offline del Radar) y `Nilesh Sharma` (presupuesto `maxChars` de lectura de turnos).

¡Las Pull Requests y nuevos parsers de IDE siempre son bienvenidos!

---

## 💜 Apoya y dona

Si **CrossMem** te ahorra tiempo cada día entre AntiGravity, Codex, Claude, OpenCode y Kiro, regálale una ⭐ **GitHub Star** al repositorio o apoya su desarrollo:

[![Donate via Tribute Web](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Donate via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Tarjetas bancarias (Web):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (Tarjetas y Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Cripto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Licencia

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))

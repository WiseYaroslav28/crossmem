# 🧠 CrossMem v1.8 — Ein lokales Gedächtnis für alle deine KI-Coding-Apps

[![Version](https://img.shields.io/badge/version-v1.8.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-schnellinstallation)
[![Languages](https://img.shields.io/badge/UI--Sprachen-12-8b5cf6.svg)](#-hauptfunktionen-in-v18)
[![Zero Binary Patching](https://img.shields.io/badge/IDE--Dateien-Nur%20Lesen%20(Kein%20Patching)-8b5cf6.svg)](#-datenschutz-und-sicherheit)
[![Donate Tribute](https://img.shields.io/badge/💜_Unterstützen-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README-Sprachen (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_UK.md">Українська</a> ·
  <strong>Deutsch</strong> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_TR.md">Türkçe</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 1-Prompt-Agent-Installer (ohne Terminal)</a>
</p>

> **IDE-übergreifende Offline-Suche in `<50 ms`, 3-Ebenen-KI-Projektspeicher („Chronicle“), native Projekt-Entitäten, Chat-Branches mit Konflikt-Merge, Smart `/compact` und Lazy-Medienindizierung — gemeinsam genutzt von AntiGravity 2.0, OpenAI Codex Desktop und Claude Desktop / Code.**
>
> - **100 % lokal & reiner Lesezugriff auf IDE-Logs** — kein Cloud-Sync, keine Telemetrie, kein Patchen von IDE-Binaries.
> - **Einheitliche 1:1-Oberfläche in jeder IDE** — exakt dieselbe fixierte Kopfzeile wie in [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2), nativ eingebettet in **Codex Desktop**, **Claude Desktop**, **Cursor** (SEP-1865 MCP App `ui://`), **AntiGravity Sidecar** und die lokale WebUI (`127.0.0.1:39229`), in **12 Sprachen**.
> - **Strikte Bindung an den aktiven Chat** — beim Öffnen von CrossMem in Codex oder Claude bindet es sich strikt an den aktiven Chat und das Projekt dieser IDE (keine Leaks aus AntiGravity-Sessions).
>
> **🚀 Du nutzt Google AntiGravity 2.0 und möchtest zusätzlich 12-Sprachen-IDE-Übersetzung + `5h/1w`-Kontingentbalken?** CrossMem v1.8 ist bereits in [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) enthalten.

---

## 🖼️ Vorschau der einheitlichen 1:1-Oberfläche (v1.8)

*(Live gerendert auf sauberen synthetischen Demo-Workspaces — null persönliche Daten.)*

### Fixierte Kopfzeile + Projektspeicher, native Projekte & Chat-Branches (in Codex)
![CrossMem v1.7 Einheitliche Oberfläche](../assets/previews/de/unified.webp)

### Flexible Multi-IDE-Suche (`Alle / Projekt / Aktueller Chat` + `AGY · Codex · Claude`)
![CrossMem v1.8 Search (de)](../assets/previews/de/search.webp)

### Modell-Hub, Live-CLI-Erkennung, Gemini-API-Pool & ausführliche `?`-Tooltips
<table><tr><td width="50%"><img src="../assets/previews/de/search-settings.webp" alt="CrossMem v1.8 Search Settings (de)" /></td><td width="50%"><img src="../assets/previews/de/models.webp" alt="CrossMem v1.7 Modelle & CLI-Tooltips" /></td></tr></table>

---

## ⚡ Schnellinstallation

### Option 1 — Ohne Terminal (1 Nachricht in einem beliebigen KI-Chat)
Füge dies in **Codex**, **Claude Code**, **Cursor** oder **AntiGravity** ein:
```text
Installiere und konfiguriere CrossMem gemäß https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Option 2 — 1-Zeilen-Terminal-Installation
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS & Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Voraussetzung:** Node.js **`>= 22.5.0`** (nutzt das integrierte `node:sqlite`, null native C++-Addons, nur 2 Laufzeitabhängigkeiten: `@modelcontextprotocol/sdk` und `zod`). Starte deine IDE nach der Installation einmal neu.

### ⚡ 1-Klick-Start direkt in der IDE
- **Codex Desktop / CLI:** Klicke auf die Skill-Karte **`$crossmem`**, gib `/prompts:crossmem` ein oder schreibe *„öffne CrossMem“*.
- **Claude Code / Desktop:** Gib **`/crossmem`** ein oder wähle den MCP-Prompt `crossmem`.
- **Browser-Fallback (jeder Client):** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`.

---

## 🧩 Was drin steckt (0 API-Keys vs. optionale KI-Engine)

Alles liegt in einer einzigen lokalen SQLite-Datenbank (`~/.crossmem/memory.db`, WAL-Modus):

| Funktion | Läuft mit **0 API-Keys**? | Standard | Einsatzort |
| :--- | :---: | :---: | :--- |
| **Flexible Cross-IDE-Suche (`<50 ms`)** — `Alle / Projekt / Aktueller Chat` + Mehrfachauswahl `AGY · Codex · Claude` + `Du / KI` + Subagenten + **Narrow-First** `SKILL.md` | ✅ **Ja (100 % offline)** | Ein | MCP (`memory_search`) · UI (`🔍`) · CLI |
| **Semantische Vektoren & Präzisions-Rerank** — gemeinsamer PC-Index (**ONNX CPU / Ollama GPU / Gemini API**) + Rerank pro IDE (**Gemini Decision / Ollama offline / API LLM**) | ✅ **ONNX / Ollama 100 % offline** | Opt-in | Einstellungen (`🔍 Suche`) · MCP · UI |
| **IDE-übergreifender Beziehungsgraph** — verknüpft Sessions über gemeinsam bearbeitete Dateien, Code-Symbole & Zitate | ✅ **Ja (100 % offline)** | Ein | MCP (`memory_related`) |
| **Exakter Turn-Reader & Secret-Redactor** — maskiert Schlüssel, Passwörter, URL-Zugangsdaten & Base64-Blobs | ✅ **Ja (100 % offline)** | Ein | MCP (`memory_read_turns`) |
| **Lazy-Index für Medien & Dokumente (`L0/L1/L2`)** — per SHA-256 deduplizierte Screenshots, PDFs & Audios | ✅ Metadaten offline · Vision optional | Ein | MCP (`memory_media`) · UI (`🖼️`) |
| **Einheitliche 1:1-UI (12 Sprachen)** — fixierte Kopfzeile, strikte IDE-Chat-Bindung, ausführliche `?`-Tooltips | ✅ **Ja (100 % lokal)** | Ein | MCP App (`memory_app_open`) · Sidecar · WebUI |
| **KI-Projektspeicher „Chronicle“ (BETA)** — native AGY/Codex-Projekte, eigenständige Isolation, **Chat-Branches & „↗ Branch einfügen“**, Delta-Hooks | 🤖 Kostenlose Gemini API (`0%` IDE-Kontingent), CLI oder Ollama | **Aus** *(Opt-in)* | UI (`📝`) · MCP (`memory_showcase`/`memory_save`) · Hooks |
| **Smart `/compact` (BETA)** — extrahiert atomare Thesen + Medien `L0` zur Auswahl von `Voll / 1 Zeile / Weglassen` | 🤖 Kostenlose Gemini API, CLI, Ollama, OpenAI oder Claude | Bereit | UI (`✂️`) · CLI (`compact-prep`) |

---

## 🎯 Hauptfunktionen in `v1.8`

### 1. Flexible Multi-IDE-Suche, Profile pro IDE & austauschbare Embeddings / Rerank
- **Exakter Suchbereich & Multi-IDE-Kombinationen direkt in der Such-UI:** Filter sofort nach **`Alle Chats | Projekt | Aktueller Chat`**, kombiniere beliebig viele IDEs (**`AGY · Codex · Claude`**) und grenze nach Sprecher (**`Alle | Du | KI`**) oder **`☑ Subagenten`** ein.
- **Narrow-First-Agent-Skill (`SKILL.md`):** Agenten suchen automatisch von eng nach breit (`sessionUid` → `scope: "project"` + gezielte `sources` → `scope: "all"`), um Rauschen aus unzusammenhängenden Chats zu vermeiden.
- **Suchprofile pro IDE + gemeinsamer PC-Vektorindex:** Schalte `BM25+`, `Graph`, `KI-Vektoren` und `Rerank` für jede IDE unabhängig um (`profiles.agy | codex | claude`) inklusive 1-Klick-Button **`Auf alle IDEs anwenden`** — bei nur einem gemeinsamen physischen Embedding-Index für den gesamten Rechner (keine doppelten Modelle oder RAM-Spitzen dank prozessübergreifender Sperre).
- **3 Embedding-Provider & 3 Rerank-Engines:** Wähle **`ONNX · CPU`** (`e5-small` / `EmbeddingGemma 300M`), **`Ollama · GPU`** (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`) oder **`Gemini API`** (`gemini-embedding-001`, 768d); sortiere die Top-12-Treffer neu per **`Gemini Decision (~0.3s)`**, **100 % Offline-`Ollama`** oder schnellem **`API LLM`** (verbraucht niemals `5h/1w`-CLI-Kontingente).

### 2. Native Projekt-Entitäten & automatische Cross-IDE-Verknüpfung
- Liest echte Projekt-Entitäten per nativer ID aus **AntiGravity** (`agy:<uuid>` über `~/.gemini/config/projects/*.json`) und **Codex** (`codex:<uuid>` über `.codex-global-state.json`).
- Unterstützt **Projekte mit 0 Ordnern**, **Multi-Ordner-Projekte** sowie **getrennte Projekte im selben Ordner** (führt niemals zwei separate Projekte innerhalb derselben IDE zusammen).
- Blendet flüchtige Codex-Scratch-Ordner (`new-chat-*`, reine UUIDs) aus und faltet alte Pfad-Duplikate zu sauberen nativen Projekteinträgen zusammen.
- Verknüpft zusammengehörige Projekte strikt **zwischen verschiedenen IDEs** (`AGY ↔ Codex ↔ Claude`) anhand überlappender Pfade oder Git-Remotes — plus manuelle **Verknüpfen / Trennen**-Steuerung in der UI.

### 3. Strikte Standalone-Isolation, Chat-Branches & „↗ Branch einfügen“
- **Projektlose Chats (`🔒 Eigenständiger Chat`)** sind standardmäßig strikt pro Unterhaltung isoliert — null Cross-Chat-Leaks. Verknüpfe jeden eigenständigen Chat mit einem echten oder benutzerdefinierten 0-Ordner-Projekt (`manual_project_lock = 1`) oder migriere ihn verlustfrei per Handoff-Brief.
- **Chat-Branch** ermöglicht private Experimente innerhalb eines beliebigen realen Projekts, ohne den gemeinsamen Projektspeicher zu verschmutzen; wenn du bereit bist, klicke auf **„↗ Branch einfügen (N)“**, prüfe Konflikte und wähle pro Karte (`Projektkarte ersetzen`, `Beide behalten`, `Projektkarte behalten`, `Überspringen`) inklusive Revisionshistorie und `supersedes`-Links.

### 4. Einheitliche 1:1-Oberfläche mit fixierter Kopfzeile & 12 Sprachen
- Eine gemeinsame UI-Engine (`src/unified_ui.js`) betreibt **MCP App (Codex/Claude/Cursor)**, **AntiGravity Sidecar** und **Localhost WebUI** — 1:1 identisch zu AntiGravity Features.
- Die fixierte Kopfzeile scrollt nie weg (`🔍 Suche · 📝 Speicher · ✂️ /compact · 🖼️ Medien · ⚙️ Menü (Suche / Modelle / IDEs / Info) · ✨ · 12 Sprachen`).
- Jede Chronicle- und CLI-Einstellung besitzt einen ausführlichen Hover-/Fokus-**`?`-Tooltip**, der Zweck, Kontingent-Auswirkungen und Voraussetzungen erklärt.

### 5. Flexible KI-Engines, Live-CLI-Erkennung & SSE-Heartbeat
- **Kostenlose Google Gemini API (`0%` IDE-Kontingent):** Multi-Key-Pool, RPD/RPM-Tracking nach Pacific Time, Live-Heartbeat-Streaming via `:streamGenerateContent?alt=sse`, automatischer Modell-Cooldown bei `408/503` und `gemini-decision-1`-Radar mit 0 Ausgabetokens.
- **OpenAI-kompatibel / Ollama / Anthropic:** OpenRouter, NVIDIA NIM, DeepSeek, lokales Ollama / LM Studio, Claude API.
- **Abo-CLIs (`agy`, `codex`, `claude`, `gemini`):** dynamische Live-Modellerkennung + warmer Broker-Pool + **Kombo-Tandem** (kostenloser Gemini-Decision-Radar + starke CLI/API nur bei wichtigen Zügen).

---

## 🏗️ Architektur & 9 MCP-Tools

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 Logs & Projekte\n(nur Lesen)"] --> IDX["Inkrementeller Parser\n(Native IDs + Secret-Redactor)"]
  CDX["Codex Desktop SQLite & State\n(nur Lesen)"] --> IDX
  CLD["Claude Desktop / Code\n(nur Lesen)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Medien")]
  DB --> MCP["9 explizite MCP-Tools + SEP-1865 UI\n(strikte Host-IDE-Isolation)"]
  DB --> WEB["Einheitliche 1:1-UI\nMCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Delta-Only PreInvocation- & Stop-Hooks\n(0 Tokens bei unveränderten Zügen)"]
  LLM["Optionale KI\nGemini SSE · CLI-Pool · Ollama · OpenAI · Claude"] -. Opt-in .-> DB
```

| MCP-Tool | Zweck |
| :--- | :--- |
| `memory_app_open` | Öffnet die native 1:1 CrossMem MCP App UI (`ui://crossmem/dashboard.html`), strikt an aktuelle IDE & Chat gebunden |
| `memory_search` | IDE-übergreifende Suche `<50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | Liest exakte Gesprächsbeiträge aus jeder indizierten Session (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | IDE-übergreifender IDF-Beziehungsgraph (gemeinsame Dateien/Symbole/Zitate) + parallele aktive Chats |
| `memory_showcase` | 3-Ebenen-Chronicle-Übersicht (`compact \| balanced \| deep`) oder verlustfreie L3-Einzelkarte per `focusItemId` |
| `memory_save` | Erstellt, erweitert, ändert Status, `supersedesTopicId`, `pin` oder `undo` einer versionierten Chronicle-Karte |
| `memory_media` | Lazy-Multimodal-Index (`search`, `get_l1`, `register`) für Screenshots, PDFs, Audios und Dokumente |
| `memory_pipeline` | Strikt deklarative JSON-Pipeline (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Index-Statistiken je IDE, erkannte Desktop-Apps, Provider-Status (ohne Secrets) und `reindex` |

<details>
<summary>💻 CLI-Referenz & manuelle MCP-Konfiguration</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio MCP-Server starten
node ~/.crossmem/app/bin/crossmem.js ui              # Lokale Web UI auf http://127.0.0.1:39229 öffnen
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Vorschau der MCP- & SKILL.md-Änderungen
node ~/.crossmem/app/bin/crossmem.js setup           # AntiGravity, Codex & Claude automatisch einrichten (mit Backup)
node ~/.crossmem/app/bin/crossmem.js index           # Inkrementelle lokale Indizierung über alle IDEs
node ~/.crossmem/app/bin/crossmem.js status          # DB-Statistiken, erkannte IDEs, Provider-Übersicht
node ~/.crossmem/app/bin/crossmem.js search "suchbegriff" --scope all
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

## 🔒 Datenschutz und Sicherheit

- **Nur Localhost:** Die WebUI bindet strikt an `127.0.0.1` mit Content-Security-Policy und Cross-Origin-CSRF-Schutz.
- **Keine Telemetrie, keine Cloud-Datenbank:** Alles bleibt lokal in `~/.crossmem/` (API-Keys in `providers.json` mit `0600`, werden nie wieder ausgegeben).
- **Integrierter Secret-Redactor:** Maskiert `AIza...`, `sk-...`, `ghp_...`, URL-Zugangsdaten, private Schlüssel und große `base64`-Payloads.
- **Null Code-Ausführungsprimitive:** Kein `eval`, `new Function`, `node:vm` oder `shell: true`.
- **Plattformübergreifend verifiziert:** `55+` automatisierte Unit-Tests + Headless-Chromium-UI-E2E + Ressourcenleck-Audit auf **Linux, Windows und macOS** (Node 22 & 24).

---

## 💜 Unterstützen & Spenden

Wenn dir **CrossMem** täglich Zeit in AntiGravity, Codex und Claude spart, gib dem Repo gerne einen ⭐ **GitHub Star** oder unterstütze die Entwicklung:

[![Spenden über Tribute Web](https://img.shields.io/badge/💳_Bankkarten_(Weltweit)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![Spenden über Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Karten-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 Bankkarten (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (Karten & Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Krypto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Lizenz

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))

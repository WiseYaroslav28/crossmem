# 🧠 CrossMem v1.8 — Ein lokales Gedächtnis für alle deine KI-Coding-Apps

[![Version](https://img.shields.io/badge/version-v1.12.15-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/Plattform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-plattformen-und-ide-unterstützung-ehrlicher-status)
[![Languages](https://img.shields.io/badge/UI--Sprachen-12-8b5cf6.svg)](#-4-chat-lesezeichen-zero-patch-codex-topbar-5h1w-kontingente-und-12-sprachen)
[![Zero Binary Patching](https://img.shields.io/badge/IDE--Binaries-Nur%20Lesen%20(Kein%20Patching)-8b5cf6.svg)](#-datenschutz-und-sicherheit)
[![Donate Tribute](https://img.shields.io/badge/💜_Unterstützen-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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

> **Gib AntiGravity 2.0, OpenAI Codex und Claude Code ein schnelles lokales Gedächtnis (`~/.crossmem/memory.db`) — Cross-IDE-Suche in `<50 ms`, strukturiertes Projektgedächtnis («Chronicle»), interaktives Smart `/compact` und lokale Chat-Lesezeichen in einer Oberfläche mit 12 Sprachen. Kein Cloud-Sync, keine Telemetrie, kein Patchen von IDE-Binaries.**

---

## 🧭 AntiGravity Features vs. CrossMem — Was solltest du installieren?

- **Du arbeitest hauptsächlich in Google AntiGravity 2.0?** Installiere [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) — **CrossMem v1.8 ist dort bereits vollständig integriert**, inklusive 12-sprachiger Übersetzung der AntiGravity-Oberfläche, dualer `5h/1w`-Kontingentanzeige, Chat-Breiten-Presets, Wrapped 2026 und Hot Backend Handoff ohne Neustart.
- **Du arbeitest in OpenAI Codex Desktop / CLI, Claude Code / Desktop oder Cursor** *(oder möchtest dein Gedächtnis zwischen ihnen und AntiGravity teilen)*? Installiere **CrossMem v1.8** weiter unten. Beide Tools lesen und schreiben exakt dieselbe lokale Datenbank (`~/.crossmem/memory.db`) und bieten dieselbe 1-zu-1-Oberfläche.

## 🖥️ Plattformen und IDE-Unterstützung (Ehrlicher Status)

| Ziel | Status | Details |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Verifiziert** | Täglich im Live-Einsatz getestet: Core Daemon, MCP, WebUI sowie die `Codex (CrossMem)` Zero-Patch-Topbar und das `5h/1w`-Kontingent-HUD. |
| **macOS** | 🧪 **CI-getestet** | Automatisierte Test-Suite besteht auf `macos-latest` (Node 22/24). Die Codex-Desktop-Topbar startet per CLI-Befehl `crossmem launch codex` *(UI-Feedback von echten Macs ist willkommen!)*. |
| **Linux** | 🧪 **CI-getestet** | Automatisierte Test-Suite besteht auf `ubuntu-latest` (Node 22/24). MCP, CLI und WebUI laufen nativ *(die OpenAI Codex Desktop-App gibt es nur für Windows/macOS)*. |
| **Google AntiGravity 2.0** | ✅ **Verifiziert** | Native Projekt-IDs, Sidecar-UI, Hooks und Suche live verifiziert (auch in AntiGravity Features enthalten). |
| **OpenAI Codex Desktop & CLI** | ✅ **Verifiziert** | Native Projekt-IDs, `$crossmem`-Skill, Zero-Patch-Sticky-Topbar + `5h/1w`-Kontingent-HUD live verifiziert. |
| **Claude Desktop / Claude Code** | 🧪 **Beta — Tester willkommen!** | JSONL-Session-Parser, MCP-Server (`memory_*`) und `/crossmem`-Skill sind implementiert und per Unit-Tests geprüft, **aber noch nicht live mit einem kostenpflichtigen Claude-Abo getestet**. Wenn du Claude Code / Desktop nutzt, öffne gern ein [Issue](https://github.com/WiseYaroslav28/crossmem/issues) mit deinem Feedback! |

---

## ⚡ Schnellinstallation

### Option 1 — Ohne Terminal (1 Nachricht in einem beliebigen KI-Chat)
Füge das in **Codex**, **Claude Code**, **Cursor** oder **AntiGravity** ein:
```text
Installiere und konfiguriere CrossMem gemäß https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Option 2 — 1-Zeilen-Installation im Terminal
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS & Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Voraussetzung:** Node.js **`>= 22.5.0`** (nutzt integriertes `node:sqlite`, null native C++-Addons, nur 2 Runtime-Abhängigkeiten: `@modelcontextprotocol/sdk` und `zod`). Starte deine IDE nach der Installation einmal neu.

<details>
<summary>⚡ 1-Klick-Startverknüpfungen (Codex Desktop, CLI, Claude & WebUI)</summary>

- **Codex Desktop (Windows Zero-Patch-Topbar):** `install.ps1` legt eine **separate** **`Codex (CrossMem)`**-Verknüpfung auf dem Desktop und im Startmenü an — deine originale Codex-Verknüpfung und Dateien in `WindowsApps` werden **niemals verändert**. Beim Start öffnet sich dein offizielles Codex mit der 1-zu-1-Kopfzeile (`[🔍][📝][🔖][██%][i]`) und dem `5h/1w`-Kontingent-HUD unten (`100%` Chat-Breite bleibt erhalten). *(Manuell: `crossmem shortcut codex`, `crossmem launch codex` oder `crossmem setup --codexpp` für Codex++-Nutzer.)*
- **Codex CLI / Chat-Panel:** Klicke auf die **`$crossmem`**-Skill-Karte, führe `/prompts:crossmem` aus oder schreibe *„öffne CrossMem“*.
- **Claude Code / Desktop *(Beta)*:** Gib **`/crossmem`** ein oder wähle den `crossmem`-MCP-Prompt.
- **Gemeinsamer Core Daemon & WebUI:** `node ~/.crossmem/app/bin/crossmem.js daemon start` (oder `ui`) → `http://127.0.0.1:39229`.

</details>

---

## 🔍 1. Flexible Cross-IDE-Suche (`<50 ms`) — Frühere Entscheidungen finden, ohne Kontingent zu verbrennen

**Warum das besser ist als die eingebaute Suche:** Die integrierte IDE-Suche sieht immer nur eine einzige App, und wenn ein KI-Agent manuell durch rohe Transkriptdateien grept, verbrennt er Abo-Kontingent und flutet dein Kontextfenster mit Rauschen. CrossMem indiziert deine lokalen Logs einmalig in SQLite und liefert saubere Treffer mit maskierten Secrets in **`<50 ms`**. Noch besser: Der mitgelieferte **Narrow-First-`SKILL.md`** bringt Agenten bei, **zuerst diesen Chat → dann dieses Projekt → dann ausgewählte externe IDEs** zu durchsuchen — so bleiben Ergebnisse messerscharf.

![CrossMem v1.8 Suche (de)](../assets/previews/de/search.webp)
*Sofortige `<50 ms`-Suche mit Bereichsfilter `Alle / Projekt / Nur dieser Chat`, Mehrfachauswahl `AGY · Codex · Claude`, Sprecherfilter (`Du / KI`) und Subagenten-Schalter.*

### So erweiterst und kombinierst du die Suchebenen
- **Sofort einsatzbereit (`0` Keys, `100%` offline):** **SQLite `FTS5 BM25+`** (morphologisches Stemming) + **Beziehungsgraph (`~3 ms`)**, der Chats verbindet, die dieselben Dateien bearbeitet, dieselben Symbole berührt oder einander zitiert haben.
- **Bedeutungs- & Synonymerkennung ergänzen (Semantische Vektoren):** Aktiviere einen **gemeinsamen PC-Vektorindex** für alle IDEs (keine doppelten Modelle oder RAM-Spitzen dank prozessübergreifender Sperre):
  - **100% offline auf CPU:** `ONNX` (`EmbeddingGemma 2` `180 MB` schnell oder `BGE-M3 1024d` `545 MB` präzise)
  - **100% offline auf GPU:** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`)
  - **Cloud-API:** `Gemini API` (`gemini-embedding-001`, 768d)
- **Top-12-Präzisionsschub ergänzen (Präzisions-Rerank):** Sortiert die besten Treffer neu — über das **kostenlose `Gemini Decision` (`~0,3 s`, `0` Output-Tokens)**, **100% lokales `Ollama`** oder ein schnelles **`API-LLM`**. Rerank verbraucht **niemals** deine `5h/1w`-CLI-Abokontingente.
- **Privatsphäre & Grenzen pro IDE steuern:** Schalte jede Ebene unabhängig pro App ein oder aus (`profiles.agy | codex | claude`) oder klicke auf **`Auf alle IDEs anwenden`**. Strikte Isolation gewünscht? Deaktiviere externe IDEs in den Sucheinstellungen und halte jede App in ihrer eigenen Sandbox.

![CrossMem v1.8 Sucheinstellungen (de)](../assets/previews/de/search-settings.webp)
*IDE-spezifische Suchschalter (`BM25+`, `Graph`, `KI-Vektoren`, `Rerank`), steckbarer gemeinsamer `ONNX / Ollama / Gemini`-Vektorindex und strikte Projektisolation.*

---

## 🧠 2. Projektgedächtnis «Chronicle» — Kontext nie wieder über Chats & IDEs hinweg wiederholen

**Warum das besser ist, als jeden Chat bei Null zu starten:** Neue Chats vergessen die Rahmenbedingungen von gestern, während riesige Chats wichtige Regeln unter tausenden Tool-Logs begraben. **Chronicle** organisiert aktive Ziele, Entscheidungen, Bugs und verworfene Ansätze deines Projekts auf **3 kompakten Ebenen**:
- **`Fokus`** — vollständige L3-Fakten, Randbedingungen und Dateipfade, klar strukturiert für den Agenten.
- **`Hintergrund`** — 1–2 Zeilen Kurzfassung für angrenzenden Kontext.
- **`Später` & `Archiv`** — nur der Titel (`~0` Tokens) oder `0` Tokens; **wird direkt vor deinem Prompt automatisch wieder nach oben geholt**, sobald du ein älteres Thema erneut erwähnst.

Ein Delta-Hook (`PreInvocation` + `Stop`) injiziert bei unveränderten Zügen **0 zusätzliche Tokens** und aktualisiert Karten im Hintergrund nach der finalen Antwort (automatische Kristallisierer können temporäre Aufgaben niemals selbst anpinnen).

![CrossMem v1.8 Einheitliche Projektgedächtnis-UI (de)](../assets/previews/de/unified.webp)
*1-zu-1-Sticky-Topbar-Projektgedächtnis in Codex Desktop — native Projekte, Fokus/Hintergrund/Später-Ebenen, isolierte Chat-Branches und verständliche `?`-Tooltips.*

### Gemacht für echte Multi-Projekt- & Multi-IDE-Workflows
- **Native IDE-Projektentitäten (per Projekt-ID):** Liest echte Projekte direkt aus AntiGravity (`agy:<uuid>`) und Codex (`codex:<uuid>`). Unterstützt **0-Ordner-Projekte**, **Multi-Ordner-Projekte** und **mehrere getrennte Projekte im selben Verzeichnis**, ohne jemals fremde Arbeit zusammenzuwerfen.
- **Strikte Isolation eigenständiger Chats (`🔒 Eigenständiger Chat`):** Projektlose Chats sind pro Unterhaltung streng isoliert — null Cross-Chat-Leaks. Verknüpfe jeden eigenständigen Chat jederzeit mit einem echten oder 0-Ordner-Projekt (`manual_project_lock = 1`).
- **Chat-Branches & `↗ Branch einfügen (N)`:** Schalte jeden Chat innerhalb eines Projekts in einen privaten **Chat-Branch**, um riskante Ideen zu testen, ohne das gemeinsame Gedächtnis zu verunreinigen. Bereit zur Übernahme? Klicke auf **`↗ Branch einfügen`**, prüfe Konflikte und entscheide pro Karte (`Projektkarte ersetzen`, `Beide behalten`, `Projektkarte behalten`, `Überspringen`) mit vollständiger Revisionshistorie und `supersedes`-Verknüpfungen.
- **Cross-IDE-Freigabe oder strikte Isolation:** Verknüpft passende Repos automatisch zwischen `AntiGravity ↔ Codex ↔ Claude` (plus manuelles Verknüpfen/Trennen) — oder deaktiviere Cross-IDE-Links, wann immer ein Projekt streng in einer IDE bleiben soll.

### So betreibst du Chronicle (deine Balance aus Kosten, Datenschutz & Qualität)
- **Kostenlos & `0%` IDE-Kontingent:** Verbinde einen kostenlosen Google-Gemini-API-Key-Pool (`gemini-decision-1` Schnellradar + SSE-Live-Heartbeat-Streaming + automatischer `408/503`-Modell-Cooldown).
- **100% privat / Air-Gapped:** Richte Chronicle auf lokales **`Ollama` / `LM Studio`** aus — kein einziger Prompt verlässt deinen Rechner.
- **Ohne API-Keys (höchste Reasoning-Qualität):** Nutze deine bestehende **Abo-CLI (`agy`, `codex`, `claude`, `gemini`)** mit dynamischer Live-Modellerkennung (keine veralteten, fest einprogrammierten Modelllisten).
- **Kombo-Tandem *(Beste Balance)*:** Lass kostenloses `gemini-decision-1` Routinezüge in `~0,4 s` filtern (`0%` IDE-Kontingent) und wecke dein starkes CLI- oder Cloud-API-Modell nur bei echten Entscheidungen auf.

---

## ✂️ 3. Smart `/compact` & Kontext-Röntgen — Lange Chats komprimieren ohne blinde Amnesie

**Warum das besser ist als das Standard-`/compact`:** Die eingebaute IDE-Komprimierung ist eine Blackbox — du drückst darauf und hoffst, dass nicht genau der API-Sonderfall, Dateipfad oder verworfene Ansatz verloren ging, den du fünf Minuten später brauchst.
- **Live-Kontext-Röntgen:** Eine dauerhaft sichtbare Füllstandsanzeige (`██%`) in der Sticky-Topbar zeigt den exakten Verbrauch an, bevor die IDE automatisch komprimiert.
- **Interaktive Thesen-Triage:** Smart `/compact` extrahiert atomare Thesen **plus Lazy-Media-`L0`-Beschreibungen** (Screenshots, PDFs, Audio mit SHA-256-Deduplizierung), sodass **du pro Thema zwischen `Voll / 1 Zeile / Weglassen` wählst** — mit Live-Vorschau der Token-Ersparnis (**`75–89%`** Reduktion).
- **Verlustfreie Übergabe (Handoff):** Lieber eine frische Sitzung starten? Kopiere per 1 Klick ein strukturiertes Handoff-Briefing mit genau deinen ausgewählten Thesen.
- **Funktioniert mit jeder verbundenen KI-Engine:** Kostenlose Gemini API (`0%` IDE-Kontingent), 100% Offline-Ollama, OpenAI-/Anthropic-API oder Abo-CLI.

---

## 🔖 4. Chat-Lesezeichen, Zero-Patch-Codex-Topbar, `5h/1w`-Kontingente und 12 Sprachen

- **Lokale Chat-Lesezeichen (`🔖`):** Markiere jeden wichtigen Prompt oder jede Agenten-Antwort direkt im Dialog mit einer Inline-Beschriftung neben deinem Cursor — springe ohne endloses Scrollen sofort zu kritischem Code oder Entscheidungen zurück. Lesezeichen bleiben strikt lokal im jeweiligen Chat.
- **1-zu-1-Sticky-Topbar überall (`12` Sprachen):** Eine gemeinsame UI-Engine (`src/unified_ui.js`) betreibt die **Codex Desktop Zero-Patch-Topbar**, die **MCP App (SEP-1865)**, das **AntiGravity Sidecar** und die **Localhost-WebUI** (`127.0.0.1:39229`) mit strikter Bindung an den aktiven Chat und ausführlichen `?`-Tooltips an jeder Einstellung — mit sofortigem Wechsel zwischen **12 Sprachen** (`EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`).
- **Dauerhaft sichtbares `5h / 1w`-Kontingent-HUD (Codex Desktop):** Sieh die echte 5-Stunden- und Wochen-Auslastung von Codex direkt neben dem Eingabefeld, ohne in Einstellungen suchen zu müssen.

![CrossMem v1.8 Models Hub & Live-CLI-Erkennung (de)](../assets/previews/de/models.webp)
*Models Hub mit kostenlosem Gemini-API-Pool, 100% Offline-Ollama, dynamischer Abo-CLI-Erkennung, SSE-Heartbeat-Streaming und verständlichen `?`-Tooltips.*

---

## ⚡ 4 sofort einsatzbereite Engine-Presets (Schnellauswahl)

| Preset | Was du verbindest | Verbrauchtes IDE-Kontingent | Was du bekommst |
| :--- | :--- | :---: | :--- |
| **1. Zero-Key Offline** *(Standard)* | Nichts | `0%` | `<50 ms` FTS5- + Graph-Suche, semantische ONNX-Vektoren (Opt-in), Kontext-Röntgen, Lesezeichen, Medien-Metadaten, 12-Sprachen-UI. |
| **2. Kostenlose Cloud (`0%` IDE-Kontingent)** | Kostenlose(r) Google-Gemini-API-Key(s) | **`0%`** | Alles oben + Chronicle-Projektgedächtnis, Smart `/compact`, `~0,3 s` Decision-Rerank, SSE-Live-Heartbeat & Multi-Key-Pool. |
| **3. 100% Privater lokaler PC** | Lokales `Ollama` / `LM Studio` | `0%` | Vollständiges KI-Gedächtnis, GPU-Semantikvektoren (`bge-m3`/`qwen3-embedding`), Offline-Rerank & Smart `/compact` — **0 Bytes verlassen deinen Rechner**. |
| **4. Kombo-Tandem *(Empfohlen)*** | Kostenloses `Gemini Decision` + Abo-CLI oder API | Minimal | Kostenloses `0,4 s`-Radar übernimmt Rauschen & Reranking; dein stärkstes CLI-/API-Modell läuft nur bei wichtigen Architekturentscheidungen. |

---

## 🏗️ Architektur, 9 MCP-Tools & CLI-Referenz

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 Logs & Projekte\n(nur lesend)"] --> IDX["Inkrementeller Parser\n(Native IDs + Secret-Redaktor)"]
  CDX["Codex Desktop SQLite & State\n(nur lesend)"] --> IDX
  CLD["Claude Desktop / Code (Beta)\n(nur lesend)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 explizite MCP-Tools + SEP-1865 UI\n(strikte IDE-Host-Isolation)"]
  DB --> WEB["Einheitliche 1-zu-1-UI\nCodex-Topbar · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Delta-only PreInvocation- & Stop-Hooks\n(0 Tokens bei unveränderten Zügen)"]
  LLM["Optionale KI\nGemini SSE · CLI-Pool · Ollama · OpenAI · Claude"] -. Opt-in .-> DB
```

| MCP-Tool | Zweck |
| :--- | :--- |
| `memory_app_open` | Öffnet die native 1-zu-1 CrossMem MCP App UI (`ui://crossmem/dashboard.html`), streng gebunden an deine aktuelle IDE & deinen Chat |
| `memory_search` | Cross-IDE-Suche in `<50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Liest exakte Gesprächszüge mit strengem `maxChars`-Gesamtbudget (Standard `12.000` Zeichen, verhindert MCP-Output-Overflows) |
| `memory_related` | Cross-IDE-IDF-Beziehungsgraph (gemeinsame Dateien/Symbole/Verweise) + parallel aktive Chats |
| `memory_showcase` | 3-Ebenen-Chronicle-Übersicht (`compact \| balanced \| deep`) oder verlustfreie L3-Einzelkarte per `focusItemId` |
| `memory_save` | Erstellen, Anreichern, Status ändern, `supersedesTopicId`, `pin` oder `undo` für versionierte Chronicle-Karten |
| `memory_media` | Lazy-Multimodal-Index (`search`, `get_l1`, `register`) für Screenshots, PDFs, Audio und Dokumente |
| `memory_pipeline` | Strikt deklarativer JSON-Batch (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Index-Statistiken pro IDE, erkannte Desktop-Apps, Provider-Status (ohne Secrets) und `reindex` |

<details>
<summary>💻 CLI-Referenz & manuelle MCP-Konfiguration</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Stdio-MCP-Server starten
node ~/.crossmem/app/bin/crossmem.js ui              # Lokale Web-UI auf http://127.0.0.1:39229 öffnen
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Vorschau der MCP- & SKILL.md-Änderungen
node ~/.crossmem/app/bin/crossmem.js setup           # AntiGravity, Codex & OpenCode automatisch einrichten (mit Backup)
node ~/.crossmem/app/bin/crossmem.js index           # Inkrementelle lokale Indizierung aller IDEs
node ~/.crossmem/app/bin/crossmem.js status          # DB-Statistiken, erkannte IDEs, Provider-Übersicht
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

## 🔒 Datenschutz und Sicherheit

- **Nur Localhost:** WebUI & Core Daemon binden strikt an `127.0.0.1` mit Content-Security-Policy und Cross-Origin-CSRF-Prüfungen.
- **Keine Telemetrie, keine Cloud-Datenbank:** Alles bleibt lokal in `~/.crossmem/` (API-Keys in `0600` `providers.json`, werden niemals zurückgegeben).
- **Integrierter Secret-Redaktor:** Maskiert `AIza...`, `sk-...`, `ghp_...`, URL-Zugangsdaten, private Schlüssel und große `base64`-Payloads.
- **Keine Code-Execution-Primitive:** Kein `eval`, kein `new Function`, kein `node:vm` und kein `shell: true`.
- **Verifizierte CI:** `55+` automatisierte Unit-Tests + Headless-Chromium-UI-E2E + Ressourcenleck-Audit auf **Linux, Windows und macOS** (Node 22 & 24).

---

## 🤝 Mitwirkende & Community

Besonderer Dank an **[@Vldmrkh](https://github.com/Vldmrkh)** ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1), [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)), **[@DiMaSta16](https://github.com/DiMaSta16)** ([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)), `@Soodoqie`, `Varim`, `Nilesh Sharma`, `@KvantMiloserdiya`, `ArkadiyShuvaev`, `Rub_paul`, `Kernell`, `Del137` und **Arseniy**.

---

## 💜 Unterstützen & Spenden

Wenn **CrossMem** dir täglich Zeit in AntiGravity, Codex und Claude spart, gib dem Repo gern einen ⭐ **GitHub Star** oder unterstütze die Entwicklung:

[![Spenden über Tribute Web](https://img.shields.io/badge/💳_Bankkarten_(Global_%26_GUS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Spenden über Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Karten-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Bankkarten (Web):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (Karten & Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Krypto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Lizenz

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))

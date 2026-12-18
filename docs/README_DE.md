# 🧠 CrossMem — Ein lokales Gehirn für alle deine KI-Coding-Apps

[![Release](https://img.shields.io/github/v/release/WiseYaroslav28/crossmem?color=10b981&label=release)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/WiseYaroslav28/crossmem/ci.yml?branch=main&label=CI%20tests&color=10b981)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-plattform--und-ide-unterstützung-ehrlicher-status)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-5-lesezeichen-zero-patch-codex-kopfleiste-5h1w-kontingente--diagnose)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-datenschutz--sicherheit)
[![Glama MCP](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem/badges/score.svg)](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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

> **Gib Google AntiGravity 2.0, OpenAI Codex, Claude Code / Desktop, OpenCode und Kiro IDE ein schnelles lokales Gedächtnis (`~/.crossmem/memory.db`) — IDE-übergreifende Suche in `<50 ms` (Chats, Speicherkarten und lokale PDF/DOCX/XLSX/Markdown-Dokumente), strukturierter Projektspeicher („Chronik“), interaktives Smart `/compact`, lokale Chat-Lesezeichen und Selbstdiagnose in einer 12-sprachigen Oberfläche. Keine Cloud-Datenbank, keine Telemetrie, kein Vendor-Lock-in.**

---

## 🧭 AntiGravity Features vs. CrossMem — Was solltest du installieren?

- **Arbeitest du hauptsächlich in Google AntiGravity 2.0?** Installiere [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2) — **CrossMem ist dort bereits integriert**, dazu kommen die 12-sprachige Übersetzung der AntiGravity-UI, aller **127 Marketplace-Plugins & 71 Plugin-READMEs** (`11.196` Keys + 11 Lazy-Offline-Pakete), Live-Umschalter „IDE-Theme / CrossMem-Standard“, duale `5h/1w`-Kontingentbalken, Chat-Breiten-Presets, Wrapped 2026 und nahtlose Updates per Hot Backend Handoff ohne Neustart.
- **Arbeitest du in OpenAI Codex Desktop / CLI, Claude Code / Desktop, OpenCode Desktop / CLI, Kiro IDE oder Cursor** *(oder teilst du Speicher zwischen ihnen und AntiGravity)*? Installiere **CrossMem** unten. Beide Tools teilen sich exakt dieselbe lokale Datenbank `~/.crossmem/memory.db` und dieselbe 1-zu-1-Oberfläche.

### ✨ Aktuelle Highlights *(vollständiges Changelog in den [GitHub Releases](https://github.com/WiseYaroslav28/crossmem/releases))*
- **Day-1 `Gemini Decision 2` + duales 20K-Gratis-Tageslimit & Steuerung pro IDE:** Aktualisiert Radar (`When2Call`), Such-Rerank (Top-24), Smart `/compact` (`choice` + kalibrierte `confidence`), multimodales **Media Gate** sowie Widerspruchs- und veraltete Defekt-Audits im Schlaf auf **`gemini-decision-2`** (`665 ms` statt `1.175 ms` bei 106 Live-Karten, `1,77x` schneller) mit automatischem Fallback auf **`gemini-decision-1`** (bis zu **20.000 kostenlose Anfragen/Tag pro Key**); ergänzt Modul-Schalter pro IDE + 12-sprachige Option **`Aus`** (`Off`) pro Aufgabe ([Issue #12](https://github.com/WiseYaroslav28/crossmem/issues/12) von [@Vldmrkh](https://github.com/Vldmrkh)), Fenster-Wiederherstellung aus dem Tray bei erneutem Shortcut-Klick und automatische Reparatur von `vectors.db`.
- **macOS `ChatGPT.app`-Codex-Erkennung & native Tastenkürzel ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10) von [@MrRay57](https://github.com/MrRay57)):** Erkennt und startet neuere macOS-Builds von OpenAI Codex innerhalb von `ChatGPT.app`, härtet das AppleScript-Escaping für App-Namen ab, zeigt native `⌘⇧F`-Suchkürzel unter macOS in allen 5 IDEs und ergänzt eine 12-sprachige Widget-Design-Einstellung (`IDE-Theme / CrossMem-Standard`), synchronisiert mit AntiGravity Features.
- **Lokaler ONNX-Inferenz-Broker, Streaming-CLI-Watchdog & 100 % einheitliche 12-Sprachen-UI:** Parallele semantische Suchanfragen über alle 5 IDEs nutzen eine gemeinsame FIFO-Warteschlange im Core Daemon (`127.0.0.1:39229`, Limit 64 Einträge, pausierte Queue-Timer verhindern Timeouts wartender Anfragen), CLI-Anbieter nutzen Streaming-Aktivitäts-Heartbeats statt blinder Zeitlimits, Claude Code / Desktop steigt von Beta zur primären Umgebung auf, und CI-Linter sichern 100 % Abdeckung in allen 12 UI-Sprachen.
- **Aktivierung in 60 Sekunden, Schlafkonsolidierung („Speicher aufräumen“), Widerspruchsschutz & Offline-PDF/Office-Suche:** Das Hinzufügen eines kostenlosen Gemini-API-Schlüssels aktiviert automatisch `every_turn`-Speicher und `gemini-decision-2`-Reranking; ein leerer Projektspeicher zeigt eine Schnellstart-Karte + **„Aus den letzten 5 Chats erstellen (~20 Sek.)“** per 1-Klick; **„Speicher aufräumen“** archiviert abgeschlossene Pläne, führt Duplikate zusammen, prüft Widersprüche und veraltete Defekte und markiert fehlende `linked_files` mit **1-Klick-Rückgängig**; der **Widerspruchsschutz** erkennt Verstöße gegen angepinnte Regeln (`~98–99 %` Präzision); und Offline-CPU-Parsing indiziert **PDF, DOCX, XLSX, HTML, CSV und Markdown/Obsidian** ganz ohne API-Schlüssel.
- **Gemessene Praxiswirkung (Blinde A/B-Benchmarks):** In realen Multi-IDE-Projekten steigerte der CrossMem-Projektspeicher die korrekte Faktenwiedergabe von **0 %** (ununterstützte Halluzinationen) auf **~90 %**, und Smart `/compact` erreichte **38,5/40 vs. 14/40** gegenüber dem Standard-`/compact` bei einer Suchlatenz von **`<50 ms`**.

<details>
<summary>📜 Frühere Meilensteine</summary>

- **EmbeddingGemma 2 (Gemma 4 · 8K) & BGE-M3 1024d:** Standard-Offline-CPU-Semantiksuche auf `EmbeddingGemma 2` (`~180 MB` `q4`, `768d`, `8.192` Tokens, automatische Hintergrundvorbereitung) und `BGE-M3 568M` (`~545 MB` `q8`, `1.024d`) umgestellt; `e5-small` wurde entfernt.
- **Vollkontext-Smart-`/compact` & Live-Slash-Menü `/smartcompact`:** Übergibt den vollständigen KI-kuratierten `KEEP / BRIEF / SILENTLY OMIT`-Prompt ohne Kürzung, lagert übergroße Codex-Übergaben automatisch in `.crossmem/compact-handoff.md` aus und unterstützt Ollama-GPU-Vektorsuche auf Chronik-Karten ([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8) von [@Vldmrkh](https://github.com/Vldmrkh)).
- **Opt-in-Selbstdiagnose & anonyme Zwei-Wege-Antworten:** Offline-Selbstheilung für 6 Subsysteme + strikt freiwillige, doppelt bereinigte Fehlerberichte mit anonymen Entwicklerantworten unter `#reportId` direkt in den IDE-Einstellungen.
- **5-IDE-Parität, Kiro-Parser & lokaler Wissensspiegel:** Inkrementeller Kiro-IDE-Parser ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)) und Fix für den Claude-`Stop`-Hook ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)) von [@Vldmrkh](https://github.com/Vldmrkh), Live-4-Status-Vertrauensprüfung für Codex `hooks/list`, Live-Überwachung von `.md`/Obsidian-Ordnern + optionaler Git/Obsidian-Spiegel (`_kb-index.md`), Overlay-freier MCP + WebUI-Modus (`--no-overlay`) und Einmal-Importer für `claude-mem` & Markdown.

</details>

---

## ⚡ Schnellinstallation

### Option 1 — Ohne Terminal (1 Nachricht in jedem KI-Chat)
Füge dies in **Codex**, **Claude Code**, **OpenCode**, **Cursor** oder **AntiGravity** ein:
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
**Voraussetzung:** Node.js **`>= 22.5.0`** (nutzt integriertes `node:sqlite`, null native C++-Addons, nur 2 Laufzeitabhängigkeiten: `@modelcontextprotocol/sdk` und `zod`). Starte deine IDE nach der Installation einmal neu.

---

## 🚦 Ablauf beim ersten Start (Sofort einsatzbereit vs. 60-Sekunden-KI-Setup)

Für 100 % Transparenz teilt sich CrossMem sauber in **zwei Ebenen**:

| Ebene | API-Key / KI nötig? | Was funktioniert |
| :--- | :---: | :--- |
| **Out of the Box (Sofort)** | **Nein (`0` Keys)** | IDE-übergreifende Suche in `<50 ms` (`FTS5 BM25+` + Relationsgraph + lokale CPU-Vektoren `EmbeddingGemma 2`), lokale **PDF/DOCX/XLSX/Markdown**-Indizierung, Live-Kontext-Röntgen (`%`), lokale Chat-Lesezeichen, Codex `5h/1w`-Kontingent-HUD, 12-Sprachen-UI, Wrapped 2026 und Offline-Selbstdiagnose. |
| **KI-Speicher & Komprimierung (60s-Setup)** | **Ja** *(Kostenlose Gemini API, IDE-CLI oder lokales Ollama)* | **Automatischer Projektspeicher („Chronik“)** mit Erfassung & Injektion von Projektkarten, **Schlafkonsolidierung („Speicher aufräumen“)**, **Proaktiver Widerspruchsschutz**, **Interaktives Smart `/compact`** und `~0,3 s` **Präzisions-Such-Rerank** (`gemini-decision-2` + `gemini-decision-1`-Reserve). |

### Schritt-für-Schritt zum ersten Start
1. **Installer einmal ausführen:** Er erkennt installierte IDEs automatisch (`AntiGravity`, `Codex`, `Claude`, `OpenCode`, `Kiro`), schreibt schreibgeschützte MCP-Configs + Hooks (mit Backups), baut den initialen Offline-SQLite-Index, startet den lokalen Core Daemon (`127.0.0.1:39229`) und öffnet bei Neuinstallation den **Einrichtungsassistenten**.
2. **Arbeitsmodus im Einrichtungsassistenten wählen:**
   - **Automatischer Speicher *(Empfohlen)*:** Füge einen **kostenlosen Google-Gemini-API-Key** ein (`0 %` IDE-Kontingent, schaltet in 30 Sekunden Auto-Speicher + bis zu `20.000 Anfragen/Tag` kostenlos über `gemini-decision-2` + `gemini-decision-1`-Reserve für Reranking, `When2Call`-Radar & Widerspruchsschutz frei), ODER wähle deine erkannte **IDE-Abo-CLI** (`agy`, `codex`, `claude`, `gemini`), ODER verbinde **lokales Ollama / LM Studio** (`>= 8B` empfohlen, 100 % offline).
   - **Auf Anfrage:** Speicher wird nie automatisch injiziert; dein Agent liest Karten nur auf ausdrückliche MCP-Anfrage.
   - **Nur Suche & Widgets (`0` Keys):** Hält die lokale CPU-Suche `EmbeddingGemma 2` und Kopfleisten-Widgets aktiv und blendet KI-Speicherhinweise aus, damit dich nichts stört.

![CrossMem Einrichtungsassistent beim ersten Start (de)](../assets/previews/de/wizard.webp)
*Schritt 1 des 3-stufigen Einrichtungsassistenten: IDE auswählen, Sprache festlegen und zwischen Automatischem Speicher, Auf Anfrage oder Nur Suche & Widgets wählen.*

3. **Bestehendes Projekt per 1-Klick aufwärmen:** Öffne **Projektspeicher** und klicke auf **„Aus den letzten 5 Chats erstellen (~20 Sek.)“**, damit dein Agent frühere Entscheidungen sofort übernimmt — oder chatte einfach los und sieh zu, wie nach jeder Antwort automatisch Karten entstehen.
4. **Alles aus einem klaren Menü steuern:** Öffne das **CrossMem-Menü** (`i`- / Regler-Symbol in der IDE-Kopfleiste oder `http://127.0.0.1:39229`), um den Live-Status des Auto-Speichers zu prüfen, IDE-Verbindungen zu verwalten, Widgets anzupassen, die Diagnose zu prüfen oder Wrapped 2026 zu starten.

![CrossMem Einheitliches Menü (de)](../assets/previews/de/menu.webp)
*Das überarbeitete CrossMem-Menü: Live-Verbindungsstatus („Auto-Speicher aktiv“), Schaltflächen & Widgets, Sprache, Modelle & Schlüssel, Suche & Quellen, Diagnose, Updates, Wrapped 2026 und Einrichtungsassistent.*

<details>
<summary>⚡ 1-Klick-Startverknüpfungen (Codex Desktop, CLI, Claude, OpenCode & WebUI)</summary>

- **Codex Desktop (Windows Zero-Patch-Kopfleiste):** `install.ps1` legt eine **separate** Verknüpfung **`Codex (CrossMem)`** auf dem Desktop und im Startmenü an — deine originale Codex-Verknüpfung und `WindowsApps`-Dateien werden **niemals verändert**. Unter macOS startest du per `crossmem launch codex` (unterstützt sowohl `Codex.app` als auch `ChatGPT.app`).
- **Codex CLI / Chat-Panel:** Klicke auf die Skill-Karte **`$crossmem`**, führe `/prompts:crossmem` aus oder frage *„öffne CrossMem“*.
- **Claude Code / Desktop:** Tippe **`/crossmem`** oder **`/crossmem-chat`**, oder wähle den MCP-Prompt `crossmem`.
- **OpenCode Desktop / CLI:** Natives Widget in Zeile 2 der Kopfleiste + Hover-Lesezeichen + Limit-HUD im Eingabefeld.
- **Gemeinsamer Core Daemon & WebUI:** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229` (oder deaktiviere IDE-Overlays komplett mit `crossmem config --overlay off`).

</details>

---

## 🔍 1. IDE-übergreifende Suche (`<50 ms`) & lokale Dokumentindizierung

**Warum du das brauchst:** Die eingebaute IDE-Suche sieht immer nur eine App, und wenn ein KI-Agent Rohtranskripte durchsucht, verbrennt das Abo-Kontingent und flutet den Kontext mit Rauschen. CrossMem indiziert Chats, Projektspeicher-Karten und lokale **PDF-, DOCX-, XLSX-, HTML-, CSV- und Markdown-/Obsidian**-Ordner in SQLite (`~/.crossmem/memory.db`) und liefert saubere, von Geheimnissen bereinigte Treffer in **`<50 ms`**. Das mitgelieferte **Narrow-First-`SKILL.md`** lehrt Agenten die Reihenfolge: **dieser Chat → dieses Projekt → ausgewählte externe IDEs**.

![CrossMem-Suche über 5 IDEs und lokale Dokumente (de)](../assets/previews/de/search.webp)
*`<50 ms`-Suche über Speicherkarten, Chat-Nachrichten aus mehreren IDEs (`AntiGravity · Codex · Claude · OpenCode · Kiro`) und lokale `PDF / DOCX / Markdown`-Dateien mit Bereichs-, Sprecher- und Quellenfiltern.*

### 4 kombinierbare Suchebenen
- **Ebene 1 — SQLite `FTS5 BM25+` (`0` Keys, sofort):** Morphologische Stichwortsuche über alle indizierten Konversationen, Karten und Dokumente.
- **Ebene 2 — Relationsgraph (`~3 ms`, `0` Keys):** Verknüpft Chats, die dieselben Dateien bearbeitet, dieselben Symbole berührt oder einander zitiert haben.
- **Ebene 3 — Gemeinsame semantische KI-Vektoren (1 PC-Index über ONNX-Broker):** Findet Konzepte nach Bedeutung & Synonymen (z. B. `"email"` findet `"mail"` / `"E-Mail"`) ohne doppelte RAM-Spitzen:
  - **100 % Offline-CPU (Standard):** `EmbeddingGemma 2` (`~180 MB` `q4`, `768d`, `8K`-Kontext, automatisch vorbereitet) oder `BGE-M3 568M` (`~545 MB` `q8`, `1.024d`).
  - **100 % Offline-GPU:** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`).
  - **Cloud-API:** `Gemini API` (`gemini-embedding-001`, `768d`).
- **Ebene 4 — Präzisions-Rerank (Top-24-Boost):** Sortiert Top-24-Kandidaten neu über **kostenloses `gemini-decision-2` (`~0,3 s`, `0` Ausgabe-Tokens, automatischer Fallback auf `gemini-decision-1`)**, **Offline-`Ollama`** oder schnelle **API-LLMs** — verbraucht garantiert nie `5h/1w`-CLI-Kontingente.

---

## 🧠 2. Projektspeicher „Chronik“, Schlafkonsolidierung & Chat-Zweige

**Warum du das brauchst:** Neue Chats vergessen die Architekturregeln von gestern, während lange Threads kritische Vorgaben unter tausenden Zeilen Tool-Ausgabe begraben. **Chronik** pflegt lebendige, versionierte Wissenskarten über **3 tokeneffiziente Ebenen**:
- **`Fokus` (`Focus`)** — vollständige L3-Fakten, Regeln, Begründungen und Dateipfade, klar an den Agenten übergeben.
- **`Hintergrund` (`Background`)** — kompakte 1–2-zeilige Zusammenfassung für den Randkontext.
- **`Später` (`Later`) & `Archiv` (`Archive`)** — nur Titel (`~0` Tokens) bzw. `0` Tokens; werden **automatisch vor deinem Zug eingeblendet**, sobald du ein älteres Thema wieder erwähnst.

Delta-Hooks (`PreInvocation` + `Stop`) injizieren **0 zusätzliche Tokens** bei unveränderten Zügen und aktualisieren Karten im Hintergrund nach der finalen Antwort.

![CrossMem Projektspeicher Chronik (de)](../assets/previews/de/memory.webp)
*Überarbeiteter Projektspeicher: Live-Status „Auto-Speicher“, Vorschau „Was die KI sieht“, Umschalter `Projekt / Dieser Chat`, Zähler für `Fokus / Hintergrund / Später / Archiv`, 5-IDE-Quellenfilter, angeheftete Regeln und „Zweig zusammenführen“.*

### Gemacht für echtes Multi-Projekt- und Multi-IDE-Engineering
- **Native IDE-Projektentitäten & strikte Isolation einzelner Chats:** Liest echte Projekt-IDs aus `AntiGravity`, `Codex`, `Claude`, `OpenCode` und `Kiro` (beherrscht 0-Ordner-, Multi-Ordner- und Shared-Folder-Projekte). Projektlose Chats bleiben strikt isoliert (`🔒 Eigenständiger Chat`), bis du sie explizit verknüpfst.
- **Schlafkonsolidierung („Speicher aufräumen“) mit 1-Klick-Rückgängig:** Zeigt eine sichere Vorschau und bereinigt den Speicher (archiviert erledigte Pläne, führt doppelte Karten zusammen, strafft lange Zusammenfassungen, erkennt fehlende `linked_files` auf dem Datenträger) manuell oder automatisch im Leerlauf — ohne Abo-CLI-Kontingente anzutasten.
- **Proaktiver Widerspruchsschutz:** Nutzt `gemini-decision-2` (`~98–99 %` Präzision, automatische `gemini-decision-1`-Reserve), um zu warnen, wenn eine neue Entscheidung einer angehefteten Regel widerspricht oder einen zuvor gescheiterten Ansatz wiederholt.
- **Private Chat-Zweige & `↗ Zweig zusammenführen`:** Experimentiere in einem privaten **Chat-Zweig**, ohne den gemeinsamen Projektspeicher zu verschmutzen; wenn du bereit bist, löse Konflikte Karte für Karte (`Ersetzen`, `Beide behalten`, `Projektversion behalten`, `Überspringen`) mit vollständiger Versionshistorie.
- **Optionaler Git- / Obsidian-Spiegel:** Spiegelt Karten automatisch in sauberes Markdown (`cards/*.md` + `_kb-index.md` mit `[[wikilinks]]`, `crossmem kb mirror --target .crossmem-kb --auto on`), ohne jemals deine eigenen Notizen zu überschreiben.

---

## ✂️ 3. Interaktives Smart `/compact` & Live-Kontext-Röntgen

**Warum du das brauchst:** Die eingebaute IDE-Komprimierung ist eine blinde Blackbox, die oft genau das Bug-Detail, den Dateipfad oder die Regel wegwirft, die du noch brauchst.
- **Live-Kontext-Röntgen:** Eine ständig sichtbare Kontextanzeige (`42%`) in der Kopfleiste zeigt den Füllstand und die Aufschlüsselung nach Kategorien (`Basis / Chat / Tools / Medien`), noch bevor Auto-Compact auslöst.
- **Interaktive Thesen-Auswahl (`/smartcompact`) & Begründung (`i`):** Extrahiert atomare Thesen **plus Lazy-Media-`L0`-Beschreibungen** (Screenshots, PDFs, Audio per SHA-256 dedupliziert), zeigt ein **`i`-Begründungs-Badge**, das erklärt, *warum* pro Thema `Behalten / Kurz / Verwerfen` empfohlen wird (mit 1-Klick-Feedback **„Falsche Empfehlung“**), und liefert eine Live-Vorschau der Token-Ersparnis (**`75–89 %`** Reduktion).
- **1-Klick-Übergabe oder Compact:** Starte eine frische Sitzung mit deinem kuratierten Übergabe-Briefing oder sende sauber den kompakten `/compact`-Befehl (übergroße Codex-Übergaben werden sicher in `<workspace>/.crossmem/compact-handoff.md` ausgelagert und automatisch in `.git/info/exclude` ignoriert).

![CrossMem Interaktives Smart Compact (de)](../assets/previews/de/compact.webp)
*Interaktives Smart `/compact`: Live-Einsparanzeige `84.2k → 14.2k (≈−83%)`, aktives geroutetes Modell, farbige Tags `Entscheidung / Regel / Aktiv / Rauschen`, `Behalten / Kurz / Verwerfen`-Buttons pro Thema und 1-Klick-Übergabe.*

---

## 🤖 4. Modelle-Hub & 4 sofort einsetzbare Engine-Presets

Öffne **Modelle & Schlüssel**, um Engines pro IDE oder für alle 5 IDEs gemeinsam zu kombinieren, Hintergrundmodule je IDE-Profil umzuschalten oder jede einzelne Aufgabe auf **`Aus`** (`Off`, 12 Sprachen) zu stellen. Alle API-Schlüssel bleiben strikt lokal (`0600`-Berechtigungen in `~/.crossmem/providers.json`).

![CrossMem Modelle- und Schlüssel-Hub (de)](../assets/previews/de/models.webp)
*Modelle- & Schlüssel-Hub: Umschalter „Gemeinsame Einstellungen für alle IDEs / Nur Codex“, automatische Kaskade für kostenlose Gemini-APIs, lokaler Ollama-GPU-Server und vorgewärmter gemultiplexter Abo-CLI-Pool (`agy`, `codex`, `claude`, `gemini`).*

| Preset | Was du verbindest | Genutztes IDE-Kontingent | Was du bekommst |
| :--- | :--- | :---: | :--- |
| **1. Zero-Key Offline** *(Standard)* | Nichts | `0 %` | `<50 ms` FTS5 + Graph + CPU-Suche `EmbeddingGemma 2`, lokale PDF/DOCX/XLSX/Markdown-Indizierung, Kontext-Röntgen, Lesezeichen, 12-Sprachen-UI. |
| **2. Kostenlose Cloud (`0 %` IDE-Kontingent)** | Kostenlose(r) Google-Gemini-API-Key(s) | **`0 %`** | Alles oben + Chronik-Projektspeicher, Speicher aufräumen, Widerspruchsschutz, Smart `/compact`, `~0,3 s` `gemini-decision-2`-Rerank (bis zu `20.000 Anfragen/Tag` mit `gemini-decision-1`-Reserve), SSE-Live-Heartbeat & Multi-Key-Rotation. |
| **3. 100 % Privater lokaler PC** | Lokales `Ollama` / `LM Studio` (`>= 8B`) | `0 %` | Voller KI-Speicher, semantische GPU-Vektoren (`bge-m3` / `qwen3-embedding`), Offline-Rerank & Smart `/compact` — **0 Bytes verlassen deinen Rechner**. |
| **4. Kombi-Tandem *(Empfohlen)*** | Kostenloses `Gemini Decision` + Abo-CLI (`agy`/`codex`/`claude`) oder API (`NVIDIA NIM` / OpenAI / Anthropic) | Minimal | Das kostenlose `0,4 s`-Radar übernimmt Filterung & Reranking; dein stärkstes Modell läuft nur bei wichtigen Architektur-Zügen über einen vorgewärmten gemultiplexten CLI-Broker (bis zu 8 parallele Sitzungen). |

---

## 🔖 5. Lesezeichen, Zero-Patch-Codex-Kopfleiste, `5h/1w`-Kontingente & Diagnose

- **Lokale Chat-Lesezeichen (`🔖`):** Markiere jeden wichtigen Prompt oder jede Antwort direkt im Gespräch, um per 1-Klick zurückzuspringen (strikt pro Chat, mit sofortigem Rückgängig).
- **Zero-Patch-Codex-Kopfleiste & `5h/1w`-Kontingent-HUD:** Identische fixierte Kopfleiste (`[🔍][📝][🔖][██%][i]`) und Live-Anzeigen für 5-Stunden- / Wochen-Nutzung in Codex direkt neben dem Eingabefeld, ohne jemals Codex-Binaries zu patchen.
- **Integrierte Selbstdiagnose, Auth-Prüfungen & Opt-in-Fehlerberichte:** Prüfe alle 6 Subsysteme live (Daemons, SQLite-DB, IDE-Hooks, ehrlicher CLI-Login- / Ollama- / API-Key-Auth-Status, Vektoren mit 1-Klick-Selbstheilung für `vectors.db`, bereinigte Logs), starte die **1-Klick-Selbstreparatur** lokal offline oder sende optional einen doppelt bereinigten Bericht (ohne Schlüssel, Pfade oder Chat-Texte) und erhalte anonyme `#reportId`-Antworten direkt in den Einstellungen.
- **12 native UI-Sprachen (`100 %` CI-geprüft):** Sofortiges Umschalten zwischen `EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`.

---

## 🖥️ Plattform- und IDE-Unterstützung (ehrlicher Status)

| Ziel | Status | Details |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Verifiziert** | Täglich live getestet: Core Daemon, MCP, WebUI sowie `Codex (CrossMem)` Zero-Patch-Kopfleiste & `5h/1w`-Kontingent-HUD. |
| **macOS** | ✅ **Verifiziert & CI-getestet** | CI besteht auf `macos-15` (Node 24). Unterstützt sowohl eigenständiges `Codex.app` als auch `ChatGPT.app` über `crossmem launch codex` ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10) von [@MrRay57](https://github.com/MrRay57)). |
| **Linux** | ✅ **CI-getestet** | Vollständige automatisierte Suite besteht auf `ubuntu-latest` (Node 22 & 24). MCP, CLI, Hooks & WebUI laufen nativ *(Codex Desktop gibt es nur für Win/macOS)*. |
| **Google AntiGravity 2.0** | ✅ **Primär** | Native Projekt-IDs, Sidecar-UI, Hooks, Suche & Remote-SSH `plugin://` MCP-App-Support (integriert in AntiGravity Features). |
| **OpenAI Codex Desktop & CLI** | ✅ **Primär** | Native Projekt-IDs, `$crossmem`-Skill, Zero-Patch-Kopfleiste + `5h/1w`-Kontingent-HUD, `.turn-action-controls`-Lesezeichen und Live-4-Status-Vertrauensprüfung für `hooks/list`. |
| **Claude Code / Claude Desktop** | ✅ **Primär** | JSONL-Sitzungsparser, MCP-Server (`memory_*`), Befehle `/crossmem` + `/crossmem-chat` und live verifizierte `UserPromptSubmit`- / `Stop`-Hooks ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1) von [@Vldmrkh](https://github.com/Vldmrkh)). |
| **OpenCode Desktop & CLI** | ✅ **Primär** | Nativer `opencode.db`-SQLite-Parser, `opencode.json`-MCP, Plugin-Hook, umkehrbares Live-Kopfleisten-Widget + Lesezeichen + Limit-HUD und **null Vendor-Lock-in** über 75+ Anbieter. |
| **Kiro IDE / CLI** | 🧪 **Beta** | Inkrementeller Parser für `~/.kiro/sessions/`, `workflow-step`-Subagenten-Links, Geheimnismaskierung sowie MCP- & Hook-Setup ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2) von [@Vldmrkh](https://github.com/Vldmrkh)). |

---

## 🏗️ Architektur, 9 MCP-Tools & CLI-Referenz

```mermaid
flowchart LR
  AGY["AntiGravity 2.0\n(nur lesen)"] --> IDX["Inkrementeller Parser\n(Native IDs + Secret Redactor)"]
  CDX["Codex Desktop / CLI\n(nur lesen)"] --> IDX
  CLD["Claude Code / Desktop\n(nur lesen)"] --> IDX
  OC["OpenCode / Kiro / Lokale Docs\n(PDF, DOCX, XLSX, .md)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronik · Medien")]
  DB --> MCP["9 explizite MCP-Tools + SEP-1865 UI\n(strikte IDE-Host-Isolation)"]
  DB --> WEB["Einheitliche 1-zu-1-UI & ONNX-Broker\nCodex-Kopfleiste · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Delta-Hooks PreInvocation & Stop\n(0 Tokens bei unveränderten Zügen)"]
  LLM["Optionale KI\nGemini SSE · Warmer CLI-Pool · Ollama · NVIDIA NIM · OpenAI · Claude"] -. opt-in .-> DB
```

<details>
<summary>🛠️ 9 MCP-Tools, CLI-Referenz & manuelle MCP-Konfiguration</summary>

| MCP-Tool | Zweck |
| :--- | :--- |
| `memory_app_open` | Öffnet die native 1-zu-1 CrossMem MCP-App-UI (`ui://crossmem/dashboard.html`), strikt gebunden an deine aktuelle IDE & deinen Chat |
| `memory_search` | `<50 ms`-Suche über alle IDEs (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Liest exakte Dialogzüge mit striktem `maxChars`-Gesamtbudget (Standard `12.000` Zeichen) |
| `memory_related` | IDE-übergreifender IDF-Relationsgraph (gemeinsame Dateien/Symbole/Zitate) + parallele aktive Chats |
| `memory_showcase` | 3-Ebenen-Chronik-Übersicht (`compact \| balanced \| deep`) oder verlustfreie Einzelkarte L3 per `focusItemId` |
| `memory_save` | Versionierte Chronik-Karte erstellen, anreichern, Status aktualisieren, `supersedesTopicId`, `pin` oder `undo` |
| `memory_media` | Lazier multimodaler Index (`search`, `get_l1`, `register`) für Screenshots, PDFs, Audio und Dokumente |
| `memory_pipeline` | Strikt deklarativer JSON-Batch (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Indexstatistiken pro IDE, erkannte Desktop-Apps, Anbieterstatus (null Geheimnisse) und `reindex` |

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio-MCP-Server starten
node ~/.crossmem/app/bin/crossmem.js ui              # Lokale Web-UI auf http://127.0.0.1:39229 öffnen
node ~/.crossmem/app/bin/crossmem.js wizard          # 60-Sekunden-Einrichtungsassistent erneut öffnen
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Änderungen an MCP & SKILL.md vorab prüfen
node ~/.crossmem/app/bin/crossmem.js setup           # Erkannte IDEs automatisch einrichten (mit Backup)
node ~/.crossmem/app/bin/crossmem.js index           # Inkrementeller lokaler Index über alle IDEs & Docs
node ~/.crossmem/app/bin/crossmem.js status          # DB-Statistiken, erkannte IDEs, Anbieterübersicht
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

## 🔒 Datenschutz & Sicherheit

- **Nur Localhost:** WebUI & Core Daemon binden strikt an `127.0.0.1` mit Content-Security-Policy und Cross-Origin-CSRF-Prüfungen.
- **Keine Telemetrie, keine Cloud-Datenbank:** Alles bleibt in `~/.crossmem/` (API-Schlüssel mit `0600`-Rechten in `providers.json`, werden niemals zurückgespiegelt).
- **Integrierter Geheimnis-Filter:** Maskiert `AIza...`, `sk-...`, `ghp_...`, URL-Zugangsdaten, private Schlüssel und riesige `base64`-Payloads.
- **Keine Code-Ausführungsprimitive:** Kein `eval`, `new Function`, `node:vm` oder `shell: true`.
- **Verifizierte CI:** `610+` automatisierte Unit-Tests + 6 Headless-Chromium-Playwright-E2E-Suites + Ressourcenleck-Audit auf **Linux, Windows und macOS** (Node 22 & 24).

---

## 🤝 Mitwirkende & Community

CrossMem wächst dank Entwicklerinnen und Entwicklern, die es im Alltag testen, PRs einreichen und präzise Diagnosen teilen:

- **[@Vldmrkh](https://github.com/Vldmrkh)** — erster externer Code-Contributor bei CrossMem: behob den `Stop`-Hook von Claude Code (`session_id`, [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)), baute den inkrementellen **Kiro-IDE**-Parser ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)) und trieb die semantische Kartensuche + Ollama-GPU-Radar voran ([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)).
- **Arseniy ([@MrRay57](https://github.com/MrRay57))** — macOS-Codex-Desktop-Erkennung innerhalb von `ChatGPT.app` ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)), native AntiGravity-Theme-Palette & macOS-Tastenkürzel `⌘⇧F` ([Features PR #30](https://github.com/WiseYaroslav28/antigravity-features-v2/pull/30)) sowie der Impuls zu Wrapped 2026.
- **[@DiMaSta16](https://github.com/DiMaSta16)** — ermittelte die Ursache für die Remote-SSH-Loopback-Filterung in `remoteWindowSecurity.js` ab AntiGravity 2.40+ ([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)).
- **Ideen & Praxistests aus der Community:** `@KvantMiloserdiya` (OpenCode & Freiheit vom Vendor-Lock-in), `ArkadiyShuvaev` (`.md`- / Obsidian-Ordner & `_kb-index.md`-Spiegel), `Rub_paul` (Overlay-freier MCP + Web-UI-Modus), `Kernell` (`claude-mem`-Importer), `Del137` (OpenCode + Basalt-Praxistest, `crossmem mcp` & `--no-patch`), `@Soodoqie` ([Features #22](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/22)) & `Varim` (aufgabenbezogenes lokales `OpenAI / Ollama`-Pinning & Offline-Radar-Routing) sowie `Nilesh Sharma` (`maxChars`-Budget beim Lesen von Zügen).

Pull Requests und neue IDE-Parser sind jederzeit willkommen!

---

## 💜 Unterstützen & Spenden

Wenn **CrossMem** dir täglich Zeit in AntiGravity, Codex, Claude, OpenCode und Kiro spart, hinterlasse gerne einen ⭐ **GitHub Star** oder unterstütze die Weiterentwicklung:

[![Donate via Tribute Web](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Donate via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Bankkarten (Web):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (Karten & Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Krypto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Lizenz

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))

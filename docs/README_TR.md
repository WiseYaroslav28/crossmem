# 🧠 CrossMem — Tüm Yapay Zeka Kodlama Uygulamalarınız İçin Tek Yerel Beyin

[![Version](https://img.shields.io/badge/version-v1.6.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml/badge.svg)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#hızlı-kurulum)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#gizlilik-ve-güvenlik)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README Dilleri (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_UK.md">Українська</a> ·
  <strong>Türkçe</strong><br/>
  <a href="../INSTALL.md">🤖 1 İstemli (Prompt) Ajan Kurulumu (terminalsiz)</a>
</p>

> **AntiGravity 2.0, OpenAI Codex Desktop ve Claude Desktop / Code arasında paylaşılan `< 50 ms` çevrimdışı IDE'ler arası bellek araması, 3 katmanlı YZ Proje Belleği (Chronicle), Akıllı `/compact` ve tembel (lazy) medya indeksi.**
>
> - **IDE günlüklerinizde %100 yerel ve salt okunur (read-only)** — bulut senkronizasyonu yok, telemetri yok, ikili (binary) dosya yamalaması yok.
> - **Sıfır yerel C++ eklentisi** — Node.js (`>= 22.5.0`) dahili `node:sqlite` (`WAL` modu) üzerine kurulu, yalnızca **2 çalışma zamanı bağımlılığı** (`@modelcontextprotocol/sdk` ve `zod`).
> - **`memory_app_open` ile yerel MCP Uygulaması (`ui://crossmem/dashboard.html`, SEP-1865)** — etkileşimli 5 sekmeli paneli (**Arama · Chronicle · Akıllı `/compact` · Medya · Ayarlar ve API Anahtarları**) hiçbir tarayıcıya gerek kalmadan doğrudan **Codex Desktop**, **Claude Desktop**, **Cursor** ve **AntiGravity** **içinde** (sohbet içi inline, `+` yan paneli ve sol kenar çubuğu) açar!
> - **CLI istemcileri için dahili iki dilli (`EN / RU`) yerel Web UI yedeği** `http://127.0.0.1:39229` adresinde — **herhangi bir** IDE ile çalışır (AntiGravity gerekmez!).
>
> **🇬🇧 İngilizce orijinalini mi tercih edersiniz?** 👉 [**İngilizce README'yi okuyun**](../README.md) · **🇷🇺 Русская версия:** [**README_RU.md**](README_RU.md).  
> **🚀 Google AntiGravity 2.0 kullanıyor ve doğrudan IDE içine gömülü düğmeler + 12 dilli arayüz + `5h/1w` kota çubukları mı istiyorsunuz?** CrossMem, [**AntiGravity Features (Toolkit) v5**](https://github.com/WiseYaroslav28/antigravity-features-v2) içine zaten dahil edilmiştir.

---

## ⚡ Hızlı Kurulum

### Seçenek 1 — Terminal Gerektirmez (Herhangi Bir YZ Sohbetinde 1 Mesaj)
Geliştirici değil misiniz veya terminal açmak istemiyor musunuz? **Tek bir mesajı** kopyalayıp **AntiGravity**, **Codex**, **Claude Code** veya **Cursor** sohbetine yapıştırın:

```text
https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md adresindeki talimatları izleyerek CrossMem'i kur ve yapılandır
```

YZ ajanınız Node.js `>= 22.5` sürümünü denetler, CrossMem'i `~/.crossmem/app` klasörüne kurar, mevcut ayarların yedeğini alıp algılanan IDE'leri (`mcp_config.json` / `config.toml` / `claude_desktop_config.json`) yapılandırır, `SKILL.md` dosyasını kurar ve yerel arama indeksini otomatik olarak oluşturur.

### Seçenek 2 — Terminalde Tek Satırlık Kurulum

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
*(Ayrıca yerel Web UI için çift tıklanabilir `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd` başlatıcısını oluşturur.)*

**macOS & Linux (Terminal):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

**Gereksinim:** Node.js **`>= 22.5.0`** (dahili `node:sqlite` modülünü sağlar). Ardından `crossmem` MCP sunucusunun yüklenmesi için IDE'nizi bir kez yeniden başlatın.

---

## 🧩 Neler Var? (0 API Anahtarı vs. İsteğe Bağlı YZ Modeli)

Her şey **tek bir SQLite veritabanında** (`~/.crossmem/memory.db`, `WAL` modu) saklanır — ayrı eklenti veya repo kurmanıza gerek yoktur:

| Özellik | **0 API anahtarıyla** çalışır mı? | Varsayılan | Nerede kullanılır? |
| :--- | :---: | :---: | :--- |
| **Yerel MCP Uygulaması (`ui://crossmem/dashboard.html`, SEP-1865)** — doğrudan Codex Desktop, Claude Desktop, Cursor ve AntiGravity **içinde** (inline, `+` yan paneli ve sol kenar çubuğu) **tarayıcısız** çalışan etkileşimli 5 sekmeli panel (**Arama · Chronicle · Akıllı `/compact` · Medya · Ayarlar ve API Anahtarları**) | ✅ **Evet (%100 yerel)** | Hazır | MCP (`memory_app_open`) |
| **Hızlı IDE'ler Arası Arama (`< 50 ms`)** — **AntiGravity + Codex + Claude** genelinde SQLite `FTS5 BM25+` (RU/EN kök bulma) | ✅ **Evet (%100 çevrimdışı)** | Açık | MCP (`memory_search`) + MCP App / Web UI (`🔍 Arama`) + CLI |
| **IDE'ler Arası İlişki Grafiği** — ortak dosyalar, semboller ve alıntılar üzerinden farklı IDE'lerdeki ilgili sohbetleri bağlar | ✅ **Evet (%100 çevrimdışı)** | Açık | MCP (`memory_related`) |
| **Kesin Tur Okuyucu ve Gizli Bilgi Maskeleyici** — API anahtarlarını, parolaları, URL kimlik bilgilerini ve dev `base64` bloklarını gizler | ✅ **Evet (%100 çevrimdışı)** | Açık | MCP (`memory_read_turns`) |
| **Tembel (Lazy) Medya ve Belge İndeksi (`L0/L1/L2`)** — SHA-256 ile tekilleştirilmiş ekran görüntüleri, PDF'ler ve ses dosyaları | ✅ Meta veriler çevrimdışı · Vision isteğe bağlı | Açık | MCP (`memory_media`) + MCP App / Web UI (`🖼️ Medya`) |
| **Akıllı `/compact` Hazırlığı** — sıkıştırma öncesi aktif sohbeti inceler, nelerin tutulacağını seçmeniz için temel tezleri çıkarır | 🤖 İsteğe bağlı YZ modeli *(anahtarsız çevrimdışı iskelet)* | Hazır | MCP App / Web UI (`✂️ Akıllı /compact`) + CLI (`compact-prep`) |
| **YZ Proje Belleği (Chronicle)** — 3 katmanlı konu kartları, 2 kademeli kayıpsız açılım, yalnızca delta `PreInvocation`, **Proje vs. İzole Sohbet** kapsamı ve harici IDE filtresi, yazma tarafı anti-hijack korumaları, `undo` | 🤖 YZ modeli gerekir *(ücretsiz Gemini API anahtarı veya yerel Ollama)* | **Kapalı** (`provider: off`) | MCP (`memory_showcase` / `memory_save`) + MCP App / Web UI (`🧠 Chronicle`) + Hook'lar |
| **Yerel Web UI Panosu (`127.0.0.1:39229`)** — CLI istemcileri için yedek arayüz, 5 sekme (`EN / RU`), anahtar yöneticisi, kota takipçisi, otomatik IDE bağlantısı | ✅ **Evet (%100 yerel)** | Hazır | `node ~/.crossmem/app/bin/crossmem.js ui` |

> **CrossMem içinde NELER YOKTUR?** AntiGravity için 12 dilli çeviri, `5h/1w` `agy usage` kota çubuğu, yer imleri ve Wrapped gibi IDE'ye özgü arayüz yamaları yalnızca [**antigravity-features-v2**](https://github.com/WiseYaroslav28/antigravity-features-v2) projesinde yer alır.

### 🖥️ Yerel MCP Uygulaması (SEP-1865) — Tarayıcıya Gerek Yok

**v1.1.0** ile CrossMem, yerel `ui://crossmem/dashboard.html` (**SEP-1865**) kaynağıyla desteklenen `memory_app_open` aracını sunar:

- **Doğrudan IDE'nizin içinde:** **Codex Desktop**, **Claude Desktop**, **Cursor** ve **AntiGravity** uygulamalarında sohbet içi (inline), **`+` yan paneli** ve **sol kenar çubuğunda** tarayıcı açmadan çalışır.
- **5 etkileşimli sekme:** **Arama · Chronicle · Akıllı `/compact` · Medya · Ayarlar ve API Anahtarları**.
- **CLI istemcileri için yedek:** Yalnızca terminal kullanan istemcilerde `node ~/.crossmem/app/bin/crossmem.js ui` komutuyla `http://127.0.0.1:39229` yerel Web UI arayüzünü açabilirsiniz.

---

## 🏗️ Nasıl Çalışır?

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 günlükleri\n(salt okunur)"] --> IDX["Artımlı Ayrıştırıcı\n(byte_offset + Gizli Bilgi Maskeleme)"]
  CDX["Codex Desktop SQLite/JSONL\n(salt okunur)"] --> IDX
  CLD["Claude Desktop / Code\n(salt okunur)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 Açık MCP Aracı\n(stdio · 0 eval)"]
  MCP --> APP["Yerel MCP Uygulaması (SEP-1865)\nui://crossmem/dashboard.html"]
  DB --> WEB["Yerel Web UI (CLI yedeği)\n127.0.0.1:39229 (EN/RU)"]
  DB --> HOOK["Yalnızca Delta PreInvocation Hook\n(değişmeyen turlarda 0 token)"]
  LLM["İsteğe Bağlı LLM\nGemini · OpenAI-compat · Anthropic · Ollama"] -. opt-in .-> DB
```

### Desteklenen YZ Sağlayıcıları (Chronicle ve Akıllı `/compact` için)
Doğrudan **yerel MCP Uygulaması (`memory_app_open`)** içinden veya **`http://127.0.0.1:39229` → `⚙️ Ayarlar ve API Anahtarları`** sekmesinden yapılandırın (anahtarlar yerel olarak `0600` izinleriyle saklanır, asla günlüklere yazılmaz veya sızdırılmaz):
- `off` *(varsayılan)* — %100 çevrimdışı, sıfır ağ çağrısı.
- `byok-gemini` — Pasifik Saati (PT) RPD/RPM kota korumalı ve otomatik kademeli geçişli (`gemini-3.5-flash-lite` → `3.1-flash-lite` → `gemma-4-31b-it`) **Google AI Studio** ücretsiz katman anahtar havuzu.
- `openai-compat` — OpenAI, OpenRouter, **NVIDIA NIM (Nemotron)**, DeepSeek, Groq, LM Studio, vLLM veya OpenAI uyumlu herhangi bir sunucu.
- `anthropic` — Anthropic Claude API.
- `ollama` — Bilgisayarınızda %100 gizli yerel modeller (`4B–9B+`).

---

## 🛠️ 9 Açık MCP Aracı

| Araç | Amaç |
| :--- | :--- |
| `memory_app_open` | Yerel **MCP Uygulamasını (`ui://crossmem/dashboard.html`, SEP-1865)** açar: tarayıcıya gerek kalmadan Codex Desktop, Claude Desktop, Cursor ve AntiGravity içinde (inline, `+` yan paneli ve sol kenar çubuğu) etkileşimli 5 sekmeli panel (**Arama · Chronicle · Akıllı `/compact` · Medya · Ayarlar ve API Anahtarları**) |
| `memory_search` | `< 50 ms` IDE'ler arası arama (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | İndekslenmiş herhangi bir oturumdan (`agy:*`, `codex:*`, `claude:*`) kesin diyalog turlarını okur |
| `memory_related` | IDE'ler arası IDF İlişki Grafiği (ortak dosyalar/semboller/alıntılar) + paralel aktif sohbetler |
| `memory_showcase` | 3 katmanlı Chronicle vitrini (`compact \| balanced \| deep`) veya tek kartlık kayıpsız L3 görünümü (`focusItemId`) |
| `memory_save` | Sürümlenmiş bir Chronicle kartını oluşturur, zenginleştirir, durumunu günceller, `supersedesTopicId`, `pin` veya `undo` uygular |
| `memory_media` | Görseller, PDF'ler, ses dosyaları ve belgeler için tembel (lazy) çok modlu indeks (`search`, `get_l1`, `register`) |
| `memory_pipeline` | Tamamen bildirimsel JSON toplu iş hattı (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | IDE başına indeks istatistikleri, algılanan masaüstü uygulamaları, sağlayıcı durumu (gizli bilgi olmadan) ve `reindex` |

---

## 💻 CLI Başvuru Kılavuzu

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio MCP sunucusunu başlat
node ~/.crossmem/app/bin/crossmem.js ui              # http://127.0.0.1:39229 üzerinde yerel Web UI'yi aç
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Dosyalara yazmadan MCP ve SKILL.md değişikliklerini önizle
node ~/.crossmem/app/bin/crossmem.js setup           # AntiGravity, Codex ve Claude'u otomatik yapılandır (yedekli)
node ~/.crossmem/app/bin/crossmem.js index           # Tüm IDE'ler genelinde artımlı yerel indeks oluştur
node ~/.crossmem/app/bin/crossmem.js status          # Veritabanı istatistikleri, algılanan IDE'ler, sağlayıcı özeti
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

**Manuel MCP yapılandırma parçası (herhangi bir MCP istemcisi için):**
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

## 🔒 Gizlilik ve Güvenlik

- **Yalnızca localhost:** Web UI, Content-Security-Policy ve cross-origin CSRF korumasıyla kesinlikle `127.0.0.1` adresine bağlanır; yerel MCP Uygulaması (`ui://crossmem/dashboard.html`) ise ana IDE içinde yerel olarak çalışır.
- **Telemetri yok, bulut veritabanı yok:** Her şey `~/.crossmem/` altında kalır.
- **Dahili gizli bilgi maskeleyici:** Alıntılar saklanmadan veya gönderilmeden önce `AIza...`, `sk-...`, `ghp_...`, URL kimlik bilgilerini, özel anahtarları ve dev `base64` yüklerini temizler.
- **Sıfır kod çalıştırma ilkel işlevi:** Kod tabanının hiçbir yerinde `eval`, `new Function`, `node:vm` veya `shell: true` bulunmaz.
- **Çoklu platformda doğrulandı:** **Linux, Windows ve macOS** üzerinde (Node 22 & 24) otomatik GitHub Actions test paketi (canlı stdio MCP dahil `27` test).

---

---

## 💜 Projeyi Destekle (Support & Donate)

**CrossMem** her gün zaman kazandırıyorsa GitHub’da ⭐ **yıldız vererek** veya bağışla geliştirmeyi destekleyebilirsiniz:

- **💳 Banka Kartları (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (Kartlar ve Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Kripto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`


## 📄 Lisans

[MIT](../LICENSE) — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))

# 🧠 CrossMem v1.8 — Tüm Yapay Zekâ Kodlama Uygulamalarınız İçin Tek Yerel Bellek

[![Version](https://img.shields.io/badge/version-v1.8.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-hızlı-kurulum)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-v18-temel-özellikleri)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-gizlilik-ve-güvenlik)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README Dilleri (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <strong>Türkçe</strong> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 Tek İstemle Ajan Kurulumu (terminalsiz)</a>
</p>

> **50 ms altında çevrimdışı IDE'ler arası arama, 3 katmanlı Yapay Zekâ Proje Belleği (Chronicle), Yerel Proje Varlıkları, Çakışma Birleştirmeli Sohbet Dalları, Akıllı `/compact` ve tembel medya indeksleme — AntiGravity 2.0, OpenAI Codex Desktop ve Claude Desktop / Code arasında ortak kullanılır.**
>
> - **%100 yerel ve IDE günlüklerinde salt okunur** — bulut senkronizasyonu yok, telemetri yok, ikili dosya yaması yok.
> - **Her IDE'de 1'e 1 Birleşik Arayüz** — [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2) ile birebir aynı yapışkan üst çubuk arayüzü; **Codex Desktop**, **Claude Desktop**, **Cursor** (SEP-1865 MCP App `ui://`), **AntiGravity Sidecar** ve yerel WebUI (`127.0.0.1:39229`) içine doğal olarak gömülü, **12 dilde**.
> - **Sıkı aktif sohbet bağlama** — Codex veya Claude içinde CrossMem açıldığında kesin olarak o IDE'nin aktif sohbetine ve projesine bağlanır (AntiGravity oturumları asla sızmaz).
>
> **🚀 Google AntiGravity 2.0 kullanıyor ve ayrıca 12 dilde IDE çevirisi + `5h/1w` kota çubukları mı istiyorsunuz?** CrossMem v1.8, [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) içinde hazır olarak gelir.

---

## 🖼️ 1'e 1 Birleşik Arayüz Önizlemeleri (v1.8)

*(Temiz sentetik demo çalışma alanlarında canlı olarak oluşturulmuştur — sıfır kişisel veri.)*

### Yapışkan Üst Çubuk + Proje Belleği, Yerel Projeler ve Sohbet Dalları (Codex İçinde)
![CrossMem v1.7 Birleşik Arayüz](../assets/previews/tr/unified.webp)

### Esnek Çoklu-IDE Arama (`Tümü / Proje / Mevcut sohbet` + `AGY · Codex · Claude`)
![CrossMem v1.8 Search (tr)](../assets/previews/tr/search.webp)

### Modeller Merkezi, Canlı CLI Keşfi, Gemini API Havuzu ve Zengin `?` İpuçları
<table><tr><td width="50%"><img src="../assets/previews/tr/search-settings.webp" alt="CrossMem v1.8 Search Settings (tr)" /></td><td width="50%"><img src="../assets/previews/tr/models.webp" alt="CrossMem v1.7 Modeller ve CLI İpuçları" /></td></tr></table>

---

## ⚡ Hızlı Kurulum

### Seçenek 1 — Terminalsiz (Herhangi Bir Yapay Zekâ Sohbetinde 1 Mesaj)
Bunu **Codex**, **Claude Code**, **Cursor** veya **AntiGravity** sohbetine yapıştırın:
```text
CrossMem'i şu talimatları izleyerek kur ve yapılandır: https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Seçenek 2 — Terminalde Tek Satır Kurulum
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS ve Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Gereksinim:** Node.js **`>= 22.5.0`** (yerleşik `node:sqlite` kullanır, sıfır C++ yerel eklenti, yalnızca 2 çalışma zamanı bağımlılığı: `@modelcontextprotocol/sdk` ve `zod`). Kurulumdan sonra IDE'nizi bir kez yeniden başlatın.

### ⚡ IDE İçinde Tek Tıkla Başlatma
- **Codex Desktop / CLI:** **`$crossmem`** beceri kartına tıklayın, `/prompts:crossmem` yazın veya *"CrossMem'i aç"* deyin.
- **Claude Code / Desktop:** **`/crossmem`** yazın veya `crossmem` MCP istemini seçin.
- **Tarayıcı yedeği (tüm istemciler):** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`.

---

## 🧩 Neler Var? (0 API Anahtarı vs İsteğe Bağlı Yapay Zekâ Motoru)

Her şey tek bir yerel SQLite veritabanında tutulur (`~/.crossmem/memory.db`, WAL modu):

| Özellik | **0 API anahtarı** ile çalışır mı? | Varsayılan | Kullanım yeri |
| :--- | :---: | :---: | :--- |
| **Esnek IDE'ler Arası Arama (`<50 ms`)** — `Tümü / Proje / Mevcut sohbet` + çoklu seçim `AGY · Codex · Claude` + `Sen / YZ` + Alt ajanlar + **Narrow-First** `SKILL.md` | ✅ **Evet (%100 çevrimdışı)** | Açık | MCP (`memory_search`) · UI (`🔍`) · CLI |
| **Anlamsal Vektörler ve Hassas Rerank** — ortak PC indeksi (**ONNX CPU / Ollama GPU / Gemini API**) + IDE bazında Rerank (**Gemini Decision / çevrimdışı Ollama / API LLM**) | ✅ **ONNX / Ollama %100 çevrimdışı** | İsteğe bağlı | Ayarlar (`🔍 Ara`) · MCP · UI |
| **IDE'ler Arası İlişki Grafiği** — oturumları ortak düzenlenen dosyalar, kod sembolleri ve atıflar üzerinden bağlar | ✅ **Evet (%100 çevrimdışı)** | Açık | MCP (`memory_related`) |
| **Tam Tur Okuyucu ve Gizli Bilgi Maskeleyici** — anahtarları, parolaları, URL kimlik bilgilerini ve base64 bloklarını maskeler | ✅ **Evet (%100 çevrimdışı)** | Açık | MCP (`memory_read_turns`) |
| **Tembel Medya ve Belge İndeksi (`L0/L1/L2`)** — SHA-256 ile tekilleştirilmiş ekran görüntüleri, PDF'ler ve ses dosyaları | ✅ Meta veriler çevrimdışı · Vision isteğe bağlı | Açık | MCP (`memory_media`) · UI (`🖼️`) |
| **1'e 1 Birleşik Arayüz (12 Dil)** — yapışkan üst çubuk, sıkı IDE sohbet bağlama, zengin `?` ipuçları | ✅ **Evet (%100 yerel)** | Açık | MCP App (`memory_app_open`) · Sidecar · WebUI |
| **Yapay Zekâ Proje Belleği «Chronicle» (BETA)** — yerel AGY/Codex projeleri, bağımsız izolasyon, **Sohbet dalları ve «↗ Dalı birleştir»**, delta kancaları | 🤖 Ücretsiz Gemini API (`%0` IDE kotası), CLI veya Ollama | **Kapalı** *(isteğe bağlı)* | UI (`📝`) · MCP (`memory_showcase`/`memory_save`) · Kancalar |
| **Akıllı `/compact` (BETA)** — atomik tezleri + medya `L0` verisini çıkarır; `Tam / 1 satır / Çıkar` seçimi sunar | 🤖 Ücretsiz Gemini API, CLI, Ollama, OpenAI veya Claude | Hazır | UI (`✂️`) · CLI (`compact-prep`) |

---

## 🎯 `v1.8` Temel Özellikleri

### 1. Esnek Çoklu IDE Araması, IDE Bazlı Profiller ve Tak-Çalıştır Embedding / Rerank
- **Arama Arayüzünde Kesin Kapsam ve Çoklu IDE Kombinasyonları:** **`Tüm sohbetler | Proje | Mevcut sohbet`** arasında anında filtreleyin, dilediğiniz IDE kombinasyonunu (**`AGY · Codex · Claude`**) seçin ve konuşmacıya (**`Tümü | Sen | YZ`**) ya da **`☑ Alt ajanlar`** seçeneğine göre daraltın.
- **Narrow-First Ajan Becerisi (`SKILL.md`):** ajanlar otomatik olarak dardan genişe doğru arama yapar (`sessionUid` → `scope: "project"` + hedefli `sources` → `scope: "all"`), böylece ilgisiz sohbetlerden gelen gürültü önlenir.
- **IDE Bazlı Arama Profilleri + Ortak PC Vektör İndeksi:** `BM25+`, `Grafik`, `YZ Vektörleri` ve `Rerank` seçeneklerini her IDE için bağımsız açıp kapatın (`profiles.agy | codex | claude`), tek tıkla **`Tüm IDE'lere uygula`** düğmesini kullanın ve makine genelinde tek bir fiziksel embedding indeksini paylaşın (süreçler arası kilitle sıfır yinelenen model veya RAM sıçraması).
- **3 Embedding Sağlayıcısı ve 3 Rerank Motoru:** **`ONNX · CPU`** (`e5-small` / `EmbeddingGemma 300M`), **`Ollama · GPU`** (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`) veya **`Gemini API`** (`gemini-embedding-001`, 768d) seçin; ilk 12 sonucu **`Gemini Decision (~0.3s)`**, **%100 çevrimdışı `Ollama`** veya hızlı **`API LLM`** ile yeniden sıralayın (`5h/1w` CLI kotalarını asla tüketmez).

### 2. Yerel Proje Varlıkları ve IDE'ler Arası Otomatik Bağlama
- **AntiGravity** (`~/.gemini/config/projects/*.json` üzerinden `agy:<uuid>`) ve **Codex** (`.codex-global-state.json` üzerinden `codex:<uuid>`) kaynaklarından gerçek proje varlıklarını yerel ID ile okur.
- **0 klasörlü projeleri**, **çok klasörlü projeleri** ve **aynı klasörü paylaşan farklı projeleri** destekler (aynı IDE içindeki iki ayrı projeyi asla birleştirmez).
- Geçici Codex çalışma dizinlerini (`new-chat-*`, çıplak UUID'ler) gizler ve eski yol kopyalarını temiz yerel proje kayıtlarına indirger.
- Eşleşen projeleri yalnızca **farklı IDE'ler arasında** (`AGY ↔ Codex ↔ Claude`) ortak klasör yolları veya Git remote üzerinden otomatik bağlar — ayrıca arayüzde manuel **Bağla / Bağlantıyı Kaldır** kontrolleri sunar.

### 3. Sıkı Bağımsız İzolasyon, Sohbet Dalları ve «↗ Dalı birleştir»
- **Projesiz sohbetler (`🔒 Bağımsız sohbet`)** varsayılan olarak konuşma bazında kesin biçimde izole edilir — sohbetler arası sıfır sızıntı. Herhangi bir bağımsız sohbeti gerçek veya özel 0 klasörlü bir projeye bağlayabilir (`manual_project_lock = 1`) ya da kayıpsız Handoff özetiyle taşıyabilirsiniz.
- **Sohbet dalı** herhangi bir gerçek projenin içinde ortak belleği kirletmeden özel denemeler yapmanızı sağlar; hazır olduğunuzda **«↗ Dalı birleştir (N)»** düğmesine tıklayarak çakışmaları inceleyin ve her kart için işlem seçin (`Proje kartını değiştir`, `İkisini de tut`, `Proje kartını koru`, `Atla`) — tam revizyon geçmişi ve `supersedes` bağlantılarıyla birlikte.

### 4. Yapışkan Üst Çubuklu ve 12 Dilli 1'e 1 Birleşik Arayüz
- Tek bir ortak arayüz motoru (`src/unified_ui.js`) **MCP App (Codex/Claude/Cursor)**, **AntiGravity Sidecar** ve **Yerel WebUI** yüzeylerini çalıştırır — AntiGravity Features ile 1'e 1 uyumludur.
- Yapışkan üst çubuk kaydırma sırasında hiç kaybolmaz (`🔍 Ara · 📝 Bellek · ✂️ /compact · 🖼️ Medya · ⚙️ Menü (Ara / Modeller / IDE’ler / Bilgi) · ✨ · 12 dil`).
- Her Chronicle ve CLI seçeneğinde ne işe yaradığını, kota etkisini ve gereksinimlerini açıklayan üzerine gelme/odak **`?` ipucu** bulunur.

### 5. Esnek Yapay Zekâ Motorları, Canlı CLI Keşfi ve SSE Heartbeat
- **Ücretsiz Google Gemini API (`%0` IDE kotası):** çoklu anahtar havuzu, Pacific Time tabanlı RPD/RPM takibi, `:streamGenerateContent?alt=sse` canlı heartbeat akışı, `408/503` için otomatik model bekleme süresi ve 0 çıkış token'lı `gemini-decision-1` radarı.
- **OpenAI uyumlu / Ollama / Anthropic:** OpenRouter, NVIDIA NIM, DeepSeek, yerel Ollama / LM Studio, Claude API.
- **Abonelik CLI'ları (`agy`, `codex`, `claude`, `gemini`):** canlı dinamik model keşfi + sıcak aracı havuzu + **Kombo Tandem** (ücretsiz Gemini Decision radarı + yalnızca kritik turlarda güçlü CLI/API).

---

## 🏗️ Mimari ve MCP Araçları

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 günlükleri ve projeleri\n(salt okunur)"] --> IDX["Artımlı Ayrıştırıcı\n(Yerel ID'ler + Gizli Bilgi Maskeleyici)"]
  CDX["Codex Desktop SQLite ve state\n(salt okunur)"] --> IDX
  CLD["Claude Desktop / Code\n(salt okunur)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Grafik · Chronicle · Medya")]
  DB --> MCP["9 Açık MCP Aracı + SEP-1865 UI\n(sıkı IDE konak izolasyonu)"]
  DB --> WEB["1'e 1 Birleşik Arayüz\nMCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Yalnızca Delta PreInvocation ve Stop Kancaları\n(değişmeyen turlarda 0 token)"]
  LLM["İsteğe Bağlı Yapay Zekâ\nGemini SSE · CLI Havuzu · Ollama · OpenAI · Claude"] -. isteğe bağlı .-> DB
```

| MCP Aracı | Amaç |
| :--- | :--- |
| `memory_app_open` | Mevcut IDE'nize ve sohbetinize sıkıca bağlı yerel 1'e 1 CrossMem MCP App arayüzünü (`ui://crossmem/dashboard.html`) açar |
| `memory_search` | `<50 ms` IDE'ler arası arama (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | İndekslenmiş herhangi bir oturumdan (`agy:*`, `codex:*`, `claude:*`) tam diyalog turlarını okur |
| `memory_related` | IDE'ler arası IDF İlişki Grafiği (ortak dosyalar/semboller/atıflar) + paralel aktif sohbetler |
| `memory_showcase` | 3 katmanlı Chronicle vitrini (`compact \| balanced \| deep`) veya tek kart için kayıpsız L3 `focusItemId` |
| `memory_save` | Sürümlü Chronicle kartı oluşturma, zenginleştirme, durum güncelleme, `supersedesTopicId`, `pin` veya `undo` |
| `memory_media` | Ekran görüntüleri, PDF'ler, ses ve belgeler için tembel çok modlu indeks (`search`, `get_l1`, `register`) |
| `memory_pipeline` | Kesinlikle bildirimsel JSON toplu işlem hattı (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | IDE bazında indeks istatistikleri, algılanan masaüstü uygulamaları, sağlayıcı durumu (sıfır gizli bilgi) ve `reindex` |

<details>
<summary>💻 CLI Referansı ve Manuel MCP Yapılandırması</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio MCP sunucusunu başlat
node ~/.crossmem/app/bin/crossmem.js ui              # http://127.0.0.1:39229 üzerinde yerel Web UI aç
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # MCP ve SKILL.md değişikliklerini önizle
node ~/.crossmem/app/bin/crossmem.js setup           # AntiGravity, Codex ve Claude'u otomatik yapılandır (yedekli)
node ~/.crossmem/app/bin/crossmem.js index           # Tüm IDE'lerde artımlı yerel indeksleme
node ~/.crossmem/app/bin/crossmem.js status          # Veritabanı istatistikleri, algılanan IDE'ler, sağlayıcı özeti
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

## 🔒 Gizlilik ve Güvenlik

- **Yalnızca localhost:** WebUI kesinlikle `127.0.0.1` adresine bağlanır; Content-Security-Policy ve çapraz kaynak CSRF koruması içerir.
- **Telemetri yok, bulut veritabanı yok:** her şey `~/.crossmem/` içinde kalır (API anahtarları `0600` izinli `providers.json` dosyasında tutulur, asla dışarı yansıtılmaz).
- **Yerleşik gizli bilgi maskeleyici:** `AIza...`, `sk-...`, `ghp_...`, URL kimlik bilgilerini, özel anahtarları ve dev `base64` yüklerini maskeler.
- **Sıfır kod çalıştırma ilkeli:** `eval`, `new Function`, `node:vm` veya `shell: true` kullanılmaz.
- **Çapraz platform doğrulamalı:** **Linux, Windows ve macOS** (Node 22 ve 24) üzerinde `55+` otomatik birim testi + başsız Chromium UI E2E testleri + kaynak sızıntısı denetimi.

---

## 💜 Destek ve Bağış

**CrossMem** her gün AntiGravity, Codex ve Claude üzerinde size zaman kazandırıyorsa, depoya ⭐ **GitHub Yıldızı** verebilir veya geliştirmeyi destekleyebilirsiniz:

[![Tribute Web ile Bağış Yap](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![Telegram ile Bağış Yap](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 Banka Kartları (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (Kartlar ve Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Kripto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Lisans

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))

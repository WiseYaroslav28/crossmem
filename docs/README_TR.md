# 🧠 CrossMem v1.8 — Tüm Yapay Zeka Kodlama Uygulamalarınız İçin Tek Yerel Beyin

[![Version](https://img.shields.io/badge/version-v1.12.15-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-platform-ve-ide-desteği-dürüst-durum)
[![Languages](https://img.shields.io/badge/arayüz%20dili-12-8b5cf6.svg)](#-4-sohbet-yer-imleri-zero-patch-codex-üst-çubuğu-5h1w-kotaları-ve-12-dil)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Dosyaları-Salt%20Okunur%20(Yamasız)-8b5cf6.svg)](#-gizlilik-ve-güvenlik)
[![Donate Tribute](https://img.shields.io/badge/💜_Destek_Ol-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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
  <a href="../INSTALL.md">🤖 Tek Mesajla Ajan Kurulumu (terminalsiz)</a>
</p>

> **AntiGravity 2.0, OpenAI Codex ve Claude Code’a tek bir hızlı yerel bellek (`~/.crossmem/memory.db`) kazandırın — `<50 ms` IDE’ler arası arama, yapılandırılmış Proje Belleği («Chronicle»), etkileşimli Akıllı `/compact` ve yerel Sohbet Yer İmleri tek bir 12 dilli arayüzde. Sıfır bulut senkronizasyonu, sıfır telemetri, sıfır ikili dosya yaması.**

---

## 🧭 AntiGravity Features mı, CrossMem mi — Hangisini Kurmalısınız?

- **Ağırlıklı olarak Google AntiGravity 2.0’da mı çalışıyorsunuz?** [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) kurun — **CrossMem v1.8 zaten içinde gömülü olarak gelir**; buna ek olarak 12 dilli AntiGravity arayüz çevirisi, çift `5h/1w` kota çubukları, Sohbet Genişliği ön ayarları, Wrapped 2026 ve yeniden başlatmasız Hot Backend Handoff sunar.
- **OpenAI Codex Desktop / CLI, Claude Code / Desktop veya Cursor’da mı çalışıyorsunuz** *(ya da bunlar ile AntiGravity arasında bellek paylaşmak mı istiyorsunuz)*? Aşağıdan **CrossMem v1.8** kurun. Her iki araç da tam olarak aynı yerel veritabanını (`~/.crossmem/memory.db`) okur/yazar ve birebir aynı 1’e 1 arayüzü paylaşır.

## 🖥️ Platform ve IDE Desteği (Dürüst Durum)

| Hedef | Durum | Ayrıntılar |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Doğrulandı** | Her gün canlı kullanımda test edilir: Core Daemon, MCP, WebUI ve ayrıca `Codex (CrossMem)` Zero-Patch üst çubuğu ile `5h/1w` Kota HUD’ı. |
| **macOS** | 🧪 **CI’da Test Edildi** | Otomatik test paketi `macos-latest` üzerinde (Node 22/24) geçer. Codex Desktop üst çubuğu `crossmem launch codex` CLI komutuyla başlatılır *(gerçek Mac arayüz geri bildirimleri memnuniyetle beklenir!)*. |
| **Linux** | 🧪 **CI’da Test Edildi** | Otomatik test paketi `ubuntu-latest` üzerinde (Node 22/24) geçer. MCP, CLI ve WebUI yerel olarak çalışır *(OpenAI Codex Desktop uygulaması yalnızca Windows/macOS içindir)*. |
| **Google AntiGravity 2.0** | ✅ **Doğrulandı** | Yerel proje kimlikleri, Sidecar UI, kancalar (hooks) ve arama canlı olarak doğrulandı (AntiGravity Features içinde de dahildir). |
| **OpenAI Codex Desktop ve CLI** | ✅ **Doğrulandı** | Yerel proje kimlikleri, `$crossmem` becerisi, Zero-Patch sabit üst çubuk + `5h/1w` Kota HUD’ı canlı olarak doğrulandı. |
| **Claude Desktop / Claude Code** | 🧪 **Beta — Test Kullanıcıları Aranıyor!** | JSONL oturum ayrıştırıcısı, MCP sunucusu (`memory_*`) ve `/crossmem` becerisi geliştirildi ve birim testleriyle doğrulandı, **ancak henüz ücretli bir Claude aboneliğinde canlı test edilmedi**. Claude Code / Desktop kullanıyorsanız geri bildiriminiz için lütfen [bir Issue açın](https://github.com/WiseYaroslav28/crossmem/issues)! |

---

## ⚡ Hızlı Kurulum

### Seçenek 1 — Terminalsiz (Herhangi Bir Yapay Zeka Sohbetine 1 Mesaj)
Bunu **Codex**, **Claude Code**, **Cursor** veya **AntiGravity** sohbetine yapıştırın:
```text
https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md yönergesini izleyerek CrossMem’i kur ve yapılandır
```

### Seçenek 2 — Terminalde Tek Satırda Kurulum
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS ve Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Gereksinim:** Node.js **`>= 22.5.0`** (yerleşik `node:sqlite` kullanır, sıfır yerel C++ eklentisi, yalnızca 2 çalışma zamanı bağımlılığı: `@modelcontextprotocol/sdk` ve `zod`). Kurulumdan sonra IDE’nizi bir kez yeniden başlatın.

<details>
<summary>⚡ Tek Tıkla Başlatma Kısayolları (Codex Desktop, CLI, Claude ve WebUI)</summary>

- **Codex Desktop (Windows Zero-Patch Üst Çubuk):** `install.ps1` Masaüstü ve Başlat Menüsü’nde **ayrı** bir **`Codex (CrossMem)`** kısayolu oluşturur — orijinal Codex kısayolunuz ve `WindowsApps` dosyaları **asla değiştirilmez**. Açıldığında resmi Codex uygulamanızı 1’e 1 üst çubukla (`[🔍][📝][🔖][██%][i]`) ve altta `5h/1w` Kota HUD’ıyla başlatır (`%100` sohbet genişliği korunur). *(Manuel: `crossmem shortcut codex`, `crossmem launch codex` veya Codex++ kullanıcıları için `crossmem setup --codexpp`.)*
- **Codex CLI / Sohbet Paneli:** **`$crossmem`** beceri kartına tıklayın, `/prompts:crossmem` çalıştırın veya *"CrossMem’i aç"* yazın.
- **Claude Code / Desktop *(Beta)*:** **`/crossmem`** yazın veya `crossmem` MCP istemini seçin.
- **Paylaşılan Core Daemon ve WebUI:** `node ~/.crossmem/app/bin/crossmem.js daemon start` (veya `ui`) → `http://127.0.0.1:39229`.

</details>

---

## 🔍 1. Esnek IDE’ler Arası Arama (`<50 ms`) — Kota Yakmadan Geçmiş Kararları Bulun

**Yerleşik aramadan neden daha iyi:** IDE’lerin kendi araması yalnızca tek bir uygulamayı görür; bir yapay zeka ajanının ham sohbet günlüklerini manuel olarak grep’lemesi ise abonelik kotanızı tüketir ve bağlam pencerenizi gürültüyle doldurur. CrossMem yerel günlüklerinizi bir kez SQLite’a indeksler ve gizli verileri maskelenmiş temiz eşleşmeleri **`<50 ms`** içinde döndürür. Üstelik gömülü **Dar’dan Genişe (`Narrow-First`) `SKILL.md`** ajana önce **bu sohbet → sonra bu proje → ardından seçili harici IDE’ler** sırasıyla aramayı öğreterek sonuçları tam isabetli tutar.

![CrossMem v1.8 Arama (tr)](../assets/previews/tr/search.webp)
*`Tümü / Proje / Sadece bu sohbet` kapsamı, çoklu seçim `AGY · Codex · Claude`, konuşmacı filtresi (`Siz / YZ`) ve alt ajan anahtarıyla anında `<50 ms` arama.*

### Arama Katmanlarını Güçlendirme ve Birleştirme
- **Hemen çalışır (`0` anahtar, `%100` çevrimdışı):** **SQLite `FTS5 BM25+`** (morfolojik kök bulma) + aynı dosyaları düzenleyen, aynı sembollere dokunan veya birbirine atıfta bulunan sohbetleri bağlayan **İlişki Grafı (`~3 ms`)**.
- **Anlam ve eş anlamlı arama ekleyin (Anlamsal Vektörler):** Tüm IDE’ler için **tek bir paylaşılan PC vektör indeksi** açın (süreçler arası kilit sayesinde çift model indirme veya RAM sıçraması yok):
  - **CPU’da `%100` çevrimdışı:** `ONNX` (`EmbeddingGemma 2` `180 MB` hızlı veya `BGE-M3 1024d` `545 MB` isabetli)
  - **GPU’da `%100` çevrimdışı:** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`)
  - **Bulut API:** `Gemini API` (`gemini-embedding-001`, 768d)
- **İlk 12 sonuç için doğruluk artışı ekleyin (Hassas Rerank):** En iyi sonuçları **ücretsiz `Gemini Decision` (`~0,3 sn`, `0` çıkış token’ı)**, **`%100` çevrimdışı `Ollama`** veya hızlı **`API LLM`** ile yeniden sıralayın. Rerank **asla** `5h/1w` CLI abonelik kotalarınızdan harcamaz.
- **IDE başına gizlilik ve sınır kontrolü:** Her katmanı uygulama bazında bağımsız açıp kapatın (`profiles.agy | codex | claude`) veya **`Tüm IDE’lere uygula`** düğmesine tıklayın. Sıkı izolasyon mu istiyorsunuz? Arama ayarlarından harici IDE’lerin işaretini kaldırın ve her uygulamayı kendi sınırları içinde tutun.

![CrossMem v1.8 Arama Ayarları (tr)](../assets/previews/tr/search-settings.webp)
*IDE bazında arama anahtarları (`BM25+`, `Graf`, `YZ Vektörleri`, `Rerank`), tak-çıkar `ONNX / Ollama / Gemini` paylaşılan vektör indeksi ve katı proje izolasyonu denetimleri.*

---

## 🧠 2. Proje Belleği «Chronicle» — Sohbetler ve IDE’ler Arasında Bağlamı Tekrarlamayı Bırakın

**Her sohbete sıfırdan başlamaktan neden daha iyi:** Yeni sohbetler dünkü kısıtlamaları unutur; dev sohbetler ise kritik kuralları binlerce araç çıktısının altına gömer. **Chronicle**, projenizin aktif hedeflerini, kararlarını, hatalarını ve reddedilen yaklaşımlarını **3 kompakt düzlemde** düzenli tutar:
- **`Odak`** — ajana net biçimde aktarılan tam L3 olgular, kısıtlamalar ve dosya yolları.
- **`Arka plan`** — yan bağlam için 1–2 satırlık kısa özet.
- **`Sonra` ve `Arşiv`** — yalnızca başlık (`~0` token) veya `0` token; eski bir konudan tekrar söz ettiğiniz anda **isteminizden hemen önce otomatik olarak yüzeye çıkarılır**.

Delta kancası (`PreInvocation` + `Stop`), değişmeyen turlarda **0 ekstra token** enjekte eder ve nihai yanıttan sonra kartları arka planda günceller (otomatik çıkarıcılar geçici görevleri asla kendi kendine sabitleyemez).

![CrossMem v1.8 Birleşik Proje Belleği Arayüzü (tr)](../assets/previews/tr/unified.webp)
*Codex Desktop içinde 1’e 1 sabit üst çubuklu Proje Belleği — yerel projeler, Odak/Arka plan/Sonra düzlemleri, izole Sohbet Dalları ve sade dilli `?` ipuçları.*

### Gerçek Çoklu Proje ve Çoklu IDE İş Akışları İçin Tasarlandı
- **Yerel IDE Proje Varlıkları (Proje Kimliğine Göre):** AntiGravity (`agy:<uuid>`) ve Codex (`codex:<uuid>`) içindeki gerçek projeleri okur. **Klasörsüz (0 klasör) projeleri**, **çok klasörlü projeleri** ve **aynı dizini paylaşan birden fazla ayrı projeyi** ilgisiz işleri asla birleştirmeden yönetir.
- **Bağımsız Sohbetler İçin Katı İzolasyon (`🔒 Bağımsız sohbet`):** Projesiz sohbetler konuşma bazında sıkıca izole edilir — sohbetler arası sızıntı sıfırdır. Dilediğiniz zaman herhangi bir bağımsız sohbeti gerçek veya klasörsüz bir projeye bağlayabilirsiniz (`manual_project_lock = 1`).
- **Sohbet Dalları ve `↗ Dalı birleştir (N)`:** Paylaşılan belleği kirletmeden riskli fikirleri denemek için bir proje içindeki herhangi bir sohbeti özel **Sohbet dalı** moduna alın. Bulgularınızı aktarmaya hazır mısınız? **`↗ Dalı birleştir`** düğmesine tıklayarak çakışmaları inceleyin ve kart bazında seçim yapın (`Proje kartını değiştir`, `İkisini de tut`, `Proje kartını koru`, `Atla`) — tam sürüm geçmişi ve `supersedes` bağlantılarıyla.
- **IDE’ler Arası Paylaşım veya Tam İzolasyon:** `AntiGravity ↔ Codex ↔ Claude` genelinde eşleşen depoları otomatik bağlar (artı manuel Bağla/Bağlantıyı Kaldır); tek IDE’de kalması gereken projelerde ise IDE’ler arası bağlantıları dilediğinizde kapatabilirsiniz.

### Chronicle’ı Nasıl Beslersiniz (Maliyet, Gizlilik ve Kalite Dengenizi Seçin)
- **Ücretsiz ve `%0` IDE kotası:** Ücretsiz Google Gemini API anahtar havuzu bağlayın (`gemini-decision-1` hızlı radar + SSE canlı heartbeat akışı + otomatik `408/503` model bekleme süresi).
- **`%100` Gizli / İnternetsiz (Air-Gapped):** Chronicle’ı yerel **`Ollama` / `LM Studio`** sunucusuna yönlendirin — bilgisayarınızdan tek bir istem bile çıkmaz.
- **API Anahtarsız (En Yüksek Akıl Yürütme):** Mevcut **Abonelik CLI’larınızı (`agy`, `codex`, `claude`, `gemini`)** canlı dinamik model keşfiyle kullanın (eski sabit kodlanmış model listeleri yok).
- **Kombo Tandem *(En iyi denge)*:** Ücretsiz `gemini-decision-1` rutin turları `~0,4 sn` içinde filtrelesin (`%0` IDE kotası); güçlü CLI veya bulut API modeliniz yalnızca gerçekten önemli kararlarda devreye girsin.

---

## ✂️ 3. Akıllı `/compact` ve Bağlam Röntgeni — Uzun Sohbetleri Kör Amnezi Olmadan Sıkıştırın

**Varsayılan `/compact` komutundan neden daha iyi:** IDE’lerin yerleşik sıkıştırması kör bir kara kutudur — çalıştırır ve beş dakika sonra lazım olacak API uç durumunu, dosya yolunu veya elenen yaklaşımı silmemiş olmasını umarsınız.
- **Canlı Bağlam Röntgeni:** Sabit üst çubukta her zaman görünür bağlam göstergesi (`██%`), IDE otomatik sıkıştırmaya girmeden önce tam doluluk oranını gösterir.
- **Etkileşimli Tez Triyajı:** Akıllı `/compact`, atomik tezlerin yanı sıra **tembel medya `L0` açıklamalarını** (SHA-256 ile tekilleştirilmiş ekran görüntüleri, PDF’ler, ses dosyaları) çıkarır; böylece **her konu için `Tam / 1 satır / Çıkar` seçimini siz yaparsınız** ve token tasarrufunu canlı görürsünüz (**`%75–89`** azalma).
- **Kayıpsız Devir (Handoff) Seçeneği:** Temiz bir oturumla devam etmeyi mi tercih edersiniz? Seçtiğiniz tezlerle hazırlanmış yapılandırılmış bir Handoff özetini tek tıkla kopyalayın.
- **Bağlı her yapay zeka motoruyla çalışır:** Ücretsiz Gemini API (`%0` IDE kotası), `%100` çevrimdışı Ollama, OpenAI/Anthropic API veya Abonelik CLI.

---

## 🔖 4. Sohbet yer imleri, Zero-Patch Codex üst çubuğu, `5h/1w` kotaları ve 12 dil

- **Sohbete Özel Yerel Yer İmleri (`🔖`):** Diyalog içindeki herhangi bir önemli istemi veya ajan yanıtını imlecinizin yanında beliren satır içi etiketle işaretleyin — sonsuz kaydırma yapmadan kritik koda veya kararlara tek tıkla geri dönün. Yer imleri her sohbete kesin olarak yerel kalır.
- **Her Yerde 1’e 1 Sabit Üst Çubuk (`12` Dil):** Tek bir ortak arayüz motoru (`src/unified_ui.js`); **Codex Desktop Zero-Patch Üst Çubuğu**, **MCP App (SEP-1865)**, **AntiGravity Sidecar** ve **Yerel WebUI** (`127.0.0.1:39229`) arayüzlerini aktif sohbete sıkı bağlantı ve her kontrolde zengin `?` ipuçlarıyla çalıştırır — **12 dil** arasında anında geçiş yapın (`EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`).
- **Her Zaman Görünür `5h / 1w` Kota HUD’ı (Codex Desktop):** Ayarlarda aramadan, gerçek 5 saatlik ve haftalık Codex kullanım çubuklarını doğrudan mesaj kutusunun yanında görün.

![CrossMem v1.8 Modeller Merkezi ve Canlı CLI Keşfi (tr)](../assets/previews/tr/models.webp)
*Ücretsiz Gemini API havuzu, %100 çevrimdışı Ollama, canlı Abonelik CLI otomatik keşfi, SSE heartbeat akışı ve sade dilli `?` ipuçlarıyla Modeller Merkezi.*

---

## ⚡ Kullanıma Hazır 4 Motor Ön Ayarı (Hızlı Seçim)

| Ön Ayar | Ne Bağlarsınız | Kullanılan IDE Kotası | Ne Elde Edersiniz |
| :--- | :--- | :---: | :--- |
| **1. Anahtarsız Çevrimdışı** *(Varsayılan)* | Hiçbir şey | `%0` | `<50 ms` FTS5 + Graf araması, ONNX anlamsal vektörler (isteğe bağlı), Bağlam Röntgeni, Yer İmleri, Medya üst verileri, 12 dilli arayüz. |
| **2. Ücretsiz Bulut (`%0` IDE Kotası)** | Ücretsiz Google Gemini API anahtar(lar)ı | **`%0`** | Yukarıdakilerin tümü + Chronicle Proje Belleği, Akıllı `/compact`, `~0,3 sn` Decision Rerank, SSE canlı heartbeat ve çoklu anahtar havuzu. |
| **3. `%100` Gizli Yerel PC** | Yerel `Ollama` / `LM Studio` | `%0` | Tam YZ belleği, GPU anlamsal vektörleri (`bge-m3`/`qwen3-embedding`), çevrimdışı Rerank ve Akıllı `/compact` — **makinenizden 0 bayt dışarı çıkar**. |
| **4. Kombo Tandem *(Önerilen)*** | Ücretsiz `Gemini Decision` + Abonelik CLI veya API | Minimum | Ücretsiz `0,4 sn` radar gürültüyü ve yeniden sıralamayı üstlenir; en güçlü CLI/API modeliniz yalnızca kritik mimari turlarda çalışır. |

---

## 🏗️ Mimari, 9 MCP Aracı ve CLI Referansı

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 günlükleri ve projeleri\n(salt okunur)"] --> IDX["Artımlı Ayrıştırıcı\n(Yerel Kimlikler + Gizli Veri Maskeleme)"]
  CDX["Codex Desktop SQLite ve durumu\n(salt okunur)"] --> IDX
  CLD["Claude Desktop / Code (Beta)\n(salt okunur)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graf · Chronicle · Medya")]
  DB --> MCP["9 Açık MCP Aracı + SEP-1865 UI\n(sıkı IDE konak izolasyonu)"]
  DB --> WEB["Birleşik 1'e 1 Arayüz\nCodex Üst Çubuk · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Yalnızca Delta PreInvocation ve Stop Kancaları\n(değişmeyen turlarda 0 token)"]
  LLM["İsteğe Bağlı YZ\nGemini SSE · CLI Havuzu · Ollama · OpenAI · Claude"] -. isteğe bağlı .-> DB
```

| MCP Aracı | Amaç |
| :--- | :--- |
| `memory_app_open` | Mevcut IDE’nize ve sohbetinize sıkıca bağlı yerel 1’e 1 CrossMem MCP App arayüzünü (`ui://crossmem/dashboard.html`) açar |
| `memory_search` | `<50 ms` IDE’ler arası arama (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Katı toplam `maxChars` bütçesiyle (varsayılan `12,000` karakter, MCP çıktı taşmalarını önler) tam diyalog turlarını okur |
| `memory_related` | IDE’ler arası IDF İlişki Grafı (ortak dosyalar/semboller/atıflar) + paralel aktif sohbetler |
| `memory_showcase` | 3 düzlemli Chronicle vitrini (`compact \| balanced \| deep`) veya `focusItemId` ile tek kart kayıpsız L3 görünümü |
| `memory_save` | Sürümlü Chronicle kartı oluşturma, zenginleştirme, durum güncelleme, `supersedesTopicId`, `pin` veya `undo` |
| `memory_media` | Ekran görüntüleri, PDF’ler, sesler ve belgeler için tembel çok modlu indeks (`search`, `get_l1`, `register`) |
| `memory_pipeline` | Tamamen bildirimsel JSON toplu iş hattı (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | IDE başına indeks istatistikleri, algılanan masaüstü uygulamaları, sağlayıcı durumu (sıfır gizli anahtar) ve `reindex` |

<details>
<summary>💻 CLI Referansı ve Manuel MCP Yapılandırması</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Stdio MCP sunucusunu başlat
node ~/.crossmem/app/bin/crossmem.js ui              # http://127.0.0.1:39229 adresinde yerel Web UI aç
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # MCP ve SKILL.md değişikliklerini önizle
node ~/.crossmem/app/bin/crossmem.js setup           # AntiGravity, Codex ve OpenCode'u otomatik yapılandır (yedekli)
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

- **Yalnızca Localhost:** WebUI ve Core Daemon, Content-Security-Policy ve cross-origin CSRF kontrolleriyle kesin olarak `127.0.0.1` adresine bağlanır.
- **Telemetri yok, bulut veritabanı yok:** her şey `~/.crossmem/` altında kalır (API anahtarları `0600` izinli `providers.json` dosyasındadır, asla geri yansıtılmaz).
- **Yerleşik gizli veri maskeleyici:** `AIza...`, `sk-...`, `ghp_...`, URL kimlik bilgilerini, özel anahtarları ve dev `base64` yüklerini maskeler.
- **Sıfır kod çalıştırma ilkel işlevi:** `eval`, `new Function`, `node:vm` veya `shell: true` kesinlikle yoktur.
- **Doğrulanmış CI:** **Linux, Windows ve macOS** üzerinde (Node 22 ve 24) `55+` otomatik birim testi + headless Chromium UI E2E + kaynak sızıntısı denetimi.

---

## 🤝 Katkıda Bulunanlar ve Topluluk

**[@Vldmrkh](https://github.com/Vldmrkh)** ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1), [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)), **[@DiMaSta16](https://github.com/DiMaSta16)** ([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)), `@Soodoqie`, `Varim`, `Nilesh Sharma`, `@KvantMiloserdiya`, `ArkadiyShuvaev`, `Rub_paul`, `Kernell`, `Del137` ve **Arseniy** dahil tüm topluluk üyelerine teşekkürler.

---

## 💜 Destek ve Bağış

**CrossMem** her gün AntiGravity, Codex ve Claude’da size zaman kazandırıyorsa, depoya bir ⭐ **GitHub Yıldızı** verebilir veya geliştirmeyi destekleyebilirsiniz:

[![Tribute Web ile Bağış Yap](https://img.shields.io/badge/💳_Banka_Kartları_(Global_%26_BDT)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Telegram ile Bağış Yap](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Kartlar-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Banka Kartları (Web):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (Kartlar ve Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Kripto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Lisans

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))

# 🧠 CrossMem — Tüm Yapay Zeka Kodlama Uygulamalarınız İçin Tek Yerel Beyin

[![Release](https://img.shields.io/github/v/release/WiseYaroslav28/crossmem?color=10b981&label=release)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/WiseYaroslav28/crossmem/ci.yml?branch=main&label=CI%20tests&color=10b981)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-platform-ve-ide-desteği-dürüst-durum)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-5-yer-imleri-zero-patch-codex-üst-çubuğu-5h1w-kotaları-ve-tanılama)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-gizlilik-ve-güvenlik)
[![Glama MCP](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem/badges/score.svg)](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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

> **Google AntiGravity 2.0, OpenAI Codex, Claude Code / Desktop, OpenCode ve Kiro IDE’ye tek bir hızlı yerel bellek (`~/.crossmem/memory.db`) kazandırın — `<50 ms` IDE’ler arası arama (sohbetler, bellek kartları ve yerel PDF/DOCX/XLSX/Markdown belgeleri), yapılandırılmış Proje Belleği («Chronicle»), etkileşimli Akıllı `/compact`, yerel Sohbet Yer İmleri ve Kendi Kendini Tanılama tek bir 12 dilli arayüzde. Sıfır bulut veritabanı, sıfır telemetri, sıfır sağlayıcı bağımlılığı.**

---

## 🧭 AntiGravity Features mı, CrossMem mi — Hangisini Kurmalısınız?

- **Ağırlıklı olarak Google AntiGravity 2.0’da mı çalışıyorsunuz?** [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2) kurun — **CrossMem zaten içinde yerleşik olarak gelir**; ayrıca 12 dilli AntiGravity arayüzü, **127 Marketplace eklentisinin ve 71 eklenti README’sinin** tamamı (`11.196` anahtar + 11 tembel yüklenen çevrimdışı paket), canlı Yerel IDE Teması / CrossMem Varsayılanı geçişi, çift `5h/1w` kota çubukları, Sohbet Genişliği ön ayarları, Wrapped 2026 ve yeniden başlatmasız Hot Backend Handoff sunar.
- **OpenAI Codex Desktop / CLI, Claude Code / Desktop, OpenCode Desktop / CLI, Kiro IDE veya Cursor’da mı çalışıyorsunuz** *(ya da bunlar ile AntiGravity arasında bellek paylaşmak mı istiyorsunuz)*? Aşağıdan **CrossMem**’i kurun. Her iki araç da tam olarak aynı `~/.crossmem/memory.db` beynini ve birebir aynı arayüzü paylaşır.

### ✨ Son Öne Çıkanlar *(tam değişiklik günlüğü için bkz. [GitHub Releases](https://github.com/WiseYaroslav28/crossmem/releases))*
- **İlk Günden `Gemini Decision 2` + Çift 20B Ücretsiz Günlük İstek ve IDE Bazlı Denetimler:** Radar (`When2Call`), Arama Yeniden Sıralaması (ilk 24), Akıllı `/compact` (`choice` + kalibre edilmiş `confidence`), çok modlu **Media Gate** ve Uyku çelişki/eski-hata denetimlerini otomatik **`gemini-decision-1`** yedeklemesiyle **`gemini-decision-2`** modeline yükseltir (106 canlı kartta `1.175 ms` yerine `665 ms`, `1,77x` daha hızlı; anahtar başına günlük **20.000’e kadar ücretsiz istek**); IDE başına modül açma/kapama anahtarları + görev başına 12 dilli **`Kapalı` (`Off`)** seçeneği ([Issue #12](https://github.com/WiseYaroslav28/crossmem/issues/12) — [@Vldmrkh](https://github.com/Vldmrkh)), kısayola yeniden tıklandığında tepsiden pencere geri yükleme ve `vectors.db` otomatik onarımı ekler.
- **macOS `ChatGPT.app` Codex Algılama ve Yerel Kısayollar ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10) — [@MrRay57](https://github.com/MrRay57)):** `ChatGPT.app` içinde paketlenmiş daha yeni macOS OpenAI Codex sürümlerini algılar ve başlatır, AppleScript uygulama adı kaçışını güçlendirir, macOS’ta 5 IDE’nin tamamında yerel `⌘⇧F` arama kısayollarını gösterir ve AntiGravity Features ile eşitlenen 12 dilli bir widget tema tercihi (`IDE teması / CrossMem varsayılanı`) ekler.
- **Yerel ONNX Çıkarım Aracısı, Akış CLI Bekçisi ve %100 Birleşik 12 Dilli Arayüz:** 5 IDE’nin tamamındaki paralel anlamsal arama istekleri Core Daemon (`127.0.0.1:39229`, 64 öğe sınırı, sıradaki sorguların zaman aşımına uğramaması için duraklatılmış sıra zamanlayıcıları) içinde tek bir FIFO kuyruğunu paylaşır; CLI sağlayıcıları kör saat zaman aşımları yerine akış etkinliği nabızları (heartbeat) kullanır; Claude Code/Desktop Beta’dan Birincil düzeye yükseltilir; CI denetleyicileri 12 arayüz dilinin tamamında %100 kapsamı korur.
- **60 Saniyede Etkinleştirme, Uyku Birleştirme («Tidy Memory»), Çelişki Koruması ve Çevrimdışı PDF/Office Arama:** Herhangi bir yere ücretsiz bir Gemini API anahtarı eklemek `every_turn` belleğini ve `gemini-decision-2` yeniden sıralamasını otomatik etkinleştirir; boş Proje Belleği bir Hızlı Başlangıç kartı + tek tıkla **"Son 5 sohbetten oluştur (~20s)"** gösterir; **Tidy Memory** eski planları güvenle arşivler, yinelenenleri birleştirir, çelişkileri/eski hataları denetler ve eksik `linked_files` dosyalarını **tek tıkla Geri Al** ile işaretler; **Çelişki Koruması** sabitlenmiş kuralların ihlallerini yakalar (`~%98–99` kesinlik); çevrimdışı CPU ayrıştırma ise sıfır API anahtarıyla **PDF, DOCX, XLSX, HTML, CSV ve Markdown/Obsidian** dosyalarını dizinler.
- **Ölçülen Gerçek Dünya Etkisi (Kör A/B Kıyaslamaları):** Gerçek çoklu IDE projelerinde CrossMem Proje Belleği, doğru olgusal hatırlamayı **%0**’dan (desteksiz halüsinasyonlar) **~%90**’a çıkardı; Akıllı `/compact` ise arama gecikmesini **`<50 ms`** altında tutarken varsayılan `/compact` karşısında **14/40’a karşı 38,5/40** puan aldı.

<details>
<summary>📜 Önceki Öne Çıkanlar</summary>

- **EmbeddingGemma 2 (Gemma 4 · 8K) ve BGE-M3 1024d:** Varsayılan çevrimdışı CPU anlamsal arama `EmbeddingGemma 2` (`~180 MB` `q4`, `768d`, `8.192` token, arka planda otomatik hazırlanır) ve `BGE-M3 568M` (`~545 MB` `q8`, `1.024d`) modellerine yükseltildi, `e5-small` emekliye ayrıldı.
- **Tam Bağlamlı Akıllı `/compact` ve Canlı `/smartcompact` Slash Menüsü:** Yapay zeka tarafından küratörlüğü yapılmış tam `KEEP / BRIEF / SILENTLY OMIT` istemini kesinti olmadan iletir, aşırı büyük Codex devirlerini otomatik olarak `.crossmem/compact-handoff.md` dosyasına taşır ve Chronicle kartlarında Ollama GPU vektör aramasını destekler ([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8) — [@Vldmrkh](https://github.com/Vldmrkh)).
- **İsteğe Bağlı Kendi Kendini Tanılama ve Çift Yönlü Anonim Yanıtlar:** 6 alt sistem için çevrimdışı kendi kendini onarma + IDE Ayarları içinde anonim `#reportId` geliştirici yanıtlarıyla kesinlikle isteğe bağlı (opt-in) çift sansürlü hata raporları.
- **5 IDE Eşitliği, Kiro Ayrıştırıcısı ve Yerel Bilgi Aynası:** [@Vldmrkh](https://github.com/Vldmrkh) tarafından Kiro IDE artımlı ayrıştırıcısı ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)) ve Claude `Stop` kancası düzeltmesi ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)), canlı 4 durumlu Codex `hooks/list` Güven doğrulaması, Obsidian `.md` canlı izleme + isteğe bağlı Git/Obsidian aynası (`_kb-index.md`), katmansız MCP + WebUI modu (`--no-overlay`) ve tek seferlik `claude-mem` / Markdown içe aktarıcıları.

</details>

---

## ⚡ Hızlı Kurulum

### Seçenek 1 — Terminalsiz (Herhangi Bir Yapay Zeka Sohbetinde 1 Mesaj)
Bunu **Codex**, **Claude Code**, **OpenCode**, **Cursor** veya **AntiGravity** içine yapıştırın:
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Seçenek 2 — Tek Satırda Terminal Kurulumu
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS ve Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Gereksinim:** Node.js **`>= 22.5.0`** (yerleşik `node:sqlite` kullanır, sıfır C++ yerel eklenti, yalnızca 2 çalışma zamanı bağımlılığı: `@modelcontextprotocol/sdk` ve `zod`). Kurulumdan sonra IDE’nizi bir kez yeniden başlatın.

---

## 🚦 İlk Çalıştırma Algoritması (Hemen Çalışanlar vs. 60 Saniyelik Yapay Zeka Kurulumu)

Beklentileri %100 şeffaf tutmak için CrossMem açıkça **iki katmana** ayrılır:

| Katman | API Anahtarı / YZ Gerekir mi? | Neler Çalışır |
| :--- | :---: | :--- |
| **Kutudan Çıktığı Gibi (Anında)** | **Hayır (`0` anahtar)** | `<50 ms` IDE’ler Arası Arama (`FTS5 BM25+` + İlişki Grafiği + yerel CPU `EmbeddingGemma 2` vektörleri), yerel **PDF/DOCX/XLSX/Markdown** dizinleme, canlı Bağlam X-Ray’i (`%`), Yerel Sohbet Yer İmleri, Codex `5h/1w` Kota HUD’ı, 12 dilli arayüz, Wrapped 2026 ve çevrimdışı Kendi Kendini Tanılama. |
| **Yapay Zeka Belleği ve Sıkıştırma (60 sn Kurulum)** | **Evet** *(Ücretsiz Gemini API, IDE CLI veya yerel Ollama)* | Proje kartlarını yakalayan ve enjekte eden **Otomatik Proje Belleği («Chronicle»)**, **Uyku Birleştirme («Tidy Memory»)**, **Proaktif Çelişki Koruması**, **Etkileşimli Akıllı `/compact`** ve `~0,3 sn` **Hassas Arama Yeniden Sıralaması** (`gemini-decision-2` + `gemini-decision-1` yedeği). |

### Adım Adım İlk Başlatma
1. **Kurulumu bir kez çalıştırın:** Yüklü IDE’leri (`AntiGravity`, `Codex`, `Claude`, `OpenCode`, `Kiro`) otomatik algılar, salt okunur MCP yapılandırmalarını + kancaları (yedekleriyle) yazar, ilk çevrimdışı SQLite dizinini oluşturur, yerel Core Daemon’ı (`127.0.0.1:39229`) başlatır ve temiz kurulumda **Kurulum Sihirbazı**’nı açar.
2. **Kurulum Sihirbazı’nda iş akışınızı seçin:**
   - **Otomatik bellek *(Önerilen)*:** **Ücretsiz bir Google Gemini API anahtarı** yapıştırın (`%0` IDE kotası; 30 saniyede otomatik bellek + `gemini-decision-2` ve `gemini-decision-1` yedeğiyle günlük `20.000`’e kadar ücretsiz istekle yeniden sıralama, `When2Call` Radarı ve çelişki korumasını açar), VEYA algılanan **IDE CLI aboneliğinizi** (`agy`, `codex`, `claude`, `gemini`) seçin, VEYA **yerel Ollama / LM Studio** (`>= 8B` önerilir, %100 çevrimdışı) bağlayın.
   - **İsteğe bağlı:** Bellek hiçbir zaman otomatik enjekte edilmez; ajanınız kartları yalnızca MCP üzerinden açıkça istendiğinde okur.
   - **Yalnızca arama ve widget’lar (`0` anahtar):** Yerel CPU `EmbeddingGemma 2` aramasını ve üst çubuk widget’larını etkin tutarken yapay zeka bellek uyarılarını gizler, böylece hiçbir şey sizi rahatsız etmez.

![CrossMem İlk Çalıştırma Kurulum Sihirbazı (tr)](../assets/previews/tr/wizard.webp)
*3 adımlı Kurulum Sihirbazı’nın 1. Adımı: IDE’nizi seçin, dilinizi belirleyin ve Otomatik bellek, İsteğe bağlı veya Yalnızca arama ve widget’lar arasından tercih yapın.*

3. **Mevcut bir projeyi tek tıkla ısıtın:** **Proje Belleği**’ni açın ve ajanınızın önceki kararları hemen devralması için **«Son 5 sohbetten oluştur (~20s)»** düğmesine tıklayın ya da doğrudan sohbet etmeye başlayıp her yanıttan sonra kartların otomatik oluşmasını izleyin.
4. **Tek bir temiz Menüden her şeye ulaşın:** Canlı otomatik bellek durumunu kontrol etmek, IDE bağlantılarını yönetmek, widget’ları ayarlamak, Tanılamayı incelemek veya Wrapped 2026’yı açmak için **CrossMem Menüsü**’nü (IDE üst çubuğunuzdaki `i` / kaydırıcı simgesi veya `http://127.0.0.1:39229`) açın.

![CrossMem Birleşik Menü (tr)](../assets/previews/tr/menu.webp)
*Yeniden tasarlanan CrossMem Menüsü: canlı bağlantı durumu («Otomatik bellek etkin»), Düğmeler ve widget’lar, Dil, Modeller ve anahtarlar, Arama ve kaynaklar, Tanılama, Güncellemeler, Wrapped 2026 ve Kurulum Sihirbazı.*

<details>
<summary>⚡ Tek Tıkla Başlatma Kısayolları (Codex Desktop, CLI, Claude, OpenCode ve WebUI)</summary>

- **Codex Desktop (Windows Zero-Patch Üst Çubuk):** `install.ps1`, Masaüstü ve Başlat Menüsü’nde **ayrı** bir **`Codex (CrossMem)`** kısayolu oluşturur — orijinal Codex kısayolunuz ve `WindowsApps` dosyalarınız **asla değiştirilmez**. macOS’ta `crossmem launch codex` ile başlatın (hem bağımsız `Codex.app` hem de `ChatGPT.app` desteklenir).
- **Codex CLI / Sohbet Paneli:** **`$crossmem`** yetenek kartına tıklayın, `/prompts:crossmem` komutunu çalıştırın veya *"open CrossMem"* yazın.
- **Claude Code / Desktop:** **`/crossmem`** veya **`/crossmem-chat`** yazın ya da `crossmem` MCP istemini seçin.
- **OpenCode Desktop / CLI:** yerel 2. satır üst çubuk widget’ı + üzerine gelince açılan yer imleri + yazma alanında limit HUD’ı.
- **Paylaşılan Core Daemon ve WebUI:** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229` (veya `crossmem config --overlay off` ile IDE katmanlarını tamamen devre dışı bırakın).

</details>

---

## 🔍 1. IDE’ler Arası Arama (`<50 ms`) ve Yerel Belge Dizinleme

**Neden ihtiyacınız var:** Yerleşik IDE araması yalnızca tek bir uygulamayı görür ve bir yapay zeka ajanına ham kayıtları grep’letmek abonelik kotanızı yakar ve bağlamınızı gürültüyle doldurur. CrossMem; sohbetleri, Proje Belleği kartlarını ve yerel **PDF, DOCX, XLSX, HTML, CSV ve Markdown / Obsidian** klasörlerini SQLite’a (`~/.crossmem/memory.db`) dizinler ve **`<50 ms`** içinde gizli bilgileri sansürlenmiş temiz sonuçlar döndürür. Dahili **Dar-Öncelikli `SKILL.md`**, ajanlara **bu sohbet → bu proje → seçili harici IDE’ler** sırasıyla arama yapmayı öğretir.

![5 IDE ve Yerel Belgelerde CrossMem Araması (tr)](../assets/previews/tr/search.webp)
*Kapsam, konuşmacı ve kaynak filtreleriyle Bellek kartlarını, çoklu IDE sohbet turlarını (`AntiGravity · Codex · Claude · OpenCode · Kiro`) ve yerel `PDF / DOCX / Markdown` dosyalarını kapsayan `<50 ms` arama.*

### Birleştirilebilir 4 Arama Katmanı
- **Katman 1 — SQLite `FTS5 BM25+` (`0` anahtar, anında):** Dizinlenmiş tüm konuşmalarda, kartlarda ve belgelerde morfolojik anahtar kelime eşleşmesi.
- **Katman 2 — İlişki Grafiği (`~3 ms`, `0` anahtar):** Aynı dosyaları düzenleyen, aynı sembollere dokunan veya birbirine atıfta bulunan sohbetleri bağlar.
- **Katman 3 — Paylaşılan Anlamsal YZ Vektörleri (ONNX Aracısı ile PC’de tek dizin):** Yinelenen RAM sıçramaları olmadan fikirleri anlam ve eş anlamlılara göre bulur (örn. `"email"`, `"mail"` / `"eposta"` ile eşleşir):
  - **%100 Çevrimdışı CPU (Varsayılan):** `EmbeddingGemma 2` (`~180 MB` `q4`, `768d`, `8K` bağlam, otomatik hazırlanır) veya `BGE-M3 568M` (`~545 MB` `q8`, `1.024d`).
  - **%100 Çevrimdışı GPU:** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`).
  - **Bulut API:** `Gemini API` (`gemini-embedding-001`, `768d`).
- **Katman 4 — Hassas Yeniden Sıralama (İlk 24 Desteği):** En iyi 24 adayı **ücretsiz `gemini-decision-2` (`~0,3 sn`, `0` çıktı token’ı, otomatik `gemini-decision-1` yedeğiyle)**, **çevrimdışı `Ollama`** veya hızlı **API LLM** ile yeniden sıralar — `5h/1w` CLI kotalarını kesinlikle tüketmez.

---

## 🧠 2. Proje Belleği «Chronicle», Uyku Birleştirme ve Sohbet Dalları

**Neden ihtiyacınız var:** Yeni sohbetler dünün mimari kurallarını unutur, uzun konuşmalar ise kritik kısıtlamaları binlerce satır araç çıktısının altına gömer. **Chronicle**, canlı ve sürümlenmiş bilgi kartlarını **3 token verimli düzlemde** tutar:
- **`Focus`** — ajana net biçimde gönderilen tam L3 olgular, kısıtlamalar, gerekçeler ve dosya yolları.
- **`Background`** — çevresel bağlam için kompakt 1–2 satırlık özet.
- **`Later` & `Archive`** — yalnızca başlık (`~0` token) veya `0` token; eski bir konudan tekrar bahsettiğiniz anda **turunuzdan hemen önce otomatik olarak yüzeye çıkarılır**.

Delta kancaları (`PreInvocation` + `Stop`) değişmeyen turlarda **0 ekstra token** enjekte eder ve son yanıttan sonra kartları arka planda günceller.

![CrossMem Proje Belleği Chronicle (tr)](../assets/previews/tr/memory.webp)
*Yeniden tasarlanan Proje Belleği: canlı «Otomatik bellek» durumu, «YZ ne görüyor» önizlemesi, `Proje / Bu sohbet` geçişi, `Focus / Background / Later / Archive` düzlem sayaçları, 5 IDE kaynak filtresi, sabitlenmiş kurallar ve «Dalı birleştir».*

### Gerçek Çoklu Proje ve Çoklu IDE Mühendisliği İçin Geliştirildi
- **Yerel IDE Proje Varlıkları ve Sıkı Bağımsız Yalıtım:** `AntiGravity`, `Codex`, `Claude`, `OpenCode` ve `Kiro` genelinde gerçek proje kimliklerini okur (klasörsüz, çok klasörlü ve paylaşılan klasörlü projeleri işler). Projesiz sohbetler siz açıkça bağlayana kadar kesinlikle yalıtılmış kalır (`🔒 Bağımsız sohbet`).
- **Tek Tıkla Geri Almalı Uyku Birleştirme («Tidy Memory»):** Abonelik CLI kotalarına dokunmadan belleği güvenle önizler ve temizler (tamamlanmış planları arşivler, yinelenen kartları birleştirir, uzun özetleri sıkılaştırır ve diskte eksik `linked_files` dosyalarını tespit eder) — manuel veya boşta kalma süresinde otomatik olarak çalışır.
- **Proaktif Çelişki Koruması:** Yeni bir karar sabitlenmiş bir kuralla çeliştiğinde veya daha önce başarısız olmuş bir yaklaşımı tekrarladığında uyarmak için `gemini-decision-2` (`~%98–99` kesinlik, otomatik `gemini-decision-1` yedeği) kullanır.
- **Özel Sohbet Dalları ve `↗ Dalı birleştir`:** Paylaşılan belleği kirletmeden özel bir **Sohbet dalında** deney yapın; hazır olduğunuzda çakışmaları tam revizyon geçmişiyle kart kart inceleyin (`Değiştir`, `İkisini de tut`, `Projeyi tut`, `Atla`).
- **İsteğe Bağlı Git / Obsidian Aynası:** El yazısı notlarınızın üzerine asla yazmadan kartları otomatik olarak temiz Markdown’a (`cards/*.md` + `[[wikilinks]]` içeren `_kb-index.md`, `crossmem kb mirror --target .crossmem-kb --auto on`) aynalayın.

---

## ✂️ 3. Etkileşimli Akıllı `/compact` ve Canlı Bağlam X-Ray’i

**Neden ihtiyacınız var:** Yerleşik IDE sıkıştırması, hâlâ ihtiyacınız olan tam hata ayrıntısını, dosya yolunu veya kuralı sık sık düşüren kör bir kara kutudur.
- **Canlı Bağlam X-Ray’i:** Üst çubukta her zaman görünür bağlam ölçeri (`42%`), otomatik sıkıştırma tetiklenmeden önce doluluk seviyesini ve kategori dağılımını (`Temel / Sohbet / Araçlar / Medya`) gösterir.
- **Etkileşimli Tez Triyajı (`/smartcompact`) ve Gerekçe (`i`):** Atomik tezleri **ve tembel medya `L0` açıklamalarını** (SHA-256 ile tekilleştirilmiş ekran görüntüleri, PDF’ler, sesler) çıkarır, her öğenin neden `Tut / Özetle / Çıkar` olarak önerildiğini açıklayan bir **`i` gerekçe rozeti** gösterir (tek tıkla **"Hatalı öneri"** geri bildirimiyle) ve canlı token tasarrufunu (**`%75–89`** azalma) önizler.
- **Tek Tıkla Aktarım veya Sıkıştırma:** Küratörlüğünü yaptığınız Devir özetiyle yeni bir oturum başlatın ya da kısa `/compact` komutunu temiz biçimde gönderin (aşırı büyük Codex devirleri güvenle `<workspace>/.crossmem/compact-handoff.md` dosyasına taşar ve `.git/info/exclude` içinde otomatik yok sayılır).

![CrossMem Etkileşimli Akıllı Compact (tr)](../assets/previews/tr/compact.webp)
*Etkileşimli Akıllı `/compact`: canlı `84.2k → 14.2k (≈−83%)` azaltma ölçeri, etkin yönlendirilen model, renkli `Karar / Kural / Etkin / Gürültü` etiketleri, konu başına `Tut / Özetle / Çıkar` düğmeleri ve tek tıkla aktarım.*

---

## 🤖 4. Modeller Merkezi ve Kullanıma Hazır 4 Motor Ön Ayarı

Motorları tek tek IDE bazında veya aynı anda 5 IDE’nin tamamında karıştırıp eşleştirmek, IDE profili başına arka plan modüllerini açıp kapatmak ya da herhangi bir tekil görevi **`Kapalı`** (`Off`, 12 dil) olarak ayarlamak için **Modeller ve anahtarlar** bölümünü açın. Tüm API anahtarları kesinlikle yerel kalır (`~/.crossmem/providers.json` içinde `0600` izinleriyle).

![CrossMem Modeller ve Anahtarlar Merkezi (tr)](../assets/previews/tr/models.webp)
*Modeller ve anahtarlar merkezi: «Tüm IDE’ler için paylaşılan ayarlar / Yalnızca Codex» geçişi, ücretsiz Gemini API otomatik kademesi, yerel Ollama GPU sunucusu ve sıcak çoklanmış Abonelik CLI havuzu (`agy`, `codex`, `claude`, `gemini`).*

| Ön Ayar | Bağladığınız Şey | Kullanılan IDE Kotası | Elde Ettikleriniz |
| :--- | :--- | :---: | :--- |
| **1. Anahtarsız Çevrimdışı** *(Varsayılan)* | Hiçbir şey | `%0` | `<50 ms` FTS5 + Grafik + CPU `EmbeddingGemma 2` arama, yerel PDF/DOCX/XLSX/Markdown dizinleme, Bağlam X-Ray’i, Yer İmleri, 12 dilli arayüz. |
| **2. Ücretsiz Bulut (`%0` IDE Kotası)** | Ücretsiz Google Gemini API anahtarı(ları) | **`%0`** | Yukarıdakilerin tümü + Chronicle Proje Belleği, Tidy Memory, Çelişki Koruması, Akıllı `/compact`, `~0,3 sn` `gemini-decision-2` yeniden sıralama (`gemini-decision-1` yedeğiyle günlük `20.000`’e kadar istek), SSE canlı nabız ve çoklu anahtar döndürme. |
| **3. %100 Özel Yerel PC** | Yerel `Ollama` / `LM Studio` (`>= 8B`) | `%0` | Tam YZ belleği, GPU anlamsal vektörler (`bge-m3` / `qwen3-embedding`), çevrimdışı Yeniden Sıralama ve Akıllı `/compact` — **makinenizden 0 bayt dışarı çıkar**. |
| **4. Kombo İkili *(Önerilen)*** | Ücretsiz `Gemini Decision` + Abonelik CLI (`agy`/`codex`/`claude`) veya API (`NVIDIA NIM` / OpenAI / Anthropic) | En az düzey | Ücretsiz `0,4 sn` radar filtreleme ve yeniden sıralamayı üstlenir; en güçlü modeliniz yalnızca gerçek mimari turlarda sıcak çoklanmış bir CLI aracısı (8 adede kadar eşzamanlı oturum) üzerinden devreye girer. |

---

## 🔖 5. Yer İmleri, Zero-Patch Codex Üst Çubuğu, `5h/1w` Kotaları ve Tanılama

- **Sohbet Bazlı Yerel Yer İmleri (`🔖`):** Tek tıkla doğrudan geri atlamak için konuşma içindeki herhangi bir önemli istemi veya yanıtı işaretleyin (kesinlikle sohbet bazlı, anında Geri Al ile).
- **Zero-Patch Codex Üst Çubuğu ve `5h/1w` Kota HUD’ı:** Codex ikili dosyalarını asla yamamadan, sohbet yazma alanının hemen yanında birebir sabit üst çubuk (`[🔍][📝][🔖][██%][i]`) ve canlı 5 saatlik / haftalık Codex kullanım çubukları.
- **Yerleşik Kendi Kendini Tanılama, Kimlik Doğrulama Denetimleri ve İsteğe Bağlı Hata Raporları:** 6 alt sistemin tamamını (arka plan servisleri, SQLite DB, IDE kancaları, dürüst CLI oturum açma / Ollama / API anahtarı kimlik doğrulama durumu, tek tıkla `vectors.db` otomatik onarımlı vektörler, temizlenmiş günlükler) canlı denetleyin, yerel olarak çevrimdışı **Tek Tıkla Otomatik Onarım** çalıştırın veya isteğe bağlı olarak çift sansürlü bir rapor (sıfır anahtar, yol veya sohbet metni) gönderip doğrudan Ayarlar içinde anonim `#reportId` yanıtları alın.
- **12 Yerel Arayüz Dili (`%100` CI Korumalı):** `EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO` arasında anında geçiş.

---

## 🖥️ Platform ve IDE Desteği (Dürüst Durum)

| Hedef | Durum | Ayrıntılar |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Doğrulandı** | Her gün canlı test edilir: Core Daemon, MCP, WebUI, ayrıca `Codex (CrossMem)` Zero-Patch Üst Çubuğu ve `5h/1w` Kota HUD’ı. |
| **macOS** | ✅ **Doğrulandı ve CI’da Test Edildi** | CI `macos-15` üzerinde (Node 24) geçer. `crossmem launch codex` ile hem bağımsız `Codex.app` hem de `ChatGPT.app` desteklenir ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10) — [@MrRay57](https://github.com/MrRay57)). |
| **Linux** | ✅ **CI’da Test Edildi** | Tam otomatik test paketi `ubuntu-latest` üzerinde (Node 22 ve 24) geçer. MCP, CLI, Kancalar ve WebUI yerel olarak çalışır *(Codex Desktop uygulaması yalnızca Win/macOS içindir)*. |
| **Google AntiGravity 2.0** | ✅ **Birincil** | Yerel proje kimlikleri, Sidecar UI, kancalar, arama ve Remote-SSH `plugin://` MCP App desteği (AntiGravity Features içinde yerleşiktir). |
| **OpenAI Codex Desktop ve CLI** | ✅ **Birincil** | Yerel proje kimlikleri, `$crossmem` yeteneği, Zero-Patch üst çubuğu + `5h/1w` Kota HUD’ı, `.turn-action-controls` yer imleri ve canlı 4 durumlu `hooks/list` Güven doğrulaması. |
| **Claude Code / Claude Desktop** | ✅ **Birincil** | JSONL oturum ayrıştırıcısı, MCP sunucusu (`memory_*`), `/crossmem` + `/crossmem-chat` komutları ve canlı doğrulanmış `UserPromptSubmit` / `Stop` kancaları ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1) — [@Vldmrkh](https://github.com/Vldmrkh)). |
| **OpenCode Desktop ve CLI** | ✅ **Birincil** | Yerel `opencode.db` SQLite ayrıştırıcısı, `opencode.json` MCP, eklenti kancası, geri alınabilir canlı üst çubuk widget’ı + yer imleri + limit HUD’ı ve 75+ sağlayıcı arasında **sıfır sağlayıcı bağımlılığı**. |
| **Kiro IDE / CLI** | 🧪 **Beta** | `~/.kiro/sessions/` için artımlı ayrıştırıcı, `workflow-step` alt ajan bağlantıları, gizli bilgi sansürleme, ayrıca MCP ve kanca kurulumu ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2) — [@Vldmrkh](https://github.com/Vldmrkh)). |

---

## 🏗️ Mimari, 9 MCP Aracı ve CLI Başvurusu

```mermaid
flowchart LR
  AGY["AntiGravity 2.0\n(salt okunur)"] --> IDX["Artımlı Ayrıştırıcı\n(Yerel Kimlikler + Gizli Bilgi Sansürleyici)"]
  CDX["Codex Desktop / CLI\n(salt okunur)"] --> IDX
  CLD["Claude Code / Desktop\n(salt okunur)"] --> IDX
  OC["OpenCode / Kiro / Yerel Belgeler\n(PDF, DOCX, XLSX, .md)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Grafik · Chronicle · Medya")]
  DB --> MCP["9 Açık MCP Aracı + SEP-1865 UI\n(sıkı IDE konak yalıtımı)"]
  DB --> WEB["Birleşik 1'e 1 Arayüz ve ONNX Aracısı\nCodex Üst Çubuğu · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Yalnızca Delta PreInvocation & Stop Kancaları\n(değişmeyen turlarda 0 token)"]
  LLM["İsteğe Bağlı YZ\nGemini SSE · Sıcak CLI Havuzu · Ollama · NVIDIA NIM · OpenAI · Claude"] -. opt-in .-> DB
```

<details>
<summary>🛠️ 9 MCP Aracı, CLI Başvurusu ve Manuel MCP Yapılandırması</summary>

| MCP Aracı | Amaç |
| :--- | :--- |
| `memory_app_open` | Geçerli IDE ve sohbetinize sıkı biçimde bağlı yerel 1’e 1 CrossMem MCP App arayüzünü (`ui://crossmem/dashboard.html`) açar |
| `memory_search` | `<50 ms` IDE’ler arası arama (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Sıkı toplam `maxChars` bütçesiyle (varsayılan `12.000` karakter) tam diyalog turlarını okur |
| `memory_related` | IDE’ler Arası IDF İlişki Grafiği (paylaşılan dosyalar/semboller/atıflar) + paralel etkin sohbetler |
| `memory_showcase` | 3 düzlemli Chronicle vitrini (`compact \| balanced \| deep`) veya tek kart için kayıpsız L3 `focusItemId` |
| `memory_save` | Sürümlenmiş bir Chronicle kartını oluşturur, zenginleştirir, durumunu günceller, `supersedesTopicId`, `pin` veya `undo` uygular |
| `memory_media` | Ekran görüntüleri, PDF’ler, sesler ve belgeler için tembel çok modlu dizin (`search`, `get_l1`, `register`) |
| `memory_pipeline` | Kesinlikle bildirimsel JSON toplu işlemi (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | IDE başına dizin istatistikleri, algılanan Masaüstü uygulamaları, sağlayıcı durumu (sıfır gizli bilgi) ve `reindex` |

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio MCP sunucusunu başlat
node ~/.crossmem/app/bin/crossmem.js ui              # http://127.0.0.1:39229 üzerinde yerel Web UI aç
node ~/.crossmem/app/bin/crossmem.js wizard          # 60 saniyelik Kurulum Sihirbazı'nı yeniden aç
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # MCP ve SKILL.md değişikliklerini önizle
node ~/.crossmem/app/bin/crossmem.js setup           # Yüklü IDE'leri otomatik yapılandır (yedekli)
node ~/.crossmem/app/bin/crossmem.js index           # Tüm IDE'ler ve belgelerde artımlı yerel dizinleme
node ~/.crossmem/app/bin/crossmem.js status          # DB istatistikleri, algılanan IDE'ler, sağlayıcı özeti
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

## 🔒 Gizlilik ve Güvenlik

- **Yalnızca Localhost:** WebUI ve Core Daemon, Content-Security-Policy ve çapraz köken CSRF denetimleriyle kesinlikle `127.0.0.1` adresine bağlanır.
- **Telemetri yok, bulut veritabanı yok:** her şey `~/.crossmem/` içinde kalır (API anahtarları `0600` izinli `providers.json` içindedir, asla geri yazdırılmaz).
- **Yerleşik gizli bilgi sansürleyici:** `AIza...`, `sk-...`, `ghp_...`, URL kimlik bilgilerini, özel anahtarları ve dev `base64` yüklerini maskeler.
- **Sıfır kod çalıştırma ilkeli:** `eval`, `new Function`, `node:vm` veya `shell: true` yoktur.
- **Doğrulanmış CI:** **Linux, Windows ve macOS** üzerinde (Node 22 ve 24) `610+` otomatik birim testi + 6 başsız Chromium Playwright E2E paketi + kaynak sızıntısı denetimi.

---

## 🤝 Katkıda Bulunanlar ve Topluluk

CrossMem, günlük işlerinde test eden, PR gönderen ve keskin tanılar paylaşan mühendisler sayesinde büyüyor:

- **[@Vldmrkh](https://github.com/Vldmrkh)** — CrossMem’in ilk harici kod katkıcısı: Claude Code’un `Stop` kancasını düzeltti (`session_id`, [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)), artımlı **Kiro IDE** ayrıştırıcısını geliştirdi ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)) ve anlamsal kart araması + Ollama GPU Radarı’na öncülük etti ([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)).
- **Arseniy ([@MrRay57](https://github.com/MrRay57))** — `ChatGPT.app` içindeki macOS Codex Desktop algılaması ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)), yerel AntiGravity tema paleti ve macOS `⌘⇧F` kısayolları ([Features PR #30](https://github.com/WiseYaroslav28/antigravity-features-v2/pull/30)) ve Wrapped 2026 kıvılcımı.
- **[@DiMaSta16](https://github.com/DiMaSta16)** — AntiGravity 2.40+ Remote-SSH `remoteWindowSecurity.js` geri döngü filtrelemesinin kök nedenini tespit etti ([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)).
- **Topluluk fikirleri ve saha tanıları:** `@KvantMiloserdiya` (OpenCode ve sıfır sağlayıcı bağımlılığı), `ArkadiyShuvaev` (`.md` / Obsidian klasörleri ve `_kb-index.md` aynası), `Rub_paul` (katmansız MCP + Web UI modu), `Kernell` (`claude-mem` içe aktarıcı), `Del137` (OpenCode + Basalt saha testi, `crossmem mcp` ve `--no-patch`), `@Soodoqie` ([Features #22](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/22)) ve `Varim` (görev bazlı yerel `OpenAI / Ollama` sabitleme ve çevrimdışı Radar yönlendirmesi) ve `Nilesh Sharma` (`maxChars` tur okuma bütçesi).

Pull request’ler ve yeni IDE ayrıştırıcıları her zaman memnuniyetle karşılanır!

---

## 💜 Destek ve Bağış

**CrossMem** her gün AntiGravity, Codex, Claude, OpenCode ve Kiro genelinde size zaman kazandırıyorsa lütfen depoya bir ⭐ **GitHub Yıldızı** bırakın veya geliştirmeyi destekleyin:

[![Donate via Tribute Web](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Donate via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Banka Kartları (Web):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (Kartlar ve Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Kripto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Lisans

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))

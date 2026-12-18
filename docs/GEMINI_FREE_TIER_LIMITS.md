# Google AI Studio Free-Tier Rate Limits Reference (per API key)

Verified from Google AI Studio **Rate limits by model** + live `GET /v1beta/models` metadata (December 2026).
Each model has its **own independent RPM / TPM / RPD bucket per key** (exhausting one model does **not** exhaust any other model on the same key). Daily limits (`RPD`) reset at midnight **America/Los_Angeles (Pacific Time)**.

> **Important architectural rule for CrossMem:**
> Never lock out an entire API key when a single model returns `429 PerDay`! Track quota per `(keyId, modelId)` and automatically cascade across available models and keys.

---

## 1. Recommended Text Analysis & Smart Compact Cascade (29,800 RPD / key!)

| Priority | Display Name | Verified API Model ID | RPM | TPM | RPD / key | Context (in / out) | Notes |
|---|---|---|---|---|---|---|---|
| **1 (Default)** | **Gemini 3.5 Flash Lite** | `gemini-3.5-flash-lite` | **15** | **250K** | **500** | 1M / 65K | Best balance: huge 250K TPM, strict JSON mode, vision/audio/PDF |
| **2 (Fallback)** | **Gemini 3.1 Flash Lite** | `gemini-3.1-flash-lite` | **15** | **250K** | **500** | 1M / 65K | Second 500 RPD pool with 250K TPM + multimodal |
| **3 (High-Vol)** | **Gemma 4 31B** | `gemma-4-31b-it` | **30** | **16K** | **14,400** | 262K / 32K | Great reasoning & massive RPD; **clamp prompt ≤ ~10K tokens** so TPM (16K/min) is never exceeded; embed system instructions into user prompt & parse JSON manually |
| **4 (Fast MoE)** | **Gemma 4 26B A4B** | `gemma-4-26b-a4b-it` | **30** | **16K** | **14,400** | 262K / 32K | Fast MoE sibling with another 14.4K RPD; same 16K TPM clamp |

**Combined single-key free text budget:** `500 + 500 + 14,400 + 14,400 = 29,800 RPD`.
**Combined single-key multimodal (vision/PDF/audio) budget:** `500 + 500 + 20 = 1,020 RPD` — and batching **4 screenshots into 1 multimodal request** yields **~4,000 screenshots/day per key**!

---

## 2. Specialized APIs (Independent Quotas)

| Display Name | Verified API Model ID | Category / Method | RPM | TPM | RPD / key | Best Use |
|---|---|---|---|---|---|---|
| **Gemini Decision 2** *(Primary)* | `gemini-decision-2` | Decisions API (`createDecision`) | **200** | **50K** | **10,000** | Primary 0-output-token gating, top-24 search reranking, `When2Call` radar, Smart `/compact` `choice` + confidence (`~1.77x` faster than Decision 1) |
| **Gemini Decision 1** *(Reserve)* | `gemini-decision-1` | Decisions API (`createDecision`) | **200** | **50K** | **10,000** | Automatic reserve fallback (combined **20,000 free decision RPD/key** with Decision 2) |
| **Gemini Embedding 2** | `gemini-embedding-2` | `embedContent` | **100** | **30K** | **1,000** | High-quality semantic embeddings (8K in) |
| **Gemini Embedding 1** | `gemini-embedding-001` | `embedContent` | **100** | **30K** | **1,000** | Fallback semantic embeddings (2K in) |
| **Antigravity** | — | Agents | 60 | 100K | 100 | Agent endpoint |

---

## 3. Unlimited Live API Models (WebSocket `bidiGenerateContent`)

Unlimited `RPM` and `RPD` per key (bounded only by per-minute `TPM`). Useful for voice transcription and future short-context streaming analysis experiments:

| Display Name | Verified API Model ID | RPM | TPM | RPD / key |
|---|---|---|---|---|
| **Gemini 4 Live** | `gemini-4-live` | **Unlimited** | 65K | **Unlimited** |
| **Gemini 3.8 Live** | `gemini-3.8-live` | **Unlimited** | 65K | **Unlimited** |
| **Gemini 3.8 Live Extended Thinking** | `gemini-3.8-live-extended-thinking` | **Unlimited** | 65K | **Unlimited** |
| **Gemini 3 Flash Live** | `gemini-3.1-flash-live-preview` | **Unlimited** | 65K | **Unlimited** |
| **Gemini 2.5 Flash Native Audio Dialog** | — | **Unlimited** | **1M** | **Unlimited** |
| **Gemini 3.5 Transcribe Live** | `gemini-3.5-transcribe-live` | **Unlimited** | 20K | **Unlimited** |
| **Gemini 4 Live Translate** | `gemini-4-live-translate` | **Unlimited** | 20K | **Unlimited** |
| **Gemini 3.5 Live Translate** | `gemini-3.5-live-translate-preview` | **Unlimited** | 20K | **Unlimited** |

---

## 4. Low-RPD Text & Audio Models (Avoid as Defaults!)

| Display Name | Verified API Model ID | RPM | TPM | RPD / key | Note |
|---|---|---|---|---|---|
| Gemini 2.5 Flash Lite | `gemini-2.5-flash-lite` | 10 | 250K | **20** | Former default trap — do **not** use as primary! |
| Gemini 4 Hydrogen | — | 5 | 250K | **20** | Emergency only |
| Gemini 3.8 Flash | — | 5 | 250K | **20** | Emergency only |
| Gemini 3.6 Flash | — | 5 | 250K | **20** | Emergency only |
| Gemini 3 Flash | — | 5 | 250K | **20** | Emergency only |
| Gemini Robotics ER 2 Preview | — | 5 | 250K | **20** | Specialized |
| Gemini 3.5 Transcribe | `gemini-3.5-transcribe` | 3 | 10K | **25** | Batch transcription |
| Gemini 3.8 / 3.1 / 2.5 Flash TTS | `gemini-3.8-flash-lite-tts` etc. | 3 | 10K | **10** | Speech synthesis |
| Lyria Realtime | — | 15 | — | 1,500 | Audio generation |

---

## 5. Grounding Tools & Zero-Quota (Paid-Only) Models

- **Search grounding (`Default`, `Gemini 2`, `Gemini 2.5`):** `1,500 RPD` (`Gemini 3 and newer`: `0`).
- **Map grounding (all models):** `0` on Free Tier.
- **Not available on Free Tier (`0 / 0 / 0`):** `Gemini 4 Neon`, `Gemini 4 Carbon`, `Gemini 4 Argon`, `Gemini 3.1 Pro`, `Gemini 2 Flash`, `Gemini 2 Flash Lite`, `Computer Use Preview`, `Genie 4`, `Gemini Omni 1.2 / 1.1 Flash`, `Nano Banana 2 / 2 Lite / Pro`, `Lyria 3 Pro / Clip`, `Deep Research Pro Preview`, `Gemini 2.5 Pro TTS`.

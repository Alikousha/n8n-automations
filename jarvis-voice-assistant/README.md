# Jarvis: a local voice assistant for a Mac

Clap twice or say "Hey Jarvis". A full-screen black-and-gold screen wakes up, and Jarvis reads your mail, calendar and Instagram stats out loud. It answers follow-up questions, remembers the conversation, opens any app or website by voice, and stops when you say "thanks".

**Business angle:** an owner asks "what needs my attention today?" and hears the answer in seconds, hands-free. The AI model, speech-to-text and voice all run on the Mac: no cloud LLM, no subscription, and no audio leaves the machine.

```mermaid
flowchart LR
    W[Double clap / "Hey Jarvis"<br/>openWakeWord] --> R[Record question]
    R --> S[faster-whisper<br/>speech → text]
    S --> B{Route}
    B -->|mail| M[n8n webhook<br/>read-only Gmail summary]
    B -->|instagram| I[n8n webhook<br/>read-only IG stats]
    B -->|calendar| C[Mac Calendar<br/>EventKit / AppleScript]
    B -->|open app / site| O[macOS open]
    M & I & C --> L[Ollama qwen3.5:2b<br/>local LLM]
    L --> V[Kokoro voice<br/>text → speech]
    L --> UI[Local screen<br/>127.0.0.1:8765]
```

## How it works
| Part | File | What it does |
|---|---|---|
| Launcher | `jarvis-wake`, `tools/Jarvis.applescript` | Starts Ollama, the listener and the screen; stops all of them, Ollama included, when Jarvis ends |
| Listener | `jarvis_wake.py` | Double-clap / "Hey Jarvis" detection (openWakeWord), records the question, runs the conversation loop |
| Brain | `assistant.py` | faster-whisper (speech → text), routes to the data sources, local LLM (Ollama, qwen3.5:2b), Kokoro voice |
| Screen | `screen.py` + `ui/index.html` | Local web screen in a Chrome app window: listening / checking / captions, weather, app buttons |
| Data | n8n webhooks `/webhook/jarvis/mail` and `/webhook/jarvis/ig-stats`, Mac Calendar | Read-only Gmail unread summary and Instagram stats via your own n8n with a header key; calendar via EventKit (`tools/calevents.swift`) or AppleScript |

## Setup (Mac, Apple Silicon, 16 GB)
1. Install [Ollama](https://ollama.com) and pull the model: `ollama pull qwen3.5:2b`.
2. Create `.venv` in this folder and install the speech stack (openWakeWord, faster-whisper, Kokoro, sounddevice, numpy). The speech helpers come from the open-source OpenJarvis package (`openjarvis.speech`).
3. Optional n8n data: set `JARVIS_N8N_URL=https://your-n8n.example.com` and put the webhook header key in `secrets/ig_key` (never commit it). Your n8n webhooks check the `x-jarvis-key` header and return JSON.
4. Run `./jarvis-wake`, or build `tools/Jarvis.applescript` into a one-click app.

## Demo data (for videos)
- `demo_mail.txt`: while it exists, Jarvis reads a **fictional inbox** (Müller Logistik, Bäckerei Schmidt, Praxis Dr. Weber, a hosting invoice, a newsletter). Delete it to read the real inbox.
- A calendar named "Jarvis Demo" in the Mac Calendar app with fictional client calls.

## Honest limits
- Mac only. The first start takes ~2 min while the model loads; after that, answers take ~2–6 s.
- The small model sometimes mixes up today and tomorrow.
- `secrets/`, `cache/` and `config.json` are private and are not in this repo.

---

## Deutsch (kurz)
Lokaler Sprachassistent für den Mac: zweimal klatschen oder "Hey Jarvis" sagen, dann liest Jarvis E-Mails, Termine und Instagram-Zahlen vor, beantwortet Rückfragen und öffnet Apps per Sprache. KI-Modell (Ollama), Spracherkennung (faster-whisper) und Stimme (Kokoro) laufen lokal; Daten kommen nur lesend über n8n-Webhooks und den Mac-Kalender.

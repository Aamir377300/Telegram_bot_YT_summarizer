# 🤖 YouTube Summarizer & Q&A Telegram Bot

**Built with OpenClaw · Powered by Groq AI (llama-3.3-70b-versatile) · Telegram Bot**

A smart YouTube assistant that summarizes any video and answers questions — supports English + 5 Indian languages.

---

## 🚀 Quick Start

### Prerequisites

- Node.js ≥ 22
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) v2026+ (`brew install yt-dlp`)
- Groq API key (free at [console.groq.com](https://console.groq.com))
- Telegram Bot token (from [@BotFather](https://t.me/BotFather))

### Setup

```bash
# 1. Navigate to the bot directory
cd youtube-bot

# 2. Install dependencies
npm install

# 3. Configure environment 
cp .env.example .env

# 4. Run tests to verify
node test.js

# 5. Start the bot
node index.js
```

### Expected Output

```
🚀 YouTube Summarizer Bot starting...
✅ Bot started! Username: @YourBotName
🔗 Link: https://t.me/YourBotName
```

---

## 📖 Usage

| Action          | What to do                                           |
| --------------- | ---------------------------------------------------- |
| Summarize video | Send any YouTube URL                                 |
| Ask a question  | Type your question after loading a video             |
| Switch language | `/language hi` (or `kn`, `ta`, `te`, `mr`) |
| Deep dive       | `/deepdive`                                        |
| Action points   | `/actionpoints`                                    |
| Reset           | `/clear`                                           |

### Supported Languages

| Code   | Language | Script       |
| ------ | -------- | ------------ |
| `en` | English  | Default      |
| `hi` | Hindi    | हिंदी   |
| `kn` | Kannada  | ಕನ್ನಡ   |
| `ta` | Tamil    | தமிழ்   |
| `te` | Telugu   | తెలుగు |
| `mr` | Marathi  | मराठी   |

---

## 🏗️ Architecture

```
User (Telegram)
    │
    ▼
grammy Bot (index.js)          ← Message routing, rate limiting
    │
    ├── YouTube URL detected?
    │       ▼
    │   transcript.js           ← yt-dlp subprocess → VTT → parse
    │       ▼  
    │   summarizer.js           ← Groq API (llama-3.3-70b-versatile)
    │       ▼
    │   session.js              ← Store context (15min TTL node-cache)
    │
    ├── Question detected?
    │       ▼
    │   qa.js                   ← Groq with no-hallucination prompt
    │
    └── /command
            ▼
        commands.js             ← /deepdive, /actionpoints, /language, /clear
```

### Design Decisions

| Decision                    | Choice                           | Reason                                                        |
| --------------------------- | -------------------------------- | ------------------------------------------------------------- |
| **AI Model**          | Groq `llama-3.3-70b-versatile` | Free tier, ~3s response, multilingual                         |
| **Telegram Library**  | `grammy`                       | Already in OpenClaw dependencies                              |
| **Transcript Engine** | `yt-dlp` subprocess            | Only method that bypasses YouTube's 2025 PO token requirement |
| **Multilingual**      | Native LLM prompting             | Better quality than translation layer                         |
| **Caching**           | `node-cache` in-memory         | 3-tier: transcript 1h, summary 30min, session 15min           |
| **Context**           | Per-user session with TTL        | Isolated sessions, auto-expiry                                |

### Key Architectural Trade-offs

**Transcript Extraction (yt-dlp vs npm packages)**

> All npm YouTube transcript libraries (`youtube-transcript`, `youtube-captions-scraper`) fail on servers since YouTube's 2025 PO token requirement. `yt-dlp v2026+` handles this automatically via JS challenge solving. Requires local `yt-dlp` binary.

**In-memory vs Persistent Storage**

> node-cache provides fast in-memory sessions. For production, swap with Redis or MongoDB for persistence across restarts and horizontal scaling.

**Multilingual via LLM vs Translation API**

> We use native LLM multilingual capability (llama-3.3-70b-versatile is trained on multilingual data). This gives better context preservation than a translation layer, at zero extra cost.

---

## 🧪 Testing

```bash
node test.js
```

Test suites:

1. ✅ URL Extraction (7 URL formats)
2. ✅ Timestamp Formatting
3. ✅ Language Support (6 languages, aliasing, detection)
4. ✅ Session Management
5. ✅ Groq API Connectivity
6. ✅ Live Transcript Fetch (real YouTube video)
7. ✅ Summary Generation (EN + HI)
8. ✅ Q&A Grounding (answers found + not covered)

**All 37 tests pass.**

---

## ⚠️ Edge Cases Handled

| Edge Case                 | Handling                                                |
| ------------------------- | ------------------------------------------------------- |
| Invalid YouTube URL       | Regex validation → clear error message                 |
| No transcript/subtitles   | Error caught → user-friendly message                   |
| Very long video           | Transcript truncated to 12K chars (head 65% + tail 25%) |
| Rate limiting             | 10 requests/minute per user                             |
| Multiple concurrent users | Per-user isolated sessions                              |
| Bot errors                | Global error handler → user notified                   |
| Non-English transcript    | yt-dlp auto-captions in English requested               |

---

## 📁 File Structure

```
youtube-bot/
├── index.js        # Main bot entry point
├── transcript.js   # yt-dlp transcript extraction + VTT parser
├── summarizer.js   # Groq summarization (summary, deepdive, actionpoints)
├── qa.js           # Groq Q&A with no-hallucination prompt
├── session.js      # Per-user session management (node-cache)
├── languages.js    # Multilingual support, detection, UI strings
├── commands.js     # Telegram command handlers
├── test.js         # Automated test suite (37 tests)
└── package.json    # Dependencies
```

---

## 📸 Example Interactions

## Demo Screenshots

![Screenshot 1](./assests/photo1.png)

![Screenshot 2](./assests/photo2.png)

![Screenshot 3](./assests/photo3.png)

## summarize in hindi

![Screenshot 4](./assests/photo4.png)

## invalid yt-url handle and no transcript video

![Screenshot 5](./assests/photo5.png)
# Adion Browse 🦁🛡️🤖

**Adion Browse** is a privacy-first web browser built on Chromium and Electron, featuring continuous voice assistance, ad blocking, and multi-model AI backend.

---

## 🎯 Core Philosophy

**Adion Browse respects user intent above all else.**
- User speaks a command → Full semantic understanding by LLM
- Multi-step workflows are decomposed and executed in sequence
- No reflex shortcuts that break context or misinterpret intent
- Deterministic safety through code-level guards, not probabilistic LLM filtering
- Honest error reporting - if an action fails, explain why

---

## 🚀 Architecture Overview

### 1. 🎙️ Voice Pipeline

- **Continuous Listening**: Stays active across multiple commands, auto-re-arms after execution
- **Hardware VAD**: Real-time acoustic energy analysis (Frame RMS tracking, Speech: true/false)
- **16kHz PCM Stream**: Automatic downsampling from 48kHz/44.1kHz hardware rates
- **Whisper-Large-v3-Turbo**: Ultra-low-latency transcription on Groq LPU with English-greedy decoding
- **Acoustic Filters**: Rejects ambient noise, video outros, and word-repetition loops

### 2. 🧠 Intent Understanding (LLM-Driven)

All user commands go directly to the language model for full semantic understanding:
- Parse multi-step workflows (e.g., "close this tab, then search for X")
- Understand context-dependent instructions (pronouns, site-specific actions)
- Generate structured action plans with task breakdown
- Handle complex forms, authentication flows, and dynamic pages
- No aggressive reflex shortcuts that break multi-step reasoning

### 3. ⚡ Action Execution

Supports 40+ atomic operations:
- **Navigation**: NAVIGATE, BACK, FORWARD, RELOAD
- **DOM Interaction**: CLICK_SELECTOR, INPUT_TEXT, SCROLL, MODIFY_DOM
- **Browser Control**: NEW_TAB, CLOSE_TAB, SWITCH_TAB, TOGGLE_DEVTOOLS
- **Platform-Specific**: WHATSAPP_CHAT_SEND, PLAY_VIDEO_FROM_THUMBNAIL
- **Desktop/PC Mode**: TERMINAL_EXEC, OPEN_APP, PC_CLICK, PC_TYPE, SYSTEM_VOLUME
- **Intelligence**: PAGE_ANALYSIS_OR_QA, RESEARCH_TOPIC, COMPARE_PRICES

### 4. 🛡️ Adion Shields

- **EasyList + Ghostery**: Network-level tracker and ad blocking
- **Script Blocking**: Optional per-site JavaScript disable
- **HTTPS Upgrade**: Automatic HTTP→HTTPS redirection
- **Live Stats**: Real-time tracker count & blocked resources

### 5. 📡 Model Context Protocol (MCP)

- **Standardized Interface**: HTTP/SSE at http://127.0.0.1:9224
- **Semantic DOM Export**: 99.4% token reduction vs raw HTML
- **Tool Suite**: Browser navigation, clicking, scrolling, DOM inspection, screenshots
- **Optional Standby**: Disabled by default; toggle in Settings without restart

### 6. 🧩 Extensible AI Skills Engine

- **Modular Capabilities**: Add ANY custom skill by dropping a SKILL.md into the skills/ directory
- **YAML Frontmatter + Markdown Directives**: Standard skill definition format
- **Built-in Starter Skills**: /research, /summarize, /extract, /price, /review, /autofill, /pc_use
- **Zero-Latency Slash Dispatch**: Type `/` in the Copilot chat bar to launch skills popover

### 7. 🔄 Multi-Provider Routing

- **OpenAI**: gpt-4o, gpt-4o-mini
- **Anthropic**: claude-3-5-sonnet, claude-3-5-haiku
- **Google Gemini**: gemini-2.0-flash
- **Groq LPU**: llama-3.3-70b, openai/gpt-oss-120b, qwen/qwen3.8-27b
- **Local/Custom**: Ollama, vLLM, DeepSeek (OpenAI-compatible)
- **Provider selection**: Auto chooses the first configured provider; requests do not automatically switch providers or models on errors.

---

## 📦 Installation & Setup

### Prerequisites
- Node.js 18+ (tested on 20, 22, 24)
- Python 3.10+ (for benchmarks)
- Windows / macOS / Linux

### Installation
```bash
git clone https://github.com/adityasingh03rajput/adion-browse.git
cd adion-browse
npm install
```

### Running the Browser
```bash
# Standard launch with process supervision
npm start

# Windows one-click launcher (caches to D: drive)
run-adion.bat
```

### Task action history

Settings can optionally save a metadata-only timeline for Task Mode. It is off
by default and records action types, timestamps, and outcomes reported by the
runtime—not prompts, URLs, targets, entered text, screenshots, or page content.
History is limited to 30 finished tasks and 200 events per task, scoped to the
active profile, and can be viewed or cleared in Settings. A task may be partial
if recording started mid-run, was stopped with work in flight, or reached the
event limit; a crash can leave an unfinished task unsaved. This is an audit
summary, not a recording or replay, and a reported outcome is not independent
proof of the external result. Other session and diagnostic logs have separate
settings and retention behavior. On Windows, protect the `.data` directory
with appropriate user-account permissions.

### MCP Server

MCP is disabled by default. Enable it in Settings only when connecting a trusted
local agent; profiles from older releases must opt in again. The server listens
on IPv4 loopback and requires a fresh session bearer token. Configure a local
agent to launch the stdio bridge (`node` with the absolute path to
`scripts/mcp-server.js`); the bridge reads the token from the local discovery
file. The token rotates at restart. POSIX discovery files are created with mode
`0600`; on Windows, keep the `.data` directory protected by your user account's
file permissions. Do not share the discovery file.

For a compatible local MCP client, add an entry like the following to that
client's configuration, replacing the path with the actual absolute path. Adion
does not change other applications' configuration automatically:

```json
{
  "mcpServers": {
    "adion-browse": {
      "command": "node",
      "args": ["/absolute/path/to/adion-browse/scripts/mcp-server.js"]
    }
  }
}
```

On Windows, use a properly escaped Windows path or forward slashes. Start Adion,
enable local agent access, and then start the client. Remove the entry or turn
MCP off to disconnect; stopping cannot undo actions already dispatched.

For an experimental **agent-tab workspace**, add `"--isolated"` after the
bridge script path in `args`. Each bridge process gets its own set of
agent-created background tabs, labeled “Agent” in the tab strip. The workspace
can create, select, navigate, inspect visible text, and close its own tabs.
It does not switch the user's focused tab; navigation and closing pause while
the user is viewing that tab. Popups are blocked. The session expires after
30 minutes idle and leaves tabs open for the user. Clicks, typing, arbitrary
JavaScript, other tools, and MCP resources are not yet available in this mode.

This is **tab ownership, not a security sandbox**. Tabs share the active
browser profile and signed-in sessions. A separate trusted client with the
same MCP bearer token can still use the full MCP interface; do not use this
mode to isolate untrusted software. Existing MCP clients without `--isolated`
continue to use the full, active-tab interface. Profile changes invalidate the
workspace, and network operations already dispatched may still finish.


A connected agent can control your browser and access signed-in pages. Transport
authentication is not per-action consent or a sandbox. Only connect clients you
trust. LAN forwarding, public tunnels, and browser-origin clients are disabled.
The separate optional Terminal Bridge uses its own bearer token and is not
covered by MCP consent. Its in-process integration needs no HTTP token. For
external local HTTP clients, set `ADION_TERMINAL_TOKEN` to a 64-character random
hexadecimal value before launching Adion and provide it as a bearer token.
Never share this token; authorized terminal clients can run shell commands.

---

## 📂 Directory Structure

```
Adion Browse/
├── .data/                     # Local session logs & profile
├── scripts/
│   ├── supervisor.js          # Process resilience & stdout relay
│   ├── mcp-server.js          # Authenticated local MCP stdio bridge
│   ├── port-forward.js        # Disabled legacy network forwarding
│   └── test-mcp-e2e.js        # MCP benchmark
├── src/
│   ├── control-plane/         # AI Control Plane
│   │   ├── agentRuntime.js    # Voice VAD, intent executor
│   │   ├── modelClient.js     # LLM multi-step planner
│   │   ├── sttEngine.js       # Whisper transcription
│   │   ├── sessionManager.js  # Local session memory
│   │   ├── cdpBridge.js       # Chrome DevTools Protocol
│   │   ├── contextEngine.js   # Page context grounding
│   │   ├── actionPlan.js      # Action schema & parser
│   │   ├── queryPreprocessor.js # Linguistic cleaning
│   │   ├── securityVault.js   # Injection filters
│   │   └── providers/         # LLM provider implementations
│   ├── main/                  # Electron main process
│   │   ├── index.js           # IPC coordinator
│   │   ├── tabManager.js      # BrowserView management
│   │   └── shield.js          # Shields engine
│   ├── mcp/
│   │   └── mcpServer.js       # MCP HTTP/SSE server
│   ├── renderer/              # Browser UI
│   │   ├── index.html         # Chrome UI & HUD
│   │   ├── app.js             # UI controller
│   │   └── styles.css         # Cyberpunk theme
│   └── companion/             # Unused reflex modules (kept for reference)
├── tests/                     # 7 automated suites
├── bench_tokens.py            # Token reduction benchmark
└── README.md
```

---

## 🎙️ Voice Commands

### Example workflows:

| Command | Execution |
|---------|-----------|
| "Open canva.com" | Navigate to Canva home |
| "Search for web design tips" | Web search via Brave/Google |
| "Click on create design button" | Grounded element click |
| "Open your paragraph text project" | Multi-step: Click project from list → Wait for load → Enter edit mode |
| "Send hello to alice on whatsapp" | Search contact → Click chat → Type message → Send |
| "Mute volume" | System volume control |
| "Switch to dark mode" | Theme toggle |
| "What's the main topic of this page?" | PAGE_ANALYSIS_OR_QA - synthesizes answer |

---

## 🔧 Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl + Space` | Toggle Voice Commander |
| `Ctrl + K` | Text Task Commander |
| `Ctrl + J` | Copilot Side Panel |
| `F12` / `Ctrl + Shift + I` | Developer Tools |
| `Ctrl + T` | New Tab |
| `Ctrl + W` | Close Tab |
| `Ctrl + R` | Reload |
| `Ctrl + L` | Focus Address Bar |
| `Ctrl + H` | History |
| `Ctrl + Tab` | Next Tab |
| `Escape` | Close Overlays |

---

## 🧪 Testing

```bash
# Run 7 automated test suites
npm test

# Token reduction benchmark (Playwright vs Adion MCP)
py -m pytest bench_tokens.py
```

---

## 🔐 Privacy & Safety

- ✅ **Local Processing**: Voice transcription & planning stays on-device or on user's chosen model provider
- ✅ **No Cloud Telemetry**: Session interactions logged locally only
- ✅ **Code-Level Guards**: Deterministic safety filters for sensitive actions (auth, payments, deletion)
- ✅ **User Consent**: Multi-step confirmations for destructive operations
- ✅ **HTTPS Upgrade**: Automatic secure connection enforcement

---

## 📄 License

ISC © Adion Browse

---

## 🚀 Recent Improvements

**v1.2.0 (Latest)**
- ✅ Removed aggressive reflex shortcuts that misinterpreted multi-step commands
- ✅ All commands now route through LLM for full semantic understanding
- ✅ Better token coverage matching in element grounding (prevent wrong clicks)
- ✅ Improved loop guards to prevent task repetition
- ✅ Cleaner error reporting with actionable feedback

---

### Address bar tips

Type a web address or a search directly into the address bar. Local addresses such as `localhost:3000` and `127.0.0.1:8080` use HTTP by default; other hostnames use HTTPS. For a remote HTTP site, include `http://` explicitly and disable HTTPS upgrade in Settings if it is enabled.

Existing local files can be opened by path, and Ctrl+L focuses the address bar.

### Profile and Shields limitations

Profiles use separate Chromium session partitions for cookies and site storage. Bookmarks, history, and browser settings currently remain shared across profiles. Removing a profile removes its entry; it does not currently erase its on-disk Chromium session data. Shields applies network filtering, HTTPS upgrade, and optional script blocking; cosmetic filtering is not currently integrated into the per-site Shields controls.

### Voice, PC control, and the terminal

Voice transcription needs a configured Groq key or a running local Whisper endpoint. Conversation mode keeps listening until stopped; review the transcript before relying on it for consequential actions. PC screen control is currently Windows-only and requires its sidecars; an in-flight action may finish after stop.

The optional terminal HTTP bridge listens on loopback and rejects browser-origin
requests. It is not authenticated against other local processes: enable it only
when trusted local software needs it. Commands run by the assistant use the local
terminal directly and do not require opening this HTTP bridge. Provider settings
saved through the UI, including API keys, are stored in the local profile file.

### Voice status companion

The small Adion character in the tab strip stays visible while you browse. It
shows **Mic off**, **Starting mic**, **Listening**, **Hearing you**, **Thinking**,
**Working**, **Checking**, **Done**, or a status needing attention. Click it to
open the assistant panel. “Hearing you” means microphone audio crossed the
speech-detection threshold; it does not guarantee an accurate transcription.

### Model selection and fallback

The model selector shows the provider and model configured for future requests,
not independent proof of the model that served a response. Auto selects the
first configured provider; it does not retry another provider or model when a
request fails. Select another provider explicitly to retry, noting that the
request and shared page context will be sent to that provider. Changing model
settings is blocked while an agent command is running. Speech transcription
uses separate Whisper settings. Providers or gateways may route internally.

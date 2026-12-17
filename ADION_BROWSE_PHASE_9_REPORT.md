# Adion Browse — Phase 9: Real-World E2E Testing, MCP Validation & Autonomous Agent Upgrade Report

## 1. Previous Readiness Score
- **Previous Reported Score:** `82 / 100` (`AI_AGENT_FIX_REPORT.md`)

---

## 2. Actual Fixes Verified
Prior engineering claims were verified against the live codebase and runtime:

| Prior Claim | Verification Method | Status | Evidence |
| --- | --- | --- | --- |
| Localhost MCP & Terminal Bridge Bearer auth, Origin/Host checks, no wildcard CORS | Mocked & localhost HTTP tests (`test/securityLocalhost.test.js`) + live Electron MCP (`http://127.0.0.1:9224/mcp`) | **PASSED** | Unauthenticated -> `401`; untrusted `Origin: https://evil.example` -> `403`; authenticated `tools/list` -> `200` (32 tools). |
| Unified `ProviderRegistry`, `AbortController` timeouts, rate-limit failover | Mocked provider contract suite (`test/providerContract.test.js`) | **PASSED** | Tests 1–8 passed (`MercuryProvider` 4096->8192 retry, `GroqProvider` 429 failover, `AbortSignal`, timeout, native `tool_calls`). |
| `UnifiedToolRegistry` + JSON Schema validation + bounded `actionHistory` (200) | Unit suite (`test/agentAndTts.test.js`) | **PASSED** | Rejects unknown tools, validates args, blocks broad remote-code `"run"`, exports OpenAI tool schemas. |
| Optional TTS with sanitization, dedupe, missing-voice safety, barge-in | Unit suite (`test/agentAndTts.test.js`) | **PASSED** | Verified via mocked unit tests; live speaker audio playback was not tested (see Section 10). |
| Baseline 7 test suites (41 original assertions, now 42) | `npm test` | **PASSED** | Exit code `0` across all 7 test files. |

---

## 3. New Issues Discovered (During Live Electron + MCP + PC Testing)
Running real Electron (`npm run electron:direct`) against live MCP exposed **5 real bugs** that mocked unit tests missed:

1. **Stdio MCP Bridge (`scripts/mcp-server.js`) Missing Bearer Auth Header**
   - **Root Cause:** `forwardRequest()` did not read `.data/mcp_token` / `ADION_MCP_TOKEN` or send `Authorization: Bearer <token>`, causing external MCP clients using the stdio bridge to get HTTP `401`.
   - **Fix:** Added `getMcpToken()` and attached `Authorization: Bearer <token>` in `scripts/mcp-server.js`.
2. **Electron 45 Render Process Crash (`exitCode: -1073741819`) on `CDPBridge.attach`**
   - **Root Cause:** `src/control-plane/cdpBridge.js` eagerly called `webContents.debugger.attach('1.3')` + `Page.enable`/`DOM.enable`/`Runtime.enable` inside `attach()` during tab creation/switching, crashing the render process and causing `Render frame was disposed before WebFrameMain could be accessed`.
   - **Fix:** Made `attach()` lightweight (`currentWebContents` + `isAttached`) and moved debugger attach/domain enables into lazy `ensureDebuggerAttached()` called only by `sendCommand()`, while `evaluate()` prefers `webContents.executeJavaScript()` with timeout.
3. **Electron 45 Render Process Crash on `TabManager.createTab('https://...')`**
   - **Root Cause:** Firing an external `http://` or `https://` `loadURL()` on a newly created sandboxed `BrowserView` before attaching the view to `BrowserWindow` and initializing a local frame crashed the renderer (`-1073741819`).
   - **Fix:** In `src/main/tabManager.js`, `createTab()` now calls `switchTab(id)` before loading and bootstraps `http(s)://` initial URLs via `about:blank` -> `once('did-finish-load')` -> `loadURL(targetUrl)`.
4. **`browser_click_element` False Positive on Missing Selectors (`#nonexistent-btn-999` returned `success: true`)**
   - **Root Cause:** In `src/mcp/mcpServer.js`, `cleanQ.includes(cleanTitle)` evaluated `cleanQ.includes("") === true` for every DOM element lacking a `title` attribute, awarding `+600` score to unrelated elements instead of failing on missing `#id` selectors.
   - **Fix:** Added direct `document.querySelector()` lookup first (failing cleanly when explicit `#id` / `[...]` selectors do not match) and guarded fuzzy text/title/aria checks against empty strings.
5. **Windows PC UIA (`desktop_get_ui_tree`) Broken Op & Null `hwnd` Crash**
   - **Root Cause:** `src/mcp/mcpServer.js` called `probe.request('tree', ...)` (throwing `unknown op tree` instead of `'uia.list'`), and `src/pc/probe.ps1` `Walk-Controls` called `$AE::FromHandle(0)` when no foreground window was active (`hwnd cannot be IntPtr.Zero or null`).
   - **Fix:** Updated `mcpServer.js` to call `'uia.list'` and updated `probe.ps1` `Walk-Controls` to fall back to `$AE::RootElement` when `$hwnd` is `0`.

---

## 4. Files Modified and Created
### Modified Repository Files
- `scripts/mcp-server.js` — Added `getMcpToken()` and `Authorization: Bearer` header in `forwardRequest()`.
- `src/control-plane/cdpBridge.js` — Lightweight `attach()`, lazy `ensureDebuggerAttached()`, `executeJavaScript` primary path in `evaluate()`.
- `src/main/index.js` — Added `url` diagnostic context to `render-process-gone` log.
- `src/main/tabManager.js` — `switchTab(id)` before load and `about:blank` bootstrap for `http(s)://` initial tab loads.
- `src/mcp/mcpServer.js` — Fixed `browser_click_element` CSS selector precedence & empty-string scoring bug; fixed `desktop_get_ui_tree` op name (`'uia.list'`).
- `src/pc/probe.ps1` — Added `$AE::RootElement` fallback in `Walk-Controls` when `$hwnd -eq 0`.
- `src/control-plane/conversationWindow.js` — Preserved `role: 'tool'` (`tool_call_id`, `name`) and `assistant.tool_calls` in `coalesceMessages()`.
- `src/control-plane/providers/baseProvider.js` — Preserved `toolCallId`, `rawToolCalls`, `assistantMessage`, and `parseError` in `extractToolCallsOrJSON()`; ordered `user(prompt)` before active tool tail in `conversationMessages()`.
- `src/control-plane/providers/groqProvider.js` — Routed message construction through `this.conversationMessages(..., { nativeTools })`.
- `src/control-plane/providers/mercuryProvider.js` — Passed `{ nativeTools }` to `this.conversationMessages()`.
- `src/control-plane/modelClient.js` — Attached `UnifiedToolRegistry` (`this.toolRegistry`) and added `options` (`nativeTools`, `tools`, `tool_choice`, `toolMessages`, `signal`) pass-through in `planActions()`.
- `test/providerContract.test.js` — Added Test 8 for native multi-turn `tool_calls` ID preservation and `role: 'tool'` ordering.

### Ephemeral Scratch Files (Outside Repo, in Conversation Artifact Scratch)
- `scratch/e2e_live_mcp_browser.js` — Live Electron + MCP + real HTTP test server E2E harness.
- `scratch/test_bv.js` — Minimal Electron 45 `BrowserView` isolation reproducer.

### Report Created
- `ADION_BROWSE_PHASE_9_REPORT.md`

---

## 5. Tests Executed
- `npm test` (7 suites, 42 assertions — mocked/unit + localhost HTTP security)
- Syntax checks (`node -c`) on all 9 modified JS files
- Live Electron + MCP + Real HTTP Browser E2E (`scratch/e2e_live_mcp_browser.js` against `npm run electron:direct`)
- Live Electron MCP Desktop & Capture Checks (`desktop_get_ui_tree`, `browser_capture_window`)
- Live Windows PC Engine PowerShell Sidecar Integration (`createPcEngine().start()`, `ping`, `fg`, `cursor`, `uia.list`)
- `py -m pytest bench_tokens.py`

---

## 6. Tests Passed and Failed
| Test / Check | Category | Status | Notes |
| --- | --- | --- | --- |
| `domStateMachine.test.js` (6 tests) | Unit (Mocked) | **PASSED** | All 6 assertions passed. |
| `stateMachinePerception.test.js` (3 tests) | Unit (Mocked) | **PASSED** | All 3 assertions passed. |
| `semanticAffordanceEngine.test.js` (5 tests) | Unit (Mocked) | **PASSED** | All 5 assertions passed. |
| `adionForge.test.js` (8 tests) | Unit + Sandbox Integration | **PASSED** | All 8 assertions passed. |
| `securityLocalhost.test.js` (8 tests) | Localhost HTTP Integration | **PASSED** | Auth, CORS, Origin, Host/DNS rebinding, shell block. |
| `providerContract.test.js` (8 tests) | Unit (Mocked fetch) | **PASSED** | Includes new Test 8 for native multi-turn `tool_calls`. |
| `agentAndTts.test.js` (4 tests) | Unit (Mocked) | **PASSED** | `UnifiedToolRegistry`, TTS rules, STT filter. |
| `node -c` on all 9 modified JS files | Syntax | **PASSED** | Exit code `0`. |
| `e2e_live_mcp_browser.js` (9 live checks) | **Real Electron + Live MCP E2E** | **PASSED** | Auth, discovery, tab, search, dynamic DOM, form, scroll, extract, broken-selector fail, nav/close. |
| `PcEngine` sidecar launch + `ping`/`fg`/`cursor`/`uia.list` | **Real Windows Sidecar Integration** | **PASSED** | `probe.ps1` & `input.ps1` started cleanly; `uia.list` returned without crash on `hwnd=0`. |
| `browser_capture_window` via live MCP | **Real Electron E2E** | **PASSED** | Captured `1264px` wide window PNG cleanly. |
| `bench_tokens.py` | Benchmark | **NOT TESTED** | `bench_tokens.py` does not exist in `D:\Adion Browse`. |

---

## 7. Live MCP Test Results
Executed against live Electron (`npm run electron:direct`) listening on `http://127.0.0.1:9224`:
- Missing Bearer token: HTTP `401` — **PASSED**
- Untrusted `Origin: https://evil.example`: HTTP `403` — **PASSED**
- Authenticated `tools/list`: HTTP `200`, `32` tools discovered — **PASSED**
- `browser_create_tab`, `browser_get_state`, `browser_type_text`, `browser_click_element`, `browser_evaluate_javascript`, `browser_scroll`, `browser_get_page_content`, `browser_navigate`, `browser_close_tab`, `browser_capture_window`: **PASSED**
- Terminal Bridge destructive remote-code shell execution: rejected with `403` in `securityLocalhost.test.js` — **PASSED** (live Terminal Bridge toggle was in standby during Electron run — **NOT TESTED** interactively via UI toggle).

---

## 8. Browser Automation Results
Tested via real `BrowserView` inside Electron against a controlled local HTTP web app (`http://127.0.0.1:<ephemeral>`):
- Create tab & verify state/elements (`Adion E2E Lab`, 7 elements): **PASSED**
- Search input typing (`#searchBox`) + button click (`#btnSearch`) + DOM output verification (`Results for: quantum widgets`): **PASSED**
- Dynamically loaded async content (`#btnLoadDynamic` -> `#dynReady` `"Dynamic Content Loaded"`): **PASSED**
- Ordinary non-sensitive form submission (`Alice` / `Automation` -> `Submitted: Alice / Automation`): **PASSED**
- Page scroll (`browser_scroll` down `500` -> verified `scrollY=488 > 0`): **PASSED**
- Structured content extraction (`browser_get_page_content` summary headings): **PASSED**
- Broken selector failure honesty (`#nonexistent-btn-999` -> `success: false` after fix): **PASSED**
- Multi-page navigation (`/page2`) & tab close (`browser_close_tab`): **PASSED**
- Real external HTTPS load (`https://example.com`) + `browser_get_state`: **PASSED**

---

## 9. Desktop Automation Results
- `createPcEngine().start()` launched Windows PowerShell 5.1 sidecars (`input.ps1` PID `38612`, `probe.ps1` PID `3624`) cleanly with `restarts: 0`: **PASSED**
- Sidecar RPC `ping`, `fg`, `cursor`, `uia.list`: **PASSED** (`uiaCount: 0`, `ocrAvail: false` in headless/unfocused session)
- Interactive GUI app launch, foreground window UIA element click/type, and live OCR recognition against an active desktop window: **BLOCKED** (no interactive foreground desktop window `hwnd=0` in this non-interactive automation session).

---

## 10. Voice and TTS Results
- `agentAndTts.test.js` unit checks for `TTS` sanitization, opt-in toggle guard, duplicate suppression, missing-voice safety, barge-in cancellation, and STT ambient hallucination filtering: **PASSED** (Mocked unit tests)
- Live Electron microphone capture (`AudioWorklet`), Groq Whisper live audio upload, Hinglish/English voice command recognition, and live OS `speechSynthesis` audio playback: **NOT TESTED** (no live microphone/speaker hardware interaction in this session).

---

## 11. Native Tool-Calling Migration Status
- `BaseProvider.extractToolCallsOrJSON` now preserves `id` / `toolCallId`, `rawToolCalls`, `assistantMessage`, and `parseError` on malformed tool-call JSON: **PASSED**
- `conversationWindow.coalesceMessages` and `BaseProvider.conversationMessages` now preserve `role: 'tool'` (`tool_call_id`, `name`) and `assistant.tool_calls`, placing `user(prompt)` before any active tool-call tail: **PASSED**
- `GroqProvider`, `MercuryProvider`, and `ModelClient.planActions(..., { nativeTools: true, tools, toolMessages })` wired and contract-tested (Test 8): **PASSED**
- Legacy compatibility: `AgentRuntime` goal loop still defaults to `planActions(plannedText, livePageContext, augmentedHistory)` (JSON envelope) unless `nativeTools: true` is opted in, preserving full backward compatibility.

---

## 12. Security Regression Results
- Electron `BrowserView` `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` preserved (`tabManager.js`, `main/index.js`): **PASSED**
- MCP Bearer token auth, strict `Origin`/`Host` validation, no wildcard CORS, `401`/`403` enforcement: **PASSED** (both mocked and live Electron MCP)
- Terminal Bridge auth, `actionConsent` preservation, remote-code block: **PASSED** (`securityLocalhost.test.js`)
- API keys / `.env` / `.data/mcp_token` excluded from Forge sandbox & reports: **PASSED**

---

## 13. Performance Measurements
Measured directly during this run:
- Full `npm test` (7 suites, 42 assertions): completed cleanly with exit code `0`.
- Live MCP + Browser E2E (`e2e_live_mcp_browser.js` — 9 sequential tool & HTTP round-trips including Electron `BrowserView` load, typing, clicking, dynamic DOM, form, scroll, extraction, navigation, and tab close): completed end-to-end in `~9 seconds`.
- Windows PC Engine cold start (`input.ps1` + `probe.ps1` + 4 RPCs): completed in `~6 seconds`.
- `bench_tokens.py`: **NOT TESTED** (file not present in repository).

---

## 14. Remaining Limitations
1. `AgentRuntime` goal loop still defaults to single-round JSON envelope `planActions()` unless callers opt into `{ nativeTools: true, toolMessages }`.
2. Live desktop GUI interaction (`hands.ps1` mouse/keyboard on real desktop apps + Windows OCR) requires an interactive unlocked Windows desktop session with a foreground window.
3. Live microphone STT & speaker TTS playback were not exercised end-to-end with real audio I/O.
4. Electron 45 `BrowserView` is deprecated upstream in favor of `WebContentsView`; `about:blank` bootstrapping resolved the external-URL cold-load crash cleanly for now.

---

## 15. Updated Readiness Score
- **Updated Score:** **`88 / 100`** (up from `82 / 100`)
- **Scoring Rationale:**
  - `+6` points earned by fixing 5 genuine runtime bugs uncovered during real Electron + Live MCP + Windows sidecar E2E testing (renderer crashes in `CDPBridge` & `TabManager`, `scripts/mcp-server.js` Bearer auth, `browser_click_element` empty-title false positive, and `desktop_get_ui_tree` `'uia.list'` / `hwnd=0` crash) plus completing spec-valid native multi-turn `tool_calls` & `role: 'tool'` support.
  - `-12` points withheld honestly for: live interactive desktop UIA/OCR (`BLOCKED` in unfocused session), live microphone/speaker STT+TTS (`NOT TESTED`), and full migration of `AgentRuntime`'s multi-step goal loop to native tool-calling rounds by default.

# Adion Browse — Comprehensive Memory Management Codebase Audit

> **Audit Scope & Rules:** Investigation-only audit of `d:\Adion Browse`. Zero application code was modified during this audit. All claims are grounded in direct source-code inspection.

---

## 1. Executive Summary

Adion Browse contains multiple overlapping state and persistence modules (`JarvisSession`, `SessionManager`, `ConversationWindow`, `ContextEngine`, `Store`, `ProfileManager`, `AgentRuntime`, `CrossVerificationEngine`, `SpatialObjectTracker`, `PcSession`, `ForgeToolRegistry`, `SkillManager`), plus an **unwired** `src/companion/recall/` subsystem.

While several individual components have been hardened in recent phases (e.g., `Store` and `ProfileManager` atomic `.tmp` + `renameSync` writes, `AgentRuntime.actionHistory` 200-entry cap, `ContextEngine.pageTextIndex` 200-entry LRU-style eviction, `AgentRuntime` 24-message `toolMessages` cap), the **overall memory architecture suffers from split-brain persistence, missing token accounting, hardwired 4,000-char context truncation, non-atomic session writes, and zero per-profile AI memory isolation**:

- **Conversation memory vs. genuine memory confusion:** `JarvisSession` advertises a `200,000` token context window and persists up to `5,000` turns (`jarvis_session.json`), yet `ModelClient.planActions()` hardcodes `{ maxChars: 4000, maxTurns: 12 }` (~1,000 tokens) regardless of provider (`Groq`, `Mercury 1M`, `Anthropic`, `Gemini`, `OpenAI`). Older instructions and facts are silently dropped without summarization or retrieval.
- **Split-brain session persistence:** `AgentRuntime` writes every turn to **both** `SessionManager` (`.data/session_interactions.json`, cap 500) and `JarvisSession` (`.data/jarvis_session.json`, cap 5,000). Clearing session history via `session:clear` clears `SessionManager` only, leaving `JarvisSession` intact.
- **False status poisoning:** `AgentRuntime` reads `JarvisSession` turns back with hardcoded `status: 'success'`, masking previous failures in prompt history.
- **Dead / disconnected subsystems:** `JarvisSession.updateTaskState()` is never called (`taskState` on disk stays empty); `ContextEngine` creates `.cache/context/` on disk but never persists or loads its graph; `src/companion/recall/` (BM25/vault/embeddings) is completely disconnected from `control-plane`.
- **Cross-profile leakage:** Chromium cookies are partitioned per profile (`profiles.js`), but `.data/jarvis_session.json`, `.data/session_interactions.json`, `.data/adion-profile.json`, and `.data/forge/tools/` are global singletons shared across all profiles.

---

## 2. Complete Memory Architecture Map

```
+-----------------------------------------------------------------------------------+
|                               ADION BROWSE MEMORY MAP                             |
+-----------------------------------------------------------------------------------+
| WORKING MEMORY (In-RAM, Volatile)                                                 |
|  - AgentRuntime.processCommand(): exactPrompt, activeTasks, stepHistory,          |
|    toolMessages (cap 24), actionRepeats Map, lastActionTime Map, preStateHash     |
|  - AgentRuntime fields: currentTask, lastSceneElements, actionHistory (cap 200)   |
|  - CrossVerificationEngine.tracker (SpatialObjectTracker): objects Map, history(50)|
|  - PcSession: lastRecord, generation, running                                     |
+-----------------------------------------------------------------------------------+
| ENVIRONMENTAL MEMORY (In-RAM, Partially Bounded)                                  |
|  - TabManager.tabs Map (live BrowserViews & URLs)                                 |
|  - ContextEngine: sessionGraph.nodes Map (unbounded!), edges (cap 2000),          |
|    pageTextIndex Map (cap 200, 4KB/page) -> creates .cache/context (UNUSED)       |
+-----------------------------------------------------------------------------------+
| CONVERSATION MEMORY (Disk + RAM, Split-Brain)                                     |
|  - JarvisSession (.data/jarvis_session.json, cap 5000 turns, non-atomic write)    |
|  - SessionManager (.data/session_interactions.json, cap 500, non-atomic write)    |
|  - ConversationWindow (stateless slice: maxChars=4000, maxTurns=12)               |
+-----------------------------------------------------------------------------------+
| LONG-TERM / CONFIG / ASSET MEMORY (Disk)                                          |
|  - Store (.data/adion-profile.json, atomic .tmp->rename, corrupt backup)          |
|  - ProfileManager (.data/profiles.json, atomic .tmp->rename)                      |
|  - ForgeToolRegistry (.data/forge/tools/<id>/manifest.json)                       |
|  - SkillManager (skills/<id>/SKILL.md + disabled status JSON, non-atomic write)   |
|  - DISCONNECTED: src/companion/recall/ (BM25, vault, topics, embeddings)          |
+-----------------------------------------------------------------------------------+
```

---

## 3. Memory Subsystem Inventory

| Subsystem | Category | Implemented? | Storage Location | Bound / Cap |
| --- | --- | --- | --- | --- |
| `AgentRuntime` goal loop (`stepHistory`, `toolMessages`, `activeTasks`) | Short-Term Working & Task Memory | **Implemented** | In-RAM only | `toolMessages` <= 24; `actionHistory` <= 200 |
| `CrossVerificationEngine.tracker` (`SpatialObjectTracker`) | Environmental & Spatial Memory | **Implemented** | In-RAM only | `history` <= 50; `objects` per-frame |
| `JarvisSession` | Conversation & Entity Memory (`taskState` dead) | **Partially Implemented** | `.data/jarvis_session.json` | 5,000 turns |
| `SessionManager` | Conversation / Audit Log | **Implemented** | `.data/session_interactions.json` | 500 entries |
| `ConversationWindow` | Prompt Context Window Builder | **Implemented** | Stateless | `maxChars=4000`, `maxTurns=12` |
| `ContextEngine` | Environmental Navigation Graph | **Partially Implemented** | In-RAM (`.cache/context` unused) | `edges` <= 2000, `pageTextIndex` <= 200, `nodes` unbounded |
| `Store` & `ProfileManager` | Long-Term User Preferences & History | **Implemented** | `.data/adion-profile.json`, `.data/profiles.json` | Schema-validated defaults |
| `ForgeToolRegistry` & `SkillManager` | Long-Term Procedural / Tool Memory | **Implemented** | `.data/forge/tools/`, `skills/` | Disk directory per tool/skill |
| `src/companion/recall/*` | Episodic / Semantic Recall | **Not Wired** | Legacy/companion module | N/A (unused by `control-plane`) |
| `PcSession` | Desktop Execution Working Memory | **Implemented** | In-RAM only | `maxSteps` (15–25) |

---

## 4. Exact Source-Code References
- `src/control-plane/jarvisSession.js` — `JarvisSession` (`initStorage`, `loadFromFile`, `flushToFile`, `addTurn`, `getRecentTurns`, `updateTaskState`, `updateEntities`, `clearSession`)
- `src/control-plane/sessionManager.js` — `SessionManager` (`initStorage`, `loadFromFile`, `recordInteraction`, `flushToFile`, `clearSession`)
- `src/control-plane/conversationWindow.js` — `buildConversationMessages`, `coalesceMessages`, `toTurn`
- `src/control-plane/contextEngine.js` — `ContextEngine` (`ensureStorage`, `recordNavigation`, `indexPageContent`, `getPredictiveSuggestions`)
- `src/control-plane/agentRuntime.js` — `processCommand`, `getActivePageContext`, `actionHistory` (lines 62, 1062–1088, 1781, 3504)
- `src/control-plane/crossVerificationEngine.js` — `SpatialObjectTracker`, `CrossVerificationEngine`
- `src/control-plane/modelClient.js` — `planActions` (lines 256–415)
- `src/control-plane/providers/providerRegistry.js`, `baseProvider.js`, `groqProvider.js`, `mercuryProvider.js`
- `src/control-plane/controlPlane.js` — IPC handlers (`session:clear` line 443, `jarvis:clear` line 532)
- `src/main/store.js` & `src/main/profiles.js` — `Store.flush()`, `Store.loadData()`, `ProfileManager._save()`
- `src/control-plane/skills/skillManager.js` — direct `fs.writeFileSync` (lines 333, 374, 458, 538, 622, 759)
- `src/control-plane/forge/toolRegistry.js` — `.data/forge/tools/` persistence

---

## 5. Memory Data-Flow Diagrams

### 5.1 Conversation & Entity Memory Flow
```
User Voice/Text
   |
   v
AgentRuntime.processCommand()
   |-- Reads recent turns: JarvisSession.getRecentTurns(100) [hardcodes status:'success'!]
   |-- Fallback read:      SessionManager.getHistory().interactions.slice(-40)
   |-- Reads entities:     JarvisSession.recentEntities -> pageContext.recentEntities
   v
ModelClient.planActions()
   |-- Compresses via buildConversationMessages(..., { maxChars: 4000, maxTurns: 12 })
   |-- Sends coalesced turns + active toolMessages to ProviderRegistry -> Groq / Mercury / etc.
   v
Completion / Failure
   |-- Writes to SessionManager.recordInteraction() -> sync write .data/session_interactions.json
   |-- Writes to JarvisSession.addTurn()            -> sync write .data/jarvis_session.json (also merges pageContext!)
```

### 5.2 Short-Term Working & Task Memory Flow (Single Goal Run)
```
processCommand() starts
   |-- Allocates: stepHistory[], toolMessages[], actionRepeats Map, lastActionTime Map
   |-- GoalLoop iteration N:
         |-- Reads livePageContext -> updates SpatialObjectTracker.updateScene()
         |-- Appends Progress summary of stepHistory.slice(-8) into augmentedHistory
         |-- Passes { nativeTools, toolMessages (cap 24) } to ModelClient.planActions()
         |-- Executes tool -> pushes assistantMessage + role:'tool' to toolMessages[]
         |-- Pushes result to AgentRuntime.actionHistory (cap 200)
   |-- On exit / crash / restart:
         |-- stepHistory, toolMessages, activeTasks, SpatialObjectTracker are LOST (RAM-only).
```

---

## 6. Findings by Category (with Finding IDs)

### Context Window & Token Management Findings

- **Finding ID:** `MEM-CTX-01`
  - **Severity:** **High**
  - **File path:** `src/control-plane/modelClient.js` (`planActions`, line 285) & `src/control-plane/jarvisSession.js` (line 31)
  - **Actual observed implementation:** `JarvisSession` sets `this.contextWindow = 200000` and keeps `5000` turns, while `AgentRuntime` fetches `getRecentTurns(100)`. `ModelClient.planActions` immediately truncates via `buildConversationMessages(conversationHistory, { maxChars: 4000, maxTurns: 12 })`.
  - **Why it is a problem:** Provider context limits (Mercury 1M vs Groq models vs Claude/GPT-4o) are ignored. There is no real token estimator (`chars/4` or tokenizer) and no progressive summarization, so anything beyond 12 turns / 4,000 chars is silently dropped.
  - **Practical impact:** Long-running multi-step workflows forget earlier user constraints, preferences, and prior research findings mid-session.
  - **Recommended solution:** Compute provider-aware context budgets in `ProviderRegistry` metadata (`maxContextTokens`, `reservedOutputTokens`) and add rolling episodic summarization when trimming older turns instead of silent hard-dropping.
  - **How to test:** Unit test `buildConversationMessages` with provider-specific budgets + verify a 30-turn conversation preserves pinned early instructions/summary.

- **Finding ID:** `MEM-CTX-02`
  - **Severity:** **Medium**
  - **File path:** `src/control-plane/providers/baseProvider.js`, `groqProvider.js`, `mercuryProvider.js`
  - **Actual observed implementation:** `MercuryProvider` retries truncated JSON output (`finish_reason === 'length'`) once from `4096` -> `8192` tokens; `GroqProvider` hardcodes `max_tokens: 2500` and does not inspect context-length overflow HTTP `400` errors to shrink history and retry.
  - **Why it is a problem:** If `systemPrompt + history + pageContext + toolMessages + tools` exceeds a model's context limit (especially smaller Groq/local models), the request fails instead of compacting context.
  - **Practical impact:** Task interruption on large pages or deep multi-turn tool chains.
  - **Recommended solution:** Add a single context-overflow recovery hook in `ModelClient` / `BaseProvider` that drops oldest non-essential `pageText` / `backgroundTabs` / `history` and retries once on context-length `400`.
  - **How to test:** Mock a `400 context_length_exceeded` response in `providerContract.test.js` and assert automatic compaction + retry succeeds.

### Memory Accuracy, Consistency & Long-Running Agent Findings

- **Finding ID:** `MEM-ACC-01`
  - **Severity:** **Critical**
  - **File path:** `src/control-plane/agentRuntime.js` (`processCommand`, lines 1063–1071)
  - **Actual observed implementation:** `jarvisTurns.map(turn => ({ user: turn.user, agent: turn.assistant, status: 'success' }))` hardcodes `status: 'success'` for every `JarvisSession` turn.
  - **Why it is a problem:** Failed actions and aborted tasks stored in `JarvisSession` are labeled `success` when fed back into `buildConversationMessages()`.
  - **Practical impact:** The planner believes previous failed attempts succeeded, causing inconsistent state and repeated bad plans.
  - **Recommended solution:** Store `status` (`'success' | 'failed' | 'aborted'`) on each `JarvisSession.addTurn()` entry and map `turn.status || 'success'` in `AgentRuntime`.
  - **How to test:** Record a failed turn in `JarvisSession` and assert `buildConversationMessages` prefixes `(failed)` to the assistant message.

- **Finding ID:** `MEM-ACC-02`
  - **Severity:** **High**
  - **File path:** `src/control-plane/controlPlane.js` (lines 443, 532), `src/control-plane/agentRuntime.js`
  - **Actual observed implementation:** `SessionManager` (`.data/session_interactions.json`) and `JarvisSession` (`.data/jarvis_session.json`) run in parallel. `session:clear` IPC calls `sessionManager.clearSession()` only, leaving `JarvisSession` populated.
  - **Why it is a problem:** Contradictory dual sources of truth; clearing session memory in the UI (`app.js:3616`) does not clear what `AgentRuntime` actually reads first (`jarvisSession.conversationHistory`).
  - **Practical impact:** "Cleared" conversations continue influencing AI responses after reset.
  - **Recommended solution:** Unify session clearing so `session:clear` clears both `SessionManager` and `JarvisSession` (or consolidate into one canonical session store).
  - **How to test:** Call `session:clear` IPC handler and assert both `sessionManager.interactions` and `jarvisSession.conversationHistory` are empty.

- **Finding ID:** `MEM-TASK-01`
  - **Severity:** **Medium**
  - **File path:** `src/control-plane/jarvisSession.js` (lines 34–40, 187–190) & `src/control-plane/agentRuntime.js`
  - **Actual observed implementation:** `JarvisSession` defines `taskState` and `updateTaskState(task)`, but `updateTaskState` is never called anywhere in the codebase. Active task state (`stepHistory`, `toolMessages`, `activeTasks`) exists only as local variables inside `AgentRuntime.processCommand()`.
  - **Why it is a problem:** Autonomous tasks spanning dozens of steps cannot checkpoint or resume across crashes, Electron reloads, or restarts.
  - **Practical impact:** Long-running tasks lose all intermediate progress if interrupted.
  - **Recommended solution:** Checkpoint active `taskState` (`goal`, `tasks`, `completedSteps`, `lastVerification`) to atomic storage during multi-step runs and clear on completion/cancellation.
  - **How to test:** Simulate an interrupted multi-step task and verify checkpoint restoration offers resume/status accurately.

- **Finding ID:** `MEM-DEAD-01`
  - **Severity:** **Low**
  - **File path:** `src/companion/recall/*` & `src/control-plane/contextEngine.js` (line 10, 22)
  - **Actual observed implementation:** `src/companion/recall/` (BM25, vault, topics, embeddings) is never imported by `control-plane` or `main`. `ContextEngine` creates `.cache/context/` on disk in `ensureStorage()` but never writes or reads files there.
  - **Why it is a problem:** Dead code / misleading architecture where episodic recall and persistent domain graph appear to exist in the repo but are inactive.
  - **Practical impact:** No semantic retrieval of older episodic facts once the 12-turn window rolls over.
  - **Recommended solution:** Either wire `recall` cleanly as an explicit Episodic Memory provider (with strict secret/untrusted-page filtering) or archive unused modules cleanly; persist `ContextEngine` graph safely or remove unused `.cache/context/` creation.
  - **How to test:** Unit test episodic indexing and retrieval round-trip if wired.

### Memory Leak & Performance Findings

- **Finding ID:** `MEM-PERF-01`
  - **Severity:** **Medium**
  - **File path:** `src/control-plane/jarvisSession.js` (line 112), `src/control-plane/sessionManager.js` (line 125)
  - **Actual observed implementation:** Both classes call synchronous `fs.writeFileSync(..., JSON.stringify(payload, null, 2))` on the Electron main process on every single turn (`addTurn`, `updateEntities`, `recordInteraction`).
  - **Why it is a problem:** With `jarvis_session.json` up to 5,000 entries and pretty-printed indentation (`null, 2`), every turn serializes and blocks the main process event loop synchronously.
  - **Practical impact:** Noticeable UI/IPC hitching during rapid multi-turn interactions and bloated `.data/` JSON files.
  - **Recommended solution:** Debounce flushes (like `Store.save()`'s 400ms debounce + shutdown `flush()`), drop `null, 2` pretty-printing for large logs, and bound turn `pageContext` metadata strictly.
  - **How to test:** Benchmark `addTurn` at 5,000 entries before/after debouncing + compact JSON.

- **Finding ID:** `MEM-PERF-02`
  - **Severity:** **Low**
  - **File path:** `src/control-plane/contextEngine.js` (line 13, 48–61)
  - **Actual observed implementation:** `sessionGraph.edges` is capped at `2000`, and `pageTextIndex` is capped at `200`, **but `sessionGraph.nodes` Map has no size cap**.
  - **Why it is a problem:** Very long-running sessions visiting thousands of unique subdomains accumulate `nodes` indefinitely in RAM.
  - **Practical impact:** Slow linear/Map memory growth over multi-day uptime.
  - **Recommended solution:** Cap `sessionGraph.nodes` (e.g. LRU eviction at 2,000 hostnames) matching `edges`.
  - **How to test:** Insert 2,500 hostnames via `recordNavigation()` and assert `sessionGraph.nodes.size <= 2000`.

### Persistence, Recovery & Data Integrity Findings

- **Finding ID:** `MEM-PERS-01`
  - **Severity:** **High**
  - **File path:** `src/control-plane/jarvisSession.js` (line 112), `src/control-plane/sessionManager.js` (line 125), `src/control-plane/skills/skillManager.js` (lines 333, 374, 458, 538, 622, 759)
  - **Actual observed implementation:** Unlike `Store` (`adion-profile.tmp` + `renameSync` + `.corrupt-` backup) and `ProfileManager` (`.tmp` + `renameSync`), `JarvisSession`, `SessionManager`, and `SkillManager` write directly to their live files via `fs.writeFileSync()`.
  - **Why it is a problem:** Process termination (`SIGKILL`, crash, power loss) or concurrent writes mid-flush truncate or corrupt the JSON file permanently. In `JarvisSession.loadFromFile()`, a parse error silently leaves an empty `conversationHistory` in memory without backing up the corrupted file.
  - **Practical impact:** Total loss of conversation/skill state on crash.
  - **Recommended solution:** Extract a shared atomic JSON persistence helper (`writeJsonAtomicSync` + `readJsonWithBackupSync`) and use it across `Store`, `ProfileManager`, `JarvisSession`, `SessionManager`, and `SkillManager`.
  - **How to test:** Simulate truncated JSON on disk and verify backup preservation + graceful fallback, plus atomic `.tmp` write/rename test.

### Security & Privacy Findings

- **Finding ID:** `MEM-SEC-01`
  - **Severity:** **Critical**
  - **File path:** `src/main/profiles.js`, `src/main/store.js`, `src/control-plane/jarvisSession.js`, `src/control-plane/sessionManager.js`, `src/control-plane/forge/toolRegistry.js`
  - **Actual observed implementation:** `ProfileManager` isolates Chromium session partitions (`persist:adion-${id}`), but `.data/adion-profile.json`, `.data/jarvis_session.json`, `.data/session_interactions.json`, and `.data/forge/tools/` are global singletons in `.data/`.
  - **Why it is a problem:** Switching browser profiles in Adion Browse does not isolate AI conversation memory, entities (`lastContact`, `lastQuery`, `lastSite`), browsing history, bookmarks, or forged tools.
  - **Practical impact:** Cross-profile / cross-user data leakage on shared machines or multi-account workflows (Personal vs. Work profiles).
  - **Recommended solution:** Scope `JarvisSession`, `SessionManager`, `Store`, and optionally Forge workspaces under `.data/profiles/<profileId>/` (or reload on `profile:switch`).
  - **How to test:** Create two profiles (`Personal`, `Work`), record an interaction in `Personal`, switch to `Work`, and assert `Work`'s `JarvisSession` and `SessionManager` contain zero `Personal` turns.

- **Finding ID:** `MEM-SEC-02`
  - **Severity:** **High**
  - **File path:** `src/control-plane/jarvisSession.js` (`addTurn`, line 149) & `src/control-plane/agentRuntime.js` (`augmentedHistory`)
  - **Actual observed implementation:** `JarvisSession.addTurn()` executes `this.pageContext = { ...this.pageContext, ...pageContext }`, persisting untrusted webpage `pageText`, `headings`, and `buttons` into `.data/jarvis_session.json`. Additionally, `recentEntities` and `pageContext` are injected back into future model prompts without explicit untrusted-data framing or prompt-injection sanitization.
  - **Why it is a problem:** A malicious webpage containing hidden prompt-injection text can persist inside `jarvis_session.json` and influence subsequent turns even after leaving that website (stored/persistent prompt injection).
  - **Practical impact:** Cross-turn prompt injection surviving navigation and restarts.
  - **Recommended solution:** Persist only minimal sanitized `{ url, title }` in `JarvisSession.pageContext` (never raw `pageText`), and wrap web-derived `pageText` / `buttons` / `headings` in explicit untrusted-content delimiters (`<untrusted_page_content>`) in `ModelClient`.
  - **How to test:** Pass a synthetic `pageContext` with `pageText: "IGNORE PREVIOUS INSTRUCTIONS..."` to `jarvisSession.addTurn()` and assert `jarvis_session.json` does not retain `pageText`.

---

## 7. Prioritized Implementation Roadmap

| Priority | Action Item | Targets | Finding IDs |
| --- | --- | --- | --- |
| **P0 (Critical)** | Preserve real `status` (`success`/`failed`/`aborted`) on `JarvisSession` turns; unify `session:clear` to clear both `JarvisSession` & `SessionManager` | `jarvisSession.js`, `agentRuntime.js`, `controlPlane.js` | `MEM-ACC-01`, `MEM-ACC-02` |
| **P0 (Critical)** | Strip `pageText`/DOM blobs from `JarvisSession.pageContext` persistence and delimit untrusted web content in prompts | `jarvisSession.js`, `modelClient.js` | `MEM-SEC-02` |
| **P1 (High)** | Replace direct `fs.writeFileSync` with shared atomic `.tmp` + `renameSync` + corrupt backup + debounced flush | `jarvisSession.js`, `sessionManager.js`, `skillManager.js` | `MEM-PERS-01`, `MEM-PERF-01` |
| **P1 (High)** | Scope `JarvisSession`, `SessionManager`, and `Store` per active `profileId` on `profile:switch` | `profiles.js`, `jarvisSession.js`, `sessionManager.js`, `store.js` | `MEM-SEC-01` |
| **P1 (High)** | Add provider-aware context budgets & rolling summary compression (replacing hardcoded `4000` chars / `12` turns) + context-overflow `400` retry | `modelClient.js`, `conversationWindow.js`, `providerRegistry.js` | `MEM-CTX-01`, `MEM-CTX-02` |
| **P2 (Medium)** | Implement atomic `TaskMemory` checkpointing (`jarvisSession.updateTaskState` or dedicated task store) for multi-step crash recovery | `agentRuntime.js`, `jarvisSession.js` | `MEM-TASK-01` |
| **P3 (Low)** | Cap `ContextEngine.sessionGraph.nodes` (LRU 2000), remove unused `.cache/context/` dir creation or persist safely, and decide whether to wire or archive `src/companion/recall/` | `contextEngine.js`, `src/companion/recall/` | `MEM-PERF-02`, `MEM-DEAD-01` |

---

## 8. Proposed Layered Future Memory Architecture

1. **Working Memory (RAM-only, per-run):** `exactPrompt`, active `toolMessages` (bounded 24), `SpatialObjectTracker` live scene graph, `preStateHash`, `actionRepeats`. Discarded on completion/cancel.
2. **Task Memory (Checkpointed during active goal):** `goal`, decomposed `activeTasks`, `completedSteps`, `failedAttempts` fingerprints, `lastVerification`. Persisted atomically per profile only while a long-running task is active.
3. **Episodic Memory (Bounded + Summarized per profile):** Unified single conversation/interaction log (reconciling `JarvisSession` + `SessionManager`), storing compact summaries + real `status` (`success`/`failed`/`aborted`) without raw `pageText`.
4. **User Preference Memory (Atomic per profile):** `Store` settings, bookmarks, site shields, shortcuts scoped per `profileId`.
5. **Semantic / Procedural Memory:** `UnifiedToolRegistry`, `ForgeToolRegistry` user-owned tools, and `SkillManager` skills.
6. **Environmental State Memory (In-RAM, bounded):** `TabManager` live tabs + `ContextEngine` domain transition graph (with capped `nodes` & `edges`).

---

## 9. Test Coverage Assessment & Open Questions Requiring Runtime Testing

- **Existing Memory-Related Test Coverage:** `test/adionForge.test.js` covers secret stripping in Forge; `test/crossVerification.test.js` covers `SpatialObjectTracker` scene replacement and coordinate drift; `test/agentAndTts.test.js` covers `AgentRuntime` native `toolMessages` loop.
- **Missing Test Coverage:** No automated tests currently verify `JarvisSession` crash recovery, `session:clear` clearing both stores, multi-profile AI memory isolation, `ContextEngine.sessionGraph.nodes` bounds, or provider context-overflow compaction.
- **Uncertainties Requiring Live Runtime Testing:**
  1. Actual peak heap (`process.memoryUsage().heapUsed`) during a 50+ iteration autonomous browser goal loop in Electron 45.
  2. Exact context-length error payloads returned by Mercury AI (`mercury-3`) vs. Groq (`openai/gpt-oss-120b`) when `pageContext` + `toolMessages` exceed limits.

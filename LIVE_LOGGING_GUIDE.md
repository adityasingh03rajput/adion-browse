# Live Execution Logger - Complete Guide

## Overview

The Live Execution Logger is a comprehensive transparency system that captures **every step** of Adion Browse agent execution, including:
- User input from UI
- Model requests (prompts sent to AI)
- Model responses (decisions from AI)
- Action execution (browser/desktop operations)
- Verification results (DOM state changes)
- Task completion status
- Errors and exceptions

All logs are saved to `.data/live-logs/` with both **JSON** (machine-readable) and **readable text** formats.

---

## Quick Start

### 1. Run Adion Browse with Live Logging
```bash
npm start
```

The logger initializes automatically and is ready to capture logs during your entire session.

### 2. Use the UI to Ask Adion a Question

Open the **Ask Adion** side panel (or use the Task Commander) and ask Adion to do something:

**Example Task:**
```
"Open WhatsApp Web and send 'Hi Pranav' to Pranav"
```

Or manually navigate and interact with the browser while Adion observes.

### 3. Wait for Task Completion

The logger captures the entire conversation:
- User input
- Model's decision-making process
- Each action Adion takes
- Results from each action
- Final completion status

### 4. Review the Logs

After task completion, logs are automatically saved to:
```
.data/live-logs/session-<timestamp>-complete.json
.data/live-logs/session-<timestamp>-readable.txt
```

**Example:**
```
.data/live-logs/session-1702492845123-abc123-complete.json
.data/live-logs/session-1702492845123-abc123-readable.txt
```

---

## Log Format

### JSON Format (Machine-Readable)

The JSON log contains structured data:

```json
{
  "sessionId": "session-1702492845123-abc123",
  "startTime": 1702492845123,
  "timestamp": "2024-12-13T10:47:25.123Z",
  "statistics": {
    "totalLogs": 42,
    "requestCount": 3,
    "actionCount": 8,
    "verificationCount": 8,
    "errorCount": 0,
    "durationSeconds": 45.2
  },
  "logs": [
    {
      "timestamp": "2024-12-13T10:47:25.100Z",
      "type": "USER_INPUT",
      "source": "ui",
      "input": "Open WhatsApp Web and send Hi Pranav to Pranav",
      "sequenceNumber": 1
    },
    {
      "timestamp": "2024-12-13T10:47:25.200Z",
      "type": "OUTGOING_REQUEST",
      "requestId": 1,
      "task": "Query claude-3-sonnet (us-west-2)",
      "payload": {
        "prompt": "Open WhatsApp Web and send Hi Pranav to Pranav",
        "model": "claude-3-sonnet-20240229",
        "temperature": 0.7,
        "maxTokens": 2000
      },
      "metadata": {
        "source": "modelClient",
        "priority": "normal"
      },
      "sequenceNumber": 2
    },
    {
      "timestamp": "2024-12-13T10:47:28.500Z",
      "type": "INCOMING_RESPONSE",
      "requestId": 1,
      "response": {
        "content": "I'll help you open WhatsApp Web and send a message...",
        "contentLength": 234,
        "model": "claude-3-sonnet-20240229",
        "finishReason": "stop",
        "tokens": {
          "input": 150,
          "output": 234
        }
      },
      "latency": 3250,
      "metadata": {
        "provider": "anthropic",
        "success": true
      },
      "sequenceNumber": 3
    },
    {
      "timestamp": "2024-12-13T10:47:28.600Z",
      "type": "ACTION_EXECUTION",
      "actionId": 1,
      "action": {
        "type": "NAVIGATE",
        "params": {
          "url": "https://web.whatsapp.com"
        }
      },
      "result": {
        "success": true,
        "message": "Navigation completed",
        "duration": 2100,
        "error": null
      },
      "metadata": {
        "requestId": 1,
        "iteration": 1
      },
      "sequenceNumber": 4
    },
    {
      "timestamp": "2024-12-13T10:47:30.800Z",
      "type": "VERIFICATION",
      "verificationId": 1,
      "step": "NAVIGATE state change verification",
      "result": "SUCCESS",
      "details": {
        "expected": "Page state should change after action",
        "actual": "State changed (hash different)",
        "preHash": "a1b2c3d4",
        "postHash": "e5f6g7h8"
      },
      "sequenceNumber": 5
    },
    {
      "timestamp": "2024-12-13T10:47:65.200Z",
      "type": "TASK_COMPLETION",
      "task": "Open WhatsApp Web and send Hi Pranav to Pranav",
      "result": "SUCCESS",
      "statistics": {
        "duration": 45200,
        "requestCount": 3,
        "actionCount": 8,
        "verificationCount": 8,
        "errorCount": 0
      },
      "sequenceNumber": 42
    }
  ]
}
```

### Readable Format (Human-Readable)

A formatted text version for easy reading:

```
╔══════════════════════════════════════════════════════════════════════════════╗
║                     ADION BROWSE - LIVE EXECUTION LOG                        ║
║ Session: session-1702492845123-abc123                                        ║
║ Start Time: 2024-12-13T10:47:25.123Z                                         ║
╚══════════════════════════════════════════════════════════════════════════════╝

[USER INPUT] 10:47:25.100Z
─── Input from ui ───
Open WhatsApp Web and send Hi Pranav to Pranav

[REQUEST #1] 10:47:25.200Z
─── Outgoing to Model ───
Task: Query claude-3-sonnet (us-west-2)
Model: claude-3-sonnet-20240229
Prompt: Open WhatsApp Web and send Hi Pranav to Pranav

[RESPONSE #1] 10:47:28.500Z
─── Incoming from Model ───
Latency: 3250ms
Provider: anthropic
Tokens: 150 in, 234 out
Status: ✓ SUCCESS
Response: I'll help you open WhatsApp Web and send a message...

[ACTION #1] 10:47:28.600Z
─── Action Execution ───
Type: NAVIGATE
Params: {"url":"https://web.whatsapp.com"}
Result: ✓ SUCCESS
Duration: 2100ms

[VERIFICATION #1] 10:47:30.800Z
─── Verification Result ───
Step: NAVIGATE state change verification
Result: SUCCESS
Expected: Page state should change after action
Actual: State changed (hash different)

...

[TASK COMPLETION] 10:47:65.200Z
─── Task Result ───
Task: Open WhatsApp Web and send Hi Pranav to Pranav
Result: SUCCESS
Duration: 45.20s
Requests: 3
Actions: 8
Verifications: 8

═════════════════════════════════════════════════════════════════════════════
SUMMARY
═════════════════════════════════════════════════════════════════════════════
Total Logs: 42
Requests: 3
Actions: 8
Verifications: 8
Errors: 0
Duration: 45.20s
```

---

## Log Entry Types

### USER_INPUT
Captured when user submits a task via UI:
```json
{
  "type": "USER_INPUT",
  "source": "ui|side-panel|voice",
  "input": "...",
  "timestamp": "ISO-8601"
}
```

### OUTGOING_REQUEST
Captured when model is queried with a prompt:
```json
{
  "type": "OUTGOING_REQUEST",
  "requestId": 1,
  "task": "...",
  "payload": {
    "prompt": "...",
    "model": "...",
    "temperature": 0.7,
    "maxTokens": 2000
  },
  "metadata": { ... }
}
```

### INCOMING_RESPONSE
Captured when model returns a response:
```json
{
  "type": "INCOMING_RESPONSE",
  "requestId": 1,
  "response": {
    "content": "...",
    "model": "...",
    "tokens": { "input": 150, "output": 234 }
  },
  "latency": 3250,
  "metadata": {
    "provider": "anthropic",
    "success": true
  }
}
```

### ACTION_EXECUTION
Captured when an action runs (click, type, navigate, etc.):
```json
{
  "type": "ACTION_EXECUTION",
  "actionId": 1,
  "action": {
    "type": "NAVIGATE|CLICK_SELECTOR|INPUT_TEXT|...",
    "params": { ... }
  },
  "result": {
    "success": true|false,
    "message": "...",
    "duration": 2100,
    "error": null
  }
}
```

### VERIFICATION
Captured after each action to verify it succeeded:
```json
{
  "type": "VERIFICATION",
  "verificationId": 1,
  "step": "NAVIGATE state change verification",
  "result": "SUCCESS|FAILED|PENDING",
  "details": {
    "expected": "...",
    "actual": "...",
    "preHash": "...",
    "postHash": "..."
  }
}
```

### TASK_COMPLETION
Captured when task finishes (successfully or with error):
```json
{
  "type": "TASK_COMPLETION",
  "task": "...",
  "result": "SUCCESS|FAILED|PARTIAL",
  "statistics": {
    "duration": 45200,
    "requestCount": 3,
    "actionCount": 8,
    "verificationCount": 8,
    "errorCount": 0
  }
}
```

### ERROR
Captured when an error occurs:
```json
{
  "type": "ERROR",
  "error": {
    "message": "...",
    "stack": "...",
    "name": "TypeError|ReferenceError|..."
  },
  "context": { ... }
}
```

---

## Finding Logs

### List all sessions:
```bash
ls -la .data/live-logs/
```

### Find logs from a specific time period:
```bash
# All logs from today
ls -la .data/live-logs/ | grep $(date +%Y-%m-%d)

# View the most recent session
ls -lat .data/live-logs/ | head -5
```

### Open readable logs in an editor:
```bash
# Most recent readable log
cat $(ls -t .data/live-logs/*-readable.txt | head -1)

# Or open in VS Code
code .data/live-logs/
```

---

## Analyzing Logs

### Quick Statistics
```bash
# Count total logs
cat .data/live-logs/session-*.json | jq '.statistics'

# Count actions
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "ACTION_EXECUTION")' | wc -l

# Count errors
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "ERROR")' | wc -l

# Total duration
cat .data/live-logs/session-*.json | jq '.statistics.durationSeconds'
```

### Find Failed Actions
```bash
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "ACTION_EXECUTION" and .result.success == false)'
```

### Find Failed Verifications
```bash
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "VERIFICATION" and .result == "FAILED")'
```

### Model Performance
```bash
# Request latencies
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "INCOMING_RESPONSE") | {latency: .latency, provider: .metadata.provider}'

# Token usage
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "INCOMING_RESPONSE") | .response.tokens'
```

---

## Integration Points

The logger is integrated at 3 key points:

### 1. Renderer (src/renderer/app.js)
Captures user input when tasks are submitted:
```javascript
if (window.liveLogger && typeof window.liveLogger.logUserInput === 'function') {
  window.liveLogger.logUserInput(task, 'ui');
}
```

### 2. Model Client (src/control-plane/modelClient.js)
Captures model requests and responses:
```javascript
const requestId = liveLogger.logOutgoingRequest(taskDescription, payload, metadata);
// ... model call ...
liveLogger.logIncomingResponse(response, requestId, metadata);
```

### 3. Agent Runtime (src/control-plane/agentRuntime.js)
Captures action execution and verification:
```javascript
liveLogger.logActionExecution(actionType, params, result, metadata);
// ...
liveLogger.logVerification(step, result, details);
// ...
liveLogger.logTaskCompletion(task, result, statistics);
```

---

## Example Workflow: Sending a WhatsApp Message

### What Gets Logged:

**Step 1: User Submits Task**
```
[USER_INPUT] "Send 'Hi Pranav' to Pranav on WhatsApp"
```

**Step 2: Model Receives Request**
```
[OUTGOING_REQUEST] 
  Prompt: "Send 'Hi Pranav' to Pranav on WhatsApp"
  Model: claude-3-sonnet
```

**Step 3: Model Responds with Action Plan**
```
[INCOMING_RESPONSE]
  Content: "I'll navigate to WhatsApp Web, search for Pranav, and send the message"
  Actions: [NAVIGATE, CLICK_SELECTOR, INPUT_TEXT, CLICK_SELECTOR]
  Latency: 2800ms
  Tokens: 145 input, 240 output
```

**Step 4-7: Execute Each Action**
```
[ACTION_EXECUTION] #1 NAVIGATE to https://web.whatsapp.com
  Duration: 2100ms
  Success: true

[VERIFICATION] #1 Page loaded
  Result: SUCCESS
  State changed: true

[ACTION_EXECUTION] #2 CLICK_SELECTOR on search box
  Duration: 450ms
  Success: true

[VERIFICATION] #2 Search box focused
  Result: SUCCESS

[ACTION_EXECUTION] #3 INPUT_TEXT "Pranav"
  Duration: 1200ms
  Success: true

[VERIFICATION] #3 Text entered
  Result: SUCCESS

[ACTION_EXECUTION] #4 CLICK_SELECTOR on contact
  Duration: 800ms
  Success: true

[VERIFICATION] #4 Chat opened
  Result: SUCCESS
```

**Step 8: Task Completion**
```
[TASK_COMPLETION]
  Task: Send 'Hi Pranav' to Pranav on WhatsApp
  Result: SUCCESS
  Duration: 12.5s
  Requests: 1
  Actions: 4
  Verifications: 4
  Errors: 0
```

---

## Troubleshooting

### Logs not being created
1. Check that `.data/live-logs/` directory exists
2. Verify logger is initialized: `window.liveLogger` in browser console
3. Check console for logger errors: `console.log('[Renderer] Live Logger...')`

### Incomplete logs
- Logs are written after each operation
- If app crashes, partial logs still exist
- Review `durationSeconds` - if 0, task may still be running

### Understanding Verification Failures
- Check `expected` vs `actual` fields
- Compare `preHash` and `postHash` - if same, action had no visible effect
- May indicate timing issues, element not found, or stale DOM

### Large log files
- Logs grow ~1KB per action
- 100 actions = ~100KB JSON
- Compress old logs: `gzip .data/live-logs/*.json`

---

## Advanced Usage

### Export logs for analysis
```bash
# Copy session to desktop
cp .data/live-logs/session-*.json ~/Desktop/

# Or archive entire session
tar -czf session-backup.tar.gz .data/live-logs/
```

### Process logs programmatically
```javascript
const fs = require('fs');
const logs = JSON.parse(fs.readFileSync('.data/live-logs/session-*.json'));

// Find all requests
const requests = logs.logs.filter(l => l.type === 'OUTGOING_REQUEST');
console.log(`Total requests: ${requests.length}`);

// Calculate average action duration
const actions = logs.logs.filter(l => l.type === 'ACTION_EXECUTION');
const avgDuration = actions.reduce((sum, a) => sum + a.result.duration, 0) / actions.length;
console.log(`Average action duration: ${avgDuration}ms`);
```

### Monitor logs in real-time
```bash
# Watch logs as they're created
tail -f $(ls -t .data/live-logs/*-readable.txt | head -1)

# Or JSON format
tail -f $(ls -t .data/live-logs/*-complete.json | head -1) | jq .
```

---

## Privacy & Storage

- Logs contain full user input, model prompts, and DOM content
- **Keep logs private** - they may contain sensitive information
- **Logs are NOT uploaded** anywhere by default
- **Store securely** - use `.gitignore` for `.data/` directory
- **Retention**: Keep for debugging, delete when no longer needed

---

## Next Steps

1. **Run npm start** and use the UI
2. **Ask Adion** to do something (open website, send message, etc.)
3. **Wait for completion** and check the logs in `.data/live-logs/`
4. **Review the JSON/readable formats** to understand what happened
5. **Use logs to debug** any issues or understand model behavior

For questions or issues, refer to the main README.md or check the logs for detailed traces of what went wrong.

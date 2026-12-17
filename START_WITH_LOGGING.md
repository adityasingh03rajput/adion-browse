# Start Adion Browse with Live Logging

## For Windows (PowerShell or CMD):

### Option 1: Simple Start
```bash
npm start
```

The logger will automatically initialize and start capturing logs.

### Option 2: Monitor Logs in Real-Time (requires PowerShell)
Open **two terminal windows**:

**Terminal 1** - Start the app:
```powershell
npm start
```

**Terminal 2** - Watch logs:
```powershell
# Watch the most recent readable log
Get-Item .data\live-logs\*-readable.txt | Sort-Object LastWriteTime -Descending | Select-Object -First 1 | % { Get-Content $_ -Wait }
```

---

## For macOS/Linux:

### Option 1: Simple Start
```bash
npm start
```

### Option 2: Monitor Logs in Real-Time
Open **two terminal windows**:

**Terminal 1** - Start the app:
```bash
npm start
```

**Terminal 2** - Watch logs:
```bash
# Watch the most recent readable log in real-time
tail -f $(ls -t .data/live-logs/*-readable.txt | head -1)
```

---

## What to Do Next:

### 1. Wait for Adion Browse to Launch
You'll see the browser window open with Adion's interface ready.

### 2. Use the "Ask Adion" Feature
Click the **"Ask Adion"** button (bottom right) to open the side panel.

### 3. Try a Task
Ask Adion to do something like:
- **"Open WhatsApp Web and send Hi to Pranav"**
- **"Search for Python libraries on GitHub"**
- **"Navigate to Canva and open a recent project"**
- **"Check the weather in London"**

### 4. Watch the Logs
In the second terminal (if you opened one), you'll see:
- User input captured
- Model queries and responses
- Each action being executed
- Verification results
- Final completion status

### 5. Review Complete Logs
After the task completes, check `.data/live-logs/`:

```bash
# List all sessions
ls -la .data/live-logs/

# View the most recent readable log
cat $(ls -t .data/live-logs/*-readable.txt | head -1)

# Or view the JSON (for detailed analysis)
cat $(ls -t .data/live-logs/*-complete.json | head -1) | jq .
```

---

## Understanding the Real-Time Output

As your task executes, you'll see real-time color-coded logs:

**🔵 Cyan** - User input from UI
```
[USER INPUT] 10:47:25 Open WhatsApp Web and send Hi to Pranav
  → Input from ui
```

**🟡 Yellow** - Model request being sent
```
[REQUEST #1] 10:47:25 Task: Query claude-3-sonnet
  → Model: claude-3-sonnet-20240229
  → Prompt (first 100 chars): Open WhatsApp Web and send Hi...
```

**🟢 Green** - Model response received
```
[RESPONSE #1] 10:47:28 Latency: 3250ms
  → Provider: anthropic
  → Tokens: 150 in, 234 out
  → Status: ✓ SUCCESS
  → Content (first 100 chars): I'll navigate to WhatsApp Web...
```

**🟢 Green** - Action executed successfully
```
[ACTION #1] 10:47:28 ✓ NAVIGATE
  → Params: {"url":"https://web.whatsapp.com"}
  → Duration: 2100ms
```

**🔵 Blue** - DOM state changed
```
[DOM CHANGE] 10:47:30 Page navigated
  → URL: about:blank → https://web.whatsapp.com
  → Title: Google → WhatsApp Web
  → Elements: 0 → 148
```

**🟢 Green** - Verification passed
```
[VERIFICATION #1] 10:47:30 ✓ NAVIGATE state change verification
  → Result: SUCCESS
  → Expected: Page state should change after action
  → Actual: State changed (hash different)
```

**🔴 Red** - Error occurred
```
[ERROR] 10:47:45 Element not found: Send button
  → Stack: at attemptVisionClick...
```

---

## Example Session Output

Here's what a typical session looks like:

```
════════════════════════════════════════════════════════════════════════════════
[LIVE LOGGER] Session started: session-1702492845123-abc123
[LIVE LOGGER] Log directory: .data/live-logs
════════════════════════════════════════════════════════════════════════════════

[USER INPUT] 10:47:25 Open WhatsApp Web and send Hi to Pranav
  → Input from ui

[REQUEST #1] 10:47:25 Task: Query claude-3-sonnet
  → Model: claude-3-sonnet-20240229
  → Prompt (first 100 chars): Open WhatsApp Web and send Hi to Pranav...

[RESPONSE #1] 10:47:28 Latency: 3250ms
  → Provider: anthropic
  → Tokens: 150 in, 234 out
  → Status: ✓ SUCCESS
  → Content (first 100 chars): I'll navigate to WhatsApp Web and send the message...

[ACTION #1] 10:47:28 ✓ NAVIGATE
  → Params: {"url":"https://web.whatsapp.com"}
  → Duration: 2100ms

[VERIFICATION #1] 10:47:30 ✓ NAVIGATE state change verification
  → Result: SUCCESS
  → Expected: Page state should change after action
  → Actual: State changed (hash different)

[ACTION #2] 10:47:30 ✓ CLICK_SELECTOR
  → Params: {"selector":"14"}
  → Duration: 450ms

[VERIFICATION #2] 10:47:31 ✓ CLICK_SELECTOR state change verification
  → Result: SUCCESS
  → Expected: Page state should change after action
  → Actual: State changed (hash different)

[ACTION #3] 10:47:31 ✓ INPUT_TEXT
  → Params: {"selector":"82","text":"Hi Pranav","enter":true}
  → Duration: 1200ms

[VERIFICATION #3] 10:47:32 ✓ INPUT_TEXT state change verification
  → Result: SUCCESS
  → Expected: Page state should change after action
  → Actual: State changed (hash different)

[TASK COMPLETION] 10:47:35 ✓ Open WhatsApp Web and send Hi to Pranav
  → Result: SUCCESS
  → Duration: 10.21s
  → Requests: 1, Actions: 3, Verifications: 3
```

---

## Analyzing the Logs

### Quick Stats
```bash
# Get basic statistics
cat .data/live-logs/session-*.json | jq '.statistics'

# Output:
# {
#   "totalLogs": 42,
#   "requestCount": 1,
#   "actionCount": 3,
#   "verificationCount": 3,
#   "errorCount": 0,
#   "durationSeconds": 10.21
# }
```

### Find Specific Events
```bash
# All actions that failed
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "ACTION_EXECUTION" and .result.success == false)'

# All verifications that failed
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "VERIFICATION" and .result == "FAILED")'

# Model latencies
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "INCOMING_RESPONSE") | .latency'
```

### Understand Model Thinking
```bash
# See what the model decided to do
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "INCOMING_RESPONSE") | .response.content'
```

---

## Troubleshooting

### "Logger not ready"
- Wait a few seconds after app starts
- Check that `.data/live-logs/` directory exists
- Verify logger in browser console: `console.log(window.liveLogger)`

### "No log files created"
- Make sure task actually completes (wait a few seconds)
- Check `.data/live-logs/` directory exists
- Review browser console for errors
- Verify logger initialization: `window.liveLogger` should exist

### "Logs are empty or incomplete"
- Task may still be running
- Check if there's an error in the browser console
- Try a simple task first: "Open Google"

### "Session ID not found in filename"
- It's a random UUID - look for `session-*.json` files
- Use `ls -lat .data/live-logs/` to sort by time

---

## Full Workflow Example

### Step 1: Open Two Terminals

**Terminal 1:**
```bash
npm start
```

**Terminal 2** (PowerShell):
```powershell
Get-Item .data\live-logs\*-readable.txt | Sort-Object LastWriteTime -Descending | Select-Object -First 1 | % { Get-Content $_ -Wait }
```

Or (Bash):
```bash
tail -f $(ls -t .data/live-logs/*-readable.txt | head -1)
```

### Step 2: Wait for App to Launch (30-60 seconds)

### Step 3: Click "Ask Adion" in the Browser

### Step 4: Type Your Task
```
"Open WhatsApp Web and send Hi Pranav to Pranav"
```

### Step 5: Press Enter or Click Send

### Step 6: Watch Terminal 2
You'll see real-time logs as each step executes.

### Step 7: Wait for Completion
Task should complete in 10-30 seconds.

### Step 8: Review the Logs
Terminal 2 will show the complete execution trace. When app closes, check:
```bash
# View complete logs
cat .data/live-logs/session-*-readable.txt | less

# Or JSON for analysis
cat .data/live-logs/session-*-complete.json | jq . | less
```

---

## For Deep Analysis

If you want to understand what the AI model decided:

```bash
# Extract model responses
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "INCOMING_RESPONSE") | {model: .response.model, latency: .latency, thought: .response.content}'

# Count actions by type
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "ACTION_EXECUTION") | .action.type' | sort | uniq -c

# Find execution times for each action
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "ACTION_EXECUTION") | {type: .action.type, duration: .result.duration}'
```

---

## Key Points

✅ **Automatic logging** - no config needed  
✅ **Real-time output** - watch logs as they happen  
✅ **Complete transparency** - every step captured  
✅ **Machine-readable JSON** - easy to analyze  
✅ **Human-readable text** - easy to review  
✅ **Persistent storage** - logs saved to disk  
✅ **No sensitive data upload** - all local  

---

## Questions?

Refer to `LIVE_LOGGING_GUIDE.md` for detailed documentation on:
- Log format and structure
- All log entry types
- How to query logs
- Advanced analysis techniques
- Troubleshooting common issues

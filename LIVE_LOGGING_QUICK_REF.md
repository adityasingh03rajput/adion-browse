# Live Logging - Quick Reference

## Start the App
```bash
npm start
```
Logger initializes automatically. No config needed.

---

## Use Adion
1. Click **"Ask Adion"** (bottom-right)
2. Type a task: `"Open WhatsApp Web and send Hi to Pranav"`
3. Press Enter or click Send
4. Watch the logs appear in real-time
5. Wait for task to complete

---

## Monitor Logs Real-Time

### PowerShell
```powershell
# Terminal 1
npm start

# Terminal 2
Get-Item .data\live-logs\*-readable.txt | Sort-Object LastWriteTime -Descending | Select-Object -First 1 | % { Get-Content $_ -Wait }
```

### Bash/macOS/Linux
```bash
# Terminal 1
npm start

# Terminal 2
tail -f $(ls -t .data/live-logs/*-readable.txt | head -1)
```

---

## View Completed Logs

### List all sessions
```bash
ls -la .data/live-logs/
# or on Windows
Get-ChildItem .data\live-logs\
```

### Read readable format
```bash
cat .data/live-logs/session-*-readable.txt
# or view the most recent
cat $(ls -t .data/live-logs/*-readable.txt | head -1)
```

### Read JSON format (for analysis)
```bash
cat .data/live-logs/session-*-complete.json | jq .
# or just view stats
cat $(ls -t .data/live-logs/*.json | head -1) | jq '.statistics'
```

---

## Console Output Colors

| Color | Meaning |
|-------|---------|
| 🔵 Cyan | User input from UI |
| 🟡 Yellow | Model request being sent |
| 🟢 Green | Model response received / Action succeeded / Verification passed |
| 🔵 Blue | DOM state changed |
| 🔴 Red | Error occurred |

---

## Log Entry Types

| Type | Meaning |
|------|---------|
| USER_INPUT | User submitted a task |
| OUTGOING_REQUEST | Task sent to AI model |
| INCOMING_RESPONSE | AI model responded with plan |
| ACTION_EXECUTION | Browser/desktop action executed |
| VERIFICATION | Checked if action succeeded |
| TASK_COMPLETION | Task finished (success/failed) |
| ERROR | Exception occurred |

---

## Key Statistics

```bash
# Get quick stats
cat .data/live-logs/session-*.json | jq '.statistics'

# Output shows:
# - totalLogs: Total entries in this session
# - requestCount: Times AI was asked
# - actionCount: Browser actions taken
# - verificationCount: Verifications run
# - errorCount: Errors encountered
# - durationSeconds: Total task time
```

---

## Find Issues

### Failed actions
```bash
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "ACTION_EXECUTION" and .result.success == false)'
```

### Failed verifications
```bash
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "VERIFICATION" and .result == "FAILED")'
```

### Errors
```bash
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "ERROR")'
```

### Model latencies
```bash
cat .data/live-logs/session-*.json | jq '.logs[] | select(.type == "INCOMING_RESPONSE") | .latency'
```

---

## Example Output

```
════════════════════════════════════════════════════════════════════════════════
[LIVE LOGGER] Session started: session-1702492845123-abc123
════════════════════════════════════════════════════════════════════════════════

[USER INPUT] 10:47:25 Open WhatsApp and send Hi to Pranav
  → Input from side-panel

[REQUEST #1] 10:47:25 Task: Query claude-3-sonnet
  → Model: claude-3-sonnet-20240229

[RESPONSE #1] 10:47:28 Latency: 3250ms
  → Provider: anthropic
  → Tokens: 150 in, 234 out
  → Status: ✓ SUCCESS

[ACTION #1] 10:47:28 ✓ NAVIGATE
  → Params: {"url":"https://web.whatsapp.com"}
  → Duration: 2100ms

[VERIFICATION #1] 10:47:30 ✓ NAVIGATE state change
  → Result: SUCCESS

[TASK COMPLETION] 10:47:35 ✓ Open WhatsApp and send Hi to Pranav
  → Result: SUCCESS
  → Duration: 10.21s
  → Requests: 1, Actions: 1, Verifications: 1
```

---

## Analyze with jq

```bash
# Session summary
jq '.statistics' .data/live-logs/session-*.json

# All requests and responses
jq '.logs[] | select(.type | contains("REQUEST") or contains("RESPONSE"))' .data/live-logs/session-*.json

# Action timeline
jq '.logs[] | select(.type == "ACTION_EXECUTION") | {action: .action.type, duration: .result.duration}' .data/live-logs/session-*.json

# Count action types
jq '.logs[] | select(.type == "ACTION_EXECUTION") | .action.type' .data/live-logs/session-*.json | sort | uniq -c

# Average action duration
jq '[.logs[] | select(.type == "ACTION_EXECUTION") | .result.duration] | add / length' .data/live-logs/session-*.json
```

---

## Files Reference

| File | Purpose |
|------|---------|
| `START_WITH_LOGGING.md` | Step-by-step quick start |
| `LIVE_LOGGING_GUIDE.md` | Complete documentation |
| `LIVE_LOGGING_INTEGRATION_SUMMARY.md` | Technical integration details |
| `.data/live-logs/session-*-readable.txt` | Human-readable logs |
| `.data/live-logs/session-*-complete.json` | Machine-readable logs |

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Logs not created | Wait 10+ seconds for first task to complete |
| Logger not ready | Check `window.liveLogger` in browser console |
| Empty logs | Verify `.data/live-logs/` exists, check for errors |
| Incomplete logs | Task may still be running, check browser for errors |
| Slow performance | Normal - logging adds ~100-200ms per action |

---

## Important

✅ Logs are **local only** - never uploaded  
✅ Logs are **persistent** - saved to disk  
✅ Logs contain **sensitive data** - keep private  
✅ Logs can be **deleted manually** - `rm .data/live-logs/*`  
✅ Logging is **automatic** - no config needed  

---

## Full Documentation

For complete details, see:
- `LIVE_LOGGING_GUIDE.md` - Comprehensive guide
- `START_WITH_LOGGING.md` - Quick start with examples
- `LIVE_LOGGING_INTEGRATION_SUMMARY.md` - Technical details

---

## Common Tasks

### I want to see what happened during my task
```bash
cat $(ls -t .data/live-logs/*-readable.txt | head -1) | less
```

### I want to find why something failed
```bash
cat $(ls -t .data/live-logs/*.json | head -1) | jq '.logs[] | select(.type == "ACTION_EXECUTION" and .result.success == false)'
```

### I want to know how fast the AI responds
```bash
cat $(ls -t .data/live-logs/*.json | head -1) | jq '.logs[] | select(.type == "INCOMING_RESPONSE") | {model: .response.model, latency_ms: .latency}'
```

### I want to count how many actions were taken
```bash
cat $(ls -t .data/live-logs/*.json | head -1) | jq '[.logs[] | select(.type == "ACTION_EXECUTION")] | length'
```

### I want to delete old logs
```bash
rm .data/live-logs/session-* 
# Keep at least the most recent one for reference
```

---

## Success! 🎉

You now have complete transparency into Adion Browse's autonomous execution. Every decision the AI makes, every action it takes, and every result it gets is captured and logged.

**Next Steps:**
1. Run `npm start`
2. Ask Adion to do something
3. Watch the logs
4. Review the results

Enjoy the full visibility into your autonomous browser agent!

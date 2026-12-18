const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const JarvisSession = require('../src/control-plane/jarvisSession');
const AgentRuntime = require('../src/control-plane/agentRuntime');
const STTEngine = require('../src/control-plane/sttEngine');

function loudChunk() {
  const chunk = Buffer.alloc(2730);
  for (let i = 0; i < chunk.length; i += 2) {
    chunk.writeInt16LE(12000, i);
  }
  return chunk;
}

async function wait(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function runTests() {
  console.log('=== TEST SUITE: LIVE VOICE CAPTIONS & SESSION PERFORMANCE ===\n');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'adion-livevoice-test-'));
  const originalCwd = process.cwd();
  const runtimes = [];

  try {
    process.chdir(tmpRoot);

    // A successful preferred-local Whisper response must be returned directly,
    // not rejected by the fallback guard as if no provider had responded.
    const localStt = new STTEngine({ preferLocal: true });
    let localSttCalls = 0;
    localStt.queryLocalWhisper = async () => {
      localSttCalls++;
      return "I can't go.";
    };
    const localTranscript = await localStt.transcribePCM(Buffer.alloc(4096));
    assert.strictEqual(localTranscript, "I can't go.");
    assert.strictEqual(localSttCalls, 1, 'A preferred-local transcript should not trigger a duplicate fallback request');
    console.log('  ✔ Preferred-local Whisper transcript is returned without a false provider-unavailable error.');

    // Jarvis persistence must be debounced: a turn returns before the full
    // session file is rewritten, then an explicit/immediate flush persists it.
    const jarvis = new JarvisSession(tmpRoot);
    jarvis.addTurn('remember this', 'noted', { url: 'adion://newtab', title: 'New Tab' });
    assert.strictEqual(fs.existsSync(jarvis.jarvisFilePath), false, 'Jarvis addTurn must not synchronously rewrite the session file');
    jarvis.flushToFile({ immediate: true });
    const saved = JSON.parse(fs.readFileSync(jarvis.jarvisFilePath, 'utf8'));
    assert.strictEqual(saved.totalInteractions, 1);
    assert.strictEqual(saved.conversationHistory[0].user, 'remember this');
    console.log('  ✔ Jarvis session writes are debounced and atomically persisted.');

    const runtime = new AgentRuntime(null, null, null, null, null, null, null);
    runtimes.push(runtime);

    runtime.startAudioSession('convo');
    assert.strictEqual(runtime.audioSession.pauseMs, 700, 'Conversation mode needs a natural-pause endpoint');

    const captionCalls = [];
    runtime.stt = {
      async transcribePCM(pcm) {
        captionCalls.push(pcm.length);
        return `live caption ${captionCalls.length}`;
      }
    };

    const partials = [];
    runtime.on('transcript-partial', (data) => partials.push(data));

    const chunk = loudChunk();
    for (let i = 0; i < 8; i++) runtime.processAudioStreamChunk(chunk);
    await wait(30);

    assert.ok(captionCalls.length >= 1, 'Expected a live-caption transcription while speech is active');
    assert.ok(partials.some((p) => p.source === 'active' && p.text.startsWith('live caption')), 'Expected an active-session partial caption event');
    console.log('  ✔ Active utterance emits interim captions before endpointing.');

    // Speech captured while a prior command is still processing gets the same
    // live-caption treatment through the pending-audio lane.
    runtime.resetLiveCaptions();
    runtime.audioSession.active = false;
    for (let i = 0; i < 8; i++) runtime.processAudioStreamChunk(chunk);
    await wait(30);

    assert.ok(partials.some((p) => p.source === 'pending'), 'Expected a pending-session partial caption event');
    console.log('  ✔ Pending/queued utterance also emits interim captions.');

    // Rapid identical utterances (VAD/STT duplicates while busy) dispatch once.
    const dispatched = [];
    runtime.processCommand = async (text) => { dispatched.push(text); return { success: true }; };
    runtime.convoState.lastCommandText = '';
    runtime.convoState.lastCommandAt = 0;
    await runtime.dispatchConvoText('close all tabs', 'test');
    await runtime.dispatchConvoText('Close all tabs.', 'test');
    assert.strictEqual(dispatched.length, 1, 'Expected rapid duplicate utterance to be ignored');
    assert.strictEqual(dispatched[0], 'close all tabs');
    console.log('  ✔ Rapid duplicate voice commands are deduplicated.');

    console.log('\n✅ LIVE VOICE CAPTION TESTS PASSED.');
  } finally {
    for (const runtime of runtimes) {
      if (runtime.skillManager && typeof runtime.skillManager.destroy === 'function') {
        runtime.skillManager.destroy();
      }
    }
    process.chdir(originalCwd);
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});

'use strict';

const assert = require('assert');
const { classifyEndpoint, buildCapabilityCards, buildRecentHistoryEntries } = require('../src/shared/capabilitySummary');

function getCard(cards, id) {
  const card = cards.find((item) => item.id === id);
  assert.ok(card, `Expected a ${id} capability card`);
  return card;
}

function runTests() {
  console.log('--- Running Capability Summary & Privacy Tests ---');

  const localEndpoints = [
    'http://localhost:11434/v1?token=never-show-this',
    'http://127.24.5.6:8080/inference',
    'http://[::1]:11434/api'
  ];
  for (const endpoint of localEndpoints) {
    const classified = classifyEndpoint(endpoint);
    assert.strictEqual(classified.kind, 'local', `${endpoint} should be treated as loopback`);
    assert.ok(!classified.label.includes('token'));
    assert.ok(!classified.label.includes('never-show-this'));
    assert.ok(!classified.label.includes('/v1'));
  }

  const publicEndpoint = classifyEndpoint('https://user:secret@api.example.test/v1/chat?key=must-not-leak');
  assert.strictEqual(publicEndpoint.kind, 'network');
  assert.match(publicEndpoint.label, /api\.example\.test/);
  assert.ok(!publicEndpoint.label.includes('secret'));
  assert.ok(!publicEndpoint.label.includes('must-not-leak'));
  assert.strictEqual(classifyEndpoint('file:///tmp/model').kind, 'unknown');
  assert.strictEqual(classifyEndpoint('not a URL').kind, 'unknown');

  const historySummary = buildRecentHistoryEntries({
    totalInteractions: 10,
    interactions: Array.from({ length: 10 }, (_, index) => ({
      timestamp: `2026-01-${String(index + 1).padStart(2, '0')}T12:00:00.000Z`,
      source: 'jarvis-chat',
      prompt: { raw: index === 9 ? 'x'.repeat(600) : `user turn ${index}` },
      response: { thought: 'PRIVATE INTERNAL THOUGHT', feedback: `reply ${index}`, status: 'success' }
    }))
  }, 3);
  assert.strictEqual(historySummary.totalInteractions, 10);
  assert.deepStrictEqual(historySummary.entries.map((entry) => entry.prompt), ['user turn 7', 'user turn 8', 'x'.repeat(500)]);
  assert.strictEqual(historySummary.entries[2].response, 'reply 9');
  assert.ok(!JSON.stringify(historySummary).includes('PRIVATE INTERNAL THOUGHT'));

  const cards = buildCapabilityCards({
    settings: {
      anySearchEnabled: true,
      useSavedMemories: true,
      preferLocalStt: true,
      pcControlEnabled: true
    },
    providersData: {
      mode: 'auto',
      activeProvider: 'local',
      providers: [{
        name: 'local',
        displayName: 'Local model',
        currentModel: 'llama-test',
        apiUrl: 'http://user:secret@127.24.5.6:11434/v1?token=should-not-render',
        isConfigured: true,
        isActive: true
      }]
    },
    manifest: [
      { id: 'browser', available: true, ready: true },
      { id: 'web-research', available: true, ready: true },
      { id: 'session-memory', available: true, ready: true }
    ],
    pageSharing: false,
    sharedTabCount: 0,
    sharedTabsTotal: 2,
    memories: [{ type: 'fact', text: 'A private note that must not appear in this summary.' }],
    localStt: { preferLocal: true, running: true, starting: false, healthy: true, cloudConfigured: true },
    terminal: { connected: false },
    desktop: { platform: 'win32', available: false },
    taskMode: { enabled: true, activeTask: { status: 'EXECUTING', goal: 'NEVER DISPLAY THIS TASK TEXT' } },
    mcp: { running: true, toolsCount: 17, port: 9224 },
    voiceTtsEnabled: true
  });

  const provider = getCard(cards, 'provider');
  assert.match(provider.status, /Loopback endpoint/);
  assert.match(provider.detail, /cannot verify whether the local service forwards/);
  assert.ok(!`${provider.status} ${provider.detail}`.includes('secret'));
  assert.ok(!`${provider.status} ${provider.detail}`.includes('should-not-render'));
  assert.match(provider.detail, /not automatically sent to a second model provider/);

  const pageContext = getCard(cards, 'page-context');
  assert.strictEqual(pageContext.status, 'Paused');
  assert.match(pageContext.detail, /URL and title may still accompany a model request/);
  const pageSharingOn = getCard(buildCapabilityCards({
    pageSharing: true,
    sharedTabCount: 1,
    sharedTabsTotal: 2
  }), 'page-context');
  assert.match(pageSharingOn.detail, /active tab can still be used as primary context even if it is not selected/);
  assert.match(pageSharingOn.detail, /URL and title may also accompany requests when sharing is paused/);

  const research = getCard(cards, 'web-research');
  assert.strictEqual(research.status, 'AnySearch enabled');
  assert.match(research.detail, /sanitized current query/);
  assert.match(research.detail, /search results may then be included/);
  const researchOptOutWins = getCard(buildCapabilityCards({
    settings: { anySearchEnabled: false },
    manifest: [{ id: 'web-research', available: true, ready: true }]
  }), 'web-research');
  assert.strictEqual(researchOptOutWins.status, 'Off');
  const researchManifestFallback = getCard(buildCapabilityCards({
    manifest: [{ id: 'web-research', available: true, ready: true }]
  }), 'web-research');
  assert.strictEqual(researchManifestFallback.status, 'AnySearch enabled');

  const memories = getCard(cards, 'saved-memories');
  assert.match(memories.status, /1 saved · included in Ask Jarvis/);
  assert.match(memories.detail, /plain JSON and are not encrypted/);
  assert.match(memories.detail, /up to 20 recent eligible notes/);
  assert.ok(!memories.detail.includes('A private note'));

  const speech = getCard(cards, 'speech-input');
  assert.strictEqual(speech.status, 'Local-first · responding');
  assert.match(speech.detail, /Groq cloud transcription can still be tried/);
  assert.match(speech.detail, /not a strict offline-only guarantee/);
  const speechPreferenceFromStatusApi = getCard(buildCapabilityCards({
    settings: { preferLocalStt: true },
    localStt: { preferLocal: false, healthy: true, cloudConfigured: true }
  }), 'speech-input');
  assert.strictEqual(speechPreferenceFromStatusApi.status, 'Cloud-first · Groq configured');

  const unavailableMemoryOptIn = getCard(buildCapabilityCards({
    settings: {},
    memories: []
  }), 'saved-memories');
  assert.strictEqual(unavailableMemoryOptIn.status, 'Status unavailable');

  const desktop = getCard(cards, 'desktop');
  assert.strictEqual(desktop.status, 'Enabled · unavailable');
  assert.match(desktop.detail, /consent checks/);

  const terminal = getCard(buildCapabilityCards({
    terminal: { connected: true, port: 4831 }
  }), 'terminal');
  assert.match(terminal.status, /Connected · loopback :4831/);
  assert.match(terminal.detail, /direct local calls to the bridge bypass that agent check/);

  const task = getCard(cards, 'tasks');
  assert.strictEqual(task.status, 'Task Mode · task in progress');
  assert.ok(!task.detail.includes('NEVER DISPLAY THIS TASK TEXT'));

  const mcp = getCard(cards, 'mcp');
  assert.match(mcp.status, /Running · 17 tools · :9224/);
  assert.match(mcp.detail, /0\.0\.0\.0 by default/);
  assert.match(mcp.detail, /no request-authentication check/);

  const sparse = buildCapabilityCards({});
  assert.ok(sparse.length >= 10);
  assert.ok(sparse.every((card) => typeof card.status === 'string' && card.status.length > 0));
  assert.strictEqual(getCard(sparse, 'provider').status, 'Status unavailable');
  assert.strictEqual(getCard(sparse, 'page-context').status, 'Status unavailable');

  console.log('✓ Endpoint classification, live states, privacy boundaries, and unavailable states verified');
}

runTests();

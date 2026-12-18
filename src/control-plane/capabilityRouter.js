'use strict';

const {
  isExplicitWebResearchRequest,
  isPotentialWebResearchRequest,
  shouldSearchForContext,
  shouldSearchAfterUncertainty
} = require('./anySearchPolicy');

const ROUTES = Object.freeze({
  ASSISTANT: 'assistant-chat',
  BROWSER: 'browser-automation',
  COMPUTER: 'local-computer',
  MEMORY: 'session-memory',
  RESEARCH: 'web-research'
});

const MEMORY_REQUEST = /\b(?:what\s+did\s+(?:i|we)\s+(?:ask|say|discuss|talk\s+about|mention)|what\s+(?:was|were)\s+(?:we|i)\s+(?:talking|discussing)\s+about|(?:our|my)\s+(?:previous|last|past)\s+(?:chat|conversation|session)|(?:show|search|look\s+through|recall)\s+(?:my|our|the)?\s*(?:chat|conversation|session)\s+history|(?:from|in)\s+(?:our|my)\s+(?:last|previous|past)\s+(?:chat|conversation|session)|what\s+do\s+you\s+remember\s+about\s+(?:me|my|our|the)|do\s+you\s+remember\s+(?:when|that|what))\b/i;
const BROWSER_ACTION = /^\s*(?:open|go\s+to|navigate|visit|click|tap|type|close|switch|reload|refresh|scroll|fill|submit|bookmark|download|upload|play|watch|inspect|select|press|search\s+(?:this\s+site|on\s+this\s+page)|find\s+on\s+this\s+page)\b/i;

const ROUTE_DESCRIPTIONS = Object.freeze({
  [ROUTES.ASSISTANT]: 'Answer or plan the request using the configured AI provider and context available in this turn.',
  [ROUTES.BROWSER]: 'Use the active browser tab and the existing grounded browser-action loop; do not repeat completed actions.',
  [ROUTES.COMPUTER]: 'Use local terminal or desktop controls only for an explicit computer-use request and existing safety checks.',
  [ROUTES.MEMORY]: 'Retrieve bounded local conversation history only because the user explicitly asked to recall it; do not send it to web search.',
  [ROUTES.RESEARCH]: 'Use the opt-in web-research path with only the current sanitized query; never send page text or conversation history.'
});

function isExplicitMemoryRequest(input) {
  return MEMORY_REQUEST.test(String(input || '').trim());
}

/**
 * Select the single primary route for a user request. This does not execute a
 * tool; it gives AgentRuntime and the planner one shared, auditable routing
 * decision while existing action-consent checks remain authoritative.
 */
function resolveCapabilityRoute(input, options = {}) {
  const text = String(input || '').trim();
  if (!text) return ROUTES.ASSISTANT;

  // Explicit recall is local-history work, not a web-research query.
  if (isExplicitMemoryRequest(text)) return ROUTES.MEMORY;
  if (options.isComputerUse === true) return ROUTES.COMPUTER;

  const source = String(options.source || '');
  const searchEnabled = options.anySearchEnabled === true;
  const pageContext = options.pageContext || {};
  if (
    source === 'jarvis-chat' && searchEnabled && isPotentialWebResearchRequest(text) &&
    (isExplicitWebResearchRequest(text) || shouldSearchForContext(text, pageContext) || shouldSearchAfterUncertainty(text))
  ) {
    return ROUTES.RESEARCH;
  }

  if (BROWSER_ACTION.test(text)) return ROUTES.BROWSER;
  return ROUTES.ASSISTANT;
}

function buildCapabilityManifest(status = {}) {
  const terminalReady = status.terminalConnected === true;
  return [
    {
      id: 'browser',
      available: status.browserAvailable !== false,
      ready: status.browserReady !== false,
      description: 'Grounded navigation and interaction with the active browser tab.'
    },
    {
      id: 'web-research',
      available: status.webResearchEnabled === true,
      ready: status.webResearchEnabled === true,
      description: ROUTE_DESCRIPTIONS[ROUTES.RESEARCH]
    },
    {
      id: 'terminal',
      available: status.terminalAvailable === true,
      ready: terminalReady,
      description: ROUTE_DESCRIPTIONS[ROUTES.COMPUTER]
    },
    {
      id: 'desktop',
      available: status.desktopAvailable === true,
      ready: status.desktopAvailable === true,
      description: 'User-authorized desktop controls, subject to action consent and platform support.'
    },
    {
      id: 'session-memory',
      available: status.sessionMemoryAvailable === true,
      ready: status.sessionMemoryAvailable === true,
      description: ROUTE_DESCRIPTIONS[ROUTES.MEMORY]
    }
  ];
}

module.exports = {
  ROUTES,
  ROUTE_DESCRIPTIONS,
  isExplicitMemoryRequest,
  resolveCapabilityRoute,
  buildCapabilityManifest
};

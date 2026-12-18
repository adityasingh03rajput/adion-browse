(function attachCapabilitySummary(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AdionCapabilitySummary = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null), function createCapabilitySummary() {
  'use strict';

  function text(value, maxLength = 180) {
    return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
  }

  function asObject(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  function classifyEndpoint(apiUrl) {
    const value = text(apiUrl, 4096);
    if (!value) return { kind: 'unknown', label: 'Destination not verified', host: '', protocol: '' };

    let url;
    try {
      url = new URL(value);
    } catch (_) {
      return { kind: 'unknown', label: 'Destination not verified', host: '', protocol: '' };
    }

    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) {
      return { kind: 'unknown', label: 'Destination not verified', host: '', protocol: '' };
    }

    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
    const ipv4Parts = hostname.split('.');
    const isIpv4Loopback = ipv4Parts.length === 4 && ipv4Parts.every((part) => /^\d{1,3}$/.test(part)) &&
      ipv4Parts.map(Number).every((part) => part >= 0 && part <= 255) && Number(ipv4Parts[0]) === 127;
    const isLoopback = hostname === 'localhost' || hostname.endsWith('.localhost') ||
      hostname === '::1' || hostname === '0:0:0:0:0:0:0:1' || isIpv4Loopback;
    const displayHost = hostname.includes(':') ? `[${hostname}]` : hostname;
    const host = `${displayHost}${url.port ? `:${url.port}` : ''}`;
    const kind = isLoopback ? 'local' : 'network';
    const prefix = isLoopback ? 'Loopback endpoint' : 'Non-loopback endpoint';

    return {
      kind,
      label: `${prefix} · ${host}`,
      host,
      protocol: url.protocol
    };
  }

  function findCapability(manifest, id) {
    return Array.isArray(manifest) ? (manifest.find((item) => item && item.id === id) || null) : null;
  }

  function unavailableCard(id, title, detail) {
    return { id, title, status: 'Status unavailable', tone: 'warning', detail };
  }

  function buildRecentHistoryEntries(history, limit = 8) {
    const data = asObject(history);
    const interactions = Array.isArray(data.interactions) ? data.interactions : [];
    const maxEntries = Number.isSafeInteger(limit) ? Math.max(1, Math.min(limit, 20)) : 8;
    const entries = interactions.slice(-maxEntries).map((item) => {
      const record = asObject(item);
      const prompt = asObject(record.prompt);
      const response = asObject(record.response);
      const status = text(response.status, 40).toLowerCase();
      return {
        timestamp: text(record.timestamp, 64),
        source: text(record.source, 32),
        prompt: text(prompt.transcription || prompt.raw, 500),
        response: text(response.feedback, 500),
        status: ['success', 'failed', 'error', 'aborted'].includes(status) ? status : ''
      };
    }).filter((entry) => entry.prompt || entry.response);
    const reportedTotal = Number.isSafeInteger(data.totalInteractions) ? data.totalInteractions : interactions.length;

    return {
      entries,
      totalInteractions: Math.max(0, interactions.length, reportedTotal)
    };
  }

  function buildCapabilityCards(snapshot = {}) {
    snapshot = asObject(snapshot);
    const settings = asObject(snapshot.settings);
    const providersData = asObject(snapshot.providersData);
    const providers = Array.isArray(providersData.providers) ? providersData.providers : [];
    const activeProviderName = text(providersData.activeProvider, 80);
    const provider = providers.find((item) => item && item.name === activeProviderName) ||
      providers.find((item) => item && item.isActive === true) || null;
    const manifest = Array.isArray(snapshot.manifest) ? snapshot.manifest : null;
    const browser = findCapability(manifest, 'browser');
    const webResearch = findCapability(manifest, 'web-research');
    const sessionMemory = findCapability(manifest, 'session-memory');
    const terminal = snapshot.terminal && typeof snapshot.terminal === 'object' ? snapshot.terminal : null;
    const desktop = snapshot.desktop && typeof snapshot.desktop === 'object' ? snapshot.desktop : null;
    const taskMode = snapshot.taskMode && typeof snapshot.taskMode === 'object' ? snapshot.taskMode : null;
    const localStt = snapshot.localStt && typeof snapshot.localStt === 'object' ? snapshot.localStt : null;
    const mcp = snapshot.mcp && typeof snapshot.mcp === 'object' ? snapshot.mcp : null;
    const memories = Array.isArray(snapshot.memories) ? snapshot.memories : null;
    const cards = [];

    if (!snapshot.providersData || !provider) {
      cards.push(unavailableCard(
        'provider',
        'AI provider & destination',
        'The active provider could not be resolved. Check AI Model settings before sending information; treat the destination as potentially remote.'
      ));
    } else {
      const providerName = text(provider.displayName || provider.name, 120) || 'Selected provider';
      const modelName = text(provider.currentModel, 100);
      const endpoint = classifyEndpoint(provider.apiUrl);
      const mode = text(providersData.mode, 50).toLowerCase();
      const selection = mode === 'auto'
        ? `Auto mode currently resolves to ${providerName}.`
        : `${providerName} is the active provider.`;
      const model = modelName ? ` Model: ${modelName}.` : '';
      const failureNote = ' A failed request is not automatically sent to a second model provider.';

      if (provider.isConfigured === false) {
        cards.push({
          id: 'provider',
          title: 'AI provider & destination',
          status: 'Setup required',
          tone: 'warning',
          detail: `${selection}${model} This provider is not configured, so model requests cannot complete until it is set up.${failureNote}`
        });
      } else if (endpoint.kind === 'local') {
        cards.push({
          id: 'provider',
          title: 'AI provider & destination',
          status: endpoint.label,
          tone: 'local',
          detail: `${selection}${model} Model requests are addressed to this loopback endpoint. Adion cannot verify whether the local service forwards prompts elsewhere.${failureNote}`
        });
      } else if (endpoint.kind === 'network') {
        const transportNote = endpoint.protocol === 'http:'
          ? ' This endpoint uses plain HTTP, which does not encrypt traffic in transit.'
          : ' HTTPS protects transport to the endpoint, but does not determine the service’s retention or training policy.';
        cards.push({
          id: 'provider',
          title: 'AI provider & destination',
          status: endpoint.label,
          tone: endpoint.protocol === 'http:' ? 'warning' : 'network',
          detail: `${selection}${model} This is not a loopback address; the host could be on your LAN or the public internet. Adion cannot verify who operates it or how prompts are handled.${transportNote}${failureNote}`
        });
      } else {
        cards.push({
          id: 'provider',
          title: 'AI provider & destination',
          status: 'Destination not verified',
          tone: 'warning',
          detail: `${selection}${model} The configured URL could not be classified. Treat it as potentially remote and review it in AI Model settings.${failureNote}`
        });
      }
    }

    if (typeof snapshot.pageSharing === 'boolean') {
      const sharedCount = Number.isFinite(snapshot.sharedTabCount) ? Math.max(0, snapshot.sharedTabCount) : null;
      const totalTabs = Number.isFinite(snapshot.sharedTabsTotal) ? Math.max(0, snapshot.sharedTabsTotal) : null;
      const countLabel = sharedCount === null
        ? ''
        : totalTabs === 0
          ? ' · no tabs open'
          : totalTabs === null
            ? ` · ${sharedCount} tab${sharedCount === 1 ? '' : 's'} selected`
            : ` · ${sharedCount} of ${totalTabs} tab${totalTabs === 1 ? '' : 's'} selected`;
      cards.push({
        id: 'page-context',
        title: 'Page context sharing',
        status: snapshot.pageSharing ? `On${countLabel}` : 'Paused',
        tone: snapshot.pageSharing ? 'enabled' : 'neutral',
        detail: snapshot.pageSharing
          ? 'When on, extracted page details from selected tabs may be added to model requests sent to the active AI provider. The active tab can still be used as primary context even if it is not selected. Its URL and title may also accompany requests when sharing is paused; the selected-tab count reflects the current UI selection.'
          : 'Pausing stops page-content extraction. The active tab URL and title may still accompany a model request, so this is not a guarantee that no page-derived metadata leaves the app.'
      });
    } else {
      cards.push(unavailableCard('page-context', 'Page context sharing', 'The current sharing toggle state could not be read.'));
    }

    // The runtime manifest derives both web-research flags directly from the
    // explicit AnySearch opt-in. Prefer the live setting when available.
    const manifestWebResearchEnabled = webResearch && typeof webResearch.ready === 'boolean'
      ? webResearch.ready
      : webResearch && typeof webResearch.available === 'boolean'
        ? webResearch.available
        : null;
    const webResearchEnabled = typeof settings.anySearchEnabled === 'boolean'
      ? settings.anySearchEnabled
      : manifestWebResearchEnabled;
    if (webResearchEnabled === null) {
      cards.push(unavailableCard(
        'web-research',
        'Optional web research',
        'Adion could not read the AnySearch opt-in state.'
      ));
    } else {
      cards.push({
        id: 'web-research',
        title: 'Optional web research',
        status: webResearchEnabled ? 'AnySearch enabled' : 'Off',
        tone: webResearchEnabled ? 'enabled' : 'neutral',
        detail: webResearchEnabled
          ? 'Eligible Ask Jarvis questions may send the sanitized current query to the hosted AnySearch service. Page text and chat history are not sent to that search path; returned search results may then be included in a prompt to the active AI provider.'
          : 'AnySearch is off, so Adion will not use its optional web-research path. Ordinary model requests still use the active provider shown above.'
      });
    }

    const preferLocalStt = localStt && typeof localStt.preferLocal === 'boolean'
      ? localStt.preferLocal
      : typeof settings.preferLocalStt === 'boolean' ? settings.preferLocalStt : null;
    if (preferLocalStt === null || !localStt) {
      cards.push(unavailableCard(
        'speech-input',
        'Voice transcription',
        'The local Whisper status or speech preference could not be read.'
      ));
    } else {
      const localReady = localStt.healthy === true;
      const cloudReady = localStt.cloudConfigured === true;
      let status;
      let tone;
      if (preferLocalStt) {
        status = localReady
          ? 'Local-first · responding'
          : localStt.starting === true
            ? 'Local-first · starting'
            : cloudReady
              ? 'Local-first · cloud fallback configured'
              : 'Local-first · no service ready';
        tone = localReady ? 'local' : 'warning';
      } else {
        status = cloudReady
          ? 'Cloud-first · Groq configured'
          : localReady
            ? 'Local fallback responding'
            : 'No transcription service ready';
        tone = cloudReady ? 'network' : localReady ? 'local' : 'warning';
      }
      cards.push({
        id: 'speech-input',
        title: 'Voice transcription',
        status,
        tone,
        detail: `${preferLocalStt
          ? 'Loopback Whisper is tried first. If it is unavailable or returns no text, Groq cloud transcription can still be tried when configured.'
          : 'Groq cloud transcription is tried first when configured; local Whisper may be tried afterward.'} Local Whisper is a loopback service, but Adion cannot verify whether that service forwards audio. This preference is not a strict offline-only guarantee.`
      });
    }

    if (typeof snapshot.voiceTtsEnabled === 'boolean') {
      cards.push({
        id: 'speech-output',
        title: 'Spoken replies',
        status: snapshot.voiceTtsEnabled ? 'Enabled' : 'Off',
        tone: snapshot.voiceTtsEnabled ? 'enabled' : 'neutral',
        detail: 'When enabled, final replies are read using the browser/operating-system speech synthesis service. The available voice and its processing behavior depend on that system service.'
      });
    } else {
      cards.push(unavailableCard('speech-output', 'Spoken replies', 'The spoken-reply preference could not be read.'));
    }

    if (memories && typeof settings.useSavedMemories === 'boolean') {
      const enabled = settings.useSavedMemories;
      cards.push({
        id: 'saved-memories',
        title: 'Saved memories',
        status: `${memories.length} saved · ${enabled ? 'included in Ask Jarvis' : 'not sent'}`,
        tone: enabled ? 'enabled' : 'neutral',
        detail: `Saved notes are stored in the local .data/adion-profile.json file as plain JSON and are not encrypted. Adion does not auto-create them. ${enabled
          ? 'When enabled, up to 20 recent eligible notes may accompany Ask Jarvis prompts to the active AI provider; they are not sent to AnySearch.'
          : 'The opt-in is off, so saved notes are excluded from Ask Jarvis prompts.'}`
      });
    } else {
      cards.push(unavailableCard(
        'saved-memories',
        'Saved memories',
        'The saved-memory list or its opt-in setting could not be read.'
      ));
    }

    if (!browser) {
      cards.push(unavailableCard('browser', 'Browser actions', 'The browser capability manifest could not be read.'));
    } else {
      const status = browser.ready === true
        ? 'Ready · active tab'
        : browser.available === true
          ? 'Available · waiting for a tab'
          : 'Unavailable';
      cards.push({
        id: 'browser',
        title: 'Browser actions',
        status,
        tone: browser.ready === true ? 'enabled' : browser.available === true ? 'warning' : 'neutral',
        detail: 'Browser actions use Adion’s grounded control loop on the active tab. They are separate from web research; page context sharing is shown above.'
      });
    }

    if (!terminal || typeof terminal.connected !== 'boolean') {
      cards.push(unavailableCard('terminal', 'Local terminal', 'The local terminal bridge status could not be read.'));
    } else {
      const terminalPort = Number.isSafeInteger(terminal.port) ? terminal.port : null;
      cards.push({
        id: 'terminal',
        title: 'Local terminal',
        status: terminal.connected ? `Connected · loopback${terminalPort === null ? '' : ` :${terminalPort}`}` : 'Standby',
        tone: terminal.connected ? 'warning' : 'neutral',
        detail: terminal.connected
          ? 'The loopback shell bridge can run commands on this computer. Agent-routed risky commands require explicit authorization, but direct local calls to the bridge bypass that agent check. It is not a sandbox; enable it only for trusted use.'
          : 'The local shell bridge is disconnected, so terminal commands are unavailable.'
      });
    }

    if (!desktop || typeof settings.pcControlEnabled !== 'boolean') {
      cards.push(unavailableCard('desktop', 'Desktop controls', 'Desktop control status or its enable setting could not be read.'));
    } else {
      const platform = text(desktop.platform, 40);
      const enabled = settings.pcControlEnabled;
      const available = desktop.available === true;
      const platformSupported = !platform || platform === 'win32';
      const status = !platformSupported
        ? 'Not supported on this platform'
        : !enabled
          ? 'Off'
          : available
            ? 'Enabled · available'
            : 'Enabled · unavailable';
      cards.push({
        id: 'desktop',
        title: 'Desktop controls',
        status,
        tone: !platformSupported || (enabled && !available) ? 'warning' : enabled && available ? 'enabled' : 'neutral',
        detail: `${platformSupported
          ? 'Desktop control requires the supported Windows platform and running sidecars.'
          : 'This build’s desktop-control engine is Windows-only.'} Input actions are subject to the application’s consent checks; this is not unrestricted hardware access.`
      });
    }

    if (!taskMode || typeof taskMode.enabled !== 'boolean') {
      cards.push(unavailableCard('tasks', 'Multi-step tasks', 'Task Mode status could not be read.'));
    } else {
      const activeTask = taskMode.activeTask && typeof taskMode.activeTask === 'object' ? taskMode.activeTask : null;
      const finalTaskStates = new Set(['COMPLETED', 'FAILED', 'STOPPED', 'CANCELLED']);
      const active = Boolean(activeTask && !finalTaskStates.has(text(activeTask.status, 40).toUpperCase()));
      cards.push({
        id: 'tasks',
        title: 'Multi-step tasks',
        status: taskMode.enabled ? (active ? 'Task Mode · task in progress' : 'Task Mode · on') : 'Task Mode · off',
        tone: taskMode.enabled ? 'enabled' : 'neutral',
        detail: 'Multi-step tasks run inside the open Adion app. There is no scheduler that continues a task after the app exits.'
      });
    }

    if (!sessionMemory) {
      cards.push(unavailableCard('conversation', 'Conversation history', 'Session-history availability could not be read.'));
    } else {
      cards.push({
        id: 'conversation',
        title: 'Conversation history',
        status: sessionMemory.available === true ? 'Local session history available' : 'Session history unavailable',
        tone: sessionMemory.available === true ? 'enabled' : 'neutral',
        detail: 'Recent conversation context may be included in model prompts for continuity; session records are stored locally in profile data. This is separate from saved memories. Adion itself does not retrain from chats, but the active provider’s data policy still applies.'
      });
    }

    if (!mcp || typeof mcp.running !== 'boolean') {
      cards.push(unavailableCard('mcp', 'MCP network access', 'The Model Context Protocol server status could not be read.'));
    } else {
      const running = mcp.running;
      const toolsCount = Number.isFinite(mcp.toolsCount) ? mcp.toolsCount : null;
      const port = Number.isSafeInteger(mcp.port) ? mcp.port : null;
      cards.push({
        id: 'mcp',
        title: 'MCP network access',
        status: running ? `Running${toolsCount === null ? '' : ` · ${toolsCount} tools`}${port === null ? '' : ` · :${port}`}` : 'Off',
        tone: running ? 'warning' : 'neutral',
        detail: 'When enabled, the HTTP MCP server exposes browser/control tools to clients that can reach this device. It binds to 0.0.0.0 by default unless ADION_MCP_HOST overrides it, and this build has no request-authentication check. Keep it off or restrict network access on untrusted networks.'
      });
    }

    return cards;
  }

  return { classifyEndpoint, buildCapabilityCards, buildRecentHistoryEntries };
});

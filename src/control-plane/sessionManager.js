const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { writeJsonAtomicSync, readJsonSafeSync, DebouncedJsonWriter } = require('./atomicStorage');

/**
 * Adion Browse - Session Memory & Interaction State Manager
 *
 * - Restores persisted interactions on startup so conversation memory survives restarts.
 * - Records every user prompt and model response.
 * - Persists structured session logs atomically (temp file + rename) with a
 *   debounced writer so rapid turns never block the main process event loop.
 * - Supports per-profile storage scoping.
 */
class SessionManager extends EventEmitter {
  constructor(dataDirOrOptions = null) {
    super();
    let baseDir = path.resolve(process.cwd(), '.data');
    let profileId = null;
    let isDefaultProfile = true;
    if (typeof dataDirOrOptions === 'string') {
      baseDir = dataDirOrOptions;
    } else if (dataDirOrOptions && typeof dataDirOrOptions === 'object') {
      baseDir = dataDirOrOptions.dataDir || baseDir;
      profileId = dataDirOrOptions.profileId || null;
      isDefaultProfile = dataDirOrOptions.isDefaultProfile !== false;
    }
    this.baseDataDir = baseDir;
    this.profileId = profileId;
    this.isDefaultProfile = isDefaultProfile;
    this._resolvePaths(baseDir, profileId, isDefaultProfile);

    this.interactions = [];
    this.archivedSessions = [];
    this.maxStoredInteractions = 500;
    this.sessionId = 'sess_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6);
    this.createdAt = new Date().toISOString();

    this.writer = new DebouncedJsonWriter(this.sessionFilePath, () => this._buildPayload(), { delayMs: 350, pretty: false });
    this.initStorage();
  }

  _resolvePaths(baseDir, profileId, isDefaultProfile) {
    if (profileId && !isDefaultProfile) {
      this.dataDir = path.join(baseDir, 'profiles', profileId);
    } else {
      this.dataDir = baseDir;
    }
    this.sessionFilePath = path.join(this.dataDir, 'session_interactions.json');
  }

  /** Switch to another profile's isolated session file and reload its state. */
  setProfile(profileId, { isDefaultProfile = false } = {}) {
    this.profileId = profileId || null;
    this.isDefaultProfile = Boolean(isDefaultProfile);
    this._resolvePaths(this.baseDataDir, this.profileId, this.isDefaultProfile);
    if (this.writer) {
      this.writer.setFilePath(this.sessionFilePath);
      this.writer.flushSync();
    }
    this.interactions = this.loadFromFile();
    return this;
  }

  _buildPayload() {
    return {
      sessionId: this.sessionId,
      startedAt: this.createdAt,
      lastUpdatedAt: new Date().toISOString(),
      totalInteractions: this.interactions.length,
      interactions: this.interactions,
      archivedSessions: this.archivedSessions.slice(-20)
    };
  }

  initStorage() {
    try {
      if (!fs.existsSync(this.dataDir)) {
        fs.mkdirSync(this.dataDir, { recursive: true });
      }
      this.interactions = this.loadFromFile();
      this.flushToFile({ immediate: true });
      console.log(`[SessionManager] Restored ${this.interactions.length} interaction(s) from ${this.sessionFilePath}`);
    } catch (err) {
      console.error('[SessionManager] Failed to initialize session log file:', err.message);
    }
  }

  loadFromFile() {
    const parsed = readJsonSafeSync(this.sessionFilePath, null);
    if (!parsed) return [];
    try {
      const entries = Array.isArray(parsed)
        ? parsed
        : (parsed && Array.isArray(parsed.interactions) ? parsed.interactions : []);
      if (parsed && !Array.isArray(parsed)) {
        if (parsed.sessionId) this.sessionId = parsed.sessionId;
        if (parsed.startedAt) this.createdAt = parsed.startedAt;
        this.archivedSessions = Array.isArray(parsed.archivedSessions)
          ? parsed.archivedSessions.filter(s => s && Array.isArray(s.interactions)).slice(-20)
          : [];
      }
      return entries
        .filter(entry => entry && typeof entry === 'object')
        .slice(-this.maxStoredInteractions);
    } catch (err) {
      console.warn('[SessionManager] Could not read session memory, starting fresh:', err.message);
      return [];
    }
  }

  recordInteraction({
    source = 'voice',
    rawPrompt = '',
    transcription = '',
    pageContext = {},
    modelResponse = null,
    status = 'success',
    feedback = ''
  }) {
    const entry = {
      id: 'int_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6),
      timestamp: new Date().toISOString(),
      sessionId: this.sessionId,
      source: source,
      prompt: {
        raw: rawPrompt,
        transcription: transcription || rawPrompt,
        length: rawPrompt.length
      },
      page: {
        url: pageContext.url || 'adion://newtab',
        title: pageContext.title || 'New Tab'
      },
      response: {
        thought: modelResponse?.thought || (status === 'success' ? 'Task executed successfully' : 'Action could not be completed'),
        actions: modelResponse?.actions || [],
        status: status,
        feedback: feedback || '',
        completedAt: new Date().toISOString()
      }
    };

    this.interactions.push(entry);
    if (this.interactions.length > this.maxStoredInteractions) {
      this.interactions = this.interactions.slice(-this.maxStoredInteractions);
    }
    this.flushToFile();
    this.emit('interaction-recorded', entry);
    return entry;
  }

  flushToFile({ immediate = false } = {}) {
    try {
      if (immediate) {
        this.writer.flushSync();
      } else {
        this.writer.schedule();
      }
    } catch (err) {
      console.warn('[SessionManager] Could not flush session interactions to file:', err.message);
    }
  }

  getHistory() {
    return {
      sessionId: this.sessionId,
      startedAt: this.createdAt,
      totalInteractions: this.interactions.length,
      interactions: [...this.interactions]
    };
  }

  /**
   * Start a fresh session for timeline memory. The old interactions are kept
   * in the archive for explicit history lookups.
   */
  startNewSession(reason = 'new-tab') {
    if (this.interactions.length > 0) {
      this.archivedSessions.push({
        sessionId: this.sessionId,
        startedAt: this.createdAt,
        endedAt: new Date().toISOString(),
        interactions: this.interactions.slice(-500)
      });
      if (this.archivedSessions.length > 20) {
        this.archivedSessions = this.archivedSessions.slice(-20);
      }
    }
    this.sessionId = 'sess_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6);
    this.createdAt = new Date().toISOString();
    this.interactions = [];
    this.flushToFile({ immediate: true });
    this.emit('session-started', { sessionId: this.sessionId, reason });
    console.log(`[SessionManager] New session started (${reason}): ${this.sessionId} (archived: ${this.archivedSessions.length})`);
    return this.getHistory();
  }

  /** Past interactions as readable text for explicit history requests. */
  buildHistoryContext(query = '', options = {}) {
    const maxTurns = options.maxTurns || 60;
    const maxChars = options.maxChars || 6000;
    const all = [];
    for (const s of this.archivedSessions || []) {
      for (const it of (s.interactions || [])) if (it) all.push(it);
    }
    for (const it of this.interactions || []) if (it) all.push(it);
    if (all.length === 0) return '';
    const stop = new Set(['what', 'did', 'we', 'talk', 'about', 'chat', 'history', 'show', 'check', 'the', 'and', 'for', 'earlier', 'before', 'previous', 'past', 'session', 'sessions', 'conversation', 'conversations', 'last', 'tell', 'please', 'search', 'find', 'from', 'have', 'with']);
    const tokens = String(query || '').toLowerCase().match(/[a-z0-9]{3,}/g) || [];
    const keys = tokens.filter(w => !stop.has(w));
    const textOf = (it) => `${it.prompt?.raw || it.prompt?.transcription || ''} ${it.response?.thought || it.response?.feedback || ''}`;
    let picked = all;
    if (keys.length > 0) {
      const matched = all.filter(it => keys.some(k => textOf(it).toLowerCase().includes(k)));
      if (matched.length > 0) picked = matched;
    }
    picked = picked.slice(-maxTurns);
    let out = '';
    for (const it of picked) {
      const when = it.timestamp ? new Date(it.timestamp).toLocaleString() : '';
      const block = `[${when}] User: ${String(it.prompt?.raw || it.prompt?.transcription || '').slice(0, 500)}\nAssistant: ${String(it.response?.thought || it.response?.feedback || '').slice(0, 500)}\n`;
      if (out.length + block.length > maxChars) break;
      out += block + '\n';
    }
    return out.trim();
  }

  clearSession() {
    this.sessionId = 'sess_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6);
    this.createdAt = new Date().toISOString();
    this.interactions = [];
    this.archivedSessions = [];
    this.flushToFile({ immediate: true });
    this.emit('session-cleared', { sessionId: this.sessionId, clearedAt: this.createdAt });
    console.log(`[SessionManager] Session memory cleared. Fresh session started: ${this.sessionId}`);
    return {
      success: true,
      sessionId: this.sessionId,
      message: 'Session memory cleared and reset to empty'
    };
  }
}

module.exports = SessionManager;

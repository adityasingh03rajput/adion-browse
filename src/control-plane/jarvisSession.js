const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { readJsonSafeSync, DebouncedJsonWriter } = require('./atomicStorage');

/**
 * Adion Browse - Jarvis Session Manager
 *
 * Persistent AI assistant session with an extended context window.
 * Stores compact conversation turns with real outcome status, sanitized page
 * metadata, recent entities, and resumable task checkpoints.
 *
 * Persistence is atomic (temp file + rename) and debounced. Raw webpage text
 * and credentials are never written to disk.
 */

const VALID_STATUSES = ['success', 'failed', 'aborted', 'cancelled', 'interrupted'];

function redactSecrets(value) {
  let text = String(value == null ? '' : value);
  text = text.replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_KEY]');
  text = text.replace(/\bBearer\s+[A-Za-z0-9._-]{12,}/gi, 'Bearer [REDACTED_TOKEN]');
  text = text.replace(/\b(?:api[_-]?key|token|password|passwd|secret)\s*[:=]\s*[^\s,;]+/gi, (m) => m.split(/[:=]/)[0] + '=[REDACTED]');
  return text;
}

/** Keep only minimal page metadata. Never persist raw pageText or DOM dumps. */
function sanitizePageMeta(pageContext = {}) {
  if (!pageContext || typeof pageContext !== 'object') return {};
  const out = {};
  if (pageContext.url) out.url = String(pageContext.url).slice(0, 500);
  if (pageContext.title) out.title = String(pageContext.title).slice(0, 200);
  if (pageContext.hasScene !== undefined) out.hasScene = Boolean(pageContext.hasScene);
  if (pageContext.isComputerUse !== undefined) out.isComputerUse = Boolean(pageContext.isComputerUse);
  return out;
}

class JarvisSession extends EventEmitter {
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

    this.sessionId = 'jarvis_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6);
    this.createdAt = new Date().toISOString();
    this.lastUpdatedAt = new Date().toISOString();

    this.contextWindow = 200000;
    this.conversationHistory = [];
    this.archivedSessions = [];
    this.pageContext = {};
    this.taskState = {
      currentTask: null,
      completedTasks: [],
      pendingTasks: [],
      lastAction: null,
      lastResult: null
    };

    this.recentEntities = {
      lastContact: null,
      lastSite: null,
      lastQuery: null,
      lastFile: null,
      lastAction: null
    };

    this.maxHistoryEntries = 5000;
    this.writer = new DebouncedJsonWriter(this.jarvisFilePath, () => this._buildPayload(), { delayMs: 350, pretty: false });
    this.initStorage();
  }

  _resolvePaths(baseDir, profileId, isDefaultProfile) {
    if (profileId && !isDefaultProfile) {
      this.dataDir = path.join(baseDir, 'profiles', profileId);
    } else {
      this.dataDir = baseDir;
    }
    this.jarvisFilePath = path.join(this.dataDir, 'jarvis_session.json');
  }

  /** Switch to another profile's isolated session file and reload its state. */
  setProfile(profileId, { isDefaultProfile = false } = {}) {
    if (this.writer) this.writer.flushSync();
    this.profileId = profileId || null;
    this.isDefaultProfile = Boolean(isDefaultProfile);
    this._resolvePaths(this.baseDataDir, this.profileId, this.isDefaultProfile);
    if (this.writer) this.writer.setFilePath(this.jarvisFilePath);
    this.resetInMemory();
    this.loadFromFile();
    return this;
  }

  resetInMemory() {
    this.sessionId = 'jarvis_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6);
    this.createdAt = new Date().toISOString();
    this.conversationHistory = [];
    this.archivedSessions = [];
    this.pageContext = {};
    this.taskState = {
      currentTask: null,
      completedTasks: [],
      pendingTasks: [],
      lastAction: null,
      lastResult: null
    };
    this.recentEntities = {
      lastContact: null,
      lastSite: null,
      lastQuery: null,
      lastFile: null,
      lastAction: null
    };
  }

  _buildPayload() {
    return {
      sessionId: this.sessionId,
      createdAt: this.createdAt,
      lastUpdatedAt: new Date().toISOString(),
      contextWindow: this.contextWindow,
      conversationHistory: this.conversationHistory.slice(-this.maxHistoryEntries),
      archivedSessions: this.archivedSessions.slice(-20),
      pageContext: this.pageContext,
      taskState: this.taskState,
      recentEntities: this.recentEntities,
      totalInteractions: this.conversationHistory.length
    };
  }

  initStorage() {
    try {
      if (!fs.existsSync(this.dataDir)) {
        fs.mkdirSync(this.dataDir, { recursive: true });
      }
      this.loadFromFile();
      console.log(`[JarvisSession] Initialized with ${this.conversationHistory.length} history entries, context window: ${this.contextWindow} tokens`);
    } catch (err) {
      console.error('[JarvisSession] Failed to initialize:', err.message);
    }
  }

  loadFromFile() {
    const parsed = readJsonSafeSync(this.jarvisFilePath, null);
    if (!parsed || typeof parsed !== 'object') return;
    this.sessionId = parsed.sessionId || this.sessionId;
    this.createdAt = parsed.createdAt || this.createdAt;
    this.conversationHistory = Array.isArray(parsed.conversationHistory)
      ? parsed.conversationHistory.map(turn => ({
          ...turn,
          status: VALID_STATUSES.includes(turn && turn.status) ? turn.status : 'success'
        }))
      : [];
    this.archivedSessions = Array.isArray(parsed.archivedSessions)
      ? parsed.archivedSessions.filter(s => s && Array.isArray(s.turns)).slice(-20)
      : [];
    this.pageContext = parsed.pageContext || {};
    this.taskState = parsed.taskState || this.taskState;
    this.recentEntities = parsed.recentEntities || this.recentEntities;
  }

  flushToFile({ immediate = false } = {}) {
    try {
      if (immediate) {
        this.writer.flushSync();
      } else {
        this.writer.schedule();
      }
    } catch (err) {
      console.warn('[JarvisSession] Could not flush to file:', err.message);
    }
  }

  addTurn(userMessage, assistantResponse, pageContext = {}, options = {}) {
    const safeMeta = sanitizePageMeta(pageContext);
    const status = VALID_STATUSES.includes(options && options.status) ? options.status : 'success';
    const contextSummary = {
      url: safeMeta.url || this.pageContext.url || 'adion://newtab',
      title: safeMeta.title || this.pageContext.title || 'New Tab',
      hasScene: Boolean(safeMeta.hasScene),
      isComputerUse: Boolean(safeMeta.isComputerUse)
    };

    const turn = {
      id: 'turn_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6),
      timestamp: new Date().toISOString(),
      user: redactSecrets(userMessage).slice(0, 4000),
      assistant: redactSecrets(assistantResponse).slice(0, 4000),
      status,
      pageContext: contextSummary
    };

    this.conversationHistory.push(turn);
    if (this.conversationHistory.length > this.maxHistoryEntries) {
      this.conversationHistory = this.conversationHistory.slice(-this.maxHistoryEntries);
    }

    // Persist only minimal page metadata — never raw pageText/buttons/headings.
    this.pageContext = { ...this.pageContext, ...safeMeta };
    this.lastUpdatedAt = new Date().toISOString();

    this.flushToFile();
    this.emit('turn-added', turn);
    return turn;
  }

  getRecentTurns(maxTurns = 50) {
    return this.conversationHistory.slice(-maxTurns);
  }

  getConversationHistory(maxTurns = 50) {
    const recent = this.conversationHistory.slice(-maxTurns);
    return recent.map(turn => {
      const pageInfo = turn.pageContext?.title ? ` [Page: ${turn.pageContext.title}]` : '';
      return `User: ${turn.user}\nAssistant: ${turn.assistant}${pageInfo}`;
    }).join('\n\n');
  }

  updatePageContext(url, title) {
    this.pageContext = sanitizePageMeta({ url, title });
    this.flushToFile();
  }

  updateTaskState(task) {
    this.taskState.currentTask = task;
    this.flushToFile();
  }

  /** Persist a resumable task checkpoint for long-running multi-step goals. */
  checkpointTask(task = {}) {
    const checkpoint = {
      schemaVersion: 1,
      taskId: task.taskId || `task_${Date.now()}`,
      goal: String(task.goal || '').slice(0, 1000),
      status: task.status || 'in_progress',
      completedSubtasks: Array.isArray(task.completedSubtasks) ? task.completedSubtasks.slice(-50) : [],
      pendingSubtasks: Array.isArray(task.pendingSubtasks) ? task.pendingSubtasks.slice(0, 50) : [],
      lastVerifiedProgress: String(task.lastVerifiedProgress || '').slice(0, 500),
      updatedAt: new Date().toISOString()
    };
    this.taskState.currentTask = checkpoint;
    this.flushToFile({ immediate: true });
    return checkpoint;
  }

  getActiveTaskCheckpoint() {
    return this.taskState && this.taskState.currentTask ? this.taskState.currentTask : null;
  }

  clearTaskCheckpoint() {
    this.taskState.currentTask = null;
    this.flushToFile({ immediate: true });
  }

  updateEntities({ contact, site, query, file, action }) {
    if (contact) this.recentEntities.lastContact = contact;
    if (site) this.recentEntities.lastSite = site;
    if (query) this.recentEntities.lastQuery = query;
    if (file) this.recentEntities.lastFile = file;
    if (action) this.recentEntities.lastAction = action;
    this.flushToFile();
  }

  getSessionInfo() {
    return {
      sessionId: this.sessionId,
      createdAt: this.createdAt,
      lastUpdatedAt: this.lastUpdatedAt,
      contextWindow: this.contextWindow,
      totalTurns: this.conversationHistory.length,
      archivedSessions: this.archivedSessions.length,
      currentPage: this.pageContext,
      currentTask: this.taskState.currentTask,
      recentEntities: this.recentEntities
    };
  }

  /**
   * Start a fresh chat session. The current turns move to the archive so the
   * new session starts with no old knowledge, but the user can still ask to
   * review past chat history later.
   */
  startNewSession(reason = 'new-tab') {
    if (Array.isArray(this.conversationHistory) && this.conversationHistory.length > 0) {
      this.archivedSessions.push({
        sessionId: this.sessionId,
        startedAt: this.createdAt,
        endedAt: new Date().toISOString(),
        turns: this.conversationHistory.slice(-500)
      });
      if (this.archivedSessions.length > 20) {
        this.archivedSessions = this.archivedSessions.slice(-20);
      }
    }
    this.sessionId = 'jarvis_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6);
    this.createdAt = new Date().toISOString();
    this.lastUpdatedAt = this.createdAt;
    this.conversationHistory = [];
    this.pageContext = {};
    this.taskState = {
      currentTask: null,
      completedTasks: [],
      pendingTasks: [],
      lastAction: null,
      lastResult: null
    };
    this.recentEntities = {
      lastContact: null,
      lastSite: null,
      lastQuery: null,
      lastFile: null,
      lastAction: null
    };
    this.flushToFile({ immediate: true });
    console.log(`[JarvisSession] New session started (${reason}): ${this.sessionId} (archived: ${this.archivedSessions.length})`);
    this.emit('session-started', { sessionId: this.sessionId, reason });
    return this.getSessionInfo();
  }

  /**
   * Build a readable text block of past chat turns for an explicit history
   * request. Uses archived sessions and the current session. Query keywords
   * narrow the result when present.
   */
  buildHistoryContext(query = '', options = {}) {
    const maxTurns = options.maxTurns || 80;
    const maxChars = options.maxChars || 6000;
    const all = [];
    for (const s of this.archivedSessions || []) {
      for (const t of (s.turns || [])) {
        if (t) all.push({ ...t, sessionId: s.sessionId });
      }
    }
    for (const t of this.conversationHistory || []) {
      if (t) all.push({ ...t, sessionId: this.sessionId });
    }
    const usable = all.filter(t => t.user || t.assistant);
    if (usable.length === 0) return '';

    const stop = new Set(['what', 'did', 'we', 'talk', 'about', 'chat', 'history', 'show', 'check', 'the', 'and', 'for', 'earlier', 'before', 'previous', 'past', 'session', 'sessions', 'conversation', 'conversations', 'last', 'tell', 'please', 'search', 'find', 'from', 'have', 'with']);
    const tokens = String(query || '').toLowerCase().match(/[a-z0-9]{3,}/g) || [];
    const keys = tokens.filter(w => !stop.has(w));
    let picked = usable;
    if (keys.length > 0) {
      const matched = usable.filter(t => keys.some(k => `${t.user || ''} ${t.assistant || ''}`.toLowerCase().includes(k)));
      if (matched.length > 0) picked = matched;
    }
    picked = picked.slice(-maxTurns);

    let out = '';
    for (const t of picked) {
      const when = t.timestamp ? new Date(t.timestamp).toLocaleString() : '';
      const block = `[${when}] User: ${String(t.user || '').slice(0, 500)}\nAssistant: ${String(t.assistant || '').slice(0, 500)}\n`;
      if (out.length + block.length > maxChars) break;
      out += block + '\n';
    }
    return out.trim();
  }

  clearSession() {
    this.resetInMemory();
    this.flushToFile({ immediate: true });
    this.emit('session-cleared', { sessionId: this.sessionId });
    console.log(`[JarvisSession] Session cleared. New session: ${this.sessionId}`);
  }
}

module.exports = JarvisSession;

'use strict';

const path = require('path');
const { EventEmitter } = require('events');
const { DebouncedJsonWriter, readJsonSafeSync } = require('./atomicStorage');

function makeId(prefix = 'chat') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function cleanString(value, fallback = '') {
  return typeof value === 'string' ? value : (value == null ? fallback : String(value));
}

function titleFromMessage(message) {
  const title = cleanString(message, 'New chat').replace(/\s+/g, ' ').trim();
  if (!title) return 'New chat';
  return title.length > 72 ? `${title.slice(0, 69).trimEnd()}…` : title;
}

function cloneTurn(turn = {}) {
  const context = turn.pageContext && typeof turn.pageContext === 'object' ? turn.pageContext : {};
  return {
    id: cleanString(turn.id, makeId('turn')),
    timestamp: cleanString(turn.timestamp, new Date().toISOString()),
    user: cleanString(turn.user ?? turn.prompt ?? turn.rawPrompt),
    assistant: cleanString(turn.assistant ?? turn.response ?? turn.feedback),
    status: cleanString(turn.status, 'success'),
    pageContext: {
      url: cleanString(context.url),
      title: cleanString(context.title),
      buttons: Array.isArray(context.buttons) ? context.buttons.slice(0, 10).map((item) => cleanString(item)) : [],
      headings: Array.isArray(context.headings) ? context.headings.slice(0, 5).map((item) => cleanString(item)) : []
    }
  };
}

function cloneConversation(conversation) {
  return {
    id: conversation.id,
    title: conversation.title,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    turns: conversation.turns.map(cloneTurn)
  };
}

class ChatHistoryStore extends EventEmitter {
  constructor(dataDirOrOptions = null) {
    super();
    let baseDir = path.resolve(process.cwd(), '.data');
    let profileId = null;
    let isDefaultProfile = true;
    let legacyTurns = [];

    if (typeof dataDirOrOptions === 'string') {
      baseDir = dataDirOrOptions;
    } else if (dataDirOrOptions && typeof dataDirOrOptions === 'object') {
      baseDir = dataDirOrOptions.dataDir || baseDir;
      profileId = dataDirOrOptions.profileId || null;
      isDefaultProfile = dataDirOrOptions.isDefaultProfile !== false;
      legacyTurns = Array.isArray(dataDirOrOptions.legacyTurns) ? dataDirOrOptions.legacyTurns : [];
    }

    this.baseDataDir = baseDir;
    this.profileId = profileId;
    this.isDefaultProfile = isDefaultProfile;
    this._resolvePath();
    this.conversations = [];
    this.activeConversationId = null;
    this.writer = new DebouncedJsonWriter(this.filePath, () => this._buildPayload(), {
      delayMs: 250,
      pretty: false
    });
    this.initStorage(legacyTurns);
  }

  _resolvePath() {
    this.dataDir = this.profileId && !this.isDefaultProfile
      ? path.join(this.baseDataDir, 'profiles', this.profileId)
      : this.baseDataDir;
    this.filePath = path.join(this.dataDir, 'chat_history.json');
  }

  _newConversation(title = 'New chat', turns = []) {
    const now = new Date().toISOString();
    const conversation = {
      id: makeId(),
      title: titleFromMessage(title),
      createdAt: now,
      updatedAt: now,
      turns: turns.map(cloneTurn)
    };
    this.conversations.push(conversation);
    return conversation;
  }

  _normalizeConversation(input) {
    if (!input || typeof input !== 'object' || typeof input.id !== 'string') return null;
    const turns = Array.isArray(input.turns) ? input.turns.map(cloneTurn) : [];
    return {
      id: input.id,
      title: titleFromMessage(cleanString(input.title, turns.length ? turns[0].user : 'New chat')),
      createdAt: cleanString(input.createdAt, new Date().toISOString()),
      updatedAt: cleanString(input.updatedAt, turns[turns.length - 1]?.timestamp || input.createdAt || new Date().toISOString()),
      turns
    };
  }

  initStorage(legacyTurns = []) {
    try {
      const parsed = readJsonSafeSync(this.filePath, null);
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.conversations)) {
        this.conversations = parsed.conversations.map((item) => this._normalizeConversation(item)).filter(Boolean);
        this.activeConversationId = typeof parsed.activeConversationId === 'string' ? parsed.activeConversationId : null;
      }

      if (this.conversations.length === 0 && legacyTurns.length > 0) {
        const turns = legacyTurns.map(cloneTurn).filter((turn) => turn.user || turn.assistant);
        if (turns.length > 0) {
          const firstUserMessage = turns.find((turn) => turn.user)?.user || 'Previous conversation';
          const migrated = this._newConversation(titleFromMessage(firstUserMessage), turns);
          this.activeConversationId = migrated.id;
        }
      }

      if (this.conversations.length === 0) {
        this.activeConversationId = this._newConversation().id;
      }
      if (!this.conversations.some((conversation) => conversation.id === this.activeConversationId)) {
        const latest = this._sortedConversations()[0];
        this.activeConversationId = latest ? latest.id : this._newConversation().id;
      }

      this.flushToFile({ immediate: true });
      console.log(`[ChatHistory] Restored ${this.conversations.length} conversation(s) from ${this.filePath}`);
    } catch (err) {
      console.error('[ChatHistory] Failed to initialize:', err.message);
      if (!this.activeConversationId) this.activeConversationId = this._newConversation().id;
    }
  }

  _buildPayload() {
    return {
      schemaVersion: 1,
      activeConversationId: this.activeConversationId,
      conversations: this.conversations
    };
  }

  _sortedConversations() {
    return [...this.conversations].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }

  _getConversation(id) {
    const targetId = id || this.activeConversationId;
    return this.conversations.find((conversation) => conversation.id === targetId) || null;
  }

  _emitUpdated(reason, conversationId = this.activeConversationId) {
    this.emit('updated', {
      reason,
      activeConversationId: this.activeConversationId,
      conversationId,
      state: this.getState()
    });
  }

  getState() {
    const conversations = this._sortedConversations().map((conversation) => {
      const lastTurn = conversation.turns[conversation.turns.length - 1];
      return {
        id: conversation.id,
        title: conversation.title,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
        turnCount: conversation.turns.length,
        preview: lastTurn ? (lastTurn.user || lastTurn.assistant).slice(0, 180) : ''
      };
    });
    return {
      activeConversationId: this.activeConversationId,
      conversations
    };
  }

  getActiveConversationId() {
    return this.activeConversationId;
  }

  getConversation(id = this.activeConversationId) {
    const conversation = this._getConversation(id);
    return conversation ? cloneConversation(conversation) : null;
  }

  createConversation() {
    const active = this._getConversation();
    if (active && active.turns.length === 0) {
      this.activeConversationId = active.id;
      return this.getConversation(active.id);
    }
    const conversation = this._newConversation();
    this.activeConversationId = conversation.id;
    this.flushToFile({ immediate: true });
    this._emitUpdated('created', conversation.id);
    return this.getConversation(conversation.id);
  }

  selectConversation(id) {
    const conversation = this._getConversation(id);
    if (!conversation) return null;
    this.activeConversationId = conversation.id;
    this.flushToFile({ immediate: true });
    this._emitUpdated('selected', conversation.id);
    return this.getConversation(conversation.id);
  }

  deleteConversation(id) {
    const index = this.conversations.findIndex((conversation) => conversation.id === id);
    if (index < 0) return { success: false, state: this.getState() };
    this.conversations.splice(index, 1);
    if (this.activeConversationId === id) {
      const latest = this._sortedConversations()[0];
      this.activeConversationId = latest ? latest.id : this._newConversation().id;
    }
    this.flushToFile({ immediate: true });
    this._emitUpdated('deleted', id);
    return { success: true, state: this.getState() };
  }

  addTurn(conversationId, userMessage, assistantMessage, pageContext = {}, status = 'success') {
    let conversation = this._getConversation(conversationId);
    if (!conversation) {
      conversation = this._newConversation();
      if (!this.activeConversationId) this.activeConversationId = conversation.id;
    }

    const user = cleanString(userMessage);
    const assistant = cleanString(assistantMessage);
    if (!user && !assistant) return null;

    const turn = cloneTurn({
      id: makeId('turn'),
      timestamp: new Date().toISOString(),
      user,
      assistant,
      status: status && typeof status === 'object' ? status.status : status,
      pageContext
    });
    conversation.turns.push(turn);
    if (conversation.turns.length === 1 || conversation.title === 'New chat') {
      conversation.title = titleFromMessage(user || assistant);
    }
    conversation.updatedAt = turn.timestamp;
    this.flushToFile();
    this._emitUpdated('turn-added', conversation.id);
    return { ...turn, pageContext: { ...turn.pageContext } };
  }

  getConversationHistory(id = this.activeConversationId, maxTurns = 100) {
    const conversation = this._getConversation(id);
    if (!conversation) return [];
    const limit = Number.isSafeInteger(maxTurns) ? Math.max(1, maxTurns) : 100;
    return conversation.turns.slice(-limit).map((turn) => ({
      user: turn.user,
      agent: turn.assistant,
      status: turn.status || 'success'
    }));
  }

  buildHistoryContext(id = this.activeConversationId, query = '', options = {}) {
    const maxTurns = Number.isSafeInteger(options.maxTurns) ? Math.max(1, options.maxTurns) : 20;
    const maxChars = Number.isSafeInteger(options.maxChars) ? Math.max(100, options.maxChars) : 4500;
    const conversation = this._getConversation(id);
    if (!conversation) return '';
    const allTurns = conversation.turns;
    const terms = String(query || '').toLowerCase().match(/[a-z0-9]{3,}/g) || [];
    let turns = allTurns;
    if (terms.length > 0) {
      const matches = allTurns.filter((turn) => terms.some((term) => `${turn.user} ${turn.assistant}`.toLowerCase().includes(term)));
      if (matches.length > 0) turns = matches;
    }
    let output = '';
    for (const turn of turns.slice(-maxTurns)) {
      const block = `User: ${turn.user.slice(0, 500)}\nAssistant: ${turn.assistant.slice(0, 500)}\n\n`;
      if (output.length + block.length > maxChars) break;
      output += block;
    }
    return output.trim();
  }

  setProfile(profileId, { isDefaultProfile = false } = {}) {
    this.flushToFile({ immediate: true });
    if (this.writer) this.writer.setFilePath(this.filePath);
    this.profileId = profileId || null;
    this.isDefaultProfile = Boolean(isDefaultProfile);
    this._resolvePath();
    this.writer.setFilePath(this.filePath);
    this.conversations = [];
    this.activeConversationId = null;
    this.initStorage();
    return this;
  }

  flushToFile({ immediate = false } = {}) {
    try {
      return immediate ? this.writer.flushSync() : this.writer.schedule();
    } catch (err) {
      console.warn('[ChatHistory] Could not flush chat history:', err.message);
      return false;
    }
  }
}

module.exports = ChatHistoryStore;

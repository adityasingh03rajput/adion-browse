'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ActionType } = require('./protocol');

// This is an action-status timeline, not a recording of page content or a
// replay engine. Values are selected from fixed vocabularies; never persist
// prompts, URLs, selectors, account details, screenshots, or error strings.
const TYPES = new Set([...Object.values(ActionType), 'WHATSAPP_SEND', 'WHATSAPP_CHAT_SEND', 'WHATSAPP_UNREAD_CLICK']);
const TERMINAL = new Set(['COMPLETED', 'FAILED', 'STOPPED']);
const STATES = new Set(['started', 'verified', 'unverified', 'failed', 'refused', 'uncertain', 'unknown']);
const STATUS = new Set(['COMPLETED', 'FAILED', 'STOPPED']);
const MAX_TRACES = 30;
const MAX_EVENTS = 200;

class TaskTrace {
  constructor(baseDir) {
    this.baseDir = baseDir;
    this.active = new Map();
  }

  file(profileId) {
    if (typeof profileId !== 'string' || !/^prof_[a-f0-9]{12}$/.test(profileId)) throw new Error('Invalid profile');
    return path.join(this.baseDir, 'profiles', profileId, 'task-traces.json');
  }

  update(task, profileId, enabled) {
    if (!task || typeof task.id !== 'string') return;
    if (!enabled) { this.active.delete(task.id); return; }
    let trace = this.active.get(task.id);
    if (!trace && !TERMINAL.has(task.status)) {
      // At most one active task per runtime; avoid retaining superseded runs.
      this.active.clear();
      trace = { profileId, id: crypto.randomBytes(12).toString('hex'), startedAt: Date.now(),
        truncated: false, inFlight: 0, partial: !(task.status === 'PLANNING_NEXT' && task.stepNumber === 0), events: [] };
      this.active.set(task.id, trace);
    }
    if (!trace) return;
    if (trace.profileId !== profileId) { this.active.delete(task.id); return; }
    if (TERMINAL.has(task.status)) {
      this.active.delete(task.id);
      this.save(profileId, { id: trace.id, startedAt: trace.startedAt, endedAt: Date.now(),
        partial: trace.partial || trace.inFlight > 0, truncated: trace.truncated, status: task.status, events: trace.events });
    }
  }

  action(taskId, event, phase, profileId, enabled) {
    const trace = this.active.get(taskId);
    if (!trace) return;
    if (!enabled || trace.profileId !== profileId) { this.active.delete(taskId); return; }
    if (phase !== 'started' && phase !== 'finished') return;
    // Some action-finished events are telemetry without a result.
    if (phase === 'finished' && (!event.result || typeof event.result !== 'object')) return;
    const type = TYPES.has(event.type) ? event.type : 'OTHER';
    trace.inFlight = phase === 'started' ? trace.inFlight + 1 : Math.max(0, trace.inFlight - 1);
    let state = 'started';
    if (phase === 'finished') {
      const result = event.result;
      state = result.refused === true ? 'refused' : result.success === false && result.dispatched === true ? 'uncertain' : result.success === false ? 'failed' :
        result.success === true && result.verified === true ? 'verified' :
        result.success === true ? 'unverified' : 'unknown';
    }
    if (trace.events.length < MAX_EVENTS) trace.events.push({ at: Date.now(), type, state });
    else trace.truncated = true;
  }

  sanitize(entry) {
    if (!entry || !/^[a-f0-9]{24}$/.test(entry.id || '') || !STATUS.has(entry.status)) return null;
    if (!Number.isSafeInteger(entry.startedAt) || !Number.isSafeInteger(entry.endedAt) || entry.startedAt < 0 || entry.endedAt < 0 || entry.startedAt > 8640000000000000 || entry.endedAt > 8640000000000000) return null;
    const events = Array.isArray(entry.events) ? entry.events.slice(0, MAX_EVENTS).filter(event => event &&
      Number.isSafeInteger(event.at) && event.at >= 0 && event.at <= 8640000000000000 && (TYPES.has(event.type) || event.type === 'OTHER') && STATES.has(event.state))
      .map(event => ({ at: event.at, type: event.type, state: event.state })) : [];
    return { id: entry.id, startedAt: entry.startedAt, endedAt: entry.endedAt,
      partial: entry.partial === true, truncated: entry.truncated === true, status: entry.status, events };
  }

  list(profileId) {
    try {
      const data = JSON.parse(fs.readFileSync(this.file(profileId), 'utf8'));
      return Array.isArray(data) ? data.slice(-MAX_TRACES).map(item => this.sanitize(item)).filter(Boolean) : [];
    } catch (_) { return []; }
  }

  save(profileId, entry) {
    const clean = this.sanitize(entry);
    if (!clean) return;
    const target = this.file(profileId);
    const entries = [...this.list(profileId), clean].slice(-MAX_TRACES);
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    const tmp = `${target}.${crypto.randomBytes(8).toString('hex')}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(entries), { mode: 0o600, flag: 'wx' });
      fs.renameSync(tmp, target);
    } finally { try { fs.unlinkSync(tmp); } catch (_) {} }
  }

  clear(profileId) {
    for (const [id, trace] of this.active) if (trace.profileId === profileId) this.active.delete(id);
    try { fs.unlinkSync(this.file(profileId)); } catch (err) { if (err.code !== 'ENOENT') throw err; }
  }

  discardActive() { this.active.clear(); }
}
module.exports = TaskTrace;

/**
 * Adion Browse - Role-Based Conversation Window
 *
 * Builds a bounded user/assistant message window from persisted session
 * interactions. When older turns must be dropped to fit the provider's token
 * budget, they are folded into a rolling summary that keeps failed outcomes
 * and user constraints instead of silently losing them.
 */

const DEFAULT_MAX_CHARS = 24000;
const DEFAULT_MAX_TURNS = 40;
const CHARS_PER_TOKEN = 3.5;

function oneLine(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

function estimateTokens(text) {
  return Math.ceil(String(text == null ? '' : text).length / CHARS_PER_TOKEN);
}

function summarizeActions(actions) {
  if (!Array.isArray(actions)) return '';
  return actions.map((action) => {
    if (!action || typeof action !== 'object') return '';
    const type = String(action.type || action.action || '').toUpperCase();
    if (!type) return '';
    const params = action.params && typeof action.params === 'object' ? action.params : action;
    const detail = params.url || params.query || params.target || params.selector ||
      params.text || params.command || params.contact || params.direction || '';
    const clean = oneLine(detail).slice(0, 120);
    return clean ? `${type}(${clean})` : type;
  }).filter(Boolean).join(', ');
}

function toTurn(entry) {
  if (!entry || typeof entry !== 'object') return null;

  const user = oneLine(
    entry.user ||
    entry.rawPrompt ||
    entry.transcription ||
    entry.prompt?.raw ||
    entry.prompt?.transcription
  );
  if (!user) return null;

  const thought = oneLine(
    entry.agent ||
    entry.assistant ||
    entry.feedback ||
    entry.thought ||
    entry.response?.thought ||
    entry.response?.feedback
  );
  // Model plans may contain actions that were never dispatched or failed.
  // Only explicitly recorded executed actions can be described as executed.
  const executed = summarizeActions(entry.executedActions);
  const status = entry.status || entry.response?.status || 'success';
  const failed = status === 'failed' || status === 'error' || status === 'aborted';

  let assistant = thought;
  if (executed) assistant += `${assistant ? ' ' : ''}[executed: ${executed}]`;
  if (!assistant) assistant = failed ? 'Action failed.' : 'Done.';
  if (failed) assistant = `(failed) ${assistant}`;

  return { user, assistant, failed };
}

/**
 * Fold dropped (older) turns into a compact summary message.
 * Preserves failed outcomes explicitly so the planner does not mistake them
 * for successes.
 */
function summarizeTurns(turns) {
  if (!Array.isArray(turns) || turns.length === 0) return '';
  const failures = turns.filter(t => t.failed);
  const lines = [];
  lines.push(`[Earlier Session Summary: ${turns.length} earlier turn(s) omitted to fit the context window.]`);
  if (failures.length > 0) {
    lines.push(`Earlier failures (${failures.length}) — do not repeat blindly:`);
    for (const f of failures.slice(-8)) {
      lines.push(`- [FAILED] ${oneLine(f.user).slice(0, 120)} -> ${oneLine(f.assistant).slice(0, 120)}`);
    }
  }
  const recent = turns.slice(-4);
  lines.push('Earlier requests:');
  for (const t of recent) {
    lines.push(`- ${oneLine(t.user).slice(0, 120)}`);
  }
  return lines.join('\n');
}

/**
 * Convert persisted interactions into provider-ready messages.
 * Newest turns are always kept; older turns are dropped once the character or
 * token budget is exhausted and folded into a rolling summary.
 */
function buildConversationMessages(interactions = [], options = {}) {
  const maxCharsOption = Number(options.maxChars) > 0 ? Number(options.maxChars) : DEFAULT_MAX_CHARS;
  const maxTokens = Number(options.maxTokens) > 0 ? Number(options.maxTokens) : 0;
  const tokenCharBudget = maxTokens > 0 ? Math.floor(maxTokens * CHARS_PER_TOKEN) : Infinity;
  const maxChars = Math.min(maxCharsOption, tokenCharBudget);
  const maxTurns = Number(options.maxTurns) > 0 ? Number(options.maxTurns) : DEFAULT_MAX_TURNS;

  const allTurns = (Array.isArray(interactions) ? interactions : [])
    .map(toTurn)
    .filter(Boolean);
  const turns = allTurns.slice(-maxTurns);
  const droppedByTurnCap = allTurns.slice(0, Math.max(0, allTurns.length - turns.length));

  const kept = [];
  let usedChars = 0;
  let droppedByBudgetStart = turns.length;
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i];
    if (kept.length === 0 && turn.user.length + turn.assistant.length + 16 > maxChars) {
      const budget = Math.max(1, Math.floor((maxChars - 16) / 2));
      turn.user = turn.user.slice(-budget);
      turn.assistant = turn.assistant.slice(-budget);
    }
    const cost = turn.user.length + turn.assistant.length + 16;
    if (kept.length > 0 && usedChars + cost > maxChars) {
      droppedByBudgetStart = i + 1;
      break;
    }
    kept.unshift(turn);
    usedChars += cost;
    droppedByBudgetStart = i;
  }

  const dropped = droppedByTurnCap.concat(turns.slice(0, droppedByBudgetStart));
  const messages = [];
  for (const turn of kept) {
    messages.push(
      { role: 'user', content: turn.user },
      { role: 'assistant', content: turn.assistant }
    );
  }

  if (dropped.length > 0 && maxChars - usedChars > 2) {
    const summary = summarizeTurns(dropped).slice(0, maxChars - usedChars - 2);
    // Merge the summary into the first user message so role alternation holds.
    if (messages.length > 0 && messages[0].role === 'user') {
      messages[0] = { role: 'user', content: `${summary}\n\n${messages[0].content}` };
    } else {
      messages.unshift({ role: 'user', content: summary });
    }
  }

  return messages;
}

/** Merge consecutive same-role messages (Anthropic/Gemini require alternation). */
function coalesceMessages(messages) {
  const out = [];
  for (const message of Array.isArray(messages) ? messages : []) {
    if (!message || !message.content) continue;
    const role = message.role === 'assistant' ? 'assistant' : 'user';
    const previous = out[out.length - 1];
    if (previous && previous.role === role) {
      previous.content += `\n${message.content}`;
    } else {
      out.push({ role, content: String(message.content) });
    }
  }
  return out;
}

function isContextOverflowError(err) {
  const msg = String(err && (err.message || err) || '').toLowerCase();
  return /context[_\s-]?length|maximum context|context window|too many tokens|token limit|prompt is too long|request too large|413|context_length_exceeded/.test(msg);
}

module.exports = {
  buildConversationMessages,
  coalesceMessages,
  summarizeActions,
  summarizeTurns,
  estimateTokens,
  isContextOverflowError,
  oneLine
};

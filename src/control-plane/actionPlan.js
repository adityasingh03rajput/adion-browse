/**
 * Adion Browse - Action Plan Parsing & Normalization
 *
 * Single source of truth for decoding model output into an executable plan.
 * Works for every provider and keeps the planner metadata (thought, tasks,
 * goalAccomplished, extendCapBy) that the goal loop relies on.
 */

const PARAM_KEYS = [
  'url', 'query', 'direction', 'amount', 'target', 'selector', 'text',
  'command', 'value', 'attribute', 'action', 'message', 'contact', 'phone',
  'secretCode', 'panel', 'key', 'keys', 'x', 'y', 'path', 'id', 'name', 'app', 'enter', 'shortcut'
];

const TYPE_ALIASES = {
  TYPE: 'INPUT_TEXT',
  INPUT: 'INPUT_TEXT',
  TYPE_TEXT: 'INPUT_TEXT',
  FILL: 'INPUT_TEXT',
  CLICK: 'CLICK_SELECTOR',
  TAP: 'CLICK_SELECTOR',
  PRESS: 'CLICK_SELECTOR',
  GOTO: 'NAVIGATE',
  GO_TO: 'NAVIGATE',
  OPEN_URL: 'NAVIGATE',
  BROWSE: 'NAVIGATE',
  SEARCH: 'NAVIGATE',
  CLOSE: 'CLOSE_TAB',
  REFRESH: 'RELOAD',
  BACK: 'GO_BACK',
  FORWARD: 'GO_FORWARD',
  RUN: 'TERMINAL_EXEC',
  EXEC: 'TERMINAL_EXEC',
  SHELL: 'TERMINAL_EXEC',
  ANSWER: 'PAGE_ANALYSIS_OR_QA',
  CHAT: 'PAGE_ANALYSIS_OR_QA',
  PAGE_ANALYSIS: 'PAGE_ANALYSIS_OR_QA',
  PAGE_ANALYSIS_OR_QA: 'PAGE_ANALYSIS_OR_QA',
  QA: 'PAGE_ANALYSIS_OR_QA'
};

/**
 * Balance braces/brackets and close an unterminated string so a truncated
 * model response can still be decoded instead of failing the whole turn.
 */
function repairTruncatedJSON(text) {
  let raw = String(text || '').trim();
  if (!raw) return raw;

  let inString = false;
  let escaped = false;
  const stack = [];

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') stack.push(ch);
    else if (ch === '}' || ch === ']') stack.pop();
  }

  if (inString) raw += '"';
  raw = raw.replace(/,\s*$/, '');
  while (stack.length > 0) {
    const open = stack.pop();
    raw += open === '{' ? '}' : ']';
  }
  return raw;
}

function normalizeAction(action) {
  if (!action || typeof action !== 'object') return null;

  let type = String(action.type || action.action || action.name || '').toUpperCase().trim();
  type = TYPE_ALIASES[type] || type;
  if (!type) return null;

  const params = {};
  if (action.params && typeof action.params === 'object' && !Array.isArray(action.params)) {
    Object.assign(params, action.params);
  }
  if (action.args && typeof action.args === 'object' && !Array.isArray(action.args)) {
    Object.assign(params, action.args);
  }
  for (const key of PARAM_KEYS) {
    if (params[key] === undefined && action[key] !== undefined) {
      params[key] = action[key];
    }
  }

  if (type === 'NAVIGATE' && !params.url && params.query) {
    // Keep query-based navigation intact; the runtime resolves it.
  }
  if (type === 'SCROLL' && !params.direction) {
    if (action.up) params.direction = 'up';
    else if (action.down) params.direction = 'down';
  }

  const result = { type, params };
  if (action.args || Object.keys(params).length > 0) {
    result.args = { ...params, ...(action.args || {}) };
  }
  // Preserve native function-call metadata so the runtime can pair every
  // assistant tool call with exactly one role:"tool" result on the next turn.
  for (const key of ['id', 'toolCallId', 'parseError', 'rawArguments']) {
    if (action[key] !== undefined) result[key] = action[key];
  }
  if (action.name) result.name = action.name;
  return result;
}

function planFromToolCalls(message = {}) {
  const rawCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
  if (!rawCalls.length) return null;

  const toolCalls = rawCalls.map((call, index) => ({
    ...call,
    id: String(call?.id || `call_adion_${Date.now().toString(36)}_${index}`),
    type: call?.type || 'function'
  }));
  const actions = toolCalls.map((call) => {
    const fn = call.function && typeof call.function === 'object' ? call.function : {};
    const rawArguments = typeof fn.arguments === 'string' ? fn.arguments : '{}';
    let params = {};
    let parseError = false;
    try {
      const parsed = JSON.parse(rawArguments);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Tool arguments must be a JSON object');
      params = parsed;
    } catch (_) {
      parseError = true;
    }
    const action = normalizeAction({
      type: fn.name,
      params,
      id: call.id,
      toolCallId: call.id,
      parseError,
      rawArguments
    });
    return action;
  }).filter(Boolean);

  return normalizePlan({
    thought: typeof message.content === 'string' && message.content.trim()
      ? message.content.trim()
      : 'Executing requested tool calls.',
    actions,
    goalAccomplished: false,
    assistantMessage: {
      role: 'assistant',
      content: message.content == null ? null : message.content,
      tool_calls: toolCalls
    }
  });
}

function normalizePlan(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  if (typeof parsed === 'string') return null;

  const rawActions = Array.isArray(parsed.actions)
    ? parsed.actions
    : (parsed.action ? [parsed.action] : []);

  const plan = {
    ...parsed,
    thought: typeof parsed.thought === 'string' && parsed.thought.trim()
      ? parsed.thought
      : 'Executing browser command',
    actions: rawActions.map(normalizeAction).filter(Boolean)
  };

  if (Array.isArray(parsed.tasks)) {
    plan.tasks = parsed.tasks
      .filter(task => task && typeof task === 'object')
      .map((task, index) => ({
        id: task.id !== undefined ? task.id : index + 1,
        title: String(task.title || task.description || `Step ${index + 1}`),
        status: ['pending', 'in_progress', 'completed'].includes(task.status)
          ? task.status
          : 'pending'
      }));
  }

  // BUA self-correction pattern: memory and next_goal fields for compressed history
  const responseText = parsed.response || parsed.reply || parsed.message || parsed.answer;
  if (typeof responseText === 'string' && responseText.trim()) {
    plan.response = responseText.trim();
  }
  if (parsed.memory && typeof parsed.memory === 'string') {
    plan.memory = parsed.memory.trim();
  }
  if (parsed.next_goal && typeof parsed.next_goal === 'string') {
    plan.next_goal = parsed.next_goal.trim();
  }

  plan.goalAccomplished = parsed.goalAccomplished === true || parsed.accomplished === true;
  plan.awaitingUser = parsed.awaitingUser === true;
  plan.extendCapBy = Number.isFinite(Number(parsed.extendCapBy)) ? Number(parsed.extendCapBy) : 0;

  return plan;
}

/** Parse raw model text into a normalized plan, or null when undecodable. */
function parsePlanResponse(raw) {
  if (!raw || typeof raw !== 'string') return null;

  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
  }

  let parsed = null;
  const candidates = [cleaned];
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) candidates.push(match[0]);

  for (const candidate of candidates) {
    try {
      parsed = JSON.parse(candidate);
      break;
    } catch (_) {
      try {
        parsed = JSON.parse(repairTruncatedJSON(candidate));
        break;
      } catch (__) {
        // try the next candidate
      }
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  return normalizePlan(parsed);
}

module.exports = {
  PARAM_KEYS,
  TYPE_ALIASES,
  repairTruncatedJSON,
  normalizeAction,
  normalizePlan,
  planFromToolCalls,
  parsePlanResponse
};
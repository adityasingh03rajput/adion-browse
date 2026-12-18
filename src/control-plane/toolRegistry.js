/**
 * Adion Browse — Unified Tool Registry & Schema Validator
 *
 * Centralizes tool definitions, JSON-Schema parameter validation, backend
 * routing metadata (browser vs desktop vs terminal vs forge), and standardized
 * execution status codes (SUCCESS | FAILED | REQUIRES_CONFIRMATION | CANCELLED | UNVERIFIED).
 */

'use strict';

const ExecutionStatus = {
  SUCCESS: 'SUCCESS',
  FAILED: 'FAILED',
  REQUIRES_CONFIRMATION: 'REQUIRES_CONFIRMATION',
  CANCELLED: 'CANCELLED',
  UNVERIFIED: 'UNVERIFIED'
};

const BUILTIN_TOOLS = [
  {
    name: 'NAVIGATE',
    backend: 'browser',
    description: 'Navigate the active browser tab to a URL or search query.',
    permissions: { kind: 'page' },
    parameters: {
      type: 'object',
      properties: { url: { type: 'string' }, query: { type: 'string' } },
      anyOfRequired: ['url', 'query']
    }
  },
  {
    name: 'NEW_TAB',
    backend: 'browser',
    description: 'Open a new browser tab with an optional URL.',
    permissions: { kind: 'readonly' },
    parameters: { type: 'object', properties: { url: { type: 'string' } } }
  },
  {
    name: 'CLOSE_TAB',
    backend: 'browser',
    description: 'Close the active tab or tabs matching target/except filter.',
    permissions: { kind: 'page' },
    parameters: { type: 'object', properties: { target: { type: 'string' }, except: { type: 'string' } } }
  },
  {
    name: 'SWITCH_TAB',
    backend: 'browser',
    description: 'Switch focus to an open tab by index, title, or URL.',
    permissions: { kind: 'readonly' },
    parameters: {
      type: 'object',
      properties: { target: { type: 'string' }, index: { type: 'number' }, query: { type: 'string' }, tabId: { type: 'string' }, title: { type: 'string' }, url: { type: 'string' }, id: { type: 'string' } },
      anyOfRequired: ['target', 'index', 'query', 'tabId', 'title', 'url', 'id']
    }
  },
  { name: 'GO_BACK', backend: 'browser', description: 'Navigate back in active tab.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'GO_FORWARD', backend: 'browser', description: 'Navigate forward in active tab.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'RELOAD', backend: 'browser', description: 'Reload active tab.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  {
    name: 'SCROLL',
    backend: 'browser',
    description: 'Scroll the active page.',
    permissions: { kind: 'readonly' },
    parameters: { type: 'object', properties: { direction: { type: 'string' }, amount: { type: 'number' } } }
  },
  {
    name: 'CLICK_SELECTOR',
    backend: 'browser',
    description: 'Click a page element by numeric scene ID, semantic label, or CSS selector.',
    permissions: { kind: 'page' },
    parameters: {
      type: 'object',
      properties: { selector: { type: 'string' }, target: { type: 'string' }, label: { type: 'string' } },
      anyOfRequired: ['selector', 'target', 'label']
    }
  },
  {
    name: 'CLICK_COORDINATE',
    backend: 'browser',
    description: 'Click at viewport coordinates (x, y).',
    permissions: { kind: 'page' },
    parameters: {
      type: 'object',
      properties: { x: { type: 'number' }, y: { type: 'number' }, target: { type: 'string' }, label: { type: 'string' } },
      required: ['x', 'y']
    }
  },
  {
    name: 'INPUT_TEXT',
    backend: 'browser',
    description: 'Type text into an input element by numeric scene ID, label, or selector.',
    permissions: { kind: 'page' },
    parameters: {
      type: 'object',
      properties: { selector: { type: 'string' }, target: { type: 'string' }, text: { type: 'string' }, value: { type: 'string' }, clear: { type: 'boolean' }, enter: { type: 'boolean' } },
      anyOfRequired: ['selector', 'target'],
      required: ['text']
    }
  },
  {
    name: 'MODIFY_DOM',
    backend: 'browser',
    description: 'Modify a DOM element style, text, or visibility.',
    permissions: { kind: 'page' },
    parameters: {
      type: 'object',
      properties: { selector: { type: 'string' }, target: { type: 'string' }, action: { type: 'string' }, value: { type: 'string' } },
      anyOfRequired: ['selector', 'target']
    }
  },
  {
    name: 'TERMINAL_EXEC',
    backend: 'terminal',
    description: 'Execute a local shell command via TerminalBridge.',
    permissions: { kind: 'shell' },
    parameters: {
      type: 'object',
      properties: { command: { type: 'string' }, cmd: { type: 'string' }, cwd: { type: 'string' }, timeoutMs: { type: 'number' } },
      anyOfRequired: ['command', 'cmd']
    }
  },
  {
    name: 'OPEN_APP',
    backend: 'desktop',
    description: 'Launch a local desktop application.',
    permissions: { kind: 'desktop' },
    parameters: {
      type: 'object',
      properties: { name: { type: 'string' }, app: { type: 'string' } },
      anyOfRequired: ['name', 'app']
    }
  },
  {
    name: 'PC_CLICK',
    backend: 'desktop',
    description: 'Click a desktop UI element by text, id, or screen coordinates.',
    permissions: { kind: 'desktop' },
    parameters: { type: 'object', properties: { text: { type: 'string' }, target: { type: 'string' }, id: { type: 'number' }, x: { type: 'number' }, y: { type: 'number' }, x1000: { type: 'number' }, y1000: { type: 'number' } } }
  },
  {
    name: 'PC_MOVE',
    backend: 'desktop',
    description: 'Move mouse cursor on desktop.',
    permissions: { kind: 'desktop' },
    parameters: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, x1000: { type: 'number' }, y1000: { type: 'number' } } }
  },
  {
    name: 'PC_TYPE',
    backend: 'desktop',
    description: 'Type text into active desktop application.',
    permissions: { kind: 'desktop' },
    parameters: { type: 'object', properties: { text: { type: 'string' }, target: { type: 'string' }, enter: { type: 'boolean' } }, required: ['text'] }
  },
  {
    name: 'PC_PRESS',
    backend: 'desktop',
    description: 'Press a keyboard shortcut or key chord.',
    permissions: { kind: 'desktop' },
    parameters: {
      type: 'object',
      properties: { keys: { type: 'string' }, shortcut: { type: 'string' }, chord: { type: 'string' } },
      anyOfRequired: ['keys', 'shortcut', 'chord']
    }
  },
  {
    name: 'WHATSAPP_SEND',
    backend: 'browser',
    description: 'Send a WhatsApp message to the explicitly requested phone number; sending is consent-gated.',
    permissions: { kind: 'page' },
    parameters: {
      type: 'object',
      properties: { phone: { type: 'string' }, message: { type: 'string' }, url: { type: 'string' } },
      required: ['phone', 'message']
    }
  },
  {
    name: 'WHATSAPP_CHAT_SEND',
    backend: 'browser',
    description: 'Send a WhatsApp message to the explicitly requested contact; sending is consent-gated.',
    permissions: { kind: 'page' },
    parameters: {
      type: 'object',
      properties: { contact: { type: 'string' }, target: { type: 'string' }, phone: { type: 'string' }, message: { type: 'string' }, text: { type: 'string' }, secretCode: { type: 'string' }, file: { type: 'string' } },
      anyOfRequired: ['contact', 'target', 'phone'],
      required: ['message']
    }
  },
  {
    name: 'WHATSAPP_UNREAD_CLICK',
    backend: 'browser',
    description: 'Open the first unread WhatsApp chat without sending a message.',
    permissions: { kind: 'page' },
    parameters: { type: 'object', properties: {} }
  },
  {
    name: 'FORGE_BUILD_TOOL',
    backend: 'forge',
    description: 'Build, test in sandbox, and register a custom tool.',
    permissions: { kind: 'forge' },
    parameters: {
      type: 'object',
      properties: { id: { type: 'string' }, name: { type: 'string' }, goal: { type: 'string' }, description: { type: 'string' }, code: { type: 'string' }, testCode: { type: 'string' }, runtime: { type: 'string' } },
      anyOfRequired: ['goal', 'description', 'code']
    }
  },
  {
    name: 'FORGE_RUN_TOOL',
    backend: 'forge',
    description: 'Execute a verified forged tool.',
    permissions: { kind: 'forge' },
    parameters: {
      type: 'object',
      properties: { id: { type: 'string' }, toolId: { type: 'string' }, name: { type: 'string' }, input: { type: 'object' } },
      anyOfRequired: ['id', 'toolId', 'name']
    }
  },
  { name: 'RESEARCH_TOPIC', backend: 'meta', description: 'Run multi-tab research synthesis on a topic.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: { topic: { type: 'string' }, query: { type: 'string' } }, anyOfRequired: ['topic', 'query'] } },
  { name: 'COMPARE_PRICES', backend: 'meta', description: 'Compare product prices across sources.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: { product: { type: 'string' } } } },
  { name: 'PAGE_ANALYSIS_OR_QA', backend: 'meta', description: 'Answer user question directly without side effects.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  {
    name: 'GET_TABS',
    backend: 'browser',
    description: 'List all open browser tabs with index, title, URL, active and loading state.',
    permissions: { kind: 'readonly' },
    parameters: { type: 'object', properties: {} }
  },
  {
    name: 'GET_CONSOLE_LOGS',
    backend: 'browser',
    description: 'Read recent page console messages (level, message, source) captured from live tabs.',
    permissions: { kind: 'readonly' },
    parameters: { type: 'object', properties: { limit: { type: 'number' }, level: { type: 'string' } } }
  },
  {
    name: 'GET_NETWORK_LOGS',
    backend: 'browser',
    description: 'Read recent network requests (method, URL, status, duration, failures) captured from live sessions.',
    permissions: { kind: 'readonly' },
    parameters: { type: 'object', properties: { limit: { type: 'number' }, filter: { type: 'string' }, failedOnly: { type: 'boolean' } } }
  },
  {
    name: 'GET_PERFORMANCE_METRICS',
    backend: 'browser',
    description: 'Measure live page performance: load timing, TTFB, DOM node count, resources, JS heap, and process memory.',
    permissions: { kind: 'readonly' },
    parameters: { type: 'object', properties: {} }
  },
  { name: 'TOGGLE_DEVTOOLS', backend: 'browser', description: 'Toggle DevTools.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'DEVTOOLS_SWITCH_PANEL', backend: 'browser', description: 'Switch DevTools panel.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: { panel: { type: 'string' } } } },
  { name: 'FOCUS_PAGE', backend: 'browser', description: 'Focus page view.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'FOCUS_DEVTOOLS', backend: 'browser', description: 'Focus DevTools.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'OPEN_SETTINGS', backend: 'browser', description: 'Open Settings.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'OPEN_BOOKMARKS', backend: 'browser', description: 'Open Bookmarks.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'OPEN_HISTORY', backend: 'browser', description: 'Open History.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'TOGGLE_BOOKMARK', backend: 'browser', description: 'Toggle bookmark.', permissions: { kind: 'page' }, parameters: { type: 'object', properties: {} } },
  { name: 'OPEN_DASHBOARD', backend: 'browser', description: 'Open Dashboard.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'SHOW_METRICS_OVERLAY', backend: 'browser', description: 'Show metrics overlay.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'INSPECT_ELEMENT', backend: 'browser', description: 'Inspect DOM element.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: { selector: { type: 'string' }, target: { type: 'string' } } } },
  { name: 'CAPTURE_VIEWPORT', backend: 'browser', description: 'Capture browser viewport.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'ANALYZE_IMAGES', backend: 'browser', description: 'Analyze images on page.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'DOWNLOAD_IMAGE', backend: 'browser', description: 'Download image.', permissions: { kind: 'page' }, parameters: { type: 'object', properties: {} } },
  { name: 'PLAY_VIDEO_FROM_THUMBNAIL', backend: 'browser', description: 'Play video from thumbnail.', permissions: { kind: 'page' }, parameters: { type: 'object', properties: { query: { type: 'string' } } } },
  { name: 'WAIT_FOR_ELEMENT', backend: 'browser', description: 'Wait for selector to appear.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: { selector: { type: 'string' }, target: { type: 'string' } } } },
  {
    name: 'UPLOAD_FILE',
    backend: 'browser',
    description: 'Upload a user-selected local file to a page input; the app must not choose or read arbitrary files.',
    permissions: { kind: 'page' },
    parameters: { type: 'object', properties: { path: { type: 'string' }, filePath: { type: 'string' }, file: { type: 'string' }, files: { type: 'array' }, target: { type: 'string' }, selector: { type: 'string' } }, anyOfRequired: ['path', 'filePath', 'file', 'files'] }
  },
  {
    name: 'ATTACH_FILE',
    backend: 'browser',
    description: 'Attach a user-selected local file to the active page; the app must not choose or read arbitrary files.',
    permissions: { kind: 'page' },
    parameters: { type: 'object', properties: { path: { type: 'string' }, filePath: { type: 'string' }, file: { type: 'string' }, files: { type: 'array' }, target: { type: 'string' }, selector: { type: 'string' } }, anyOfRequired: ['path', 'filePath', 'file', 'files'] }
  },
  { name: 'PC_READ', backend: 'desktop', description: 'Read active desktop window text.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'SYSTEM_VOLUME', backend: 'desktop', description: 'Adjust system volume.', permissions: { kind: 'desktop' }, parameters: { type: 'object', properties: { action: { type: 'string' }, level: { type: 'number' } } } },
  { name: 'DESKTOP_SCREENSHOT', backend: 'desktop', description: 'Capture desktop screenshot.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'THEME_SET', backend: 'browser', description: 'Set browser theme.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: { theme: { type: 'string' } } } },
  { name: 'THEME_TOGGLE', backend: 'browser', description: 'Toggle browser theme.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'REQUEST_BIOMETRIC_AUTH', backend: 'meta', description: 'Request biometric auth.', permissions: { kind: 'readonly' }, parameters: { type: 'object', properties: {} } },
  { name: 'FILL_CREDENTIAL', backend: 'browser', description: 'Fill saved credential after biometric auth.', permissions: { kind: 'page' }, parameters: { type: 'object', properties: {} } }
];

class UnifiedToolRegistry {
  constructor() {
    this.tools = new Map();
    for (const def of BUILTIN_TOOLS) {
      this.register(def);
    }
  }

  register(def) {
    if (!def || !def.name) throw new Error('Tool definition requires a name');
    this.tools.set(String(def.name).toUpperCase(), {
      ...def,
      name: String(def.name).toUpperCase()
    });
  }

  get(name) {
    return this.tools.get(String(name || '').toUpperCase()) || null;
  }

  list() {
    return Array.from(this.tools.values());
  }

  validate(actionName, rawParams = {}) {
    const def = this.get(actionName);
    if (!def) {
      return { valid: false, errors: [`Unknown action type: "${actionName}"`], tool: null };
    }

    const params = (rawParams && typeof rawParams === 'object') ? rawParams : {};
    const schema = def.parameters || {};
    const errors = [];

    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        const val = params[reqKey];
        if (val === undefined || val === null || (typeof val === 'string' && !val.trim())) {
          errors.push(`${def.name} requires "${reqKey}"`);
        }
      }
    }

    if (Array.isArray(schema.anyOfRequired) && schema.anyOfRequired.length > 0) {
      const hasAny = schema.anyOfRequired.some((k) => {
        const val = params[k];
        return val !== undefined && val !== null && (typeof val !== 'string' || val.trim().length > 0);
      });
      if (!hasAny) {
        errors.push(`${def.name} requires one of [${schema.anyOfRequired.join(', ')}]`);
      }
    }

    if (schema.properties) {
      for (const [key, propSchema] of Object.entries(schema.properties)) {
        const val = params[key];
        if (val === undefined || val === null) continue;
        if (propSchema.type === 'number' && !Number.isFinite(Number(val))) {
          errors.push(`${def.name}.${key} must be a number`);
        } else if (propSchema.type === 'boolean' && typeof val !== 'boolean') {
          errors.push(`${def.name}.${key} must be a boolean`);
        } else if (propSchema.type === 'string' && typeof val !== 'string') {
          errors.push(`${def.name}.${key} must be a string`);
        } else if (propSchema.type === 'object' && (!val || typeof val !== 'object' || Array.isArray(val))) {
          errors.push(`${def.name}.${key} must be an object`);
        } else if (propSchema.type === 'array' && !Array.isArray(val)) {
          errors.push(`${def.name}.${key} must be an array`);
        }
      }
    }

    return { valid: errors.length === 0, errors, tool: def };
  }

  toOpenAITools(options = {}) {
    const includeBackends = Array.isArray(options.includeBackends) ? new Set(options.includeBackends) : null;
    const excludeNames = new Set((options.excludeNames || []).map((name) => String(name).toUpperCase()));
    return this.list()
      .filter((tool) => !excludeNames.has(tool.name))
      .filter((tool) => !includeBackends || includeBackends.has(tool.backend))
      .map((t) => {
        const schema = t.parameters || {};
        const parameters = {
          type: 'object',
          properties: schema.properties || {}
        };
        if (Array.isArray(schema.required) && schema.required.length > 0) {
          parameters.required = schema.required;
        }
        if (Array.isArray(schema.anyOfRequired) && schema.anyOfRequired.length > 0) {
          parameters.anyOf = schema.anyOfRequired.map((key) => ({ required: [key] }));
        }
        return {
          type: 'function',
          function: {
            name: t.name,
            description: t.description,
            parameters
          }
        };
      });
  }

  static classifyOutcome(result = {}) {
    if (result.cancelled) return ExecutionStatus.CANCELLED;
    if (result.refused || result.requiresConfirmation) return ExecutionStatus.REQUIRES_CONFIRMATION;
    if (result.unverified) return ExecutionStatus.UNVERIFIED;
    if (result.success === false) return ExecutionStatus.FAILED;
    return ExecutionStatus.SUCCESS;
  }
}

module.exports = {
  UnifiedToolRegistry,
  ExecutionStatus,
  BUILTIN_TOOLS
};

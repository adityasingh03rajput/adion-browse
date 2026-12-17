/**
 * Adion Forge - Tool Registry
 *
 * Manages user-owned, dynamically forged tools as first-class assets under
 * `.data/forge/tools/<tool-id>/`. Each tool has a `manifest.json`, an entry
 * script (`tool.js` / `tool.py` / `tool.ps1`), and a test suite (`tool.test.js` etc.).
 */

const fs = require('fs');
const path = require('path');

const VALID_RUNTIMES = new Set(['node', 'python', 'powershell']);

const DEFAULT_EXT_BY_RUNTIME = {
  node: 'js',
  python: 'py',
  powershell: 'ps1'
};

function sanitizeToolId(raw) {
  return String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || `tool-${Date.now()}`;
}

class ForgeToolRegistry {
  constructor(options = {}) {
    this.customBaseDir = options.baseDir || null;
    this.baseDataDir = options.dataDir || path.join(process.cwd(), '.data');
    this.profileId = options.profileId || 'default';
    this.legacyBaseDir = path.join(this.baseDataDir, 'forge', 'tools');
    this.baseDir = this.customBaseDir || this.legacyBaseDir;
    this.tools = new Map();
  }

  switchProfile(profileId, { isDefaultProfile = false } = {}) {
    if (this.customBaseDir || !profileId || profileId === this.profileId) return;
    this.profileId = String(profileId);
    const profToolsDir = path.join(this.baseDataDir, 'profiles', this.profileId, 'forge', 'tools');
    if (isDefaultProfile && fs.existsSync(this.legacyBaseDir) && !fs.existsSync(profToolsDir)) {
      try {
        fs.mkdirSync(path.dirname(profToolsDir), { recursive: true });
        fs.cpSync(this.legacyBaseDir, profToolsDir, { recursive: true });
      } catch (_) {}
    }
    this.baseDir = profToolsDir;
    this.init();
  }

  init() {
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
    this.reloadTools();
  }

  reloadTools() {
    this.tools.clear();
    if (!fs.existsSync(this.baseDir)) return;

    const entries = fs.readdirSync(this.baseDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const toolDir = path.join(this.baseDir, entry.name);
      const manifestPath = path.join(toolDir, 'manifest.json');
      if (!fs.existsSync(manifestPath)) continue;

      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        const id = sanitizeToolId(manifest.id || entry.name);
        this.tools.set(id, {
          ...manifest,
          id,
          toolDir,
          entryPath: path.join(toolDir, manifest.entry || 'tool.js'),
          testPath: manifest.testEntry ? path.join(toolDir, manifest.testEntry) : null
        });
      } catch (err) {
        console.warn(`[ForgeRegistry] Failed to load manifest in ${toolDir}:`, err.message);
      }
    }
  }

  listTools() {
    return Array.from(this.tools.values()).map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      version: t.version,
      runtime: t.runtime,
      entry: t.entry,
      testEntry: t.testEntry,
      inputSchema: t.inputSchema,
      permissions: t.permissions,
      ownership: t.ownership,
      license: t.license,
      enabled: t.enabled,
      testStatus: t.testStatus,
      lastTestOutput: t.lastTestOutput,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt
    }));
  }

  getTool(id) {
    const cleanId = sanitizeToolId(id);
    return this.tools.get(cleanId) || null;
  }

  getToolWithSource(id) {
    const tool = this.getTool(id);
    if (!tool) return null;
    let code = '';
    let testCode = '';
    try {
      if (tool.entryPath && fs.existsSync(tool.entryPath)) {
        code = fs.readFileSync(tool.entryPath, 'utf8');
      }
      if (tool.testPath && fs.existsSync(tool.testPath)) {
        testCode = fs.readFileSync(tool.testPath, 'utf8');
      }
    } catch (_) {
      // ignore read errors
    }
    return { ...tool, code, testCode };
  }

  saveTool(spec = {}) {
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }

    const runtime = VALID_RUNTIMES.has(spec.runtime) ? spec.runtime : 'node';
    const ext = DEFAULT_EXT_BY_RUNTIME[runtime];
    const id = sanitizeToolId(spec.id || spec.name);
    const existing = this.tools.get(id);
    const now = new Date().toISOString();

    const toolDir = path.join(this.baseDir, id);
    if (!fs.existsSync(toolDir)) {
      fs.mkdirSync(toolDir, { recursive: true });
    }

    const entry = spec.entry || (existing && existing.entry) || `tool.${ext}`;
    const testEntry = spec.testEntry || (existing && existing.testEntry) || `tool.test.${ext}`;

    const entryPath = path.join(toolDir, entry);
    const testPath = path.join(toolDir, testEntry);

    if (typeof spec.code === 'string') {
      fs.writeFileSync(entryPath, spec.code, 'utf8');
    }
    if (typeof spec.testCode === 'string') {
      fs.writeFileSync(testPath, spec.testCode, 'utf8');
    }

    const permissions = {
      fsRead: Boolean(spec.permissions?.fsRead ?? existing?.permissions?.fsRead ?? false),
      fsWrite: Boolean(spec.permissions?.fsWrite ?? existing?.permissions?.fsWrite ?? false),
      network: Boolean(spec.permissions?.network ?? existing?.permissions?.network ?? false),
      shell: Boolean(spec.permissions?.shell ?? existing?.permissions?.shell ?? false)
    };

    const manifest = {
      id,
      name: String(spec.name || existing?.name || id).trim(),
      description: String(spec.description || existing?.description || '').trim(),
      version: String(spec.version || existing?.version || '1.0.0'),
      runtime,
      entry,
      testEntry,
      inputSchema: spec.inputSchema || existing?.inputSchema || { type: 'object', properties: {} },
      permissions,
      ownership: {
        owner: spec.owner || existing?.ownership?.owner || 'user',
        createdBy: 'adion-forge'
      },
      license: spec.license || existing?.license || 'User-Owned',
      enabled: spec.enabled !== undefined ? Boolean(spec.enabled) : (existing ? existing.enabled : true),
      testStatus: spec.testStatus || (typeof spec.code === 'string' ? 'untested' : (existing?.testStatus || 'untested')),
      lastTestOutput: spec.lastTestOutput !== undefined ? spec.lastTestOutput : (existing?.lastTestOutput || ''),
      createdAt: existing?.createdAt || now,
      updatedAt: now
    };

    fs.writeFileSync(path.join(toolDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

    const record = {
      ...manifest,
      toolDir,
      entryPath,
      testPath
    };
    this.tools.set(id, record);
    return record;
  }

  updateTestResult(id, passed, output = '') {
    const tool = this.getTool(id);
    if (!tool) return null;
    return this.saveTool({
      ...tool,
      testStatus: passed ? 'passed' : 'failed',
      lastTestOutput: String(output || '').slice(0, 4000)
    });
  }

  toggleTool(id, enabled) {
    const tool = this.getTool(id);
    if (!tool) return null;
    return this.saveTool({
      ...tool,
      enabled: Boolean(enabled)
    });
  }

  deleteTool(id) {
    const cleanId = sanitizeToolId(id);
    const tool = this.tools.get(cleanId);
    if (!tool) return { success: false, reason: `Tool "${cleanId}" not found.` };

    try {
      fs.rmSync(tool.toolDir, { recursive: true, force: true });
      this.tools.delete(cleanId);
      return { success: true, id: cleanId };
    } catch (err) {
      return { success: false, reason: err.message };
    }
  }

  getToolSummaryForPrompt() {
    const active = this.listTools().filter((t) => t.enabled && t.testStatus === 'passed');
    if (active.length === 0) return '';
    return active
      .map((t) => `- \`${t.id}\` (${t.runtime}): ${t.description || t.name}`)
      .join('\n');
  }
}

module.exports = {
  ForgeToolRegistry,
  sanitizeToolId,
  VALID_RUNTIMES
};

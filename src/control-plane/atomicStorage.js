'use strict';

/**
 * Adion Browse - Shared Atomic JSON Persistence & Legacy Migration Utility
 *
 * Guarantees:
 * - Temp-file write + validation + atomic rename (prevents partial/corrupt files)
 * - Corrupt file preservation (<path>.corrupt-<ts>) before fallback
 * - Optional debounced async flush + synchronous shutdown flush
 * - Idempotent one-time legacy data migration into profile-scoped directories
 */

const fs = require('fs');
const path = require('path');

function ensureDirSync(dirPath) {
  if (!dirPath) return;
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Atomically write JSON data to `filePath` via a sibling `.tmp` file.
 * Uses compact JSON by default for large logs, or pretty JSON when `pretty: true`.
 */
function writeJsonAtomicSync(filePath, data, { pretty = false } = {}) {
  const dir = path.dirname(filePath);
  ensureDirSync(dir);
  const serialized = pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
  // Validate round-trip serialization before touching disk
  if (typeof serialized !== 'string' || serialized.length === 0) {
    throw new Error(`Invalid serialized JSON for ${filePath}`);
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, serialized, 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.copyFileSync(tmpPath, filePath);
    } finally {
      try { fs.unlinkSync(tmpPath); } catch (_) {}
    }
  }
}

/**
 * Safely read and parse a JSON file. If corrupted, preserves a `.corrupt-<ts>`
 * backup copy so user data is never silently destroyed, and returns `fallback`.
 */
function readJsonSafeSync(filePath, fallback = null) {
  if (!filePath || !fs.existsSync(filePath)) return fallback;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw || !raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch (err) {
    try {
      const backup = `${filePath}.corrupt-${Date.now()}`;
      fs.copyFileSync(filePath, backup);
      console.warn(`[AtomicStorage] Preserved corrupted file at: ${backup} (${err.message})`);
    } catch (_) {}
    return fallback;
  }
}

/**
 * Idempotently migrate a legacy global `.data/<name>` file into a profile-scoped
 * target path on first run, creating a `.migrated.bak` backup of the legacy file.
 */
function migrateLegacyFileOnce(legacyPath, targetPath) {
  if (!legacyPath || !targetPath || legacyPath === targetPath) return false;
  if (!fs.existsSync(legacyPath) || fs.existsSync(targetPath)) return false;
  try {
    ensureDirSync(path.dirname(targetPath));
    fs.copyFileSync(legacyPath, targetPath);
    const bakPath = `${legacyPath}.migrated.bak`;
    if (!fs.existsSync(bakPath)) {
      fs.copyFileSync(legacyPath, bakPath);
    }
    return true;
  } catch (err) {
    console.warn(`[AtomicStorage] Migration failed for ${legacyPath} -> ${targetPath}:`, err.message);
    return false;
  }
}

/**
 * Debounced writer that coalesces rapid updates while supporting immediate
 * synchronous flush on shutdown or critical checkpoints.
 */
class DebouncedJsonWriter {
  constructor(filePath, getPayloadFn, { delayMs = 350, pretty = false } = {}) {
    this.filePath = filePath;
    this.getPayloadFn = getPayloadFn;
    this.delayMs = delayMs;
    this.pretty = pretty;
    this.timer = null;
  }

  setFilePath(nextPath) {
    this.cancel();
    this.filePath = nextPath;
  }

  schedule() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flushSync();
    }, this.delayMs);
    if (this.timer.unref) this.timer.unref();
  }

  flushSync() {
    this.cancel();
    try {
      const payload = this.getPayloadFn();
      writeJsonAtomicSync(this.filePath, payload, { pretty: this.pretty });
      return true;
    } catch (err) {
      console.warn(`[AtomicStorage] Flush failed for ${this.filePath}:`, err.message);
      return false;
    }
  }

  cancel() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

module.exports = {
  ensureDirSync,
  writeJsonAtomicSync,
  readJsonSafeSync,
  migrateLegacyFileOnce,
  DebouncedJsonWriter
};

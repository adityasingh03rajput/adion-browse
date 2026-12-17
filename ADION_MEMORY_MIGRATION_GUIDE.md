# Adion Browse — Memory Architecture Migration Guide

## Overview
Phase 12 migrates Adion Browse from global `.data/` JSON singletons to **profile-scoped, schema-versioned atomic storage** under `.data/profiles/<profileId>/` without losing existing user data.

## Legacy -> New Storage Layout
| Component | Legacy Path | New Profile-Scoped Path | Migration Behavior |
| --- | --- | --- | --- |
| `Store` | `.data/adion-profile.json` | `.data/profiles/<defaultProfileId>/adion-profile.json` | Copied once via `migrateLegacyFileOnce()`; backup retained at `.data/adion-profile.json.migrated.bak`. |
| `JarvisSession` | `.data/jarvis_session.json` | `.data/profiles/<defaultProfileId>/jarvis_session.json` | Copied once; legacy turns without `status` default to `'success'`; old `pageText` stripped on load/save. Schema bumped to `schemaVersion: 2`. |
| `SessionManager` | `.data/session_interactions.json` | `.data/profiles/<defaultProfileId>/session_interactions.json` | Copied once; schema bumped to `schemaVersion: 2`. |
| `ForgeToolRegistry` | `.data/forge/tools/` | `.data/profiles/<defaultProfileId>/forge/tools/` | Copied recursively once when `isDefaultProfile` is true. |

## Idempotency & Rollback Safety
1. Migrations run **only if** the legacy file exists and the target profile file does **not** exist (`migrateLegacyFileOnce`).
2. Legacy files are **never deleted**; a `.migrated.bak` copy is preserved before transformation.
3. Corrupt JSON files encountered during `readJsonSafeSync()` are preserved as `<filename>.corrupt-<timestamp>` before falling back to defaults.
4. Deleting a non-last profile via `ProfileManager.remove(id)` removes `.data/profiles/<id>/` safely while leaving all other profiles intact.

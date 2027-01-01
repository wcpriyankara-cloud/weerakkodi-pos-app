// ============================================================================
// File: lib/dexieDb.js
// Description: Unified Proxy Adapter - forwards ALL calls to lib/localDb.js
// ⚠️ DO NOT create a second Dexie() instance here. That causes refresh data loss.
// ============================================================================

export * from './localDb';
import { localDb } from './localDb';

export default localDb;
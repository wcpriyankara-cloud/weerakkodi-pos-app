// ============================================================================
// File: lib/dexieDb.js
// Description: Unified Proxy forwarding directly to lib/localDb.js
// ============================================================================

export * from './localDb';
import { localDb } from './localDb';

export default localDb;
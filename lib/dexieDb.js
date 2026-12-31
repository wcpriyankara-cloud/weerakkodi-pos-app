// lib/dexieDb.js · Unified Proxy to localDb.js
import localDb, { 
  ensureDbOpen, 
  saveToLocal, 
  getLocalRecords, 
  getUnsyncedRecords, 
  markSynced 
} from './localDb';

export { ensureDbOpen, saveToLocal, getLocalRecords, getUnsyncedRecords, markSynced };
export const db = localDb;
export const dexieDb = localDb;
export default localDb;
// lib/dexieDb.js
// ✅ Pure Proxy Adapter re-exporting Unified Schema v18 and LocalStorage Mirror
export * from './localDb';
import { localDb } from './localDb';
export default localDb;
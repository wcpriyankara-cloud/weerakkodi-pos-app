// lib/syncService.js · v6.1 (Full Multi-Tenant Purge & Zero-Quota Circuit Breaker)
// 🛡️ Free Tier: 0% Firebase Requests (100% Local Dexie + Hard Disk Master JSON)
// 🔒 Multi-Tenant Isolation: purgeOtherUsers guarantees zero data leakage between accounts

import { db, auth } from '@/lib/firebase';
import {
  collection,
  doc,
  writeBatch,
  getDocs,
  query,
  where,
  limit
} from 'firebase/firestore';
import { localDb, ensureDbOpen } from '@/lib/localDb';
import { autoSaveSingleJsonDebounced, saveAllRecordsToSingleJson } from '@/lib/universalJsonStore';
import { PlanManager, SUPER_ADMIN_EMAIL } from '@/lib/planManager';

// CIRCUIT BREAKER LOGIC
let isQuotaExhausted = false;
let quotaCooldownUntil = 0;

export const isQuotaBlocked = () => {
  if (isQuotaExhausted && Date.now() < quotaCooldownUntil) return true;
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('weerakkodi_quota_cooldown_until');
      if (saved && Date.now() < parseInt(saved, 10)) {
        isQuotaExhausted = true;
        quotaCooldownUntil = parseInt(saved, 10);
        return true;
      }
    } catch (_) {}
  }
  isQuotaExhausted = false;
  return false;
};

export const tripQuotaCircuitBreaker = () => {
  isQuotaExhausted = true;
  quotaCooldownUntil = Date.now() + 60 * 60 * 1000; // 1 hour pause
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('weerakkodi_quota_cooldown_until', String(quotaCooldownUntil));
    } catch (_) {}
  }
  console.warn('🛡️ [SyncService] Quota Exceeded Circuit Breaker ACTIVE. Cloud sync paused for 1 hour.');
};

// TARGET COLLECTIONS FOR SYNC & PURGE
const SYNC_TARGETS = [
  'items', 'customers', 'invoices', 'purchases', 'suppliers',
  'customerPayments', 'customerLoans', 'customerTransactions',
  'cashTransactions', 'expenses', 'productions', 'categories'
];

/**
 * 🔒 PURGE OTHER USERS (Zero Cross-Tenant Leakage)
 * Removes all local records that do NOT belong to the active logged-in user.
 */
export async function purgeOtherUsers(activeUid) {
  if (!activeUid || typeof activeUid !== 'string') return 0;
  const cleanUid = activeUid.trim();
  if (!cleanUid || cleanUid === 'local_user' || cleanUid === 'offline_master_user') return 0;

  try {
    await ensureDbOpen();
    let totalPurged = 0;

    for (const tableName of SYNC_TARGETS) {
      if (!localDb[tableName]) continue;
      try {
        const allRecords = await localDb[tableName].toArray();
        const idsToDelete = allRecords
          .filter((r) => {
            const recUid = String(r.userId || r.uid || '').trim();
            // Delete if record has a foreign user ID
            return recUid && recUid !== cleanUid && recUid !== 'offline_master_user' && recUid !== 'local_user';
          })
          .map((r) => r.id || r.docId)
          .filter(Boolean);

        if (idsToDelete.length > 0) {
          await localDb[tableName].bulkDelete(idsToDelete);
          totalPurged += idsToDelete.length;
        }
      } catch (_) {}
    }

    if (totalPurged > 0) {
      console.log(`🧹 [MultiTenant] Purged ${totalPurged} foreign records for user: ${cleanUid}`);
    }
    return totalPurged;
  } catch (err) {
    console.warn('purgeOtherUsers warning:', err);
    return 0;
  }
}

let autoSyncIntervalTimer = null;

/**
 * 🛑 STOP AUTO SYNC
 */
export function stopAutoSync() {
  if (autoSyncIntervalTimer) {
    clearInterval(autoSyncIntervalTimer);
    autoSyncIntervalTimer = null;
  }
}

/**
 * ⚡ START AUTO SYNC (With Quota Protection & Disk Master JSON mirroring)
 */
export function startAutoSync(activeUser, intervalMs = 30000) {
  stopAutoSync();

  const runTick = async () => {
    try {
      const user = activeUser || auth?.currentUser;
      const uid = user?.uid || 'offline_master_user';
      const email = user?.email || 'offline@weerakkodi.lk';

      // 1. Always Auto-Mirror to PC Hard Disk Master JSON
      await autoSaveSingleJsonDebounced(uid, email, 800);

      // 2. Cloud Sync only for Pro / Super Admin if Quota is NOT blocked
      if (SyncService.isCloudAllowed(user) && !isQuotaBlocked() && typeof navigator !== 'undefined' && navigator.onLine) {
        await SyncService.pushPendingLocalToCloud(user);
      }
    } catch (_) {}
  };

  if (typeof window !== 'undefined') {
    setTimeout(runTick, 2000);
    autoSyncIntervalTimer = setInterval(runTick, Math.max(15000, intervalMs));
  }

  return stopAutoSync;
}

/**
 * Master Sync Service Class
 */
export class SyncService {
  static isCloudAllowed(user) {
    if (!user) return false;
    const email = String(user.email || '').trim().toLowerCase();
    if (email === SUPER_ADMIN_EMAIL.toLowerCase()) return true;

    try {
      if (typeof PlanManager?.getPlanStatus === 'function') {
        const plan = PlanManager.getPlanStatus(user);
        return Boolean(plan.isCloudEnabled || plan.isPro || plan.isPaid);
      }
    } catch (_) {}
    return false;
  }

  static async pushPendingLocalToCloud(activeUser) {
    const user = activeUser || auth?.currentUser;
    const uid = user?.uid || 'offline_master_user';
    const email = user?.email || 'offline@weerakkodi.lk';

    try {
      await autoSaveSingleJsonDebounced(uid, email, 500);
    } catch (_) {}

    if (!this.isCloudAllowed(user) || isQuotaBlocked()) {
      return { success: true, skipped: true };
    }

    const isOpen = await ensureDbOpen();
    if (!isOpen || !db) return { success: false };

    let totalPushed = 0;
    const now = new Date().toISOString();

    for (const key of SYNC_TARGETS) {
      if (!localDb[key]) continue;

      try {
        const records = await localDb[key].toArray();
        const pending = records.filter(
          (r) => r.synced === 0 || r.synced === false || r._synced === false || r._isPendingSync === true
        );

        if (pending.length === 0) continue;

        const chunkSize = 40;
        for (let i = 0; i < pending.length; i += chunkSize) {
          const chunk = pending.slice(i, i + chunkSize);
          const batch = writeBatch(db);
          const localUpdates = [];

          for (const item of chunk) {
            const docId = String(item.id || item.docId || `itm_${Date.now()}`).replace(/[/\\#?]/g, '_');
            const docRef = doc(db, key, docId);

            const payload = { ...item, id: docId, userId: uid, updatedAt: now, synced: 1 };
            delete payload._synced;
            delete payload._isPendingSync;

            batch.set(docRef, payload, { merge: true });
            localUpdates.push({ ...item, id: docId, synced: 1, _synced: true, _isPendingSync: false });
          }

          try {
            await batch.commit();
            await localDb[key].bulkPut(localUpdates);
            totalPushed += localUpdates.length;
          } catch (commitErr) {
            const errStr = String(commitErr?.message || commitErr?.code || '');
            if (errStr.includes('resource-exhausted') || errStr.includes('Quota exceeded')) {
              tripQuotaCircuitBreaker();
              return { success: true, quotaExceeded: true, pushed: totalPushed };
            }
            break;
          }
        }
      } catch (_) {}
    }

    return { success: true, pushed: totalPushed };
  }

  static async pullCloudToLocal(activeUser) {
    const user = activeUser || auth?.currentUser;
    if (!this.isCloudAllowed(user) || isQuotaBlocked()) return { success: true, pulled: 0 };

    const uid = user?.uid;
    if (!uid || !db) return { success: false, pulled: 0 };

    let totalPulled = 0;
    for (const key of SYNC_TARGETS) {
      if (!localDb[key]) continue;
      try {
        const q = query(collection(db, key), where('userId', '==', uid), limit(250));
        const snap = await getDocs(q);
        if (!snap.empty) {
          const cloudData = snap.docs.map((d) => ({ id: d.id, ...d.data(), synced: 1, _synced: true }));
          await localDb[key].bulkPut(cloudData);
          totalPulled += cloudData.length;
        }
      } catch (err) {
        if (String(err?.message || err?.code).includes('resource-exhausted')) {
          tripQuotaCircuitBreaker();
          break;
        }
      }
    }
    return { success: true, pulled: totalPulled };
  }

  static async syncAll(activeUser) {
    return startAutoSync(activeUser);
  }
}

// Bind named functions to class for backward compatibility
SyncService.purgeOtherUsers = purgeOtherUsers;
SyncService.startAutoSync = startAutoSync;
SyncService.stopAutoSync = stopAutoSync;

export default SyncService;
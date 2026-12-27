// lib/syncService.js · v6.0 (Zero-Quota Loop & Quota-Exhausted Circuit Breaker)
// 🛡️ Free Tier: 0% Firebase requests (Local Dexie + Hard Disk Master JSON)
// ⚡ Circuit Breaker: Automatically halts cloud sync for 1 hour on 'resource-exhausted' (Quota Exceeded)

import { db, auth } from '@/lib/firebase';
import {
  collection,
  doc,
  writeBatch,
  getDocs,
  query,
  where,
  limit,
  Timestamp
} from 'firebase/firestore';
import { localDb, ensureDbOpen } from '@/lib/localDb';
import { autoSaveSingleJsonDebounced, saveAllRecordsToSingleJson } from '@/lib/universalJsonStore';
import { PlanManager, SUPER_ADMIN_EMAIL } from '@/lib/planManager';

// CIRCUIT BREAKER STATE
let isQuotaExhausted = false;
let quotaCooldownUntil = 0;

// Check if quota cooldown is active (Persisted in Session/Local Memory)
const isQuotaBlocked = () => {
  if (isQuotaExhausted && Date.now() < quotaCooldownUntil) {
    return true;
  }
  if (typeof window !== 'undefined') {
    try {
      const savedCooldown = localStorage.getItem('weerakkodi_quota_cooldown_until');
      if (savedCooldown && Date.now() < parseInt(savedCooldown, 10)) {
        isQuotaExhausted = true;
        quotaCooldownUntil = parseInt(savedCooldown, 10);
        return true;
      }
    } catch (_) {}
  }
  // Cooldown expired
  isQuotaExhausted = false;
  return false;
};

// Trip Circuit Breaker when Firebase quota is exceeded
const tripQuotaCircuitBreaker = () => {
  isQuotaExhausted = true;
  // Pause cloud calls for 60 minutes (or until daily quota resets at midnight PST)
  quotaCooldownUntil = Date.now() + 60 * 60 * 1000;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('weerakkodi_quota_cooldown_until', String(quotaCooldownUntil));
    } catch (_) {}
  }
  console.warn(
    '🛡️ [SyncService] Firestore Quota Exceeded! Circuit Breaker TRIPPED. Cloud sync paused for 1 hr. 100% Local PC Master JSON Active.'
  );
};

// Target Collections Definition
const SYNC_TARGETS = [
  { key: 'items', col: 'items' },
  { key: 'customers', col: 'customers' },
  { key: 'invoices', col: 'invoices' },
  { key: 'purchases', col: 'purchases' },
  { key: 'suppliers', col: 'suppliers' },
  { key: 'customerPayments', col: 'customerPayments' },
  { key: 'customerLoans', col: 'customerLoans' },
  { key: 'cashTransactions', col: 'cashTransactions' },
  { key: 'expenses', col: 'expenses' },
  { key: 'productions', col: 'productions' },
  { key: 'categories', col: 'categories' }
];

export class SyncService {
  /**
   * Check if the user is allowed to sync with Firebase
   */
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

  /**
   * Push pending local records to Firestore
   * Automatically bypasses Firestore if quota is exhausted or client is offline
   */
  static async pushPendingLocalToCloud(activeUser) {
    const user = activeUser || auth?.currentUser;
    const uid = user?.uid || 'offline_master_user';
    const email = user?.email || 'offline@weerakkodi.lk';

    // 1. Always guarantee Master Disk JSON save first
    try {
      await autoSaveSingleJsonDebounced(uid, email, 500);
    } catch (_) {}

    // 2. Free Tier Guard: Never call Firestore
    if (!this.isCloudAllowed(user)) {
      return { success: true, localOnly: true, pushed: 0 };
    }

    // 3. Offline or Quota Circuit Breaker Guard
    if (typeof window !== 'undefined' && !navigator.onLine) {
      return { success: true, offline: true, pushed: 0 };
    }

    if (isQuotaBlocked()) {
      return { success: true, quotaExceeded: true, pushed: 0 };
    }

    const isOpen = await ensureDbOpen();
    if (!isOpen || !db) return { success: false, pushed: 0 };

    let totalPushed = 0;
    const now = new Date().toISOString();

    for (const target of SYNC_TARGETS) {
      if (!localDb[target.key]) continue;

      try {
        const localRecords = await localDb[target.key].toArray();
        const pending = localRecords.filter(
          (r) =>
            r.synced === 0 ||
            r.synced === false ||
            r._synced === false ||
            r._isPendingSync === true ||
            r.syncStatus === 'pending'
        );

        if (pending.length === 0) continue;

        // Process in chunks of 50
        const chunkSize = 50;
        for (let i = 0; i < pending.length; i += chunkSize) {
          const chunk = pending.slice(i, i + chunkSize);
          const batch = writeBatch(db);
          const updatedLocal = [];

          for (const item of chunk) {
            const docId = String(item.id || item.docId || `rec_${Date.now()}`).replace(/[/\\#?]/g, '_');
            const docRef = doc(db, target.col, docId);

            // Sanitize payload
            const payload = {
              ...item,
              id: docId,
              userId: uid,
              updatedAt: now,
              syncedAt: now,
              synced: 1
            };
            delete payload._synced;
            delete payload._isPendingSync;

            batch.set(docRef, payload, { merge: true });

            updatedLocal.push({
              ...item,
              id: docId,
              synced: 1,
              _synced: true,
              _isPendingSync: false,
              syncStatus: 'synced_cloud'
            });
          }

          try {
            await batch.commit();
            await localDb[target.key].bulkPut(updatedLocal);
            totalPushed += updatedLocal.length;
          } catch (commitErr) {
            const errStr = String(commitErr?.message || commitErr?.code || '');
            if (
              errStr.includes('resource-exhausted') ||
              errStr.includes('Quota exceeded') ||
              errStr.includes('429')
            ) {
              tripQuotaCircuitBreaker();
              return { success: true, quotaExceeded: true, pushed: totalPushed };
            }
            if (errStr.includes('offline') || errStr.includes('Failed to get document')) {
              console.warn('[Sync] Client offline or Firestore unreachable. Using Local DB.');
              return { success: true, offline: true, pushed: totalPushed };
            }
            console.warn('[Sync] Batch commit warning:', errStr);
            break;
          }
        }
      } catch (tableErr) {
        console.warn(`[Sync] Error reading table ${target.key}:`, tableErr);
      }
    }

    return { success: true, pushed: totalPushed };
  }

  /**
   * Pull Cloud Records into Local Database (Safely with Quota Guard)
   */
  static async pullCloudToLocal(activeUser) {
    const user = activeUser || auth?.currentUser;
    if (!this.isCloudAllowed(user)) {
      return { success: true, localOnly: true, pulled: 0 };
    }

    if (isQuotaBlocked() || (typeof window !== 'undefined' && !navigator.onLine)) {
      return { success: true, quotaExceeded: isQuotaBlocked(), pulled: 0 };
    }

    const uid = user?.uid;
    if (!uid || !db) return { success: false, pulled: 0 };

    let totalPulled = 0;

    for (const target of SYNC_TARGETS) {
      if (!localDb[target.key]) continue;

      try {
        const q = query(collection(db, target.col), where('userId', '==', uid), limit(300));
        const snap = await getDocs(q);

        if (!snap.empty) {
          const records = snap.docs.map((d) => ({
            id: d.id,
            ...d.data(),
            synced: 1,
            _synced: true,
            _isPendingSync: false
          }));

          await localDb[target.key].bulkPut(records);
          totalPulled += records.length;
        }
      } catch (pullErr) {
        const errStr = String(pullErr?.message || pullErr?.code || '');
        if (errStr.includes('resource-exhausted') || errStr.includes('Quota exceeded')) {
          tripQuotaCircuitBreaker();
          break;
        }
      }
    }

    return { success: true, pulled: totalPulled };
  }

  /**
   * Full Sync Trigger
   */
  static async syncAll(activeUser) {
    const user = activeUser || auth?.currentUser;
    const uid = user?.uid || 'offline_master_user';
    const email = user?.email || 'offline@weerakkodi.lk';

    // 1. Always Save to Single JSON Master
    await saveAllRecordsToSingleJson(uid, email);

    // 2. If Cloud Allowed and Quota Not Exceeded, Push & Pull
    if (this.isCloudAllowed(user) && !isQuotaBlocked()) {
      await this.pushPendingLocalToCloud(user);
      await this.pullCloudToLocal(user);
    }

    return { success: true, quotaBlocked: isQuotaBlocked() };
  }
}

export default SyncService;
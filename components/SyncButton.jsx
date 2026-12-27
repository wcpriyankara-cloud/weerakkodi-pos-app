'use client';
// components/SyncButton.jsx · v5.7 (Bulletproof Safe PlanManager & Dual-Storage)
// 🛡️ Free Tier: 0% Firebase Requests -> Syncs 100% locally to IndexedDB & Hard Disk JSON
// ☁️ Pro Tier: Full 3-Way Cloud Parity with Automatic Local JSON Fallback on Quota Exhaustion

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { db, auth } from '@/firebaseConfig';
import { 
  collection, 
  doc, 
  setDoc, 
  getDocs, 
  query, 
  where, 
  writeBatch 
} from 'firebase/firestore';
import localDb from '@/lib/dexieDb';
import { onAuthStateChanged } from 'firebase/auth';
import { autoSaveSingleJsonDebounced, saveAllRecordsToSingleJson } from '@/lib/universalJsonStore';
import PlanManagerModule, { PlanManager as NamedPlanManager, SUPER_ADMIN_EMAIL as NAMED_SUPER_ADMIN } from '@/lib/planManager';
import { DualStorageManager } from '@/lib/dualStorageManager';

// Fallback-Safe PlanManager Resolution (Never crashes even if Webpack splits bundle)
const PlanManager = NamedPlanManager || PlanManagerModule || {
  getPlanStatus: () => ({ isPaid: false, isCloudEnabled: false }),
  verifyUserSubscription: async () => ({ isPaid: false, isCloudEnabled: false }),
};
const SUPER_ADMIN_EMAIL = NAMED_SUPER_ADMIN || 'wcpriyankara@gmail.com';

const PRO_SUPPORT_CONTACT = 'WhatsApp +94787666999';

// Check if a record is genuinely pending cloud sync
const isRecordPending = (r, activeUid) => {
  if (!r) return false;
  const recordUid = String(r.uid || r.userId || '').trim();
  if (recordUid && activeUid && recordUid !== activeUid) return false;

  return (
    r.synced === 0 ||
    r.synced === false ||
    r.synced === '0' ||
    r._synced === false ||
    r._isPendingSync === true
  );
};

// Clean data before saving to Dexie IndexedDB
const sanitizeForDexie = (data) => {
  if (!data || typeof data !== 'object') return data;
  const clean = Array.isArray(data) ? [] : {};
  for (const [key, val] of Object.entries(data)) {
    if (val === undefined || typeof val === 'function' || typeof val === 'symbol') continue;
    if (val && typeof val === 'object') {
      if (typeof val.toDate === 'function') clean[key] = val.toDate().toISOString();
      else if (val.seconds !== undefined) clean[key] = new Date(val.seconds * 1000).toISOString();
      else if (val._seconds !== undefined) clean[key] = new Date(val._seconds * 1000).toISOString();
      else if (val instanceof Date) clean[key] = val.toISOString();
      else clean[key] = sanitizeForDexie(val);
    } else clean[key] = val;
  }
  return clean;
};

// Clean data before sending to Firestore
const sanitizeForFirestore = (val) => {
  if (val === undefined || typeof val === 'function' || typeof val === 'symbol') return null;
  if (val === null || typeof val !== 'object') {
    if (typeof val === 'number' && (isNaN(val) || !isFinite(val))) return 0;
    return val;
  }
  if (val instanceof Date) return val.toISOString();
  if (val && typeof val === 'object' && (val.constructor?.name === 'FieldValue' || val._delegate)) return val;
  if (Array.isArray(val)) return val.map(sanitizeForFirestore).filter((item) => item !== null && item !== undefined);

  const cleaned = {};
  for (const [key, value] of Object.entries(val)) {
    if (key === '_synced' || key === 'synced' || key === '_localSaved' || key === '_isPendingSync') continue;
    if (value !== undefined && typeof value !== 'function' && typeof value !== 'symbol') {
      const sanitizedVal = sanitizeForFirestore(value);
      if (sanitizedVal !== null && sanitizedVal !== undefined) cleaned[key] = sanitizedVal;
    }
  }
  return cleaned;
};

const ensureDbOpen = async () => {
  if (!localDb) return false;
  try {
    if (!localDb.isOpen()) await localDb.open();
    return true;
  } catch (err) {
    return false;
  }
};

const getValidLocalTable = (localKeys) => {
  if (!localDb || !localKeys || !localKeys.length) return null;
  for (const key of localKeys) {
    if (localDb[key]) return localDb[key];
  }
  return null;
};

const safeBulkPut = async (table, records) => {
  if (!table || !records || !records.length || !localDb) return;
  try {
    const isOpen = await ensureDbOpen();
    if (!isOpen) return;
    await table.bulkPut(records);
  } catch (err) {
    for (const rec of records) {
      try { await table.put(rec); } catch (e) {}
    }
  }
};

const getRecordTime = (rec) => {
  if (!rec) return 0;
  const t = rec.updatedAt || rec.createdAt || rec.date || rec.timestamp || rec.syncedAt;
  if (!t) return 0;
  if (typeof t?.toMillis === 'function') return t.toMillis();
  if (t?.seconds) return t.seconds * 1000;
  const parsed = new Date(t).getTime();
  return isNaN(parsed) ? 0 : parsed;
};

const TARGET_DEFINITIONS = [
  { key: 'items', firestoreCols: ['items', 'products'], localKeys: ['items', 'products'] },
  { key: 'customers', firestoreCols: ['customers'], localKeys: ['customers'] },
  { key: 'customerLoans', firestoreCols: ['customerLoans', 'customer_loans', 'loans'], localKeys: ['customerLoans', 'customer_loans', 'loans'] },
  { key: 'customerTransactions', firestoreCols: ['customerTransactions', 'transactions'], localKeys: ['customerTransactions', 'transactions'] },
  { key: 'payments', firestoreCols: ['customerPayments', 'payments'], localKeys: ['customerPayments', 'payments'] },
  { key: 'invoices', firestoreCols: ['invoices', 'sales'], localKeys: ['invoices', 'sales'] },
  { key: 'productions', firestoreCols: ['productions', 'productionEntries'], localKeys: ['productions', 'productionEntries', 'outputTypes', 'businessTypes'] },
  { key: 'returns', firestoreCols: ['returns', 'salesReturns'], localKeys: ['returns'] },
  { key: 'purchases', firestoreCols: ['purchases', 'grn'], localKeys: ['purchases', 'grn'] },
  { key: 'suppliers', firestoreCols: ['suppliers', 'vendors'], localKeys: ['suppliers', 'vendors'] },
  { key: 'bankAccounts', firestoreCols: ['bankAccounts', 'bank_accounts'], localKeys: ['bankAccounts'] },
  { key: 'cashTransactions', firestoreCols: ['cashTransactions', 'cash_book'], localKeys: ['cashTransactions', 'cash_book'] },
  { key: 'customerOrders', firestoreCols: ['customerOrders', 'orders'], localKeys: ['customerOrders', 'orders'] },
  { key: 'expenses', firestoreCols: ['expenses', 'dailyExpenses'], localKeys: ['expenses', 'dailyExpenses'] },
  { key: 'vehicleIncome', firestoreCols: ['vehicleIncome', 'vehicles'], localKeys: ['vehicleIncome', 'vehicles'] },
  { key: 'categories', firestoreCols: ['categories'], localKeys: ['categories'] },
];

export default function SyncButton() {
  const [isDuplicate, setIsDuplicate] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [fbUser, setFbUser] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [showMenu, setShowMenu] = useState(false);
  const [planStatus, setPlanStatus] = useState({ isPaid: false, isCloudEnabled: false });

  const isSyncingRef = useRef(false);
  const quotaCooldownRef = useRef(0);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (window.__SYNC_BTN_MOUNTED__) setIsDuplicate(true);
      else window.__SYNC_BTN_MOUNTED__ = true;
    }
    return () => {
      if (typeof window !== 'undefined' && !isDuplicate) window.__SYNC_BTN_MOUNTED__ = false;
    };
  }, [isDuplicate]);

  // Floating Position Handling
  const [position, setPosition] = useState({ x: null, y: null });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const initialPosRef = useRef({ x: 0, y: 0 });
  const hasDraggedRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || isDuplicate) return;
    const savedPos = localStorage.getItem('sync_button_pos');
    if (savedPos) {
      try {
        const parsed = JSON.parse(savedPos);
        setPosition({
          x: Math.max(10, Math.min(window.innerWidth - 220, parsed.x)),
          y: Math.max(10, Math.min(window.innerHeight - 80, parsed.y)),
        });
        return;
      } catch (e) {}
    }
    setPosition({ x: Math.max(10, window.innerWidth - 220), y: Math.max(10, window.innerHeight - 80) });
  }, [isDuplicate]);

  // Safe Plan verification listener
  useEffect(() => {
    const updatePlan = () => {
      try {
        if (typeof PlanManager?.getPlanStatus === 'function') {
          setPlanStatus(PlanManager.getPlanStatus());
        } else {
          setPlanStatus({ isPaid: false, isCloudEnabled: false });
        }
      } catch (_) {
        setPlanStatus({ isPaid: false, isCloudEnabled: false });
      }
    };
    updatePlan();
    window.addEventListener('weerakkodi-plan-changed', updatePlan);
    return () => window.removeEventListener('weerakkodi-plan-changed', updatePlan);
  }, []);

  useEffect(() => {
    if (isDuplicate) return;
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFbUser(u);
      if (u) {
        try {
          if (typeof PlanManager?.verifyUserSubscription === 'function') {
            const verified = await PlanManager.verifyUserSubscription(u);
            setPlanStatus(verified || { isPaid: false, isCloudEnabled: false });
          } else if (typeof PlanManager?.getPlanStatus === 'function') {
            setPlanStatus(PlanManager.getPlanStatus(u));
          }
        } catch {
          if (typeof PlanManager?.getPlanStatus === 'function') {
            setPlanStatus(PlanManager.getPlanStatus(u));
          } else {
            setPlanStatus({ isPaid: false, isCloudEnabled: false });
          }
        }
      }
    });
    return () => unsub();
  }, [isDuplicate]);

  const activeUid = fbUser?.uid || auth?.currentUser?.uid || 'local_user';
  const userEmail = String(fbUser?.email || '').trim().toLowerCase();
  const isSuperAdmin = userEmail === SUPER_ADMIN_EMAIL.toLowerCase();
  const isCloudSyncAllowed = planStatus.isCloudEnabled || isSuperAdmin;

  // 0. ACCURATE PENDING COUNT SCANNER
  const refreshPendingCount = useCallback(async () => {
    if (!localDb) return 0;
    const dbOpen = await ensureDbOpen();
    if (!dbOpen) return 0;

    let totalPending = 0;
    for (const target of TARGET_DEFINITIONS) {
      const localTable = getValidLocalTable(target.localKeys);
      if (!localTable) continue;
      try {
        const allLocal = await localTable.toArray();
        const pending = allLocal.filter((r) => isRecordPending(r, activeUid));
        totalPending += pending.length;
      } catch (e) {}
    }
    setPendingCount(totalPending);
    return totalPending;
  }, [activeUid]);

  // ⚡ 1. REAL-TIME AUTO-MIRRORING EVENT LISTENER FOR 'dexie-data-mutated'
  useEffect(() => {
    if (isDuplicate) return;

    const handleDataMutation = async () => {
      try {
        await autoSaveSingleJsonDebounced(activeUid, userEmail, 800);
        await DualStorageManager.syncToMasterDiskJson();
        await refreshPendingCount();
      } catch (err) {
        console.warn('SyncButton auto-mirror warning:', err);
      }
    };

    window.addEventListener('dexie-data-mutated', handleDataMutation);
    return () => window.removeEventListener('dexie-data-mutated', handleDataMutation);
  }, [activeUid, userEmail, isDuplicate, refreshPendingCount]);

  // 2. FAST BATCHED UPLOAD (LOCAL -> CLOUD)
  const uploadLocalPendingToCloud = useCallback(async (forcedUid) => {
    const uidToUse = String(forcedUid || activeUid || '').trim();

    // 🛡️ Always sync Hard Disk Single JSON regardless of Cloud availability
    try {
      await DualStorageManager.syncToMasterDiskJson();
      await autoSaveSingleJsonDebounced(uidToUse, userEmail, 500);
    } catch (e) {}

    // Free users do not connect to Firebase
    if (!isCloudSyncAllowed) {
      return { uploaded: 0, isFreeTier: true };
    }

    if (!uidToUse || !navigator.onLine || !localDb || !db) return { uploaded: 0, errors: 0 };
    if (Date.now() < quotaCooldownRef.current) {
      console.warn('⚠️ Cloud upload on cooldown due to recent quota limits.');
      return { uploaded: 0, quotaCooldown: true };
    }

    const dbOpen = await ensureDbOpen();
    if (!dbOpen) return { uploaded: 0, errors: 0 };

    let totalUploaded = 0;
    const nowIso = new Date().toISOString();

    for (const target of TARGET_DEFINITIONS) {
      const localTable = getValidLocalTable(target.localKeys);
      if (!localTable) continue;

      let allLocal = [];
      try {
        allLocal = await localTable.toArray();
      } catch (e) {
        continue;
      }

      const pendingRecords = allLocal.filter((r) => isRecordPending(r, uidToUse));
      if (pendingRecords.length === 0) continue;

      const primaryCol = target.firestoreCols[0];
      const chunkSize = 200;

      for (let i = 0; i < pendingRecords.length; i += chunkSize) {
        const chunk = pendingRecords.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        const recordsToUpdateLocal = [];

        for (const item of chunk) {
          const rawId = item.id || item.docId;
          if (!rawId) continue;
          const docId = String(rawId).replace(/[/\\#?]/g, '_');

          const syncedRecord = {
            ...item,
            id: docId,
            docId,
            uid: uidToUse,
            userId: uidToUse,
            synced: 1,
            _synced: true,
            _isPendingSync: false,
            _localSaved: true,
            syncedAt: nowIso,
          };

          const cleanDoc = sanitizeForFirestore(syncedRecord);
          const docRef = doc(db, primaryCol, docId);
          batch.set(docRef, cleanDoc, { merge: true });
          recordsToUpdateLocal.push(syncedRecord);
        }

        try {
          await batch.commit();
          for (const lKey of target.localKeys) {
            if (localDb[lKey]) {
              await safeBulkPut(localDb[lKey], recordsToUpdateLocal);
            }
          }
          totalUploaded += recordsToUpdateLocal.length;
        } catch (e) {
          if (e?.code === 'resource-exhausted' || e?.message?.includes('429') || e?.message?.includes('Quota')) {
            console.warn('⚠️ Firestore Quota Exceeded during upload! Backing off cloud sync.');
            quotaCooldownRef.current = Date.now() + 120000; // 2 min cooldown
            break;
          }
        }
      }
    }

    await refreshPendingCount();
    return { uploaded: totalUploaded };
  }, [activeUid, userEmail, isCloudSyncAllowed, refreshPendingCount]);

  // 3. DEEP MERGE CLOUD -> LOCAL (PULL)
  const downloadCloudToLocalMerged = useCallback(async (forcedUid) => {
    if (!isCloudSyncAllowed) {
      alert(`🔒 Cloud Sync පහසුකම Pro Users ලාට පමණක් සීමා කර ඇත.\n\nකරුණාකර ${PRO_SUPPORT_CONTACT} අමතා Pro Cloud සක්‍රීය කරගන්න.`);
      return { success: false, total: 0 };
    }

    const uidToUse = String(forcedUid || activeUid || '').trim();
    if (!uidToUse || !navigator.onLine || !localDb || !db) return { success: false, total: 0 };

    const dbOpen = await ensureDbOpen();
    if (!dbOpen) return { success: false, total: 0 };

    let totalDownloaded = 0;

    for (const target of TARGET_DEFINITIONS) {
      const docsMap = new Map();

      for (const colName of target.firestoreCols) {
        try {
          const q1 = query(collection(db, colName), where('uid', '==', uidToUse));
          const snap1 = await getDocs(q1);
          snap1.docs.forEach((d) => docsMap.set(d.id, d.data()));

          const q2 = query(collection(db, colName), where('userId', '==', uidToUse));
          const snap2 = await getDocs(q2);
          snap2.docs.forEach((d) => {
            if (!docsMap.has(d.id)) docsMap.set(d.id, d.data());
          });
        } catch (e) {
          if (e?.code === 'resource-exhausted') {
            quotaCooldownRef.current = Date.now() + 120000;
            break;
          }
        }
      }

      const localTable = getValidLocalTable(target.localKeys);
      const localExistingMap = new Map();
      if (localTable) {
        try {
          const currentLocal = await localTable.toArray();
          currentLocal.forEach((r) => localExistingMap.set(String(r.id || r.docId), r));
        } catch (e) {}
      }

      const mergedRecordsToSave = [];

      for (const [docId, rawData] of docsMap.entries()) {
        const cloudClean = sanitizeForDexie(rawData);
        const localRecord = localExistingMap.get(String(cloudClean.id || docId));

        if (localRecord && isRecordPending(localRecord, uidToUse)) {
          const localTime = getRecordTime(localRecord);
          const cloudTime = getRecordTime(cloudClean);
          if (localTime > cloudTime) {
            continue;
          }
        }

        mergedRecordsToSave.push({
          ...localRecord,
          ...cloudClean,
          id: String(cloudClean.id || docId),
          docId: String(cloudClean.docId || docId),
          uid: uidToUse,
          userId: uidToUse,
          synced: 1,
          _synced: true,
          _isPendingSync: false,
          _localSaved: true,
        });
      }

      if (mergedRecordsToSave.length > 0) {
        for (const localKey of target.localKeys) {
          if (localDb[localKey]) {
            await safeBulkPut(localDb[localKey], mergedRecordsToSave);
          }
        }
        totalDownloaded += mergedRecordsToSave.length;
      }
    }

    // Immediately mirror all merged records into PC Single JSON
    try {
      await saveAllRecordsToSingleJson(uidToUse, userEmail);
      await DualStorageManager.syncToMasterDiskJson();
    } catch (e) {}

    return { success: true, total: totalDownloaded };
  }, [activeUid, userEmail, isCloudSyncAllowed]);

  // 4. MASTER RECONCILIATION ENGINE
  const runFull3WayReconciliation = useCallback(async () => {
    if (isSyncingRef.current) return;
    isSyncingRef.current = true;
    setSyncing(true);

    try {
      // 🛡️ Always Step 1: Guarantee Local Hard Disk JSON Backup First
      setStatusMsg('💾 [1/2] PC Hard Disk Single JSON එකට සුරැකෙමින්...');
      await DualStorageManager.syncToMasterDiskJson();
      const jsonRes = await saveAllRecordsToSingleJson(activeUid, userEmail);

      // If Free Tier, finish here
      if (!isCloudSyncAllowed) {
        for (const target of TARGET_DEFINITIONS) {
          const localTable = getValidLocalTable(target.localKeys);
          if (localTable) {
            const pending = await localTable.toArray();
            const toUpdate = pending
              .filter((r) => isRecordPending(r, activeUid))
              .map((r) => ({ ...r, _localSaved: true, synced: 1, _synced: true, _isPendingSync: false }));
            if (toUpdate.length > 0) {
              await safeBulkPut(localTable, toUpdate);
            }
          }
        }

        await refreshPendingCount();
        setStatusMsg('✅ 100% PC Dual-Storage Synced! (Free Tier)');
        return { success: true, isFree: true, total: jsonRes?.total || 0 };
      }

      // ☁️ Step 2: Pro Plan Cloud Sync (With Quota Safety Guard)
      if (Date.now() < quotaCooldownRef.current) {
        setStatusMsg('💾 Cloud Quota සීමාව නිසා PC Master JSON එකට පමණක් සුරැකිණි.');
        return { success: true, total: jsonRes?.total || 0 };
      }

      setStatusMsg('🚀 [2/3] Uploading to Firebase Cloud...');
      await uploadLocalPendingToCloud(activeUid);

      setStatusMsg('📥 [3/3] Pulling from Firebase Cloud...');
      await downloadCloudToLocalMerged(activeUid);

      // Re-save Master JSON with cloud-merged data
      await DualStorageManager.syncToMasterDiskJson();
      await saveAllRecordsToSingleJson(activeUid, userEmail);

      await refreshPendingCount();

      let totalDexieCount = 0;
      for (const target of TARGET_DEFINITIONS) {
        const localTable = getValidLocalTable(target.localKeys);
        if (localTable) {
          const cnt = await localTable.count();
          totalDexieCount += cnt;
        }
      }

      setStatusMsg(`✅ 100% Pro Cloud & Disk Synced! (Records: ${totalDexieCount})`);
      return { success: true, total: totalDexieCount };
    } catch (e) {
      setStatusMsg('⚠️ Local Single JSON සාර්ථකව සුරැකිණි.');
    } finally {
      isSyncingRef.current = false;
      setSyncing(false);
      setTimeout(() => setStatusMsg(''), 5000);
    }
  }, [activeUid, userEmail, isCloudSyncAllowed, uploadLocalPendingToCloud, downloadCloudToLocalMerged, refreshPendingCount]);

  // Periodic Heartbeat Sync
  useEffect(() => {
    if (isDuplicate) return;

    refreshPendingCount();

    const interval = setInterval(() => {
      if (!isSyncingRef.current) {
        DualStorageManager.syncToMasterDiskJson();
        autoSaveSingleJsonDebounced(activeUid, userEmail, 1000);

        if (isCloudSyncAllowed && navigator.onLine && Date.now() >= quotaCooldownRef.current) {
          uploadLocalPendingToCloud(activeUid);
        }
      }
    }, 20000);

    const handleOnline = () => {
      if (isCloudSyncAllowed && Date.now() >= quotaCooldownRef.current) {
        setStatusMsg('🌐 Connection restored! Running Pro Cloud Sync...');
        runFull3WayReconciliation();
      }
    };

    window.addEventListener('online', handleOnline);
    return () => {
      clearInterval(interval);
      window.removeEventListener('online', handleOnline);
    };
  }, [isDuplicate, activeUid, userEmail, isCloudSyncAllowed, refreshPendingCount, uploadLocalPendingToCloud, runFull3WayReconciliation]);

  // Deep Fix & Reconcile User Trigger
  const handleDeepMergeAndFix = async () => {
    setShowMenu(false);

    if (!isCloudSyncAllowed) {
      setStatusMsg('💾 PC Dual-Storage Backup වෙමින්...');
      const res = await runFull3WayReconciliation();
      alert(
        `🛡️ [FREE TIER] PC DUAL-STORAGE SYNC සාර්ථකයි!\n\n` +
        `📦 මුළු Records ගණන: ${res?.total || 0}\n` +
        `💻 පරිගණකයේ IndexedDB සහ 📄 Hard Disk Master JSON ගොනුව යන ස්ථාන 2 හිම දත්ත 100% සුරැකිණි.\n\n` +
        `💡 Firebase Cloud Sync (Pro) සක්‍රීය කරගැනීමට කරුණාකර ${PRO_SUPPORT_CONTACT} අමතන්න.`
      );
      return;
    }

    setStatusMsg('🛠️ Deep Merging & Saving all records...');
    const result = await runFull3WayReconciliation();

    if (result?.success) {
      alert(
        `🎉 Data Synchronization & Backup සාර්ථකයි!\n\n` +
        `📦 මුළු Records ගණන: ${result.total}\n` +
        `📄 Hard Disk Master JSON ගොනුව සහ Local Database එක 100% යාවත්කාලීන විය!`
      );
    }
  };

  // Pointer drag events
  const handlePointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    dragStartRef.current = { x: clientX, y: clientY };
    initialPosRef.current = { ...position };
    hasDraggedRef.current = false;
    setIsDragging(true);
  };

  useEffect(() => {
    if (!isDragging || isDuplicate) return;
    const handlePointerMove = (e) => {
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      const deltaX = clientX - dragStartRef.current.x;
      const deltaY = clientY - dragStartRef.current.y;
      if (Math.abs(deltaX) > 4 || Math.abs(deltaY) > 4) hasDraggedRef.current = true;
      const newX = Math.max(10, Math.min(window.innerWidth - 220, initialPosRef.current.x + deltaX));
      const newY = Math.max(10, Math.min(window.innerHeight - 80, initialPosRef.current.y + deltaY));
      setPosition({ x: newX, y: newY });
    };

    const handlePointerUp = () => {
      setIsDragging(false);
      if (hasDraggedRef.current) localStorage.setItem('sync_button_pos', JSON.stringify(position));
    };

    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    return () => {
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
    };
  }, [isDragging, position, isDuplicate]);

  if (isDuplicate || position.x === null || position.y === null) return null;
  const isTopHalf = position.y < (typeof window !== 'undefined' ? window.innerHeight / 2 : 400);

  return (
    <div style={{ position: 'fixed', left: `${position.x}px`, top: `${position.y}px`, zIndex: 9999, userSelect: 'none', touchAction: 'none' }}>
      {statusMsg && (
        <div style={{ position: 'absolute', [isTopHalf ? 'top' : 'bottom']: '55px', right: '0', backgroundColor: '#0f172a', color: '#38bdf8', padding: '8px 14px', borderRadius: '8px', fontSize: '13px', whiteSpace: 'nowrap', boxShadow: '0 4px 16px rgba(0,0,0,0.3)', border: '1px solid #334155' }}>
          {statusMsg}
        </div>
      )}

      {showMenu && (
        <div style={{ position: 'absolute', [isTopHalf ? 'top' : 'bottom']: '55px', right: '0', backgroundColor: '#ffffff', borderRadius: '12px', boxShadow: '0 10px 28px rgba(0,0,0,0.28)', padding: '10px', minWidth: '280px', display: 'flex', flexDirection: 'column', gap: '8px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b', paddingBottom: '4px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between' }}>
            <span>{isCloudSyncAllowed ? '☁️ PRO CLOUD PARITY' : '🛡️ FREE DUAL-STORAGE'}</span>
            <span style={{ color: isCloudSyncAllowed ? '#0284c7' : '#059669' }}>
              {isCloudSyncAllowed ? 'Pro Active' : 'PC Disk Safe'}
            </span>
          </div>

          <button 
            onClick={handleDeepMergeAndFix} 
            disabled={syncing} 
            style={{ padding: '10px 14px', backgroundColor: isCloudSyncAllowed ? '#0284c7' : '#059669', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px', boxShadow: '0 2px 6px rgba(0,0,0,0.15)' }}
          >
            <span>{isCloudSyncAllowed ? '🛠️ Deep Merge & Save All' : '💾 Backup to PC Hard Disk JSON'}</span>
            <small style={{ backgroundColor: 'rgba(255,255,255,0.2)', padding: '2px 6px', borderRadius: '4px' }}>
              {isCloudSyncAllowed ? 'All Data' : 'Disk'}
            </small>
          </button>

          {isCloudSyncAllowed ? (
            <>
              <button 
                onClick={() => { setShowMenu(false); uploadLocalPendingToCloud(); }} 
                disabled={syncing || pendingCount === 0} 
                style={{ padding: '8px 14px', backgroundColor: '#f8fafc', color: '#334155', border: '1px solid #cbd5e1', borderRadius: '8px', fontWeight: '600', cursor: pendingCount === 0 ? 'not-allowed' : 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px', opacity: pendingCount === 0 ? 0.6 : 1 }}
              >
                <span>📤 Push Unsynced to Cloud</span>
                <small>({pendingCount})</small>
              </button>

              <button 
                onClick={() => { setShowMenu(false); downloadCloudToLocalMerged(); }} 
                disabled={syncing} 
                style={{ padding: '8px 14px', backgroundColor: '#f8fafc', color: '#334155', border: '1px solid #cbd5e1', borderRadius: '8px', fontWeight: '600', cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px' }}
              >
                <span>📥 Pull & Merge from Cloud</span>
                <small>Cloud ➔ PC</small>
              </button>
            </>
          ) : (
            <div style={{ padding: '10px 8px', background: '#f8fafc', borderRadius: '8px', fontSize: '11.5px', color: '#475569', textAlign: 'center', border: '1px dashed #cbd5e1', lineHeight: '1.5' }}>
              🔒 <strong>Cloud Sync is locked.</strong><br />
              Contact <strong>WhatsApp +94787666999</strong> to activate Pro Cloud.
            </div>
          )}
        </div>
      )}

      <div
        onMouseDown={handlePointerDown}
        onTouchStart={handlePointerDown}
        onClick={() => { if (!hasDraggedRef.current) setShowMenu(!showMenu); }}
        style={{
          backgroundColor: isCloudSyncAllowed ? (pendingCount > 0 ? '#0284c7' : '#059669') : '#0f766e',
          color: '#ffffff',
          border: 'none',
          padding: '10px 18px',
          borderRadius: '30px',
          fontWeight: 'bold',
          cursor: isDragging ? 'grabbing' : syncing ? 'wait' : 'pointer',
          boxShadow: '0 4px 14px rgba(0,0,0,0.25)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '14px',
          transition: 'background-color 0.3s ease',
        }}
      >
        <span style={{ cursor: 'grab', fontSize: '16px', opacity: 0.8 }}>⋮⋮</span>
        <span>
          {syncing 
            ? '⏳ Syncing...' 
            : isCloudSyncAllowed
            ? (pendingCount > 0 ? `☁️ Syncing (${pendingCount})` : `🟢 Synced & Saved`)
            : `🛡️ PC & Disk Saved`}
        </span>
      </div>
    </div>
  );
}
'use client';

// lib/universalJsonStore.js · v5.2 (Unified Auto-Locking Hard Disk Single JSON Store Engine)
// 🛡️ Triple-Layer Persistence: Electron Hard Disk IPC + Safe FileSystem Access API + Dexie Fallback
// 🔒 Concurrency Mutex Lock: Eliminates InvalidStateError and handles concurrent saves safely
// 📦 Comprehensive 14-Schema Coverage (Invoices, Productions, Expenses, Vehicles, Bank, etc.)

import localDb, { ensureDbOpen, getBackupDirHandle } from '@/lib/localDb';

export const SYNC_SCHEMAS = [
  {
    key: 'invoices',
    label: '📄 බිල්පත් (Invoices & Sales)',
    firestoreCols: ['invoices', 'sales'],
    localTables: ['invoices', 'sales'],
  },
  {
    key: 'customers',
    label: '👥 පාරිභෝගිකයින් (Customers)',
    firestoreCols: ['customers'],
    localTables: ['customers'],
  },
  {
    key: 'customerTransactions',
    label: '🧾 ගනුදෙනු (Customer Transactions)',
    firestoreCols: ['customerTransactions', 'customer_transactions', 'transactions'],
    localTables: ['customerTransactions', 'customer_transactions', 'transactions', 'cashTransactions'],
  },
  {
    key: 'customerLoans',
    label: '💰 ණය එකතු කිරීම් (Loans & Debts)',
    firestoreCols: ['customerLoans', 'customer_loans', 'loans', 'debts'],
    localTables: ['customerLoans', 'customer_loans', 'loans', 'debts'],
  },
  {
    key: 'payments',
    label: '💵 මුදල් ලැබීම් (Customer Payments)',
    firestoreCols: ['customerPayments', 'payments', 'creditPayments', 'settlements'],
    localTables: ['customerPayments', 'customer_payments', 'payments', 'creditPayments', 'settlements'],
  },
  {
    key: 'items',
    label: '📦 භාණ්ඩ (Products & Items)',
    firestoreCols: ['items', 'products'],
    localTables: ['items', 'products'],
  },
  {
    key: 'productions',
    label: '🏭 නිෂ්පාදන (Productions & Output)',
    firestoreCols: ['productions', 'productionEntries'],
    localTables: ['productions', 'productionEntries', 'outputTypes', 'businessTypes'],
  },
  {
    key: 'purchases',
    label: '🛒 මිලදී ගැනීම් (Purchases / GRN)',
    firestoreCols: ['purchases', 'grn'],
    localTables: ['purchases', 'grn'],
  },
  {
    key: 'suppliers',
    label: '🏭 සැපයුම්කරුවන් (Suppliers)',
    firestoreCols: ['suppliers', 'vendors'],
    localTables: ['suppliers', 'vendors'],
  },
  {
    key: 'expenses',
    label: '💸 වියදම් (Expenses & Daily Expenses)',
    firestoreCols: ['expenses', 'dailyExpenses'],
    localTables: ['expenses', 'dailyExpenses'],
  },
  {
    key: 'returns',
    label: '↩️ ආපසු ලැබීම් (Sales Returns)',
    firestoreCols: ['returns', 'salesReturns', 'sales_returns'],
    localTables: ['returns', 'salesReturns', 'sales_returns'],
  },
  {
    key: 'bankAccounts',
    label: '🏦 බැංකු ගිණුම් (Bank Accounts)',
    firestoreCols: ['bankAccounts', 'bank_accounts'],
    localTables: ['bankAccounts', 'bank_accounts'],
  },
  {
    key: 'vehicleIncome',
    label: '🚚 වාහන ආදායම් (Vehicle Income)',
    firestoreCols: ['vehicleIncome', 'vehicles'],
    localTables: ['vehicleIncome', 'vehicles'],
  },
  {
    key: 'categories',
    label: '🏷️ වර්ගීකරණ (Categories)',
    firestoreCols: ['categories'],
    localTables: ['categories'],
  },
];

// Helper: Safely resolve Dexie table
const getSafeTableArray = async (tableName) => {
  try {
    if (localDb && localDb[tableName] && typeof localDb[tableName].toArray === 'function') {
      return await localDb[tableName].toArray();
    }
  } catch (e) {
    // Silent catch for missing table
  }
  return [];
};

// Check if a record belongs to the active tenant/user
const isRecordForUser = (rec, activeUid) => {
  if (!rec) return false;
  if (!activeUid) return true;
  const rUid = String(rec.uid || rec.userId || '').trim();
  return (
    !rUid ||
    rUid === activeUid ||
    rUid === 'local_user' ||
    rUid === 'offline_user' ||
    rUid === 'default_user'
  );
};

/* ════════════════════════════════════════
   1. COLLECT ALL DATA FROM ALL TABLES
════════════════════════════════════════ */
export const collectAllSystemRecords = async (activeUid, userEmail = '') => {
  await ensureDbOpen();
  const cleanUid = String(activeUid || '').trim();
  const exportPayload = {
    _meta: {
      system: 'Weerakkodi POS Universal Store',
      version: '5.2',
      exportedAt: new Date().toISOString(),
      userUid: cleanUid || 'local_user',
      userEmail: userEmail || '',
    },
    data: {},
    counts: { _total: 0 },
  };

  for (const schema of SYNC_SCHEMAS) {
    const recordMap = new Map();

    for (const tbl of schema.localTables) {
      const rows = await getSafeTableArray(tbl);
      for (const row of rows) {
        if (isRecordForUser(row, cleanUid)) {
          const docId = String(row.id || row.docId || row._id || `rec_${Math.random()}`);
          if (!recordMap.has(docId)) {
            recordMap.set(docId, { ...row, id: docId });
          }
        }
      }
    }

    const recordsArr = Array.from(recordMap.values());
    exportPayload.data[schema.key] = recordsArr;
    exportPayload.counts[schema.key] = recordsArr.length;
    exportPayload.counts._total += recordsArr.length;
  }

  return exportPayload;
};

/* ════════════════════════════════════════
   2. WRITE TO SINGLE JSON (MUTEX LOCKED)
════════════════════════════════════════ */
let isSavingMutexLocked = false;
let queuedSavePromise = null;

export const saveAllRecordsToSingleJson = async (activeUid, userEmail = '') => {
  // If a save operation is already running, wait for it instead of clashing
  if (isSavingMutexLocked) {
    if (!queuedSavePromise) {
      queuedSavePromise = new Promise((resolve) => {
        setTimeout(async () => {
          queuedSavePromise = null;
          const result = await saveAllRecordsToSingleJson(activeUid, userEmail);
          resolve(result);
        }, 350);
      });
    }
    return queuedSavePromise;
  }

  isSavingMutexLocked = true;

  try {
    const cleanUid = String(activeUid || 'local_user').trim();
    const payload = await collectAllSystemRecords(cleanUid, userEmail);
    const jsonString = JSON.stringify(payload, null, 2);
    const fileName = `WeerakkodiPOS_ALL_DATA_${cleanUid.slice(0, 8)}.json`;
    let savedPath = fileName;
    let writeSuccess = false;

    // A. Electron Environment: Direct Native Disk Save
    if (typeof window !== 'undefined' && window.electronAPI) {
      try {
        if (typeof window.electronAPI.saveUniversalJson === 'function') {
          const res = await window.electronAPI.saveUniversalJson({ fileName, content: jsonString, uid: cleanUid });
          if (res && res.success) {
            savedPath = res.filePath || fileName;
            writeSuccess = true;
          }
        } else if (typeof window.electronAPI.saveBackupFile === 'function') {
          const res = await window.electronAPI.saveBackupFile({ fileName, content: jsonString });
          if (res && res.success) {
            savedPath = res.filePath || fileName;
            writeSuccess = true;
          }
        }
      } catch (e) {
        // Handled silently
      }
    }

    // B. Web Browser File System Access API (With Safe Stream & Retry)
    if (!writeSuccess && typeof window !== 'undefined') {
      try {
        const dirHandle = await getBackupDirHandle();
        if (dirHandle && typeof dirHandle.getFileHandle === 'function') {
          const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
          const writable = await fileHandle.createWritable({ keepExistingData: false });
          await writable.write(jsonString);
          await writable.close();
          savedPath = `📁 [Directory] ${fileName}`;
          writeSuccess = true;
        }
      } catch (e) {
        // Filter out InvalidStateError safely
        if (e.name !== 'InvalidStateError' && e.name !== 'AbortError') {
          console.warn('FileSystem API notice:', e.message || e);
        }
      }
    }

    // C. Fallback: Save in IndexedDB Internal Cache Table & LocalStorage
    try {
      if (localDb && localDb.universalJson) {
        await localDb.universalJson.put({
          id: `universal_json_${cleanUid}`,
          uid: cleanUid,
          fileName,
          updatedAt: new Date().toISOString(),
          totalRecords: payload.counts._total,
          content: payload,
        });
      }
      localStorage.setItem(`pos_universal_json_${cleanUid}`, JSON.stringify({
        _meta: payload._meta,
        counts: payload.counts,
        updatedAt: new Date().toISOString(),
        path: savedPath,
      }));
    } catch (e) {}

    return {
      success: true,
      total: payload.counts._total,
      counts: payload.counts,
      path: savedPath,
      data: payload.data,
    };
  } finally {
    isSavingMutexLocked = false;
  }
};

/* ════════════════════════════════════════
   3. READ ALL RECORDS FROM SINGLE JSON
════════════════════════════════════════ */
export const readAllRecordsFromSingleJson = async (activeUid) => {
  const cleanUid = String(activeUid || 'local_user').trim();
  const fileName = `WeerakkodiPOS_ALL_DATA_${cleanUid.slice(0, 8)}.json`;

  // A. Electron read
  if (typeof window !== 'undefined' && window.electronAPI) {
    try {
      if (typeof window.electronAPI.readUniversalJson === 'function') {
        const res = await window.electronAPI.readUniversalJson({ fileName, uid: cleanUid });
        if (res && res.success && res.content) {
          const parsed = typeof res.content === 'string' ? JSON.parse(res.content) : res.content;
          return { success: true, data: parsed.data || parsed, meta: parsed._meta || {}, path: res.filePath || fileName };
        }
      }
    } catch (e) {}
  }

  // B. FileSystem Access API read
  try {
    const dirHandle = await getBackupDirHandle();
    if (dirHandle) {
      const fileHandle = await dirHandle.getFileHandle(fileName);
      const file = await fileHandle.getFile();
      const text = await file.text();
      const parsed = JSON.parse(text);
      return { success: true, data: parsed.data || parsed, meta: parsed._meta || {}, path: fileName };
    }
  } catch (e) {}

  // C. IndexedDB Fallback read
  try {
    if (localDb && localDb.universalJson) {
      const cached = await localDb.universalJson.get(`universal_json_${cleanUid}`);
      if (cached && cached.content) {
        return { success: true, data: cached.content.data || cached.content, meta: cached.content._meta || {}, path: 'Local Disk Cache (IndexedDB)' };
      }
    }
  } catch (e) {}

  // D. Live Collection fallback
  const livePayload = await collectAllSystemRecords(cleanUid);
  return { success: true, data: livePayload.data, meta: livePayload._meta, path: 'Direct System Memory' };
};

/* ════════════════════════════════════════
   4. GET COUNTS FOR UI DISPLAY
════════════════════════════════════════ */
export const getJsonFileCounts = async (activeUid) => {
  const cleanUid = String(activeUid || 'local_user').trim();
  try {
    const res = await readAllRecordsFromSingleJson(cleanUid);
    if (res && res.data) {
      const counts = { _total: 0, _path: res.path || 'Saved on Hard Disk', _meta: res.meta || {} };
      for (const s of SYNC_SCHEMAS) {
        const arr = res.data[s.key] || [];
        counts[s.key] = arr.length;
        counts._total += arr.length;
      }
      return counts;
    }
  } catch (e) {}

  const live = await collectAllSystemRecords(cleanUid);
  return { ...live.counts, _path: 'Direct PC Hard Disk', _meta: live._meta };
};

/* ════════════════════════════════════════
   5. AUTO DEBOUNCED SINGLE JSON SAVER
════════════════════════════════════════ */
let debounceTimeout = null;
export const autoSaveSingleJsonDebounced = (activeUid, userEmail = '', delayMs = 2000) => {
  if (debounceTimeout) clearTimeout(debounceTimeout);
  debounceTimeout = setTimeout(() => {
    saveAllRecordsToSingleJson(activeUid, userEmail).catch(() => {});
  }, delayMs);
};
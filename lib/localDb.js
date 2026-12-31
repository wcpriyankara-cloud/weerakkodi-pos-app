// lib/localDb.js · v5.5 (Unified Multi-Tenant Offline Dexie Database Engine)
// 🛡️ Safe Schema Versioning: Retains v6-v14 legacy and safely upgrades to v15 for full parity
// 🏭 Full Production, Complete Vehicle Income/Expenses, Universal JSON, and Dexie Mutation Sync

import Dexie from 'dexie';

function initLocalDb() {
  const db = new Dexie('WeerakkodiPOS_DB');

  // Retain all historical versions (6 - 12) so existing databases upgrade seamlessly
  db.version(6).stores({
    customers:        'id, uid, name, phone, currentBalance, synced, createdAt, updatedAt',
    invoices:         'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases:        'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items:            'id, uid, name, barcode, sellingPrice, costPrice, quantity, synced, updatedAt',
    suppliers:        'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans:    'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions: 'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments:         'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings:         'id, uid, userId',
  });

  db.version(7).stores({
    customers:        'id, uid, name, phone, currentBalance, synced, createdAt, updatedAt',
    invoices:         'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases:        'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items:            'id, uid, name, barcode, sellingPrice, costPrice, quantity, synced, updatedAt',
    suppliers:        'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans:    'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions: 'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments:         'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings:         'id, uid, userId',
    syncQueue:        '++id, uid, operation, collection, docId, processed, timestamp',
  });

  db.version(8).stores({
    customers:        'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, createdAt, updatedAt',
    invoices:         'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases:        'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items:            'id, uid, name, barcode, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, updatedAt',
    suppliers:        'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans:    'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions: 'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments:         'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings:         'id, uid, userId',
    syncQueue:        '++id, uid, operation, collection, docId, processed, timestamp',
  });

  db.version(9).stores({
    customers:          'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, createdAt, updatedAt',
    invoices:           'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases:          'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    'purchase-returns': 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items:              'id, uid, name, barcode, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, updatedAt',
    suppliers:          'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans:      'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions:   'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments:           'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings:           'id, uid, userId',
    syncQueue:          '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts:       'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, updatedAt',
  });

  db.version(10).stores({
    customers:          'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, createdAt, updatedAt',
    invoices:           'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases:          'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    'purchase-returns': 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items:              'id, uid, name, barcode, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, updatedAt',
    suppliers:          'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans:      'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions:   'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments:           'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings:           'id, uid, userId',
    syncQueue:          '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts:       'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, updatedAt',
    users:              'id, uid, email, role, updatedAt',
  });

  db.version(11).stores({
    customers:          'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, createdAt, updatedAt',
    invoices:           'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases:          'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    'purchase-returns': 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items:              'id, uid, name, barcode, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, updatedAt',
    suppliers:          'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans:      'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions:   'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments:           'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings:           'id, uid, userId',
    syncQueue:          '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts:       'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, updatedAt',
    users:              'id, uid, email, role, updatedAt',
  });

  db.version(12).stores({
    customers:          'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, createdAt, updatedAt',
    invoices:           'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases:          'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    'purchase-returns': 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items:              'id, uid, name, barcode, itemCode, category, subCategory, brand, supplier, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, status, isArchived, updatedAt, firestoreId, localId',
    suppliers:          'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans:      'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions:   'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments:           'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings:           'id, uid, userId',
    syncQueue:          '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts:       'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, updatedAt',
    users:              'id, uid, email, role, updatedAt',
  });

  db.version(13).stores({
    customers:            'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    invoices:             'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt',
    purchases:            'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt',
    returns:              'id, uid, invoiceId, customerId, grandTotal, refundAmount, synced, _synced, _isPendingSync, createdAt',
    'purchase-returns':   'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items:                'id, uid, name, barcode, itemCode, category, subCategory, brand, supplier, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, _isPendingSync, status, isArchived, updatedAt, firestoreId, localId',
    suppliers:            'id, uid, name, phone, email, currentBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    customerLoans:        'id, uid, customerId, invoiceId, amount, date, type, status, synced, _synced, _isPendingSync',
    customerTransactions: 'id, uid, customerId, invoiceId, type, amount, date, synced, _synced, _isPendingSync, createdAt',
    cashTransactions:     'id, uid, type, amount, description, date, synced, _synced, _isPendingSync, createdAt, invoiceId',
    payments:             'id, uid, invoiceId, supplierId, amount, date, synced, _synced, _isPendingSync, createdAt',
    customerOrders:       'id, uid, customerId, orderNo, status, grandTotal, synced, _synced, _isPendingSync, createdAt',
    expenses:             'id, uid, category, amount, date, paymentMethod, synced, _synced, _isPendingSync, createdAt',
    categories:           'id, uid, name, synced, _synced, _isPendingSync, updatedAt',
    settings:             'id, uid, userId',
    syncQueue:            '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts:         'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, _synced, _isPendingSync, updatedAt',
    users:                'id, uid, email, role, updatedAt',
  });

  db.version(14).stores({
    customers:            'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    invoices:             'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt',
    sales:                'id, invoiceNo, uid, grandTotal, paidAmount, balance, synced, _synced, createdAt',
    purchases:            'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt',
    returns:              'id, uid, invoiceId, customerId, grandTotal, refundAmount, synced, _synced, _isPendingSync, createdAt',
    'purchase-returns':   'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items:                'id, uid, name, barcode, itemCode, category, subCategory, brand, supplier, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, _isPendingSync, status, isArchived, updatedAt, firestoreId, localId',
    suppliers:            'id, uid, name, phone, email, currentBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    customerLoans:        'id, uid, customerId, invoiceId, amount, date, type, status, synced, _synced, _isPendingSync',
    customerTransactions: 'id, uid, customerId, invoiceId, type, amount, date, synced, _synced, _isPendingSync, createdAt',
    cashTransactions:     'id, uid, type, amount, description, date, synced, _synced, _isPendingSync, createdAt, invoiceId',
    payments:             'id, uid, invoiceId, supplierId, amount, date, synced, _synced, _isPendingSync, createdAt',
    customerOrders:       'id, uid, customerId, orderNo, status, grandTotal, synced, _synced, _isPendingSync, createdAt',
    expenses:             'id, uid, category, amount, date, paymentMethod, synced, _synced, _isPendingSync, createdAt',
    dailyExpenses:        'id, uid, category, amount, date, paymentMethod, synced, _synced, createdAt',
    productions:          'id, uid, batchNumber, outputType, date, status, grandTotal, synced, _synced, _isPendingSync, createdAt, updatedAt',
    productionEntries:    'id, uid, productionId, date, synced, _synced, _isPendingSync, createdAt, updatedAt',
    vehicleIncome:        'id, uid, vehicleNumber, date, amount, synced, _synced, _isPendingSync, createdAt, updatedAt',
    categories:           'id, uid, name, synced, _synced, _isPendingSync, updatedAt',
    settings:             'id, uid, userId',
    syncQueue:            '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts:         'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, _synced, _isPendingSync, updatedAt',
    users:                'id, uid, email, role, updatedAt',
    universalJson:        'id, uid, fileName, updatedAt, totalRecords',
  });

  // 🚀 Version 15: Full Multi-Device Parity (Vehicle Income/Expenses, Productions, OutputTypes, Drafts)
  db.version(15).stores({
    customers:            'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    invoices:             'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt',
    sales:                'id, invoiceNo, uid, grandTotal, paidAmount, balance, synced, _synced, createdAt',
    purchases:            'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt',
    returns:              'id, uid, invoiceId, customerId, grandTotal, refundAmount, synced, _synced, _isPendingSync, createdAt',
    'purchase-returns':   'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items:                'id, uid, name, barcode, itemCode, category, subCategory, brand, supplier, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, _isPendingSync, status, isArchived, updatedAt, firestoreId, localId',
    suppliers:            'id, uid, name, phone, email, currentBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    customerLoans:        'id, uid, customerId, invoiceId, amount, date, type, status, synced, _synced, _isPendingSync',
    customerTransactions: 'id, uid, customerId, invoiceId, type, amount, date, synced, _synced, _isPendingSync, createdAt',
    cashTransactions:     'id, uid, type, amount, description, date, synced, _synced, _isPendingSync, createdAt, invoiceId',
    payments:             'id, uid, invoiceId, supplierId, amount, date, synced, _synced, _isPendingSync, createdAt',
    customerOrders:       'id, uid, customerId, orderNo, status, grandTotal, synced, _synced, _isPendingSync, createdAt',
    
    // 💸 Complete Expenses Support (Vehicle & General)
    expenses:             'id, uid, category, amount, date, vehicleNo, vehicleNumber, paymentMethod, synced, _synced, _isPendingSync, createdAt, updatedAt',
    dailyExpenses:        'id, uid, category, amount, date, paymentMethod, synced, _synced, createdAt',
    vehicleExpenses:      'id, uid, vehicleNo, vehicleNumber, category, amount, date, synced, _synced, _isPendingSync, createdAt, updatedAt',
    
    // 🏭 Full Production Tables
    productions:          'id, uid, batchNumber, batchNo, outputType, outputTypeId, date, status, grandTotal, quantity, synced, _synced, _isPendingSync, createdAt, updatedAt',
    productionEntries:    'id, uid, productionId, batchNo, date, synced, _synced, _isPendingSync, createdAt, updatedAt',
    outputTypes:          'id, uid, name, synced, _synced, createdAt',
    businessTypes:        'id, uid, name, synced, _synced, createdAt',
    
    // 🚗 Vehicle Income
    vehicleIncome:        'id, uid, vehicleNo, vehicleNumber, date, amount, category, synced, _synced, _isPendingSync, createdAt, updatedAt',
    vehicles:             'id, uid, vehicleNo, vehicleNumber, name, synced, _synced, createdAt',
    
    categories:           'id, uid, name, synced, _synced, _isPendingSync, updatedAt',
    settings:             'id, uid, userId',
    syncQueue:            '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts:         'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, _synced, _isPendingSync, updatedAt',
    users:                'id, uid, email, role, updatedAt',
    universalJson:        'id, uid, fileName, updatedAt, totalRecords',
    drafts:               'id, invoiceNo, localId, createdAt'
  });

  db.on('versionchange', () => {
    db.close();
  });

  return db;
}

const globalDb = globalThis;
if (!globalDb.__weerakkodi_localDb) {
  globalDb.__weerakkodi_localDb = initLocalDb();
}
export const localDb = globalDb.__weerakkodi_localDb;

let _openPromise = null;

export async function ensureDbOpen() {
  if (typeof window === 'undefined' || !localDb) return null;
  if (localDb.isOpen && localDb.isOpen()) return localDb;
  if (_openPromise) return _openPromise;

  _openPromise = (async () => {
    try {
      await localDb.open();
      return localDb;
    } catch (err) {
      if (localDb.isOpen && localDb.isOpen()) return localDb;
      return localDb;
    } finally {
      _openPromise = null;
    }
  })();

  return _openPromise;
}

export function isDbReady() {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(localDb && localDb.isOpen && localDb.isOpen());
  } catch (e) {
    return false;
  }
}

export async function safeCount(tableName) {
  if (typeof window === 'undefined') return 0;
  try {
    await ensureDbOpen();
    if (!localDb[tableName]) return 0;
    return await localDb[tableName].count();
  } catch (err) {
    return 0;
  }
}

export async function safeGetAll(tableName) {
  if (typeof window === 'undefined') return [];
  try {
    await ensureDbOpen();
    if (!localDb[tableName]) return [];
    return await localDb[tableName].toArray();
  } catch (err) {
    return [];
  }
}

export async function getAllLocalItems() {
  return await safeGetAll('items');
}

export async function saveLocalItem(itemData) {
  try {
    await ensureDbOpen();
    if (!localDb.items || !itemData) return null;
    const id = String(itemData.id || itemData.firestoreId || itemData.localId || `item_${Date.now()}`);
    const normalized = {
      ...itemData,
      id,
      updatedAt: itemData.updatedAt || new Date().toISOString()
    };
    await localDb.items.put(normalized);
    
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('dexie-data-mutated', { detail: { table: 'items', record: normalized } }));
    }
    return normalized;
  } catch (err) {
    console.error('[localDb] saveLocalItem error:', err);
    return itemData;
  }
}

localDb.getBackupStats = async function() {
  await ensureDbOpen();
  const stats = {};
  const tables = [
    'invoices', 'customers', 'items', 'purchases', 'suppliers', 
    'productions', 'productionEntries', 'vehicleIncome', 'vehicleExpenses', 
    'expenses', 'bankAccounts', 'settings', 'returns', 'drafts'
  ];
  for (const t of tables) {
    try {
      stats[t] = await safeCount(t);
    } catch (e) {
      stats[t] = 0;
    }
  }
  stats._total = Object.values(stats).reduce((a, b) => a + b, 0);
  return stats;
};

// ⚡ UNIVERSAL BULLETPROOF SAFE SAVE WITH INSTANT MUTATION DISPATCH
export async function saveToLocal(collection, uid, data, docId = null) {
  try {
    await ensureDbOpen();
    if (!localDb[collection]) {
      console.warn(`[localDb] Table '${collection}' does not exist in Dexie schema.`);
      return null;
    }
    const table = localDb.table(collection);
    const id = String(docId || data.id || data.docId || `${collection}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    const now = new Date().toISOString();

    const record = {
      ...data,
      id,
      docId: id,
      uid: uid || data.uid || data.userId || 'system',
      userId: uid || data.uid || data.userId || 'system',
      synced: 0,
      _synced: false,
      _isPendingSync: true,
      _localSaved: true,
      updatedAt: data.updatedAt || now,
    };

    if (!record.createdAt) {
      record.createdAt = now;
    }

    await table.put(record);

    // ⚡ මුළු App එකටම සහ Google Drive / JSON Engine එකට ක්ෂණිකව Auto-Sync Trigger කිරීම
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('dexie-data-mutated', { 
        detail: { table: collection, record, id } 
      }));
    }

    return id;
  } catch (err) {
    console.error(`[localDb] saveToLocal error (${collection}):`, err);
    return null;
  }
}

export async function getLocalRecords(collection, uid) {
  try {
    await ensureDbOpen();
    if (!localDb[collection]) return [];
    const table = localDb.table(collection);

    if (!uid) {
      return await table.toArray();
    }

    const records = await table
      .filter(r => !r.uid || r.uid === uid || r.uid === 'system' || r.uid === 'all' || r.uid === 'local_user')
      .toArray();

    if (collection === 'items' && records.length === 0) {
      return await table.toArray();
    }

    return records;
  } catch (err) {
    console.error(`[localDb] getLocalRecords error (${collection}):`, err);
    return [];
  }
}

export async function getUnsyncedRecords(collection, uid) {
  try {
    await ensureDbOpen();
    if (!localDb[collection]) return [];
    return await localDb.table(collection)
      .filter(r =>
        (!uid || !r.uid || r.uid === uid) &&
        (r.synced === false || r.synced === 0 || r.synced === '0' || r._synced === false || r._isPendingSync === true)
      )
      .toArray();
  } catch (err) {
    console.error(`[localDb] getUnsyncedRecords error (${collection}):`, err);
    return [];
  }
}

export async function markSynced(collection, id) {
  try {
    await ensureDbOpen();
    if (!localDb[collection]) return;
    await localDb.table(collection).update(id, { 
      synced: 1, 
      _synced: true, 
      _isPendingSync: false, 
      _localSaved: false, 
      _deductedAt: null 
    });
  } catch (err) {
    console.error(`[localDb] markSynced error:`, err);
  }
}

export async function queueSync(uid, operation, collection, data, docId) {
  try {
    await ensureDbOpen();
    if (!localDb.syncQueue) return;
    await localDb.syncQueue.add({
      uid: uid || 'system',
      operation,
      collection,
      docId: docId || data?.id || null,
      data,
      processed: false,
      timestamp: Date.now(),
    });
  } catch (err) {
    console.error(`[localDb] queueSync error:`, err);
  }
}

export async function getPendingSync(uid) {
  try {
    await ensureDbOpen();
    if (!localDb.syncQueue) return [];
    return await localDb.syncQueue
      .filter(q => (!uid || !q.uid || q.uid === uid) && (q.processed === false || q.processed === 0))
      .toArray();
  } catch (err) {
    console.error(`[localDb] getPendingSync error:`, err);
  }
}

export async function markQueueProcessed(id) {
  try {
    await ensureDbOpen();
    if (!localDb.syncQueue) return;
    await localDb.syncQueue.update(id, { processed: true });
  } catch (err) {
    console.error(`[localDb] markQueueProcessed error:`, err);
  }
}

// ============================================================================
// 🛡️ MULTI-TENANT LOCAL DISK BACKUP & RESTORE
// ============================================================================

const BACKUP_DIR_KEY = 'weerakkodi_backup_dir_handle';
const BACKUP_DB_STORE = 'WeerakkodiDirectoryHandles';

function getHandleDB() {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.indexedDB) return resolve(null);
    const request = window.indexedDB.open(BACKUP_DB_STORE, 1);
    request.onupgradeneeded = (e) => {
      const idb = e.target.result;
      if (!idb.objectStoreNames.contains('handles')) {
        idb.createObjectStore('handles');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

export async function getBackupDirHandle() {
  if (typeof window === 'undefined') return null;
  try {
    const idb = await getHandleDB();
    if (!idb) return null;
    return new Promise((resolve) => {
      const tx = idb.transaction('handles', 'readonly');
      const store = tx.objectStore('handles');
      const req = store.get(BACKUP_DIR_KEY);
      req.onsuccess = async () => {
        const handle = req.result;
        if (!handle) return resolve(null);
        try {
          if (typeof handle.queryPermission === 'function') {
            const perm = await handle.queryPermission({ mode: 'readwrite' });
            if (perm === 'granted') return resolve(handle);
          }
        } catch (e) {}
        resolve(handle);
      };
      req.onerror = () => resolve(null);
    });
  } catch (err) {
    return null;
  }
}

export async function setupBackupDirectory() {
  if (typeof window === 'undefined') return null;
  
  if (window.electronAPI?.selectDirectory) {
    try {
      const path = await window.electronAPI.selectDirectory();
      return path ? { isElectron: true, path } : null;
    } catch (e) {
      return null;
    }
  }

  if (window.showDirectoryPicker) {
    try {
      const handle = await window.showDirectoryPicker({
        id: 'weerakkodi_pos_backups',
        mode: 'readwrite',
      });

      if (handle) {
        const idb = await getHandleDB();
        if (idb) {
          await new Promise((resolve, reject) => {
            const tx = idb.transaction('handles', 'readwrite');
            const store = tx.objectStore('handles');
            const req = store.put(handle, BACKUP_DIR_KEY);
            req.onsuccess = () => resolve();
            req.onerror = () => reject(req.error);
          });
        }
      }
      return handle;
    } catch (err) {
      if (err?.name === 'AbortError') return null;
      console.warn('[localDb] showDirectoryPicker notice (handled):', err?.message);
      return null;
    }
  }
  return null;
}

export async function manualBackupToDisk(activeUid) {
  try {
    await ensureDbOpen();
    let cleanUid = String(activeUid || '').trim();
    if (!cleanUid && typeof window !== 'undefined') {
      cleanUid = localStorage.getItem('weerakkodi_active_uid') || '';
    }

    if (!cleanUid) {
      throw new Error('Active UID is required to create a user-isolated backup.');
    }

    const tables = [
      'items', 'customers', 'invoices', 'customerLoans', 'customerTransactions',
      'purchases', 'suppliers', 'cashTransactions', 'payments', 'bankAccounts', 
      'returns', 'customerOrders', 'expenses', 'vehicleExpenses', 'productions', 
      'productionEntries', 'vehicleIncome', 'drafts'
    ];

    const backupData = {
      app: 'weerakkodi-pos',
      version: '5.5',
      timestamp: new Date().toISOString(),
      uid: cleanUid,
      tables: {},
    };

    for (const tableName of tables) {
      if (localDb[tableName]) {
        const records = await localDb[tableName].toArray();
        backupData.tables[tableName] = records.filter(r =>
          r && (String(r.uid || r.userId || '').trim() === cleanUid)
        );
      }
    }

    const jsonString = JSON.stringify(backupData, null, 2);
    const dateStr = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `WeerakkodiPOS_Backup_${cleanUid.slice(0, 8)}_${dateStr}.json`;

    const dirHandle = await getBackupDirHandle();
    if (dirHandle && typeof dirHandle.getFileHandle === 'function') {
      try {
        let perm = 'granted';
        if (typeof dirHandle.queryPermission === 'function') {
          perm = await dirHandle.queryPermission({ mode: 'readwrite' });
          if (perm !== 'granted' && typeof dirHandle.requestPermission === 'function') {
            perm = await dirHandle.requestPermission({ mode: 'readwrite' });
          }
        }
        if (perm === 'granted') {
          const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
          const writable = await fileHandle.createWritable({ keepExistingData: false });
          await writable.write(jsonString);
          await writable.close();
          return { success: true, fileName, location: 'directory' };
        }
      } catch (dirErr) {
        console.warn('[localDb] Stale handle detected, resetting handle cache:', dirErr?.message);
        try {
          const idb = await getHandleDB();
          if (idb) {
            const tx = idb.transaction('handles', 'readwrite');
            tx.objectStore('handles').delete(BACKUP_DIR_KEY);
          }
        } catch (e) {}
      }
    }

    // Fallback: Browser Download
    if (typeof window !== 'undefined') {
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return { success: true, fileName, location: 'download' };
    }

    return { success: true, fileName };
  } catch (err) {
    console.error('[localDb] manualBackupToDisk failed:', err);
    throw err;
  }
}

export async function listBackupFiles() {
  if (typeof window === 'undefined') return [];
  try {
    const dirHandle = await getBackupDirHandle();
    if (!dirHandle || typeof dirHandle.values !== 'function') return [];

    if (typeof dirHandle.queryPermission === 'function') {
      const perm = await dirHandle.queryPermission({ mode: 'read' });
      if (perm !== 'granted') return [];
    }

    const files = [];
    for await (const entry of dirHandle.values()) {
      if (entry.kind === 'file' && entry.name.endsWith('.json')) {
        try {
          const file = await entry.getFile();
          files.push({
            name: entry.name,
            size: file.size,
            lastModified: file.lastModified,
            handle: entry,
          });
        } catch (e) {}
      }
    }
    return files.sort((a, b) => b.lastModified - a.lastModified);
  } catch (err) {
    return [];
  }
}

export async function readBackupFile(fileOrHandle) {
  try {
    let file = fileOrHandle;
    if (fileOrHandle && typeof fileOrHandle.getFile === 'function') {
      file = await fileOrHandle.getFile();
    }
    if (!file) throw new Error('No valid backup file provided.');

    if (typeof file.text === 'function') {
      const text = await file.text();
      return JSON.parse(text);
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          resolve(JSON.parse(e.target.result));
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = reject;
      reader.readAsText(file);
    });
  } catch (err) {
    console.error('[localDb] readBackupFile error:', err);
    throw err;
  }
}

export async function restoreFromBackup(backupData, activeUid) {
  try {
    await ensureDbOpen();
    let cleanUid = String(activeUid || '').trim();
    if (!cleanUid && typeof window !== 'undefined') {
      cleanUid = localStorage.getItem('weerakkodi_active_uid') || '';
    }

    if (!cleanUid) {
      throw new Error('Active UID is required to safely restore tenant data.');
    }

    let parsed = backupData;
    if (typeof parsed === 'string') {
      try { parsed = JSON.parse(parsed); } catch (e) {}
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid backup file structure: File is empty or unreadable.');
    }

    let tablesMap = null;
    if (parsed.tables && typeof parsed.tables === 'object') {
      tablesMap = parsed.tables;
    } else if (parsed.collections && typeof parsed.collections === 'object') {
      tablesMap = parsed.collections;
    } else if (parsed.data && typeof parsed.data === 'object') {
      tablesMap = parsed.data.tables || parsed.data.collections || parsed.data;
    } else {
      const knownTables = [
        'items', 'customers', 'invoices', 'purchases', 'suppliers', 
        'bankAccounts', 'customerLoans', 'cashTransactions', 'payments', 
        'returns', 'productions', 'productionEntries', 'vehicleIncome', 
        'vehicleExpenses', 'expenses', 'drafts'
      ];
      const hasAny = knownTables.some(k => Array.isArray(parsed[k]));
      if (hasAny) {
        tablesMap = parsed;
      }
    }

    if (!tablesMap || typeof tablesMap !== 'object') {
      throw new Error('Invalid backup file structure: No readable data tables found.');
    }

    const tableNames = Object.keys(tablesMap);
    let restoredCount = 0;

    for (const tableName of tableNames) {
      if (localDb[tableName] && Array.isArray(tablesMap[tableName])) {
        const records = tablesMap[tableName].map(r => ({
          ...r,
          uid: cleanUid,
          synced: 0,
          _synced: false,
          _isPendingSync: true,
        }));
        if (records.length > 0) {
          await localDb[tableName].bulkPut(records);
          restoredCount += records.length;
        }
      }
    }

    return { success: true, count: restoredCount };
  } catch (err) {
    console.error('[localDb] restoreFromBackup failed:', err);
    throw err;
  }
}

export default localDb;
// lib/localDb.js · v5.6 (Unified Multi-Tenant Offline Dexie Database Engine)
// 🛡️ Safe Schema Versioning: Retains v6-v15 legacy and safely upgrades to v16 for full parity
// 🏭 Full Production, Complete Vehicle Income/Expenses, Universal JSON, and Dexie Mutation Sync
// ⚡ Free-Tier Refresh Fix: UID-safe reads + localStorage mirror + single DB instance

import Dexie from 'dexie';

function initLocalDb() {
  const db = new Dexie('WeerakkodiPOS_DB');

  // Retain all historical versions (6 - 12) so existing databases upgrade seamlessly
  db.version(6).stores({
    customers: 'id, uid, name, phone, currentBalance, synced, createdAt, updatedAt',
    invoices: 'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases: 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items: 'id, uid, name, barcode, sellingPrice, costPrice, quantity, synced, updatedAt',
    suppliers: 'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans: 'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions: 'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments: 'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings: 'id, uid, userId',
  });

  db.version(7).stores({
    customers: 'id, uid, name, phone, currentBalance, synced, createdAt, updatedAt',
    invoices: 'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases: 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items: 'id, uid, name, barcode, sellingPrice, costPrice, quantity, synced, updatedAt',
    suppliers: 'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans: 'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions: 'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments: 'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings: 'id, uid, userId',
    syncQueue: '++id, uid, operation, collection, docId, processed, timestamp',
  });

  db.version(8).stores({
    customers: 'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, createdAt, updatedAt',
    invoices: 'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases: 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items: 'id, uid, name, barcode, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, updatedAt',
    suppliers: 'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans: 'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions: 'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments: 'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings: 'id, uid, userId',
    syncQueue: '++id, uid, operation, collection, docId, processed, timestamp',
  });

  db.version(9).stores({
    customers: 'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, createdAt, updatedAt',
    invoices: 'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases: 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    'purchase-returns': 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items: 'id, uid, name, barcode, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, updatedAt',
    suppliers: 'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans: 'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions: 'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments: 'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings: 'id, uid, userId',
    syncQueue: '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts: 'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, updatedAt',
  });

  db.version(10).stores({
    customers: 'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, createdAt, updatedAt',
    invoices: 'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases: 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    'purchase-returns': 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items: 'id, uid, name, barcode, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, updatedAt',
    suppliers: 'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans: 'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions: 'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments: 'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings: 'id, uid, userId',
    syncQueue: '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts: 'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, updatedAt',
    users: 'id, uid, email, role, updatedAt',
  });

  db.version(11).stores({
    customers: 'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, createdAt, updatedAt',
    invoices: 'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases: 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    'purchase-returns': 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items: 'id, uid, name, barcode, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, updatedAt',
    suppliers: 'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans: 'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions: 'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments: 'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings: 'id, uid, userId',
    syncQueue: '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts: 'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, updatedAt',
    users: 'id, uid, email, role, updatedAt',
  });

  db.version(12).stores({
    customers: 'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, createdAt, updatedAt',
    invoices: 'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    purchases: 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    'purchase-returns': 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items: 'id, uid, name, barcode, itemCode, category, subCategory, brand, supplier, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, status, isArchived, updatedAt, firestoreId, localId',
    suppliers: 'id, uid, name, phone, email, currentBalance, synced, createdAt, updatedAt',
    customerLoans: 'id, uid, customerId, invoiceId, amount, date, type, status, synced',
    cashTransactions: 'id, uid, type, amount, description, date, synced, createdAt, invoiceId',
    payments: 'id, uid, invoiceId, supplierId, amount, date, synced, createdAt',
    settings: 'id, uid, userId',
    syncQueue: '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts: 'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, updatedAt',
    users: 'id, uid, email, role, updatedAt',
  });

  db.version(13).stores({
    customers: 'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    invoices: 'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt',
    purchases: 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt',
    returns: 'id, uid, invoiceId, customerId, grandTotal, refundAmount, synced, _synced, _isPendingSync, createdAt',
    'purchase-returns': 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items: 'id, uid, name, barcode, itemCode, category, subCategory, brand, supplier, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, _isPendingSync, status, isArchived, updatedAt, firestoreId, localId',
    suppliers: 'id, uid, name, phone, email, currentBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    customerLoans: 'id, uid, customerId, invoiceId, amount, date, type, status, synced, _synced, _isPendingSync',
    customerTransactions: 'id, uid, customerId, invoiceId, type, amount, date, synced, _synced, _isPendingSync, createdAt',
    cashTransactions: 'id, uid, type, amount, description, date, synced, _synced, _isPendingSync, createdAt, invoiceId',
    payments: 'id, uid, invoiceId, supplierId, amount, date, synced, _synced, _isPendingSync, createdAt',
    customerOrders: 'id, uid, customerId, orderNo, status, grandTotal, synced, _synced, _isPendingSync, createdAt',
    expenses: 'id, uid, category, amount, date, paymentMethod, synced, _synced, _isPendingSync, createdAt',
    categories: 'id, uid, name, synced, _synced, _isPendingSync, updatedAt',
    settings: 'id, uid, userId',
    syncQueue: '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts: 'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, _synced, _isPendingSync, updatedAt',
    users: 'id, uid, email, role, updatedAt',
  });

  db.version(14).stores({
    customers: 'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    invoices: 'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt',
    sales: 'id, invoiceNo, uid, grandTotal, paidAmount, balance, synced, _synced, createdAt',
    purchases: 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt',
    returns: 'id, uid, invoiceId, customerId, grandTotal, refundAmount, synced, _synced, _isPendingSync, createdAt',
    'purchase-returns': 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items: 'id, uid, name, barcode, itemCode, category, subCategory, brand, supplier, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, _isPendingSync, status, isArchived, updatedAt, firestoreId, localId',
    suppliers: 'id, uid, name, phone, email, currentBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    customerLoans: 'id, uid, customerId, invoiceId, amount, date, type, status, synced, _synced, _isPendingSync',
    customerTransactions: 'id, uid, customerId, invoiceId, type, amount, date, synced, _synced, _isPendingSync, createdAt',
    cashTransactions: 'id, uid, type, amount, description, date, synced, _synced, _isPendingSync, createdAt, invoiceId',
    payments: 'id, uid, invoiceId, supplierId, amount, date, synced, _synced, _isPendingSync, createdAt',
    customerOrders: 'id, uid, customerId, orderNo, status, grandTotal, synced, _synced, _isPendingSync, createdAt',
    expenses: 'id, uid, category, amount, date, paymentMethod, synced, _synced, _isPendingSync, createdAt',
    dailyExpenses: 'id, uid, category, amount, date, paymentMethod, synced, _synced, createdAt',
    productions: 'id, uid, batchNumber, outputType, date, status, grandTotal, synced, _synced, _isPendingSync, createdAt, updatedAt',
    productionEntries: 'id, uid, productionId, date, synced, _synced, _isPendingSync, createdAt, updatedAt',
    vehicleIncome: 'id, uid, vehicleNumber, date, amount, synced, _synced, _isPendingSync, createdAt, updatedAt',
    categories: 'id, uid, name, synced, _synced, _isPendingSync, updatedAt',
    settings: 'id, uid, userId',
    syncQueue: '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts: 'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, _synced, _isPendingSync, updatedAt',
    users: 'id, uid, email, role, updatedAt',
    universalJson: 'id, uid, fileName, updatedAt, totalRecords',
  });

  // Version 15: Full Multi-Device Parity (Vehicle Income/Expenses, Productions, OutputTypes, Drafts)
  db.version(15).stores({
    customers: 'id, uid, name, phone, currentBalance, balance, outstandingBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    invoices: 'id, invoiceNo, uid, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt',
    sales: 'id, invoiceNo, uid, grandTotal, paidAmount, balance, synced, _synced, createdAt',
    purchases: 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt',
    returns: 'id, uid, invoiceId, customerId, grandTotal, refundAmount, synced, _synced, _isPendingSync, createdAt',
    'purchase-returns': 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt',
    items: 'id, uid, name, barcode, itemCode, category, subCategory, brand, supplier, sellingPrice, costPrice, quantity, stock, currentStock, synced, _synced, _isPendingSync, status, isArchived, updatedAt, firestoreId, localId',
    suppliers: 'id, uid, name, phone, email, currentBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    customerLoans: 'id, uid, customerId, invoiceId, amount, date, type, status, synced, _synced, _isPendingSync',
    customerTransactions: 'id, uid, customerId, invoiceId, type, amount, date, synced, _synced, _isPendingSync, createdAt',
    cashTransactions: 'id, uid, type, amount, description, date, synced, _synced, _isPendingSync, createdAt, invoiceId',
    payments: 'id, uid, invoiceId, supplierId, amount, date, synced, _synced, _isPendingSync, createdAt',
    customerOrders: 'id, uid, customerId, orderNo, status, grandTotal, synced, _synced, _isPendingSync, createdAt',
    expenses: 'id, uid, category, amount, date, vehicleNo, vehicleNumber, paymentMethod, synced, _synced, _isPendingSync, createdAt, updatedAt',
    dailyExpenses: 'id, uid, category, amount, date, paymentMethod, synced, _synced, createdAt',
    vehicleExpenses: 'id, uid, vehicleNo, vehicleNumber, category, amount, date, synced, _synced, _isPendingSync, createdAt, updatedAt',
    productions: 'id, uid, batchNumber, batchNo, outputType, outputTypeId, date, status, grandTotal, quantity, synced, _synced, _isPendingSync, createdAt, updatedAt',
    productionEntries: 'id, uid, productionId, batchNo, date, synced, _synced, _isPendingSync, createdAt, updatedAt',
    outputTypes: 'id, uid, name, synced, _synced, createdAt',
    businessTypes: 'id, uid, name, synced, _synced, createdAt',
    vehicleIncome: 'id, uid, vehicleNo, vehicleNumber, date, amount, category, synced, _synced, _isPendingSync, createdAt, updatedAt',
    vehicles: 'id, uid, vehicleNo, vehicleNumber, name, synced, _synced, createdAt',
    categories: 'id, uid, name, synced, _synced, _isPendingSync, updatedAt',
    settings: 'id, uid, userId',
    syncQueue: '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts: 'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, _synced, _isPendingSync, updatedAt',
    users: 'id, uid, email, role, updatedAt',
    universalJson: 'id, uid, fileName, updatedAt, totalRecords',
    drafts: 'id, invoiceNo, localId, createdAt'
  });

  // 🚀 Version 16: REFRESH FIX - Unified indexes for 0% quota components + Free-tier safe upgrade
  db.version(16).stores({
    customers: 'id, uid, name, phone, normalizedPhone, email, currentBalance, balance, outstandingBalance, totalDebt, portalKey, synced, _synced, _isPendingSync, createdAt, updatedAt',
    invoices: 'id, invoiceNo, invoiceNumber, uid, customerId, customerName, date, grandTotal, total, paidAmount, balance, balanceDue, paymentMethod, status, synced, _synced, _isPendingSync, createdAt, updatedAt',
    sales: 'id, invoiceNo, invoiceNumber, uid, grandTotal, paidAmount, balance, synced, _synced, createdAt, updatedAt',
    purchases: 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, _synced, _isPendingSync, createdAt, updatedAt',
    returns: 'id, uid, invoiceId, customerId, grandTotal, refundAmount, synced, _synced, _isPendingSync, createdAt, updatedAt',
    'purchase-returns': 'id, uid, supplierId, invoiceNo, grandTotal, paidAmount, balance, paymentMethod, status, synced, createdAt, updatedAt',
    items: 'id, uid, name, sinhalaName, barcode, itemCode, category, subCategory, type, brand, supplier, sellingPrice, price, costPrice, quantity, stock, currentStock, uom, unit, isService, synced, _synced, _isPendingSync, status, isArchived, updatedAt, firestoreId, localId, createdAt',
    suppliers: 'id, uid, name, phone, email, currentBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    customerLoans: 'id, uid, customerId, invoiceId, amount, date, type, status, synced, _synced, _isPendingSync, createdAt, updatedAt',
    customerTransactions: 'id, uid, customerId, invoiceId, type, amount, date, synced, _synced, _isPendingSync, createdAt, updatedAt',
    cashTransactions: 'id, uid, type, category, amount, description, source, referenceId, date, synced, _synced, _isPendingSync, createdAt, updatedAt, invoiceId',
    payments: 'id, uid, invoiceId, supplierId, amount, date, synced, _synced, _isPendingSync, createdAt, updatedAt',
    customerOrders: 'id, uid, customerId, orderNo, status, grandTotal, synced, _synced, _isPendingSync, createdAt, updatedAt',
    expenses: 'id, uid, title, category, expenseCategory, amount, date, vehicleNo, vehicleNumber, paymentMethod, reference, remarks, qty, unitPrice, synced, _synced, _isPendingSync, createdAt, updatedAt',
    dailyExpenses: 'id, uid, category, amount, date, paymentMethod, synced, _synced, _isPendingSync, createdAt, updatedAt',
    vehicleExpenses: 'id, uid, vehicleNo, vehicleNumber, category, expenseName, amount, liters, rate, date, paymentMethod, meterReading, synced, _synced, _isPendingSync, createdAt, updatedAt',
    productions: 'id, uid, batchNumber, batchNo, batchId, outputType, outputTypeId, businessType, businessName, date, status, grandTotal, quantity, synced, _synced, _isPendingSync, createdAt, updatedAt',
    productionEntries: 'id, uid, productionId, batchNo, batchId, businessType, businessName, date, shift, customerId, customerName, vehicleNumber, grandTotal, netTotal, totalExpenses, profit, status, syncStatus, synced, _synced, _isPendingSync, createdAt, updatedAt',
    outputTypes: 'id, uid, name, nameSi, nameEn, synced, _synced, createdAt, updatedAt',
    businessTypes: 'id, uid, name, nameSi, nameEn, type, icon, color, synced, _synced, createdAt, updatedAt',
    vehicleIncome: 'id, uid, vehicleNo, vehicleNumber, date, shift, amount, category, customerName, routeOrDescription, meterReading, paymentMethod, synced, _synced, _isPendingSync, createdAt, updatedAt',
    vehicles: 'id, uid, vehicleNo, vehicleNumber, name, synced, _synced, createdAt, updatedAt',
    categories: 'id, uid, name, synced, _synced, _isPendingSync, createdAt, updatedAt',
    settings: 'id, uid, userId, key, updatedAt',
    syncQueue: '++id, uid, operation, collection, docId, processed, timestamp',
    bankAccounts: 'id, uid, accountName, accountNumber, bankName, balance, currentBalance, synced, _synced, _isPendingSync, createdAt, updatedAt',
    users: 'id, uid, email, role, updatedAt',
    universalJson: 'id, uid, fileName, updatedAt, totalRecords',
    drafts: 'id, uid, invoiceNo, localId, createdAt, updatedAt',
    contacts: 'id, uid, name, phone, normalizedPhone, rawPhone, createdAt, updatedAt',
    sync_meta: 'key, lastSyncedAt, driveFileId, version, hash'
  }).upgrade(async (tx) => {
    // Anti-data-loss normalization: ensure every record has string id + uid + timestamps
    const tablesToNormalize = [
      'customers', 'invoices', 'sales', 'purchases', 'returns', 'items',
      'suppliers', 'customerLoans', 'customerTransactions', 'cashTransactions',
      'payments', 'customerOrders', 'expenses', 'dailyExpenses', 'vehicleExpenses',
      'productions', 'productionEntries', 'vehicleIncome', 'drafts', 'contacts'
    ];
    for (const t of tablesToNormalize) {
      try {
        const tbl = tx.table(t);
        if (!tbl) continue;
        await tbl.toCollection().modify((rec) => {
          if (rec == null) return;
          if (rec.id === undefined || rec.id === null || rec.id === '') {
            rec.id = `${t}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          }
          rec.id = String(rec.id);
          if (!rec.uid) rec.uid = rec.userId || 'local_user';
          if (!rec.userId) rec.userId = rec.uid;
          const now = new Date().toISOString();
          if (!rec.updatedAt) rec.updatedAt = rec.createdAt || now;
          if (!rec.createdAt) rec.createdAt = rec.updatedAt;
        });
      } catch (e) {
        // ignore per-table upgrade errors to allow DB open
      }
    }
  });

  db.on('versionchange', () => {
    try { db.close(); } catch (e) {}
  });

  return db;
}

const globalDb = globalThis;
if (!globalDb.__weerakkodi_localDb) {
  globalDb.__weerakkodi_localDb = initLocalDb();
}
export const localDb = globalDb.__weerakkodi_localDb;

// ✅ Single-instance aliases - fixes dual-DB refresh bug
// All imports (db / dexieDb / localDb) point to the SAME IndexedDB
export const db = localDb;
export const dexieDb = localDb;

let _openPromise = null;

export async function ensureDbOpen() {
  if (typeof window === 'undefined' || !localDb) return null;
  try {
    if (localDb.isOpen && localDb.isOpen()) return localDb;
  } catch (e) {}
  if (_openPromise) return _openPromise;

  _openPromise = (async () => {
    try {
      await localDb.open();
      return localDb;
    } catch (err) {
      try {
        if (localDb.isOpen && localDb.isOpen()) return localDb;
      } catch (e) {}
      console.warn('[localDb] open notice:', err?.name || err?.message || err);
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

// ============================================================================
// ⚡ UNIFIED MUTATION NOTIFIER (compatible with all listeners)
// ============================================================================
export function notifyDexieMutation(table, action = 'upsert', data = null, id = null) {
  if (typeof window === 'undefined') return;
  try {
    const record = data || null;
    const recordId = id || record?.id || record?.docId || null;
    window.dispatchEvent(new CustomEvent('dexie-data-mutated', {
      detail: {
        table,
        action,
        data: record,
        record,
        id: recordId,
        docId: recordId,
        timestamp: Date.now(),
      }
    }));
    // Cross-tab sync via storage event (other tabs reload instantly)
    try {
      localStorage.setItem('weerakkodi_dexie_mutated', JSON.stringify({ table, id: recordId, ts: Date.now() }));
    } catch (e) {}
  } catch (e) {}
}

// ============================================================================
// 🛡️ ANTI-DATA-LOSS SMART UNION MERGE (id + updatedAt)
// ============================================================================
function toMs(ts) {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (ts?.toMillis) { try { return ts.toMillis(); } catch (e) { return 0; } }
  if (ts?.seconds) return ts.seconds * 1000;
  if (typeof ts === 'string') { const p = Date.parse(ts); return isNaN(p) ? 0 : p; }
  return 0;
}

export function smartUnionMerge(localList = [], remoteList = [], keyField = 'id') {
  const map = new Map();
  if (Array.isArray(localList)) {
    for (const r of localList) {
      if (r && r[keyField] !== undefined && r[keyField] !== null) map.set(String(r[keyField]), { ...r });
    }
  }
  if (Array.isArray(remoteList)) {
    for (const r of remoteList) {
      if (!r || r[keyField] === undefined || r[keyField] === null) continue;
      const k = String(r[keyField]);
      if (!map.has(k)) {
        map.set(k, { ...r });
      } else {
        const old = map.get(k);
        const tOld = toMs(old.updatedAt || old.timestamp || old.createdAt || 0);
        const tNew = toMs(r.updatedAt || r.timestamp || r.createdAt || 0);
        if (tNew >= tOld) map.set(k, { ...old, ...r });
      }
    }
  }
  return Array.from(map.values());
}

// ============================================================================
// 💾 LOCALSTORAGE MIRROR (second safety net if IndexedDB blocked/cleared)
// ============================================================================
const MIRROR_TABLES = new Set([
  'productionEntries', 'productions', 'expenses', 'vehicleIncome',
  'vehicleExpenses', 'invoices', 'customers', 'items', 'cashTransactions'
]);

function mirrorToLocalStorage(collection, record) {
  try {
    if (typeof window === 'undefined') return;
    if (!MIRROR_TABLES.has(collection) || !record?.id) return;
    const key = `weerakkodi_mirror_${collection}`;
    let arr = [];
    try { arr = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { arr = []; }
    if (!Array.isArray(arr)) arr = [];
    const sid = String(record.id);
    const idx = arr.findIndex((r) => r && String(r.id) === sid);
    if (idx >= 0) arr[idx] = record;
    else { arr.unshift(record); if (arr.length > 500) arr = arr.slice(0, 500); }
    localStorage.setItem(key, JSON.stringify(arr));
  } catch (e) {}
}

function getMirror(collection) {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(`weerakkodi_mirror_${collection}`);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}

function removeMirror(collection, id) {
  try {
    if (typeof window === 'undefined') return;
    const key = `weerakkodi_mirror_${collection}`;
    let arr = [];
    try { arr = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { arr = []; }
    if (!Array.isArray(arr)) return;
    const sid = String(id);
    localStorage.setItem(key, JSON.stringify(arr.filter((r) => r && String(r.id) !== sid)));
  } catch (e) {}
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
    if (!localDb[tableName]) return getMirror(tableName);
    const rows = await localDb[tableName].toArray();
    if ((!rows || rows.length === 0) && MIRROR_TABLES.has(tableName)) {
      const m = getMirror(tableName);
      if (m.length > 0) {
        // Re-seed IndexedDB from mirror (fire-and-forget)
        try { localDb[tableName].bulkPut(m).catch(() => {}); } catch (e) {}
        return m;
      }
    }
    return rows || [];
  } catch (err) {
    return getMirror(tableName);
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
      uid: itemData.uid || itemData.userId || 'local_user',
      updatedAt: itemData.updatedAt || new Date().toISOString()
    };
    if (!normalized.createdAt) normalized.createdAt = normalized.updatedAt;
    await localDb.items.put(normalized);
    mirrorToLocalStorage('items', normalized);
    notifyDexieMutation('items', 'upsert', normalized, id);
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
    'expenses', 'bankAccounts', 'settings', 'returns', 'drafts', 'cashTransactions'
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

    let activeUid = uid || data.uid || data.userId || '';
    if (!activeUid && typeof window !== 'undefined') {
      try { activeUid = localStorage.getItem('weerakkodi_active_uid') || ''; } catch (e) {}
    }
    if (!activeUid) activeUid = 'local_user';

    const record = {
      ...data,
      id,
      docId: id,
      uid: activeUid,
      userId: activeUid,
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
    mirrorToLocalStorage(collection, record);
    notifyDexieMutation(collection, 'upsert', record, id);

    return id;
  } catch (err) {
    console.error(`[localDb] saveToLocal error (${collection}):`, err);
    // Last-resort: still mirror so refresh shows data
    try {
      const fallback = { ...(data || {}), id: String(docId || data?.id || `${collection}_${Date.now()}`) };
      mirrorToLocalStorage(collection, fallback);
    } catch (e) {}
    return null;
  }
}

export async function deleteLocalRecord(collection, id) {
  try {
    await ensureDbOpen();
    if (!localDb[collection] || !id) return false;
    await localDb.table(collection).delete(id);
    removeMirror(collection, id);
    notifyDexieMutation(collection, 'delete', null, String(id));
    return true;
  } catch (err) {
    console.error(`[localDb] deleteLocalRecord error (${collection}):`, err);
    return false;
  }
}

export async function bulkUpsertLocal(collection, records = []) {
  try {
    await ensureDbOpen();
    if (!localDb[collection] || !Array.isArray(records) || records.length === 0) return 0;
    const existing = await localDb.table(collection).toArray().catch(() => []);
    const merged = smartUnionMerge(existing, records, 'id');
    await localDb.table(collection).bulkPut(merged);
    try {
      for (const r of records.slice(0, 50)) mirrorToLocalStorage(collection, r);
    } catch (e) {}
    notifyDexieMutation(collection, 'bulk-upsert', null, null);
    return merged.length;
  } catch (err) {
    console.error(`[localDb] bulkUpsertLocal error (${collection}):`, err);
    return 0;
  }
}

// 🆓 FREE-USER SAFE READ: never return empty on refresh due to uid mismatch
export async function getLocalRecords(collection, uid) {
  try {
    await ensureDbOpen();
    if (!localDb[collection]) return getMirror(collection);
    const table = localDb.table(collection);

    if (!uid) {
      const all = await table.toArray();
      if ((!all || all.length === 0) && MIRROR_TABLES.has(collection)) {
        const m = getMirror(collection);
        if (m.length > 0) {
          try { table.bulkPut(m).catch(() => {}); } catch (e) {}
          return m;
        }
      }
      return all || [];
    }

    const cleanUid = String(uid).trim();
    // Free-tier / shared-device uids → return everything (no tenant filtering)
    if (cleanUid === '' || cleanUid === 'local_user' || cleanUid === 'free' || cleanUid === 'system' || cleanUid === 'all') {
      return await table.toArray();
    }

    const records = await table
      .filter(r => !r.uid || !r.userId || r.uid === cleanUid || r.userId === cleanUid || r.uid === 'system' || r.uid === 'all' || r.uid === 'local_user' || r.uid === 'local' || r.uid === '')
      .toArray();

    // Anti-data-loss fallback: if filter yields 0 but table has data, return all
    if (records.length === 0) {
      try {
        const total = await table.count();
        if (total > 0) return await table.toArray();
      } catch (e) {}
      const m = getMirror(collection);
      if (m.length > 0) return m;
    }

    if (collection === 'items' && records.length === 0) {
      return await table.toArray();
    }

    return records;
  } catch (err) {
    console.error(`[localDb] getLocalRecords error (${collection}):`, err);
    return getMirror(collection);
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
      uid: uid || 'local_user',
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

// Settings helpers (business categories, app prefs) with localStorage fallback
export async function saveSetting(key, value) {
  try {
    await ensureDbOpen();
    const now = new Date().toISOString();
    const rec = { id: String(key), key: String(key), value, updatedAt: now };
    if (localDb.settings) await localDb.settings.put(rec);
    try { localStorage.setItem(`weerakkodi_setting_${key}`, JSON.stringify(value)); } catch (e) {}
    notifyDexieMutation('settings', 'upsert', rec, String(key));
    return rec;
  } catch (err) {
    try { localStorage.setItem(`weerakkodi_setting_${key}`, JSON.stringify(value)); } catch (e) {}
    return { id: String(key), key: String(key), value };
  }
}

export async function getSetting(key, fallback = null) {
  try {
    await ensureDbOpen();
    if (localDb.settings) {
      try {
        const byId = await localDb.settings.get(String(key));
        if (byId && byId.value !== undefined) return byId.value;
        if (byId && byId.key) return byId.value ?? byId;
      } catch (e) {}
      try {
        const byKey = await localDb.settings.where('key').equals(String(key)).first();
        if (byKey && byKey.value !== undefined) return byKey.value;
      } catch (e) {}
    }
  } catch (e) {}
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem(`weerakkodi_setting_${key}`) : null;
    if (raw !== null && raw !== undefined) { try { return JSON.parse(raw); } catch (e) { return raw; } }
  } catch (e) {}
  return fallback;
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
      try { cleanUid = localStorage.getItem('weerakkodi_active_uid') || ''; } catch (e) {}
    }
    if (!cleanUid) cleanUid = 'local_user';

    const tables = [
      'items', 'customers', 'invoices', 'customerLoans', 'customerTransactions',
      'purchases', 'suppliers', 'cashTransactions', 'payments', 'bankAccounts',
      'returns', 'customerOrders', 'expenses', 'vehicleExpenses', 'productions',
      'productionEntries', 'vehicleIncome', 'drafts', 'outputTypes', 'businessTypes'
    ];

    const backupData = {
      app: 'weerakkodi-pos',
      version: '5.6',
      timestamp: new Date().toISOString(),
      uid: cleanUid,
      tables: {},
    };

    for (const tableName of tables) {
      if (localDb[tableName]) {
        const records = await localDb[tableName].toArray().catch(() => []);
        // Free-tier: include shared/local records too so backup is never empty
        backupData.tables[tableName] = (records || []).filter(r => {
          if (!r) return false;
          const ru = String(r.uid || r.userId || '').trim();
          return ru === '' || ru === cleanUid || ru === 'local_user' || ru === 'system' || ru === 'all' || ru === 'local';
        });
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
      try { cleanUid = localStorage.getItem('weerakkodi_active_uid') || ''; } catch (e) {}
    }
    if (!cleanUid) cleanUid = 'local_user';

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
        const existing = await localDb[tableName].toArray().catch(() => []);
        const incoming = tablesMap[tableName].map(r => ({
          ...r,
          id: String(r.id || r.docId || `${tableName}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
          uid: cleanUid,
          userId: cleanUid,
          synced: 0,
          _synced: false,
          _isPendingSync: true,
        }));
        const merged = smartUnionMerge(existing, incoming, 'id');
        if (merged.length > 0) {
          await localDb[tableName].bulkPut(merged);
          restoredCount += incoming.length;
        }
      }
    }

    notifyDexieMutation('__restore__', 'bulk-restore', null, null);
    return { success: true, count: restoredCount };
  } catch (err) {
    console.error('[localDb] restoreFromBackup failed:', err);
    throw err;
  }
}

export default localDb;
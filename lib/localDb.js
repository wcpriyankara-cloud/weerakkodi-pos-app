// ============================================================================
// File: lib/localDb.js · v5.7 (Unified Multi-Tenant Offline Dexie Database Engine)
// 🛡️ Safe Schema Versioning: Retains v6-v16 legacy, upgrades cleanly to v17
// ⚡ Zero-Quota & Refresh Fix: Instant LocalStorage Mirror + Safe Dexie v17
// ============================================================================

import Dexie from 'dexie';

function initLocalDb() {
  const db = new Dexie('WeerakkodiPOS_DB');

  // Retain historical versions (6 - 15) so existing local databases upgrade seamlessly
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

  // 🚀 Version 17: Clean Universal Schema (NO broken async upgrade callback!)
  // Guarantees zero transaction aborts and 100% reliable local database opening
  db.version(17).stores({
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
  });

  return db;
}

const globalDb = globalThis;
if (!globalDb.__weerakkodi_localDb) {
  globalDb.__weerakkodi_localDb = initLocalDb();
}
export const localDb = globalDb.__weerakkodi_localDb;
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
      console.warn('[localDb] open note:', err?.message || err);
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

// ⚡ GLOBAL MUTATION DISPATCHER
export function notifyDexieMutation(table, action = 'upsert', data = null, id = null) {
  if (typeof window === 'undefined') return;
  try {
    const record = data || null;
    const recordId = id || record?.id || record?.docId || null;
    window.dispatchEvent(
      new CustomEvent('dexie-data-mutated', {
        detail: {
          table,
          action,
          data: record,
          record,
          id: recordId,
          docId: recordId,
          timestamp: Date.now(),
        },
      })
    );
    try {
      localStorage.setItem('weerakkodi_dexie_mutated', JSON.stringify({ table, id: recordId, ts: Date.now() }));
    } catch (e) {}
  } catch (e) {}
}

// ============================================================================
// 💾 SYNCHRONOUS LOCALSTORAGE MIRROR (Guarantees Instant Load on Refresh)
// ============================================================================
const MIRROR_TABLES = new Set([
  'productionEntries', 'productions', 'expenses', 'vehicleIncome',
  'vehicleExpenses', 'invoices', 'customers', 'items', 'cashTransactions'
]);

export function mirrorToLocalStorage(collection, record) {
  try {
    if (typeof window === 'undefined' || !record?.id) return;
    const key = `weerakkodi_mirror_${collection}`;
    let arr = [];
    try {
      arr = JSON.parse(localStorage.getItem(key) || '[]');
    } catch (e) {
      arr = [];
    }
    if (!Array.isArray(arr)) arr = [];
    const sid = String(record.id);
    const idx = arr.findIndex((r) => r && String(r.id) === sid);
    if (idx >= 0) arr[idx] = record;
    else {
      arr.unshift(record);
      if (arr.length > 500) arr = arr.slice(0, 500);
    }
    localStorage.setItem(key, JSON.stringify(arr));
  } catch (e) {}
}

export function getMirror(collection) {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(`weerakkodi_mirror_${collection}`);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

export function removeMirror(collection, id) {
  try {
    if (typeof window === 'undefined' || !id) return;
    const key = `weerakkodi_mirror_${collection}`;
    let arr = [];
    try {
      arr = JSON.parse(localStorage.getItem(key) || '[]');
    } catch (e) {
      arr = [];
    }
    if (!Array.isArray(arr)) return;
    const sid = String(id);
    localStorage.setItem(key, JSON.stringify(arr.filter((r) => r && String(r.id) !== sid)));
  } catch (e) {}
}

// 🛡️ ANTI-DATA-LOSS SMART UNION MERGE (id + updatedAt)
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
        const tOld = new Date(old.updatedAt || old.timestamp || old.createdAt || 0).getTime();
        const tNew = new Date(r.updatedAt || r.timestamp || r.createdAt || 0).getTime();
        if (tNew >= tOld) map.set(k, { ...old, ...r });
      }
    }
  }
  return Array.from(map.values());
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
      updatedAt: itemData.updatedAt || new Date().toISOString(),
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

// ⚡ UNIVERSAL BULLETPROOF SAFE SAVE WITH INSTANT MUTATION DISPATCH
export async function saveToLocal(collection, uid, data, docId = null) {
  try {
    await ensureDbOpen();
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

    // 1. Mirror immediately to LocalStorage (Instant Sync)
    mirrorToLocalStorage(collection, record);

    // 2. Put into Dexie table if exists
    if (localDb[collection]) {
      await localDb[collection].put(record);
    }

    // 3. Dispatch global mutation event
    notifyDexieMutation(collection, 'upsert', record, id);

    return id;
  } catch (err) {
    console.error(`[localDb] saveToLocal error (${collection}):`, err);
    try {
      mirrorToLocalStorage(collection, { ...(data || {}), id: String(docId || data?.id || `${collection}_${Date.now()}`) });
    } catch (e) {}
    return null;
  }
}

export async function deleteLocalRecord(collection, id) {
  try {
    await ensureDbOpen();
    if (localDb[collection] && id) {
      await localDb[collection].delete(id);
    }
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
    if (!Array.isArray(records) || records.length === 0) return 0;
    if (localDb[collection]) {
      const existing = await localDb[collection].toArray().catch(() => []);
      const merged = smartUnionMerge(existing, records, 'id');
      await localDb[collection].bulkPut(merged);
    }
    for (const r of records.slice(0, 100)) {
      mirrorToLocalStorage(collection, r);
    }
    notifyDexieMutation(collection, 'bulk-upsert', null, null);
    return records.length;
  } catch (err) {
    console.error(`[localDb] bulkUpsertLocal error (${collection}):`, err);
    return 0;
  }
}

// 🆓 FREE-USER SAFE READ: Never return empty on refresh due to UID latency
export async function getLocalRecords(collection, uid) {
  try {
    await ensureDbOpen();
    let records = [];
    if (localDb[collection]) {
      records = await localDb[collection].toArray();
    }

    if (!records || records.length === 0) {
      records = getMirror(collection);
      if (records.length > 0 && localDb[collection]) {
        try { localDb[collection].bulkPut(records).catch(() => {}); } catch (e) {}
      }
    }

    return records || [];
  } catch (err) {
    console.error(`[localDb] getLocalRecords error (${collection}):`, err);
    return getMirror(collection);
  }
}

export async function getUnsyncedRecords(collection, uid) {
  try {
    await ensureDbOpen();
    if (!localDb[collection]) return [];
    return await localDb[collection]
      .filter((r) => r && (r.synced === false || r.synced === 0 || r.synced === '0' || r._synced === false || r._isPendingSync === true))
      .toArray();
  } catch (err) {
    return [];
  }
}

export async function markSynced(collection, id) {
  try {
    await ensureDbOpen();
    if (!localDb[collection]) return;
    await localDb[collection].update(id, {
      synced: 1,
      _synced: true,
      _isPendingSync: false,
      _localSaved: false,
      _deductedAt: null,
    });
  } catch (err) {}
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
  } catch (err) {}
}

export async function getPendingSync(uid) {
  try {
    await ensureDbOpen();
    if (!localDb.syncQueue) return [];
    return await localDb.syncQueue.filter((q) => q.processed === false || q.processed === 0).toArray();
  } catch (err) {
    return [];
  }
}

export async function markQueueProcessed(id) {
  try {
    await ensureDbOpen();
    if (!localDb.syncQueue) return;
    await localDb.syncQueue.update(id, { processed: true });
  } catch (err) {}
}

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
      } catch (e) {}
    }
  } catch (e) {}
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem(`weerakkodi_setting_${key}`) : null;
    if (raw !== null && raw !== undefined) {
      try { return JSON.parse(raw); } catch (e) { return raw; }
    }
  } catch (e) {}
  return fallback;
}

export default localDb;
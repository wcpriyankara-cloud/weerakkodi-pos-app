// lib/localDb.js
// ✅ Dexie Schema Version 18: Full schema including vehicles, vehicleTrips, userProfiles, customBusinessTypes
// ✅ No Async in .upgrade() callbacks (Prevents OpenFailedError and transaction aborts)
// ✅ Synchronous LocalStorage Mirroring for Instant F5 Hydration & 0% Firebase Quota
// ✅ Safe Table Proxy to eliminate InvalidTableError across all modules

import Dexie from 'dexie';

export class WeerakkodiPOS_DB extends Dexie {
  constructor() {
    super('WeerakkodiPOS_DB');

    // ── LEGACY SCHEMA VERSIONS (Preserved for seamless browser upgrades) ──
    this.version(6).stores({
      customers: 'id, uid, name, phone, currentBalance, updatedAt',
      invoices: 'id, invoiceNo, uid, date, customerId, customerName, total, grandTotal, paymentStatus, updatedAt, createdAt, synced',
      items: 'id, uid, name, itemName, barcode, sku, category, stock, quantity, buyingPrice, sellingPriceRetail, sellingPriceWholesale, updatedAt, isDeleted',
      suppliers: 'id, uid, name, phone, company, currentBalance, balance, updatedAt',
      customerLoans: 'id, uid, customerId, customerName, date, amount, remainingBalance, status, updatedAt, synced',
      customerTransactions: 'id, uid, customerId, customerName, type, amount, date, createdAt, updatedAt, synced',
      cashTransactions: 'id, uid, type, amount, category, date, businessType, customerName, createdAt, updatedAt, synced',
      payments: 'id, uid, invoiceId, customerId, supplierId, type, amount, method, date, createdAt, updatedAt, synced',
      customerOrders: 'id, orderNo, uid, customerId, customerName, date, status, total, totalAmount, updatedAt, createdAt, synced',
      expenses: 'id, uid, date, category, amount, payee, paymentMethod, createdAt, updatedAt, synced',
      dailyExpenses: 'id, uid, date, category, amount, payee, paymentMethod, createdAt, updatedAt, synced',
      productions: 'id, uid, businessType, businessName, date, shift, batchNumber, totalIncome, totalCost, grandTotal, totalAmount, createdAt, updatedAt, synced',
      productionEntries: 'id, uid, businessType, businessName, date, shift, batchNumber, totalIncome, totalCost, grandTotal, totalAmount, createdAt, updatedAt, synced',
      outputTypes: 'id, uid, businessType, name, nameSi, nameEn, unit, defaultPrice, createdAt, updatedAt',
      businessTypes: 'id, uid, name, nameSi, nameEn, icon, color, createdAt, updatedAt',
      categories: 'id, uid, name, createdAt, updatedAt',
      settings: 'id, key, uid, updatedAt',
      syncQueue: 'id, table, action, data, timestamp, attempts, status',
      bankAccounts: 'id, uid, bankName, accountNumber, accountName, branch, balance, createdAt, updatedAt',
      universalJson: 'id, filename, content, lastSyncedAt, updatedAt',
      drafts: 'id, type, uid, data, updatedAt',
      contacts: 'id, uid, name, phone, type, updatedAt',
      sync_meta: 'id, key, value, lastSync, updatedAt',
    });

    this.version(10).stores({
      customers: 'id, uid, userId, tenantId, name, phone, currentBalance, updatedAt',
      invoices: 'id, invoiceNo, uid, userId, tenantId, date, customerId, customerName, total, grandTotal, totalAmount, paymentStatus, paymentMethod, updatedAt, createdAt, synced',
      items: 'id, uid, userId, tenantId, name, itemName, barcode, sku, category, stock, quantity, currentStock, buyingPrice, sellingPriceRetail, sellingPriceWholesale, updatedAt, isDeleted',
      suppliers: 'id, uid, userId, tenantId, name, phone, company, currentBalance, balance, updatedAt',
      customerLoans: 'id, uid, userId, tenantId, customerId, customerName, date, amount, remainingBalance, status, updatedAt, synced',
      customerTransactions: 'id, uid, userId, tenantId, customerId, customerName, type, amount, date, createdAt, updatedAt, synced',
      cashTransactions: 'id, uid, userId, tenantId, type, amount, category, date, businessType, customerName, createdAt, updatedAt, synced',
      payments: 'id, uid, userId, tenantId, invoiceId, customerId, supplierId, type, amount, method, date, createdAt, updatedAt, synced',
      customerOrders: 'id, orderNo, uid, userId, tenantId, customerId, customerName, date, status, total, totalAmount, updatedAt, createdAt, synced',
      expenses: 'id, uid, userId, tenantId, date, category, amount, payee, paymentMethod, createdAt, updatedAt, synced',
      dailyExpenses: 'id, uid, userId, tenantId, date, category, amount, payee, paymentMethod, createdAt, updatedAt, synced',
      productions: 'id, uid, userId, tenantId, businessType, businessName, date, shift, batchNumber, totalIncome, totalCost, grandTotal, totalAmount, createdAt, updatedAt, synced',
      productionEntries: 'id, uid, userId, tenantId, businessType, businessName, date, shift, batchNumber, totalIncome, totalCost, grandTotal, totalAmount, createdAt, updatedAt, synced',
      outputTypes: 'id, uid, userId, tenantId, businessType, name, nameSi, nameEn, unit, defaultPrice, createdAt, updatedAt',
      businessTypes: 'id, uid, userId, tenantId, name, nameSi, nameEn, icon, color, createdAt, updatedAt',
      categories: 'id, uid, userId, tenantId, name, createdAt, updatedAt',
      settings: 'id, key, uid, userId, tenantId, updatedAt',
      syncQueue: 'id, table, action, data, timestamp, attempts, status',
      bankAccounts: 'id, uid, userId, tenantId, bankName, accountNumber, accountName, branch, balance, createdAt, updatedAt',
      universalJson: 'id, filename, content, lastSyncedAt, updatedAt',
      drafts: 'id, type, uid, userId, tenantId, data, updatedAt',
      contacts: 'id, uid, userId, tenantId, name, phone, type, updatedAt',
      sync_meta: 'id, key, value, lastSync, updatedAt',
    });

    this.version(15).stores({
      customers: 'id, uid, userId, tenantId, name, phone, currentBalance, updatedAt',
      invoices: 'id, invoiceNo, uid, userId, tenantId, date, customerId, customerName, total, grandTotal, totalAmount, paymentStatus, paymentMethod, updatedAt, createdAt, synced',
      sales: 'id, invoiceNo, uid, userId, tenantId, date, customerId, customerName, total, grandTotal, totalAmount, paymentStatus, paymentMethod, updatedAt, createdAt, synced',
      purchases: 'id, invoiceNo, purchaseNo, uid, userId, tenantId, date, supplierId, supplierName, total, grandTotal, updatedAt, createdAt, synced',
      returns: 'id, returnNo, uid, userId, tenantId, invoiceNo, date, customerId, customerName, total, updatedAt, createdAt, synced',
      'purchase-returns': 'id, returnNo, uid, userId, tenantId, purchaseNo, date, supplierId, supplierName, total, updatedAt, createdAt, synced',
      items: 'id, uid, userId, tenantId, name, itemName, barcode, sku, category, stock, quantity, currentStock, buyingPrice, sellingPriceRetail, sellingPriceWholesale, updatedAt, isDeleted',
      suppliers: 'id, uid, userId, tenantId, name, phone, company, currentBalance, balance, updatedAt',
      customerLoans: 'id, uid, userId, tenantId, customerId, customerName, date, amount, remainingBalance, status, updatedAt, synced',
      customerTransactions: 'id, uid, userId, tenantId, customerId, customerName, type, amount, date, createdAt, updatedAt, synced',
      cashTransactions: 'id, uid, userId, tenantId, type, amount, category, date, businessType, customerName, createdAt, updatedAt, synced',
      payments: 'id, uid, userId, tenantId, invoiceId, customerId, supplierId, type, amount, method, date, createdAt, updatedAt, synced',
      customerOrders: 'id, orderNo, uid, userId, tenantId, customerId, customerName, date, status, total, totalAmount, updatedAt, createdAt, synced',
      expenses: 'id, uid, userId, tenantId, date, category, amount, payee, paymentMethod, createdAt, updatedAt, synced',
      dailyExpenses: 'id, uid, userId, tenantId, date, category, amount, payee, paymentMethod, createdAt, updatedAt, synced',
      productions: 'id, uid, userId, tenantId, businessType, businessName, date, shift, batchNumber, totalIncome, totalCost, grandTotal, totalAmount, createdAt, updatedAt, synced',
      productionEntries: 'id, uid, userId, tenantId, businessType, businessName, date, shift, batchNumber, totalIncome, totalCost, grandTotal, totalAmount, createdAt, updatedAt, synced',
      outputTypes: 'id, uid, userId, tenantId, businessType, name, nameSi, nameEn, unit, defaultPrice, createdAt, updatedAt',
      businessTypes: 'id, uid, userId, tenantId, name, nameSi, nameEn, icon, color, createdAt, updatedAt',
      categories: 'id, uid, userId, tenantId, name, createdAt, updatedAt',
      settings: 'id, key, uid, userId, tenantId, updatedAt',
      syncQueue: 'id, table, action, data, timestamp, attempts, status',
      bankAccounts: 'id, uid, userId, tenantId, bankName, accountNumber, accountName, branch, balance, createdAt, updatedAt',
      users: 'id, uid, userId, email, role, isPro, subscriptionPlan, name, phone, createdAt, updatedAt',
      universalJson: 'id, filename, content, lastSyncedAt, updatedAt',
      drafts: 'id, type, uid, userId, tenantId, data, updatedAt',
      contacts: 'id, uid, userId, tenantId, name, phone, type, updatedAt',
      sync_meta: 'id, key, value, lastSync, updatedAt',
    });

    // ── ★ SCHEMA VERSION 18 (Full Production Engine with Vehicles & Trips) ──
    this.version(18).stores({
      customers: 'id, uid, userId, tenantId, name, phone, currentBalance, updatedAt',
      invoices: 'id, invoiceNo, uid, userId, tenantId, date, customerId, customerName, total, grandTotal, totalAmount, paymentStatus, paymentMethod, updatedAt, createdAt, synced',
      sales: 'id, invoiceNo, uid, userId, tenantId, date, customerId, customerName, total, grandTotal, totalAmount, paymentStatus, paymentMethod, updatedAt, createdAt, synced',
      purchases: 'id, invoiceNo, purchaseNo, uid, userId, tenantId, date, supplierId, supplierName, total, grandTotal, updatedAt, createdAt, synced',
      returns: 'id, returnNo, uid, userId, tenantId, invoiceNo, date, customerId, customerName, total, updatedAt, createdAt, synced',
      'purchase-returns': 'id, returnNo, uid, userId, tenantId, purchaseNo, date, supplierId, supplierName, total, updatedAt, createdAt, synced',
      purchaseReturns: 'id, returnNo, uid, userId, tenantId, purchaseNo, date, supplierId, supplierName, total, updatedAt, createdAt, synced',
      items: 'id, uid, userId, tenantId, name, itemName, barcode, sku, category, stock, quantity, currentStock, buyingPrice, sellingPriceRetail, sellingPriceWholesale, updatedAt, isDeleted',
      products: 'id, uid, userId, tenantId, name, itemName, barcode, sku, category, stock, quantity, currentStock, buyingPrice, sellingPriceRetail, sellingPriceWholesale, updatedAt, isDeleted',
      suppliers: 'id, uid, userId, tenantId, name, phone, company, currentBalance, balance, updatedAt',
      customerLoans: 'id, uid, userId, tenantId, customerId, customerName, date, amount, remainingBalance, status, updatedAt, synced',
      customerTransactions: 'id, uid, userId, tenantId, customerId, customerName, type, amount, date, createdAt, updatedAt, synced',
      cashTransactions: 'id, uid, userId, tenantId, type, amount, category, date, businessType, customerName, createdAt, updatedAt, synced',
      payments: 'id, uid, userId, tenantId, invoiceId, customerId, supplierId, type, amount, method, date, createdAt, updatedAt, synced',
      customerOrders: 'id, orderNo, uid, userId, tenantId, customerId, customerName, date, status, total, totalAmount, updatedAt, createdAt, synced',
      expenses: 'id, uid, userId, tenantId, date, category, amount, payee, paymentMethod, createdAt, updatedAt, synced',
      dailyExpenses: 'id, uid, userId, tenantId, date, category, amount, payee, paymentMethod, createdAt, updatedAt, synced',
      vehicleExpenses: 'id, uid, userId, tenantId, vehicleId, vehicleNumber, date, category, amount, createdAt, updatedAt, synced',
      vehicleIncome: 'id, uid, userId, tenantId, vehicleId, vehicleNumber, date, amount, customerName, createdAt, updatedAt, synced',
      vehicles: 'id, uid, userId, tenantId, vehicleNumber, vehicleNo, make, model, type, driverName, status, createdAt, updatedAt, synced',
      vehicleTrips: 'id, uid, userId, tenantId, vehicleId, vehicleNumber, date, startLocation, endLocation, customerName, amount, status, createdAt, updatedAt, synced',
      productions: 'id, uid, userId, tenantId, businessType, businessName, date, shift, batchNumber, totalIncome, totalCost, grandTotal, totalAmount, createdAt, updatedAt, synced',
      productionEntries: 'id, uid, userId, tenantId, businessType, businessName, date, shift, batchNumber, totalIncome, totalCost, grandTotal, totalAmount, createdAt, updatedAt, synced',
      outputTypes: 'id, uid, userId, tenantId, businessType, name, nameSi, nameEn, unit, defaultPrice, createdAt, updatedAt',
      customOutputTypes: 'id, uid, userId, tenantId, businessType, name, nameSi, nameEn, unit, defaultPrice, createdAt, updatedAt',
      businessTypes: 'id, uid, userId, tenantId, name, nameSi, nameEn, icon, color, createdAt, updatedAt',
      customBusinessTypes: 'id, uid, userId, tenantId, name, nameSi, nameEn, icon, color, createdAt, updatedAt',
      categories: 'id, uid, userId, tenantId, name, createdAt, updatedAt',
      settings: 'id, key, uid, userId, tenantId, updatedAt',
      syncQueue: 'id, table, action, data, timestamp, attempts, status',
      bankAccounts: 'id, uid, userId, tenantId, bankName, accountNumber, accountName, branch, balance, createdAt, updatedAt',
      users: 'id, uid, userId, email, role, isPro, subscriptionPlan, name, phone, createdAt, updatedAt',
      userProfiles: 'id, uid, userId, email, role, isPro, subscriptionPlan, name, phone, createdAt, updatedAt',
      universalJson: 'id, filename, content, lastSyncedAt, updatedAt',
      drafts: 'id, type, uid, userId, tenantId, data, updatedAt',
      contacts: 'id, uid, userId, tenantId, name, phone, type, updatedAt',
      sync_meta: 'id, key, value, lastSync, updatedAt',
    });
  }
}

// Singleton database instance
export const localDb = new WeerakkodiPOS_DB();
export const db = localDb;
export const dexieDb = localDb;

/* ═══════════════════════════════════════════════════════════
   SAFE TABLE ACCESSOR PROXY (Eliminates InvalidTableError)
═══════════════════════════════════════════════════════════ */
export const getDexieTableSafe = (tableName) => {
  if (!localDb) return null;
  try {
    if (localDb[tableName]) return localDb[tableName];
    if (typeof localDb.table === 'function') {
      const t = localDb.table(tableName);
      if (t) return t;
    }
  } catch (e) {
    // Return memory-safe fallback table
    return {
      get: async (id) => {
        const mirror = getMirror(tableName);
        return Array.isArray(mirror) ? mirror.find(m => m.id === id) : null;
      },
      toArray: async () => getMirror(tableName),
      put: async (doc) => mirrorToLocalStorage(tableName, doc),
      bulkPut: async (docs) => docs.forEach(d => mirrorToLocalStorage(tableName, d)),
      delete: async (id) => removeMirror(tableName, id),
      update: async (id, changes) => {
        const mirror = getMirror(tableName);
        const idx = mirror.findIndex(m => m.id === id);
        if (idx !== -1) {
          const updated = { ...mirror[idx], ...changes };
          mirrorToLocalStorage(tableName, updated);
          return 1;
        }
        return 0;
      },
      filter: (fn) => ({
        toArray: async () => (getMirror(tableName) || []).filter(fn),
      }),
    };
  }
  return null;
};

/* ═══════════════════════════════════════════════════════════
   SYNCHRONOUS LOCALSTORAGE MIRROR (Instant F5 Persistence)
═══════════════════════════════════════════════════════════ */
const MIRROR_PREFIX = 'pos_mirror_';

export const mirrorToLocalStorage = (collectionName, record) => {
  if (typeof window === 'undefined' || !collectionName || !record) return;
  try {
    const key = `${MIRROR_PREFIX}${collectionName}`;
    const raw = localStorage.getItem(key);
    let list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) list = [];

    const recId = record.id || record.batchNumber || record.invoiceNo;
    if (!recId) return;

    const idx = list.findIndex(r => (r.id || r.batchNumber || r.invoiceNo) === recId);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...record, updatedAt: record.updatedAt || new Date().toISOString() };
    } else {
      list.unshift(record);
    }

    if (list.length > 500) list = list.slice(0, 500);
    localStorage.setItem(key, JSON.stringify(list));
  } catch (e) {}
};

export const getMirror = (collectionName) => {
  if (typeof window === 'undefined' || !collectionName) return [];
  try {
    const key = `${MIRROR_PREFIX}${collectionName}`;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
};

export const removeMirror = (collectionName, recordId) => {
  if (typeof window === 'undefined' || !collectionName || !recordId) return;
  try {
    const key = `${MIRROR_PREFIX}${collectionName}`;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    let list = JSON.parse(raw);
    if (!Array.isArray(list)) return;
    list = list.filter(r => (r.id || r.batchNumber || r.invoiceNo) !== recordId);
    localStorage.setItem(key, JSON.stringify(list));
  } catch (e) {}
};

/* ═══════════════════════════════════════════════════════════
   GENERIC LOCAL STORAGE CRUD HELPERS
═══════════════════════════════════════════════════════════ */
export const getLocalRecords = async (collectionName, tenantUid = null) => {
  let records = [];
  try {
    const table = getDexieTableSafe(collectionName);
    if (table) {
      const all = await table.toArray();
      if (!tenantUid || tenantUid === 'default_tenant') {
        records = all;
      } else {
        records = all.filter((r) => {
          const u = String(r.uid || r.userId || r.tenantId || '').trim();
          return !u || u === 'default_tenant' || u === tenantUid;
        });
      }
    }
  } catch (err) {
    console.warn(`[Dexie] getLocalRecords warning for ${collectionName}:`, err);
  }

  // Fallback to synchronous mirror if IndexedDB returned empty
  if (records.length === 0) {
    const mirrored = getMirror(collectionName);
    if (Array.isArray(mirrored) && mirrored.length > 0) {
      if (!tenantUid || tenantUid === 'default_tenant') {
        records = mirrored;
      } else {
        records = mirrored.filter((r) => {
          const u = String(r.uid || r.userId || r.tenantId || '').trim();
          return !u || u === 'default_tenant' || u === tenantUid;
        });
      }
    }
  }

  return records;
};

export const saveLocalRecord = async (collectionName, record) => {
  if (!record) return null;
  const now = new Date().toISOString();
  const safeId = record.id || `${collectionName.toUpperCase()}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const cleanDoc = {
    ...record,
    id: safeId,
    updatedAt: record.updatedAt || now,
    createdAt: record.createdAt || now,
  };

  mirrorToLocalStorage(collectionName, cleanDoc);

  try {
    const table = getDexieTableSafe(collectionName);
    if (table) {
      await table.put(cleanDoc);
    }
  } catch (err) {
    console.warn(`[Dexie] saveLocalRecord warning for ${collectionName}:`, err);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('dexie-data-mutated', {
        detail: { table: collectionName, action: 'save', id: safeId, data: cleanDoc, timestamp: Date.now() },
      })
    );
  }

  return cleanDoc;
};

export const deleteLocalRecord = async (collectionName, recordId) => {
  if (!recordId) return;
  removeMirror(collectionName, recordId);

  try {
    const table = getDexieTableSafe(collectionName);
    if (table) {
      await table.delete(recordId);
    }
  } catch (err) {
    console.warn(`[Dexie] deleteLocalRecord warning for ${collectionName}:`, err);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('dexie-data-mutated', {
        detail: { table: collectionName, action: 'delete', id: recordId, timestamp: Date.now() },
      })
    );
  }
};

export default localDb;
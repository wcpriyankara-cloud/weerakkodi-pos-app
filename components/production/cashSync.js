import {
  collection,
  addDoc,
  getDocs,
  deleteDoc,
  doc,
  query,
  where,
  Timestamp,
} from 'firebase/firestore';
import { db, auth } from '../../firebaseConfig';
import rawDexieDb from '@/lib/dexieDb';
import { nn, fmt, todayStr, expLineAmount } from './utils';
import { PAY_TO_CASH, EXP_TO_CASH, EXP_CAT_SI } from './constants';

const SUPER_ADMIN_EMAIL = 'wcpriyankara@gmail.com';

// Resilient Dexie DB instance selector (supports both default and named exports)
const localDb = rawDexieDb?.db || rawDexieDb;

// Helper: Safe Dexie table selector with fallback support
const getDexieTable = (dbInstance, tableName) => {
  const targetDb = dbInstance?.db || dbInstance || localDb;
  if (!targetDb) return null;
  try {
    if (targetDb[tableName]) return targetDb[tableName];
    if (typeof targetDb.table === 'function') {
      return targetDb.table(tableName);
    }
  } catch {
    return null;
  }
  return null;
};

// Helper: Master JSON auto-mirroring notifier (Dispatches real-time cross-device mutation event)
const notifyDexieMutated = (tableName, detail = {}) => {
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('dexie-data-mutated', {
          detail: {
            table: tableName,
            timestamp: Date.now(),
            ...detail,
          },
        })
      );
    } catch (err) {
      console.warn('[cashSync] Failed to dispatch dexie-data-mutated:', err);
    }
  }
};

// Safe number parser fallback
const safeNn = (val) => {
  if (typeof nn === 'function') return nn(val);
  const parsed = Number(val);
  return isNaN(parsed) ? 0 : parsed;
};

// Safe date string fallback
const safeTodayStr = () => {
  if (typeof todayStr === 'function') return todayStr();
  return new Date().toISOString().split('T')[0];
};

// Safe expense line amount calculation
const safeExpLineAmount = (exp) => {
  if (typeof expLineAmount === 'function') return expLineAmount(exp);
  const qty = safeNn(exp?.qty) || 1;
  const unitPrice = safeNn(exp?.unitPrice || exp?.unitCost || exp?.price);
  const total = safeNn(exp?.total || exp?.amount);
  return total > 0 ? total : qty * unitPrice;
};

/**
 * Helper: Check whether the user has Pro permissions or is Super Admin.
 * Free tier users strictly consume 0% Firestore quota.
 */
export const resolveIsPro = async (explicitIsPro, uid) => {
  if (explicitIsPro !== undefined && explicitIsPro !== null) {
    return Boolean(explicitIsPro);
  }

  // 1. Super Admin bypass (Always Pro)
  const currentEmail = (auth?.currentUser?.email || '').toLowerCase().trim();
  if (currentEmail === SUPER_ADMIN_EMAIL.toLowerCase()) return true;

  // 2. Check local Dexie user profile cache (0% Cloud Quota)
  try {
    const profileTable =
      getDexieTable(localDb, 'userProfile') ||
      getDexieTable(localDb, 'users') ||
      getDexieTable(localDb, 'settings');

    if (profileTable && uid) {
      const profile = await profileTable.get(uid);
      if (profile) {
        const email = (profile.email || '').toLowerCase().trim();
        if (email === SUPER_ADMIN_EMAIL.toLowerCase()) return true;
        if (
          profile.role === 'super_admin' ||
          profile.role === 'superadmin' ||
          profile.role === 'admin' ||
          profile.isPro === true ||
          profile.subscriptionPlan === 'pro' ||
          profile.subscriptionPlan === 'premium' ||
          profile.subscriptionPlan === 'lifetime' ||
          profile.plan === 'pro'
        ) {
          return true;
        }
      }
    }
  } catch (err) {
    console.warn('[cashSync] Local profile resolution skipped:', err);
  }

  return false;
};

/**
 * Add a cash or bank transaction record.
 * Free Tier -> 100% Dexie IndexedDB + Drive Master JSON (0% Firebase Quota)
 * Pro Tier  -> Dexie IndexedDB + Firestore Cloud Sync
 */
export const addCashTx = async (uid, p, isProArg) => {
  const cleanUid = (uid || '').trim();
  const amount = safeNn(p?.amount);
  if (!cleanUid || amount <= 0) return;

  const isPro = await resolveIsPro(isProArg ?? p?.isPro, cleanUid);
  const nowIso = new Date().toISOString();
  const txId = p.id || `cash_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  const paymentMethod = PAY_TO_CASH?.[p.paymentMethod] || p.paymentMethod || 'cash';

  const txRecord = {
    id: txId,
    uid: cleanUid,
    userId: cleanUid,
    tenantId: cleanUid,
    type: p.type || 'out', // 'in' | 'out'
    category: p.category || 'other',
    source: 'production',
    subSource: p.subSource || p.businessType || 'Production Ledger',
    description: p.description || '',
    amount,
    paymentMethod,
    reference: p.reference || p.invoiceNo || p.batchNumber || '',
    isAutomatic: true,
    date: p.date || safeTodayStr(),
    time: p.time || new Date().toLocaleTimeString(),
    timestamp: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
    productionEntryId: p.entryId || '',
    batchNumber: p.batchNumber || '',
    invoiceNo: p.invoiceNo || '',
    businessType: p.businessType || '',
    businessName: p.businessName || '',
    businessIcon: p.businessIcon || '🏭',
    customerName: p.customerName || '',
    customerId: p.customerId || '',
    customerPhone: p.customerPhone || '',
    vehicleNo: p.vehicleNumber || '',
    expenseType: p.expenseType || '',
    expenseCatSi: p.expenseCatSi || '',
    shift: p.shift || '',
    bankAccountId: p.bankAccountId || '',
    bankAccountName: p.bankAccountName || '',
    createdBy: cleanUid,
  };

  // 1. Local Dexie Storage & Master JSON notification (Free & Pro)
  try {
    const cashTable = getDexieTable(localDb, 'cashTransactions');
    if (cashTable) {
      await cashTable.put(txRecord);
      notifyDexieMutated('cashTransactions', {
        action: 'put',
        id: txId,
        data: txRecord,
      });
    }

    // Double entry: Adjust bank account balance if payment was routed to/from bank
    if (p.bankAccountId && ['bank', 'transfer', 'cheque', 'card'].includes(paymentMethod)) {
      const bankTable = getDexieTable(localDb, 'bankAccounts');
      if (bankTable) {
        const bankAcc = await bankTable.get(p.bankAccountId);
        if (bankAcc) {
          const currentBal = safeNn(bankAcc.currentBalance || bankAcc.balance);
          const newBal = txRecord.type === 'in' ? currentBal + amount : currentBal - amount;
          await bankTable.update(p.bankAccountId, {
            currentBalance: newBal,
            balance: newBal,
            updatedAt: nowIso,
          });
          notifyDexieMutated('bankAccounts', {
            action: 'update',
            id: p.bankAccountId,
            balance: newBal,
          });
        }
      }
    }
  } catch (dexieErr) {
    console.warn('[cashSync] Dexie write error:', dexieErr);
  }

  // 2. Pro Tier Cloud Sync (Zero Firestore quota consumed for Free tier users)
  if (isPro) {
    try {
      const docRef = await addDoc(
        collection(db, `users/${cleanUid}/cashTransactions`),
        {
          ...txRecord,
          localId: txId,
          timestamp: Timestamp.now(),
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        }
      );

      // Link cloud Firestore ID to local IndexedDB record
      const cashTable = getDexieTable(localDb, 'cashTransactions');
      if (cashTable && docRef?.id) {
        await cashTable.update(txId, { firestoreId: docRef.id });
      }
    } catch (cloudErr) {
      console.error('[cashSync] Pro Firestore addCashTx error:', cloudErr);
    }
  }
};

/**
 * Synchronize Production Sales Income to Cash Ledger
 */
export const syncIncome = async (uid, p, isProArg) => {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || !p?.payments || !Array.isArray(p.payments)) return;

  for (const pay of p.payments) {
    const payAmt = safeNn(pay.amount);
    if (payAmt <= 0 || pay.method === 'credit') continue;

    await addCashTx(
      cleanUid,
      {
        type: 'in',
        category: 'productionSales',
        subSource: p.businessType || 'Production Sales',
        description: `${p.businessIcon || '🏭'} ${p.businessName || 'Plant'}: ${
          p.vehicleNumber || p.customerName || 'Cash Sale'
        }${p.invoiceNo ? ` — ${p.invoiceNo}` : ''}`,
        amount: payAmt,
        paymentMethod: pay.method || 'cash',
        bankAccountId: pay.bankAccountId || '',
        bankAccountName: pay.bankAccountName || '',
        reference: p.invoiceNo || p.batchNumber || '',
        date: p.date,
        entryId: p.entryId,
        batchNumber: p.batchNumber || '',
        invoiceNo: p.invoiceNo || '',
        businessType: p.businessType,
        businessName: p.businessName || '',
        businessIcon: p.businessIcon || '🏭',
        customerName: p.customerName || '',
        customerId: p.customerId || '',
        customerPhone: p.customerPhone || '',
        vehicleNumber: p.vehicleNumber || '',
        shift: p.shift || '',
      },
      isProArg ?? p.isPro
    );
  }
};

/**
 * Synchronize Production Expenses to Cash Ledger
 */
export const syncExpenses = async (uid, params, isProArg) => {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || !params?.expenseItems || !Array.isArray(params.expenseItems)) return;

  const {
    entryId,
    batchNumber,
    date,
    businessType,
    businessName,
    businessIcon,
    shift,
    expenseItems,
  } = params;

  for (const exp of expenseItems) {
    const amt = safeExpLineAmount(exp);
    if (amt <= 0) continue;

    const catNameSi = EXP_CAT_SI?.[exp.category] || exp.category || 'වියදම';
    const catCash = EXP_TO_CASH?.[exp.category] || 'production_expense';

    await addCashTx(
      cleanUid,
      {
        type: 'out',
        category: catCash,
        subSource: businessType || 'Production Expense',
        description: `📉 ${businessName || 'Plant'}: ${
          exp.description || exp.itemName || catNameSi
        }${safeNn(exp.qty) > 0 ? ` (${safeNn(exp.qty)} × Rs.${fmt ? fmt(exp.unitPrice) : exp.unitPrice})` : ''}`,
        amount: amt,
        paymentMethod: exp.paymentMethod || 'cash',
        bankAccountId: exp.bankAccountId || '',
        bankAccountName: exp.bankAccountName || '',
        reference: batchNumber || '',
        date: date || safeTodayStr(),
        entryId,
        batchNumber: batchNumber || '',
        businessType,
        businessName: businessName || '',
        businessIcon: businessIcon || '🏭',
        expenseType: exp.category || '',
        expenseCatSi: catNameSi,
        shift: shift || '',
      },
      isProArg ?? params.isPro
    );
  }
};

/**
 * Synchronize Agricultural / Harvest Sales to Cash Ledger
 */
export const syncHarvest = async (uid, params, isProArg) => {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || !params?.harvests || !Array.isArray(params.harvests)) return;

  const {
    entryId,
    batchNumber,
    date,
    businessType,
    businessName,
    businessIcon,
    shift,
    harvests,
  } = params;

  for (const h of harvests) {
    const inc = safeNn(h.qty) * safeNn(h.pricePerUnit);
    if (inc <= 0) continue;

    await addCashTx(
      cleanUid,
      {
        type: 'in',
        category: 'productionSales',
        subSource: businessType || 'Agri Harvest',
        description: `🌿 ${businessName || 'Farm'}: ${h.crop || 'Harvest'} — ${safeNn(h.qty)} ${
          h.unit || 'kg'
        } × Rs.${fmt ? fmt(h.pricePerUnit) : h.pricePerUnit}`,
        amount: inc,
        paymentMethod: h.paymentMethod || 'cash',
        bankAccountId: h.bankAccountId || '',
        reference: batchNumber || '',
        date: date || safeTodayStr(),
        entryId,
        batchNumber: batchNumber || '',
        businessType,
        businessName: businessName || '',
        businessIcon: businessIcon || '🌿',
        shift: shift || '',
      },
      isProArg ?? params.isPro
    );
  }
};

/**
 * Delete Cash Ledger records associated with a Production Entry.
 * Free Tier -> Deletes from Dexie + mirrors deletion to master JSON (0% Firestore Quota)
 * Pro Tier  -> Deletes from Dexie + deletes from Firestore
 */
export const deleteCashSync = async (uid, entryId, isProArg) => {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || !entryId) return;

  const isPro = await resolveIsPro(isProArg, cleanUid);

  // 1. Delete from local Dexie IndexedDB
  try {
    const cashTable = getDexieTable(localDb, 'cashTransactions');
    if (cashTable) {
      const matches = await cashTable
        .filter((tx) => {
          const userMatches =
            tx.uid === cleanUid || tx.userId === cleanUid || tx.tenantId === cleanUid;
          const entryMatches =
            tx.productionEntryId === entryId ||
            tx.referenceId === entryId ||
            tx.reference === entryId ||
            tx.entryId === entryId;
          const sourceMatches =
            tx.source === 'production' ||
            tx.source === 'production_bill' ||
            tx.category === 'productionSales';

          return userMatches && entryMatches && sourceMatches;
        })
        .toArray();

      if (matches.length > 0) {
        const idsToDelete = matches.map((m) => m.id);
        await cashTable.bulkDelete(idsToDelete);
        notifyDexieMutated('cashTransactions', {
          action: 'delete',
          ids: idsToDelete,
        });
      }
    }
  } catch (dexieErr) {
    console.warn('[cashSync] Dexie deleteCashSync error:', dexieErr);
  }

  // 2. Delete from Cloud Firestore (Pro Tier & Super Admin Only)
  if (isPro) {
    try {
      const snap = await getDocs(
        query(
          collection(db, `users/${cleanUid}/cashTransactions`),
          where('productionEntryId', '==', entryId),
          where('source', '==', 'production')
        )
      );
      if (!snap.empty) {
        await Promise.all(
          snap.docs.map((d) =>
            deleteDoc(doc(db, `users/${cleanUid}/cashTransactions`, d.id))
          )
        );
      }
    } catch (e) {
      console.error('[cashSync] Pro deleteCashSync error:', e);
    }
  }
};

/**
 * Re-synchronize production entry cash records atomically (Clean Old -> Re-add).
 * Prevents duplicated income and expense transactions when editing an existing batch.
 */
export const resyncProductionCash = async (uid, params, isProArg) => {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || !params?.entryId) return;

  // 1. Purge old transactions
  await deleteCashSync(cleanUid, params.entryId, isProArg);

  // 2. Sync updated income, expenses & harvests
  if (params.payments && params.payments.length > 0) {
    await syncIncome(cleanUid, params, isProArg);
  }
  if (params.expenseItems && params.expenseItems.length > 0) {
    await syncExpenses(cleanUid, params, isProArg);
  }
  if (params.harvests && params.harvests.length > 0) {
    await syncHarvest(cleanUid, params, isProArg);
  }
};
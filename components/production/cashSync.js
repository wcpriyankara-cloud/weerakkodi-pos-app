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
import localDb from '@/lib/dexieDb';
import { nn, fmt, todayStr, expLineAmount } from './utils';
import { PAY_TO_CASH, EXP_TO_CASH, EXP_CAT_SI } from './constants';

// Helper: Safe Dexie table selector
const getDexieTable = (dbInstance, tableName) => {
  if (!dbInstance) return null;
  try {
    if (dbInstance[tableName]) return dbInstance[tableName];
    if (typeof dbInstance.table === 'function') {
      return dbInstance.table(tableName);
    }
  } catch {
    return null;
  }
  return null;
};

// Helper: Hard Disk Master JSON auto-mirroring notifier
const notifyDexieMutated = (tableName, detail = {}) => {
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('dexie-data-mutated', {
          detail: { table: tableName, timestamp: Date.now(), ...detail },
        })
      );
    } catch (err) {
      console.warn('[cashSync] Failed to dispatch dexie-data-mutated:', err);
    }
  }
};

// Helper: Check whether the user has Pro permissions or is Super Admin
const resolveIsPro = async (explicitIsPro, uid) => {
  if (explicitIsPro !== undefined && explicitIsPro !== null) {
    return Boolean(explicitIsPro);
  }

  // Super Admin bypass
  const currentEmail = (auth?.currentUser?.email || '').toLowerCase().trim();
  if (currentEmail === 'wcpriyankara@gmail.com') return true;

  // Check Dexie user profile cache
  try {
    const profileTable =
      getDexieTable(localDb, 'userProfile') || getDexieTable(localDb, 'users');
    if (profileTable && uid) {
      const profile = await profileTable.get(uid);
      if (profile) {
        const email = (profile.email || '').toLowerCase().trim();
        if (email === 'wcpriyankara@gmail.com') return true;
        if (
          profile.role === 'super_admin' ||
          profile.isPro === true ||
          profile.subscriptionPlan === 'pro'
        ) {
          return true;
        }
      }
    }
  } catch {
    // ignore
  }

  return false;
};

/**
 * Add a cash transaction record
 * Free Tier -> 100% Dexie IndexedDB + Master JSON (0% Firebase Quota)
 * Pro Tier  -> Dexie IndexedDB + Firestore Cloud Sync
 */
export const addCashTx = async (uid, p, isProArg) => {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || nn(p?.amount) <= 0) return;

  const isPro = await resolveIsPro(isProArg ?? p?.isPro, cleanUid);
  const nowIso = new Date().toISOString();
  const txId = p.id || `cash_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  const txRecord = {
    id: txId,
    uid: cleanUid,
    userId: cleanUid,
    type: p.type || 'out',
    category: p.category || 'other',
    source: 'production',
    subSource: p.subSource || p.businessType || '',
    description: p.description || '',
    amount: nn(p.amount),
    paymentMethod: PAY_TO_CASH[p.paymentMethod] || p.paymentMethod || 'cash',
    reference: p.reference || '',
    isAutomatic: true,
    date: p.date || todayStr(),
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
    createdBy: cleanUid,
  };

  // 1. Local Dexie Storage & Hard Disk JSON sync (Free & Pro)
  try {
    const cashTable = getDexieTable(localDb, 'cashTransactions');
    if (cashTable) {
      await cashTable.put(txRecord);
      notifyDexieMutated('cashTransactions', { action: 'put', id: txId });
    }
  } catch (dexieErr) {
    console.warn('[cashSync] Dexie write error:', dexieErr);
  }

  // 2. Pro Tier Cloud Sync (0% quota drain for Free users)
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

      // Link cloud ID to local record
      const cashTable = getDexieTable(localDb, 'cashTransactions');
      if (cashTable && docRef?.id) {
        await cashTable.update(txId, { firestoreId: docRef.id });
      }
    } catch (e) {
      console.error('[cashSync] Pro Firestore addCashTx error:', e);
    }
  }
};

/**
 * Synchronize Production Sales Income to Cash Ledger
 */
export const syncIncome = async (uid, p, isProArg) => {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || !p?.payments?.length) return;

  for (const pay of p.payments) {
    if (nn(pay.amount) <= 0 || pay.method === 'credit') continue;
    await addCashTx(
      cleanUid,
      {
        type: 'in',
        category: 'productionSales',
        subSource: p.businessType,
        description: `${p.businessIcon || '🏭'} ${p.businessName || ''}: ${
          p.vehicleNumber || p.customerName || 'Cash Sale'
        }${p.invoiceNo ? ` — ${p.invoiceNo}` : ''}`,
        amount: nn(pay.amount),
        paymentMethod: pay.method,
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
  if (!cleanUid || !params?.expenseItems?.length) return;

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
    const amt = expLineAmount(exp);
    if (amt <= 0) continue;
    await addCashTx(
      cleanUid,
      {
        type: 'out',
        category: EXP_TO_CASH[exp.category] || 'other',
        subSource: businessType,
        description: `📉 ${businessName || ''}: ${
          exp.description ||
          exp.itemName ||
          EXP_CAT_SI[exp.category] ||
          exp.category ||
          'Expense'
        }${nn(exp.qty) > 0 ? ` (${nn(exp.qty)}×Rs.${fmt(exp.unitPrice)})` : ''}`,
        amount: amt,
        paymentMethod: 'cash',
        reference: batchNumber || '',
        date,
        entryId,
        batchNumber,
        businessType,
        businessName: businessName || '',
        businessIcon: businessIcon || '🏭',
        expenseType: exp.category || '',
        expenseCatSi: EXP_CAT_SI[exp.category] || exp.category || '',
        shift: shift || '',
      },
      isProArg ?? params.isPro
    );
  }
};

/**
 * Synchronize Harvest Sales to Cash Ledger
 */
export const syncHarvest = async (uid, params, isProArg) => {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || !params?.harvests?.length) return;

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
    const inc = nn(h.qty) * nn(h.pricePerUnit);
    if (inc <= 0) continue;
    await addCashTx(
      cleanUid,
      {
        type: 'in',
        category: 'productionSales',
        subSource: businessType,
        description: `🌿 ${businessName || ''}: ${h.crop || 'Harvest'} — ${nn(h.qty)} ${
          h.unit || 'kg'
        } × Rs.${fmt(h.pricePerUnit)}`,
        amount: inc,
        paymentMethod: 'cash',
        reference: batchNumber || '',
        date,
        entryId,
        batchNumber,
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
 * Delete Cash Ledger records associated with a Production Entry
 * Free Tier -> Deletes from Dexie + mirrors deletion to master JSON (0% Firestore Quota)
 * Pro Tier  -> Deletes from Dexie + deletes from Firestore
 */
export const deleteCashSync = async (uid, entryId, isProArg) => {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || !entryId) return;

  const isPro = await resolveIsPro(isProArg, cleanUid);

  // 1. Delete from Dexie IndexedDB (Local & Multi-tenant safe)
  try {
    const cashTable = getDexieTable(localDb, 'cashTransactions');
    if (cashTable) {
      const matches = await cashTable
        .filter(
          (tx) =>
            (tx.uid === cleanUid || tx.userId === cleanUid) &&
            (tx.productionEntryId === entryId || tx.referenceId === entryId) &&
            (tx.source === 'production' || tx.source === 'production_bill')
        )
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
      await Promise.all(
        snap.docs.map((d) =>
          deleteDoc(doc(db, `users/${cleanUid}/cashTransactions`, d.id))
        )
      );
    } catch (e) {
      console.error('[cashSync] Pro deleteCashSync error:', e);
    }
  }
};
'use client';
// app/(dashboard)/customers/[id]/CustomerDetailClient.jsx · v14.0 (Dual-Tier Engine)
// 👑 Super Admin & Pro: wcpriyankara@gmail.com Approved Users have Realtime Firebase Cloud Sync
// 🛡️ Free Tier Users: 0% Firebase Quota Usage (100% PC IndexedDB + Hard Disk Master JSON Storage)
// ⚡ Ultra-Fast High-Performance Ledger · Zero-Lag Optimistic UI
// 🔒 Strict Customer ID / Phone Matcher (No Alien Records or Name Collisions)
// 📊 Realtime Running Balance Ledger Column for Instant Accounting Verification
// 👤 Edit Customer Profile & Profile Picture (Instant Compressed Base64 Storage)
// 💰 Real-time Live Balance Calculation While Typing (Add Debt & Payment)
// 🖨️ Direct Integration with InvoiceOutputManager.jsx with Accurate Prev/New Debt Calculations

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { db, auth } from '@/lib/firebase';
import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { useRouter } from 'next/navigation';
import { useUserAuth } from '@/context/UserContext';
import localDbModule, { localDb as namedDb, ensureDbOpen } from '@/lib/localDb';
import InvoiceOutputManager from '@/components/InvoiceOutputManager';
import { PlanManager, SUPER_ADMIN_EMAIL } from '@/lib/planManager';
import { DualStorageManager } from '@/lib/dualStorageManager';
import { autoSaveSingleJsonDebounced } from '@/lib/universalJsonStore';

const localDb = localDbModule || namedDb || {};
const MASTER_ADMIN_EMAIL = 'wcpriyankara@gmail.com';

/* ════════════════════════════════════════
   NUMBER & UNIVERSAL DATE/TIME PARSERS
════════════════════════════════════════ */
const toNum = (v) => {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  const n = parseFloat(String(v).replace(/,/g, '').trim());
  return isNaN(n) ? 0 : n;
};

const fmt = (v) =>
  toNum(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const pad2 = (n) => String(n).padStart(2, '0');
const nowHHMM24 = () => {
  const d = new Date();
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
const localDateStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

const getTsMs = (ts) => {
  if (!ts) return 0;
  try {
    if (typeof ts === 'number') return ts;
    if (ts.seconds) return ts.seconds * 1000;
    if (ts.toDate && typeof ts.toDate === 'function') return ts.toDate().getTime();
    if (ts._seconds) return ts._seconds * 1000;
    const d = new Date(ts);
    return isNaN(d.getTime()) ? 0 : d.getTime();
  } catch {
    return 0;
  }
};

const fmtDate = (ts) => {
  if (!ts) return '-';
  try {
    const ms = getTsMs(ts);
    if (!ms) return typeof ts === 'string' && ts.length >= 8 ? ts : '-';
    const d = new Date(ms);
    return d.toLocaleDateString('si-LK', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '-';
  }
};

const fmtTime = (ts) => {
  if (!ts) return '';
  try {
    const ms = getTsMs(ts);
    if (!ms) return '';
    const d = new Date(ms);
    return d.toLocaleTimeString('si-LK', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

const parseRecordDateTime = (raw) => {
  let tsMs = 0;
  if (raw.timestamp && typeof raw.timestamp === 'number') {
    tsMs = raw.timestamp;
  } else if (raw.timestamp?.seconds) {
    tsMs = raw.timestamp.seconds * 1000;
  }
  if (!tsMs && raw.createdAt) tsMs = getTsMs(raw.createdAt);
  if (!tsMs && raw.updatedAt) tsMs = getTsMs(raw.updatedAt);
  if (!tsMs && raw.syncedAt) tsMs = getTsMs(raw.syncedAt);
  if (!tsMs && raw.transDate) tsMs = getTsMs(raw.transDate);
  if (!tsMs && raw.date) {
    const dStr = String(raw.date).trim();
    const tStr = String(raw.time || '00:00').trim();
    const combined = new Date(`${dStr} ${tStr}`);
    if (!isNaN(combined.getTime())) {
      tsMs = combined.getTime();
    } else {
      const justDate = new Date(dStr);
      if (!isNaN(justDate.getTime())) tsMs = justDate.getTime();
    }
  }
  if (!tsMs) tsMs = Date.now();
  let dateFormatted = raw.date || '';
  let timeFormatted = raw.time || '';
  if (tsMs) {
    dateFormatted = fmtDate(tsMs);
    timeFormatted = timeFormatted || fmtTime(tsMs);
  }
  if (!dateFormatted) dateFormatted = '-';
  return { tsMs, date: dateFormatted, time: timeFormatted };
};

const normalizePhone = (p) => {
  const digits = String(p || '').replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : '';
};

/* ════════════════════════════════════════
   FAIL-SAFE OFFLINE STORAGE HELPERS
════════════════════════════════════════ */
const LOCAL_STORAGE_TXN_KEY = 'pos_offline_customer_txns';
const getLocalStorageTxns = () => {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_STORAGE_TXN_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveLocalStorageTxn = (rec) => {
  try {
    if (typeof window === 'undefined' || !rec) return;
    const current = getLocalStorageTxns();
    const filtered = current.filter((t) => t.id !== rec.id && (!rec.refNo || t.refNo !== rec.refNo));
    filtered.unshift(rec);
    localStorage.setItem(LOCAL_STORAGE_TXN_KEY, JSON.stringify(filtered.slice(0, 500)));
  } catch (e) {
    console.warn('LocalStorage save warning:', e);
  }
};

const safeSaveToLocalTable = async (tableName, record) => {
  try {
    if (!localDb || !localDb[tableName]) return false;
    const table = localDb[tableName];
    if (typeof table.put === 'function') {
      try {
        await table.put(record);
        return true;
      } catch (putErr) {
        try {
          const { id, ...rest } = record;
          if (typeof table.add === 'function') {
            await table.add(rest);
            return true;
          }
        } catch {
          if (record.id && typeof table.update === 'function') {
            await table.update(record.id, record);
            return true;
          }
        }
      }
    }
  } catch (e) {
    console.warn(`Dexie save notice on ${tableName}:`, e?.message);
  }
  return false;
};

const safeLocalDbUpdate = async (tableName, id, changes) => {
  try {
    if (localDb && localDb[tableName] && typeof localDb[tableName].update === 'function') {
      await localDb[tableName].update(id, changes);
    }
  } catch (e) {
    console.warn(`Dexie update notice on ${tableName}:`, e?.message);
  }
};

/* ════════════════════════════════════════
   BULLETPROOF RECORD MATCHER & USER ISOLATION
════════════════════════════════════════ */
const isRecordForCustomer = (rec, idSet, phoneList, nameStr, resolvedCid, effectiveUid) => {
  if (!rec) return false;
  if (effectiveUid) {
    const recUid = String(rec.uid || rec.userId || rec.shopUid || rec.shopId || '').trim();
    if (recUid && recUid !== 'local_user' && recUid !== effectiveUid) {
      return false;
    }
  }
  const rawCusId =
    rec.customerId ??
    rec.customer_id ??
    rec.cusId ??
    rec.cus_id ??
    rec.partyId ??
    rec.clientId ??
    rec.customerRef ??
    rec.customer?.id ??
    rec.customer?.customerId ??
    '';
  const recCusId = String(rawCusId).trim();
  const cidStr = String(resolvedCid).trim();
  const ignoreIds = new Set(['walk_in', 'walk-in', 'cash', 'guest', 'none', 'null', 'undefined', '0', '']);

  if (recCusId && !ignoreIds.has(recCusId.toLowerCase())) {
    if (idSet.has(recCusId) || recCusId === cidStr) return true;
    const cleanRec = recCusId.replace(/^cus[-_]?/i, '');
    const cleanCid = cidStr.replace(/^cus[-_]?/i, '');
    if (cleanRec && cleanCid && cleanRec === cleanCid) return true;
    return false;
  }

  const rawP =
    rec.customerPhone ||
    rec.phone ||
    rec.mobile ||
    rec.partyPhone ||
    rec.telephone ||
    rec.customer?.phone ||
    rec.customer?.mobile ||
    '';
  const recPhone = normalizePhone(rawP);
  if (recPhone && recPhone.length === 9) {
    if (phoneList.some((p) => p && p === recPhone)) return true;
  }

  if (nameStr && nameStr.length >= 3) {
    const forbiddenNames = new Set([
      'cash', 'cash customer', 'walk-in', 'walk in', 'guest', 'customer', 'ණය පාරිභෝගික', 'නොදනී'
    ]);
    if (!forbiddenNames.has(nameStr)) {
      const recName = String(
        rec.customerName ||
        rec.customer ||
        rec.name ||
        rec.partyName ||
        rec.customer?.name ||
        ''
      ).trim().toLowerCase();
      if (recName && recName === nameStr) return true;
    }
  }
  return false;
};

const getCustomerRecordsFast = async (tableName, cid, idSet, phoneList, nameStr, effectiveUid) => {
  try {
    if (!localDb || !localDb[tableName]) return [];
    const table = localDb[tableName];
    if (typeof table.toArray !== 'function') return [];
    const fullArr = await table.toArray();
    return fullArr.filter((rec) => isRecordForCustomer(rec, idSet, phoneList, nameStr, cid, effectiveUid));
  } catch {
    return [];
  }
};

const getTxnDedupKey = (rec, fallbackPrefix = 'txn') => {
  if (!rec) return '';
  const ref = String(rec.refNo || rec.reference || rec.receiptNo || rec.voucherNo || '').trim();
  if (ref && !ref.startsWith('#LN-') && !ref.startsWith('#REC-')) {
    return `ref_${ref.toLowerCase()}`;
  }
  const id = String(rec.id || rec.docId || rec._id || '').trim();
  if (id) {
    return `id_${id.toLowerCase()}`;
  }
  return `${fallbackPrefix}_${Math.random().toString(36).slice(2, 9)}`;
};

/* ════════════════════════════════════════
   NORMALIZERS WITH ACCURATE SCHEMAS
════════════════════════════════════════ */
const normalizeInvoice = (raw, id) => {
  const net = toNum(raw.netAmount || raw.grandTotal || raw.total || raw.subTotal || 0);
  const pay = toNum(raw.payAmount || raw.paidAmount || raw.paid || raw.tendered || 0);
  const gross = toNum(raw.grossTotal || raw.subTotal || raw.invoiceValue || 0);
  const dt = parseRecordDateTime(raw);
  const payMethod = String(raw.paymentMethod || raw.payMethod || raw.paymentType || '').toLowerCase().trim();
  const isExplicitCredit =
    payMethod.includes('credit') ||
    payMethod.includes('debt') ||
    payMethod.includes('loan') ||
    raw.isCredit === true ||
    raw.creditSale === true ||
    raw.type === 'credit';
  let debtAdded = 0;
  if (raw.dueAmount !== undefined && raw.dueAmount !== null) {
    debtAdded = Math.max(0, toNum(raw.dueAmount));
  } else if (raw.creditAmount !== undefined && raw.creditAmount !== null) {
    debtAdded = Math.max(0, toNum(raw.creditAmount));
  } else if (raw.unpaidAmount !== undefined && raw.unpaidAmount !== null) {
    debtAdded = Math.max(0, toNum(raw.unpaidAmount));
  } else if (raw.invoiceBalance !== undefined && raw.invoiceBalance !== null) {
    debtAdded = Math.max(0, toNum(raw.invoiceBalance));
  } else if (isExplicitCredit) {
    debtAdded = pay > 0 ? Math.max(0, net - pay) : net;
  } else if (payMethod === 'cash' || payMethod === 'card' || payMethod === 'bank' || payMethod === 'online') {
    if (pay >= net && net > 0) {
      debtAdded = 0;
    } else if (pay < net && pay > 0) {
      debtAdded = Math.max(0, net - pay);
    } else if (pay === 0 && net > 0) {
      debtAdded = net;
    } else {
      debtAdded = 0;
    }
  } else {
    const rawBal = toNum(raw.balance);
    if (rawBal > 0 && rawBal <= net && Math.abs((net - pay) - rawBal) < 0.01) {
      debtAdded = rawBal;
    } else {
      debtAdded = Math.max(0, net - pay);
    }
  }
  const rawItemsList = raw.items || raw.cart || raw.products || raw.lineItems || [];
  const parsedItems = Array.isArray(rawItemsList)
    ? rawItemsList.map((it) => ({
        name: it.name || it.itemName || it.title || it.productName || '',
        nameSi: it.nameSi || it.sinhalaName || '',
        qty: toNum(it.qty || it.quantity || it.count || 1),
        lineTotal: toNum(it.lineTotal || it.total || it.amount || 0),
        sellingPrice: toNum(it.sellingPrice || it.unitPrice || it.price || 0),
        discAmount: toNum(it.discAmount || it.discount || 0),
        uom: it.uom || it.unit || '',
      }))
    : [];
  return {
    id: id || raw.id || raw.docId || `inv_${Date.now()}`,
    _raw: raw,
    type: 'invoice',
    entryType: 'invoice',
    customerName: raw.customerName || raw.customer || '',
    customerPhone: raw.customerPhone || raw.phone || '',
    customerId: raw.customerId || raw.customer_id || raw.cusId || '',
    customerAddress: raw.customerAddress || '',
    netAmount: net,
    grossTotal: gross,
    payAmount: pay,
    balance: debtAdded,
    invoiceBalance: debtAdded,
    totalDiscount: toNum(raw.totalDiscount || raw.discount || 0),
    billDiscount: toNum(raw.billDiscount || 0),
    status: raw.status || 'completed',
    paymentMethod: raw.paymentMethod || (debtAdded > 0 ? 'credit' : 'cash'),
    createdAt: raw.createdAt || raw.date,
    tsMs: dt.tsMs,
    date: dt.date,
    time: dt.time,
    invoiceNo: raw.invoiceNo || raw.invoiceNumber || raw.billNo || `#${String(id || '').slice(-6).toUpperCase()}`,
    invoiceCode: raw.invoiceCode || raw.invoiceNo || `INV-${String(id || '').slice(-6).toUpperCase()}`,
    synced: raw.synced !== undefined ? raw.synced : 1,
    balanceBefore: raw.balanceBefore !== undefined ? toNum(raw.balanceBefore) : undefined,
    balanceAfter: raw.balanceAfter !== undefined ? toNum(raw.balanceAfter) : undefined,
    items: parsedItems,
  };
};

const normalizeLoan = (raw, id) => {
  const amt = toNum(
    raw.amount !== undefined ? raw.amount :
    raw.loanAmount !== undefined ? raw.loanAmount :
    raw.debtAmount !== undefined ? raw.debtAmount :
    raw.totalAmount !== undefined ? raw.totalAmount :
    raw.debit !== undefined ? raw.debit :
    raw.value || 0
  );
  const dt = parseRecordDateTime(raw);
  const refNo =
    raw.refNo ||
    raw.reference ||
    raw.loanNo ||
    raw.receiptNo ||
    raw.voucherNo ||
    raw.docId ||
    (raw.id ? `#LN-${String(raw.id).slice(-6).toUpperCase()}` : `#LN-${String(id || '').slice(-6).toUpperCase()}`);
  const noteStr =
    raw.note ||
    raw.notes ||
    raw.reason ||
    raw.description ||
    raw.remark ||
    'ණය එකතු කිරීම';
  return {
    id: id || raw.docId || raw.id || `loan_${Date.now()}_${Math.random()}`,
    _raw: raw,
    type: 'loan',
    entryType: 'loan',
    amount: amt,
    date: dt.date,
    time: dt.time,
    createdAt: raw.createdAt || raw.date,
    tsMs: dt.tsMs,
    notes: noteStr,
    refNo: refNo,
    customerName: raw.customerName || '',
    customerPhone: raw.customerPhone || '',
    customerId: raw.customerId || raw.customer_id || '',
    status: raw.status || 'active',
    balanceBefore: raw.balanceBefore !== undefined ? toNum(raw.balanceBefore) : undefined,
    balanceAfter: raw.balanceAfter !== undefined ? toNum(raw.balanceAfter) : undefined,
    synced: raw.synced !== undefined ? raw.synced : 1,
  };
};

const normalizePayment = (raw, id) => {
  const amt = toNum(
    raw.amount !== undefined ? raw.amount :
    raw.paidAmount !== undefined ? raw.paidAmount :
    raw.newPaid !== undefined ? raw.newPaid :
    raw.payAmount !== undefined ? raw.payAmount :
    raw.totalPaid !== undefined ? raw.totalPaid :
    raw.amountPaid !== undefined ? raw.amountPaid :
    raw.credit || raw.receivedAmount || 0
  );
  const disc = toNum(raw.discount || raw.settlementDiscount || raw.discountAmount || 0);
  const dt = parseRecordDateTime(raw);
  const receiptNo =
    raw.receiptNo ||
    raw.receiptNumber ||
    raw.refNo ||
    raw.customerTxnId ||
    raw.approvalId ||
    raw.docId ||
    (raw.id ? `#REC-${String(raw.id).slice(-6).toUpperCase()}` : `#REC-${String(id || '').slice(-6).toUpperCase()}`);
  const noteStr =
    raw.note ||
    raw.notes ||
    raw.balanceNote ||
    raw.reason ||
    raw.description ||
    raw.remark ||
    'මුදල් ලබාගැනීම';
  return {
    id: id || raw.docId || raw.id || raw.customerTxnId || `pay_${Date.now()}_${Math.random()}`,
    _raw: raw,
    type: 'payment',
    entryType: 'payment',
    amount: amt,
    discount: disc,
    totalSettled: amt + disc,
    paymentMethod: raw.method || raw.paymentMethod || raw.payType || 'cash',
    source: raw.source || 'manual',
    status: raw.status || 'confirmed',
    date: dt.date,
    time: dt.time,
    createdAt: raw.createdAt || raw.date,
    tsMs: dt.tsMs,
    notes: noteStr,
    receiptNo: receiptNo,
    customerName: raw.customerName || '',
    customerPhone: raw.customerPhone || '',
    customerId: raw.customerId || raw.customer_id || '',
    invoiceNo: raw.invoiceNo || raw.refNo || '',
    invoiceId: raw.invoiceId || raw.sourceDocId || '',
    balanceBefore: raw.balanceBefore !== undefined ? toNum(raw.balanceBefore) : undefined,
    balanceAfter: raw.balanceAfter !== undefined ? toNum(raw.balanceAfter) : undefined,
    excessAmount: raw.excessAmount !== undefined ? toNum(raw.excessAmount) : 0,
    advanceAmount: raw.advanceAmount !== undefined ? toNum(raw.advanceAmount) : 0,
    synced: raw.synced !== undefined ? raw.synced : 1,
  };
};

/* ════════════════════════════════════════
   MAIN CLIENT COMPONENT
════════════════════════════════════════ */
export default function CustomerDetailClient({
  customerId: propCustomerId,
  initialCustomer = null,
  lang = 'si',
  onClose,
  onUpdate,
}) {
  const router = useRouter();
  const { user: contextUser } = useUserAuth();
  const [fbUser, setFbUser] = useState(auth?.currentUser || null);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  
  // 👑 Plan & Pro Licensing States
  const [planStatus, setPlanStatus] = useState({ isPaid: false, isCloudEnabled: false, tier: 'FREE_LOCAL_DUAL' });

  const activeUser = fbUser || contextUser || auth?.currentUser || null;
  const effectiveUid = String(
    fbUser?.uid ||
    activeUser?.uid ||
    activeUser?.id ||
    auth?.currentUser?.uid ||
    contextUser?.uid ||
    contextUser?.id ||
    contextUser?.shopUid ||
    contextUser?.shopId ||
    ''
  ).trim();

  const cleanEmail = String(activeUser?.email || '').trim().toLowerCase();
  const isSuperAdmin = cleanEmail === MASTER_ADMIN_EMAIL.toLowerCase() || cleanEmail === (SUPER_ADMIN_EMAIL || '').toLowerCase();
  const isCloudEnabled = Boolean(planStatus.isCloudEnabled || isSuperAdmin);

  const [resolvedId, setResolvedId] = useState(propCustomerId || initialCustomer?.id || '');
  useEffect(() => {
    if (propCustomerId) {
      setResolvedId(propCustomerId);
      return;
    }
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const urlId = sp.get('id');
      if (urlId) {
        setResolvedId(urlId);
      } else {
        const parts = window.location.pathname.split('/');
        const lastPart = parts[parts.length - 1];
        if (lastPart && lastPart !== 'customers' && lastPart !== 'view') {
          setResolvedId(decodeURIComponent(lastPart));
        }
      }
    }
  }, [propCustomerId]);

  const [customer, setCustomer] = useState(initialCustomer);
  const initialCustomerRef = useRef(initialCustomer);
  const [invoices, setInvoices] = useState([]);
  const [loans, setLoans] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [activeTab, setActiveTab] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [outputInvoice, setOutputInvoice] = useState(null);
  const optimisticLoansRef = useRef(new Map());
  const optimisticPaysRef = useRef(new Map());

  // Modals state
  const [showAddLoanModal, setShowAddLoanModal] = useState(false);
  const [loanForm, setLoanForm] = useState({
    amount: '',
    notes: '',
    date: localDateStr(),
  });
  const [showAddPayModal, setShowAddPayModal] = useState(false);
  const [payForm, setPayForm] = useState({
    amount: '',
    discount: '',
    paymentMethod: 'cash',
    notes: '',
    date: localDateStr(),
  });
  const [showEditCustomerModal, setShowEditCustomerModal] = useState(false);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);
  const [customerForm, setCustomerForm] = useState({
    name: '',
    phone: '',
    nic: '',
    address: '',
    creditLimit: '',
    notes: '',
    profilePicture: '',
  });
  const [isSavingAction, setIsSavingAction] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const isSyncingInProgressRef = useRef(false);
  const lastSyncedBalRef = useRef(null);
  const quotaExceededRef = useRef(false);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3200);
  }, []);

  useEffect(() => {
    if (customer) {
      setCustomerForm({
        name: customer.name || '',
        phone: customer.phone || '',
        nic: customer.nic || '',
        address: customer.address || '',
        creditLimit: customer.creditLimit !== undefined ? customer.creditLimit : '',
        notes: customer.notes || '',
        profilePicture: customer.profilePicture || customer.photoUrl || '',
      });
    }
  }, [customer, showEditCustomerModal]);

  // Auth & Plan Verification
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFbUser(u);
      const activeU = u || contextUser || null;
      if (activeU) {
        const verified = await PlanManager.verifyUserSubscription(activeU);
        setPlanStatus(verified);
      } else {
        setPlanStatus(PlanManager.getPlanStatus());
      }
    });
    return () => unsub();
  }, [contextUser]);

  /* ════════════════════════════════════════
     1. ROBUST BACKGROUND SYNC WORKER (Gated by Pro)
  ════════════════════════════════════════ */
  const triggerBackgroundPendingSync = useCallback(async (forcedBalance = null) => {
    // 🛡️ Free Users: 0% Firebase Quota Usage! Sync only to Hard Disk Master JSON
    if (!isCloudEnabled) {
      if (effectiveUid) {
        autoSaveSingleJsonDebounced(effectiveUid, activeUser?.email, 1000);
        DualStorageManager.syncToMasterDiskJson();
      }
      return;
    }

    if (!db || isSyncingInProgressRef.current || quotaExceededRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    isSyncingInProgressRef.current = true;
    try {
      if (typeof ensureDbOpen === 'function') {
        try { await ensureDbOpen(); } catch {}
      }
      const uidToUse = effectiveUid || 'local_user';
      const lsTxns = getLocalStorageTxns();
      const pendingLsTxns = lsTxns.filter((t) => t.synced === 0 || t.synced === false || t._isPendingSync);
      for (const item of pendingLsTxns) {
        try {
          const clean = {
            ...item,
            uid: item.uid && item.uid !== 'local_user' ? item.uid : uidToUse,
            synced: true,
            syncedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          delete clean._isPendingSync;
          await Promise.all([
            setDoc(doc(db, 'customerTransactions', item.id), clean, { merge: true }),
            setDoc(doc(db, 'transactions', item.id), clean, { merge: true }),
            item.type === 'payment'
              ? setDoc(doc(db, 'customerPayments', item.id), clean, { merge: true })
              : setDoc(doc(db, 'loans', item.id), clean, { merge: true }),
          ]);
          item.synced = 1;
          item._isPendingSync = false;
          saveLocalStorageTxn(item);
        } catch (itemErr) {
          if (String(itemErr?.message || '').includes('resource-exhausted')) {
            quotaExceededRef.current = true;
            break;
          }
          console.warn('Sync notice on item:', item.id, itemErr?.message);
        }
      }
      if (!quotaExceededRef.current && localDb && localDb.customers && resolvedId) {
        const localCust = await localDb.customers.get(String(resolvedId).trim());
        if (localCust) {
          const balToSync = forcedBalance !== null ? forcedBalance : toNum(localCust.currentBalance ?? localCust.balance ?? 0);
          const cleanCust = {
            ...localCust,
            currentBalance: balToSync,
            balance: balToSync,
            uid: localCust.uid && localCust.uid !== 'local_user' ? localCust.uid : uidToUse,
            synced: 1,
            updatedAt: serverTimestamp(),
          };
          delete cleanCust._isPendingSync;
          await setDoc(doc(db, 'customers', String(resolvedId).trim()), cleanCust, { merge: true });
          await safeLocalDbUpdate('customers', String(resolvedId).trim(), { synced: 1, _isPendingSync: false });
        }
      }
    } catch (e) {
      if (String(e?.message || '').includes('resource-exhausted')) {
        quotaExceededRef.current = true;
        console.warn('⚠️ Firebase Quota Exceeded. Preserving all records locally in Dexie DB.');
      } else {
        console.warn('Sync loop notice:', e?.message);
      }
    } finally {
      isSyncingInProgressRef.current = false;
    }
  }, [effectiveUid, resolvedId, isCloudEnabled, activeUser?.email]);

  /* ════════════════════════════════════════
     2. UNIVERSAL DATA LOADER (OFFLINE FIRST + STRICT ISOLATION)
  ════════════════════════════════════════ */
  const loadCustomerData = useCallback(async (isExplicitManualSync = false) => {
    if (!resolvedId) return;
    const cid = String(resolvedId).trim();
    try {
      if (typeof ensureDbOpen === 'function') {
        try { await ensureDbOpen(); } catch {}
      }
      // 1. Fetch Customer Record Safely with UID verification
      let custObj = null;
      if (localDb && localDb.customers && typeof localDb.customers.get === 'function') {
        try {
          const direct = await localDb.customers.get(cid);
          if (direct) {
            const cUid = direct.uid || direct.userId;
            if (!effectiveUid || !cUid || cUid === 'local_user' || cUid === effectiveUid) {
              custObj = direct;
            }
          }
          if (!custObj && typeof localDb.customers.toArray === 'function') {
            const allCusts = await localDb.customers.toArray();
            custObj = allCusts.find((c) => {
              const cUid = c.uid || c.userId;
              if (effectiveUid && cUid && cUid !== 'local_user' && cUid !== effectiveUid) return false;
              return String(c.id) === cid || String(c._id) === cid || String(c.customerId) === cid;
            });
          }
        } catch (e) {
          console.warn('Dexie customer load notice:', e);
        }
      }
      if (!custObj && initialCustomerRef.current) {
        custObj = initialCustomerRef.current;
      }
      if (custObj) {
        setCustomer(custObj);
      }
      const idSet = new Set(
        [
          String(custObj?.id || '').trim(),
          String(custObj?.customerId || '').trim(),
          String(custObj?._id || '').trim(),
          cid,
        ].filter(Boolean)
      );
      const phoneList = [custObj?.phone, custObj?.mobile, custObj?.telephone]
        .map((p) => normalizePhone(p))
        .filter((p) => p && p.length === 9);
      const nameStr = String(custObj?.name || '').trim().toLowerCase();

      // 2. Read from local IndexedDB tables with strict UID & ID filtering
      const [
        localInvs,
        localSales,
        localLns,
        localDebts,
        localCusPays,
        localPays,
        localCustTrans,
        localGenTrans,
      ] = await Promise.all([
        getCustomerRecordsFast('invoices', cid, idSet, phoneList, nameStr, effectiveUid),
        getCustomerRecordsFast('sales', cid, idSet, phoneList, nameStr, effectiveUid),
        getCustomerRecordsFast('loans', cid, idSet, phoneList, nameStr, effectiveUid),
        getCustomerRecordsFast('debts', cid, idSet, phoneList, nameStr, effectiveUid),
        getCustomerRecordsFast('customerPayments', cid, idSet, phoneList, nameStr, effectiveUid),
        getCustomerRecordsFast('payments', cid, idSet, phoneList, nameStr, effectiveUid),
        getCustomerRecordsFast('customerTransactions', cid, idSet, phoneList, nameStr, effectiveUid),
        getCustomerRecordsFast('transactions', cid, idSet, phoneList, nameStr, effectiveUid),
      ]);
      const lsTxns = getLocalStorageTxns().filter((rec) =>
        isRecordForCustomer(rec, idSet, phoneList, nameStr, cid, effectiveUid)
      );
      const invMap = new Map();
      const loanMap = new Map();
      const payMap = new Map();
      const knownInvoiceRefs = new Set();

      // A: Invoices & POS Credit Sales
      [...localInvs, ...localSales].forEach((inv) => {
        const norm = normalizeInvoice(inv, inv.id || inv.docId);
        if (norm.status !== 'cancelled' && norm.status !== 'draft') {
          invMap.set(norm.id, norm);
          if (norm.invoiceNo) knownInvoiceRefs.add(String(norm.invoiceNo).toLowerCase().trim());
          if (norm.id) knownInvoiceRefs.add(String(norm.id).toLowerCase().trim());
          if (inv.refNo) knownInvoiceRefs.add(String(inv.refNo).toLowerCase().trim());
        }
      });

      // B: Loans & Debts
      const seenLoanKeys = new Set();
      [...localLns, ...localDebts].forEach((ln) => {
        const refCheck = String(ln.refNo || ln.invoiceNo || ln.id || '').toLowerCase().trim();
        if (knownInvoiceRefs.has(refCheck)) return;
        const norm = normalizeLoan(ln, ln.id || ln.docId);
        const k = getTxnDedupKey(ln, 'loan');
        if (norm.amount > 0 && !seenLoanKeys.has(k)) {
          seenLoanKeys.add(k);
          loanMap.set(k, norm);
        }
      });

      // C: Customer Payments
      const seenPayKeys = new Set();
      [...localCusPays, ...localPays].forEach((p) => {
        const norm = normalizePayment(p, p.id || p.docId);
        const pInvRef = String(p.invoiceNo || p.refNo || p.invoiceId || '').toLowerCase().trim();
        if (pInvRef && knownInvoiceRefs.has(pInvRef) && p.source !== 'manual' && p.source !== 'settlement') {
          return;
        }
        const k = getTxnDedupKey(p, 'pay');
        if ((norm.amount > 0 || norm.discount > 0) && !seenPayKeys.has(k)) {
          seenPayKeys.add(k);
          payMap.set(k, norm);
        }
      });

      // D: Customer Transactions & Unified Ledger Entries
      [...localCustTrans, ...localGenTrans, ...lsTxns].forEach((tr) => {
        const tType = String(tr.type || tr.transType || tr.category || '').toLowerCase();
        const trRef = String(tr.refNo || tr.invoiceNo || tr.receiptNo || tr.id || '').toLowerCase().trim();
        if (tType.includes('loan') || tType.includes('debt') || tType === 'credit') {
          if (knownInvoiceRefs.has(trRef)) return;
          const k = getTxnDedupKey(tr, 'loan');
          if (!seenLoanKeys.has(k)) {
            seenLoanKeys.add(k);
            const norm = normalizeLoan(tr, tr.id || tr.docId);
            if (norm.amount > 0) loanMap.set(k, norm);
          }
        } else if (tType.includes('payment') || tType.includes('settlement') || String(tr.id || '').startsWith('pay_')) {
          if (trRef && knownInvoiceRefs.has(trRef) && tr.source !== 'manual' && tr.source !== 'settlement') return;
          const k = getTxnDedupKey(tr, 'pay');
          if (!seenPayKeys.has(k)) {
            seenPayKeys.add(k);
            const norm = normalizePayment(tr, tr.id || tr.docId);
            if (norm.amount > 0 || norm.discount > 0) payMap.set(k, norm);
          }
        } else if (tType.includes('invoice') || tType.includes('sale')) {
          const norm = normalizeInvoice(tr, tr.id || tr.docId);
          if (norm.status !== 'cancelled') invMap.set(norm.id, norm);
        }
      });

      // E: Optimistic in-flight items
      optimisticLoansRef.current.forEach((ln, k) => {
        if (!seenLoanKeys.has(k)) {
          seenLoanKeys.add(k);
          loanMap.set(k, ln);
        }
      });
      optimisticPaysRef.current.forEach((py, k) => {
        if (!seenPayKeys.has(k)) {
          seenPayKeys.add(k);
          payMap.set(k, py);
        }
      });

      setInvoices(Array.from(invMap.values()).sort((a, b) => b.tsMs - a.tsMs));
      setLoans(Array.from(loanMap.values()).sort((a, b) => b.tsMs - a.tsMs));
      setPayments(Array.from(payMap.values()).sort((a, b) => b.tsMs - a.tsMs));
      setLoading(false);

      // F: Selective Cloud Sync — STRICTLY GATED FOR PRO USERS ONLY!
      if (isCloudEnabled && isOnline && db && !quotaExceededRef.current) {
        setSyncing(true);
        (async () => {
          try {
            const custSnap = await getDoc(doc(db, 'customers', cid));
            if (custSnap.exists()) {
              const cloudCust = { id: custSnap.id, ...custSnap.data() };
              const cUid = cloudCust.uid || cloudCust.userId;
              if (!effectiveUid || !cUid || cUid === 'local_user' || cUid === effectiveUid) {
                setCustomer((prev) => ({
                  ...cloudCust,
                  ...prev,
                  currentBalance: prev?.currentBalance !== undefined ? prev.currentBalance : cloudCust.currentBalance,
                  balance: prev?.balance !== undefined ? prev.balance : cloudCust.balance,
                }));
              }
            }
            const queryCustomerColl = async (collName) => {
              const found = [];
              const seen = new Set();
              try {
                let snap = null;
                if (effectiveUid) {
                  try {
                    const qUid = query(
                      collection(db, collName),
                      where('uid', '==', effectiveUid),
                      where('customerId', '==', cid)
                    );
                    snap = await getDocs(qUid);
                  } catch (idxErr) {
                    snap = null;
                  }
                }
                if (!snap) {
                  const qFallback = query(collection(db, collName), where('customerId', '==', cid));
                  snap = await getDocs(qFallback);
                }
                snap.docs.forEach((d) => {
                  const data = { docId: d.id, id: d.id, ...d.data() };
                  if (!seen.has(d.id) && isRecordForCustomer(data, idSet, phoneList, nameStr, cid, effectiveUid)) {
                    seen.add(d.id);
                    found.push(data);
                  }
                });
              } catch (collErr) {
                if (String(collErr?.message || '').includes('resource-exhausted')) {
                  quotaExceededRef.current = true;
                }
              }
              return found;
            };

            const [cloudInvs, cloudLoans, cloudCusPays, cloudTxns] = await Promise.all([
              queryCustomerColl('invoices'),
              queryCustomerColl('loans'),
              queryCustomerColl('customerPayments'),
              queryCustomerColl('customerTransactions'),
            ]);

            cloudInvs.forEach((inv) => {
              const norm = normalizeInvoice(inv, inv.id);
              invMap.set(norm.id, norm);
              safeSaveToLocalTable('invoices', { ...inv, uid: effectiveUid || inv.uid || 'local_user', synced: 1 });
            });
            cloudLoans.forEach((ln) => {
              const refCheck = String(ln.refNo || ln.invoiceNo || ln.id || '').toLowerCase().trim();
              if (knownInvoiceRefs.has(refCheck)) return;
              const k = getTxnDedupKey(ln, 'loan');
              if (!seenLoanKeys.has(k)) {
                seenLoanKeys.add(k);
                loanMap.set(k, normalizeLoan(ln, ln.id));
                safeSaveToLocalTable('loans', { ...ln, uid: effectiveUid || ln.uid || 'local_user', synced: 1 });
              }
            });
            cloudCusPays.forEach((p) => {
              const k = getTxnDedupKey(p, 'pay');
              if (!seenPayKeys.has(k)) {
                seenPayKeys.add(k);
                payMap.set(k, normalizePayment(p, p.id || p.docId));
                safeSaveToLocalTable('payments', { ...p, uid: effectiveUid || p.uid || 'local_user', synced: 1 });
              }
            });
            cloudTxns.forEach((tr) => {
              const tType = String(tr.type || '').toLowerCase();
              const trRef = String(tr.refNo || tr.invoiceNo || tr.id || '').toLowerCase().trim();
              if (tType.includes('loan') || tType.includes('credit')) {
                if (knownInvoiceRefs.has(trRef)) return;
                const k = getTxnDedupKey(tr, 'loan');
                if (!seenLoanKeys.has(k)) {
                  seenLoanKeys.add(k);
                  loanMap.set(k, normalizeLoan(tr, tr.id));
                }
              } else if (tType.includes('payment')) {
                const k = getTxnDedupKey(tr, 'pay');
                if (!seenPayKeys.has(k)) {
                  seenPayKeys.add(k);
                  payMap.set(k, normalizePayment(tr, tr.id));
                }
              }
            });

            setInvoices(Array.from(invMap.values()).sort((a, b) => b.tsMs - a.tsMs));
            setLoans(Array.from(loanMap.values()).sort((a, b) => b.tsMs - a.tsMs));
            setPayments(Array.from(payMap.values()).sort((a, b) => b.tsMs - a.tsMs));
          } catch (cloudErr) {
            if (String(cloudErr?.message || '').includes('resource-exhausted')) {
              quotaExceededRef.current = true;
              console.warn('⚠️ Firebase Quota Exceeded. Running 100% on Local Dexie DB.');
            } else {
              console.warn('Background sync notice:', cloudErr?.message);
            }
          } finally {
            setSyncing(false);
          }
        })();
      } else {
        // Free User: Ensure local Single JSON is kept fresh
        if (effectiveUid) {
          autoSaveSingleJsonDebounced(effectiveUid, activeUser?.email, 2000);
        }
      }
    } catch (err) {
      console.error('Customer data load error:', err);
      setLoading(false);
    }
  }, [resolvedId, isOnline, effectiveUid, isCloudEnabled, activeUser?.email]);

  useEffect(() => {
    loadCustomerData();
  }, [loadCustomerData]);

  // UI refreshes only on tab focus or local POS db update
  useEffect(() => {
    const handleLocalRefresh = () => {
      loadCustomerData(false);
    };
    window.addEventListener('local-db-updated', handleLocalRefresh);
    window.addEventListener('focus', handleLocalRefresh);
    return () => {
      window.removeEventListener('local-db-updated', handleLocalRefresh);
      window.removeEventListener('focus', handleLocalRefresh);
    };
  }, [loadCustomerData]);

  /* ════════════════════════════════════════
     3. REALTIME OFFLINE LEDGER AGGREGATION
  ════════════════════════════════════════ */
  const ledgerStats = useMemo(() => {
    const totalInvoicesNet = invoices.reduce((s, i) => s + toNum(i.netAmount), 0);
    const totalInvoiceCounterPaid = invoices.reduce((s, i) => s + toNum(i.payAmount), 0);
    const totalInvoiceDebtAdded = invoices.reduce((s, i) => s + toNum(i.balance), 0);
    const totalLoansAdded = loans.reduce((s, l) => s + toNum(l.amount), 0);
    const totalPaymentsReceived = payments.reduce((s, p) => s + toNum(p.amount), 0);
    const totalSettlementDiscounts = payments.reduce((s, p) => s + toNum(p.discount), 0);
    const openingBal = toNum(customer?.openingBalance || 0);
    const totalDebtsAdded = totalInvoiceDebtAdded + totalLoansAdded;
    const totalSettled = totalPaymentsReceived + totalSettlementDiscounts;
    const netLedgerBalance = openingBal + totalDebtsAdded - totalSettled;
    const hasLedgerTxns = invoices.length > 0 || loans.length > 0 || payments.length > 0;
    const officialBalance = hasLedgerTxns
      ? netLedgerBalance
      : (customer && (customer.currentBalance !== undefined || customer.balance !== undefined)
          ? toNum(customer.currentBalance !== undefined ? customer.currentBalance : customer.balance)
          : openingBal);
    const isExcess = officialBalance < -0.01;
    const debtBalance = Math.max(0, officialBalance);
    const excessBalance = isExcess ? Math.abs(officialBalance) : 0;
    return {
      totalInvoicesCount: invoices.length,
      totalInvoicesNet,
      totalInvoiceCounterPaid,
      totalInvoiceDebtAdded,
      totalLoansCount: loans.length,
      totalLoansAdded,
      totalDebtsAdded,
      totalPaymentsCount: payments.length,
      totalPaymentsReceived,
      totalSettlementDiscounts,
      totalSettled,
      netLedgerBalance,
      officialBalance,
      isExcess,
      debtBalance,
      excessBalance,
    };
  }, [invoices, loans, payments, customer]);

  useEffect(() => {
    if (!resolvedId || loading) return;
    const calculatedBal = ledgerStats.officialBalance;
    const storedBal = toNum(customer?.currentBalance ?? customer?.balance ?? 0);
    if (lastSyncedBalRef.current === calculatedBal) return;
    if (Math.abs(calculatedBal - storedBal) > 0.01) {
      lastSyncedBalRef.current = calculatedBal;
      setCustomer((prev) => prev ? { ...prev, currentBalance: calculatedBal, balance: calculatedBal } : prev);
      safeLocalDbUpdate('customers', resolvedId, {
        currentBalance: calculatedBal,
        balance: calculatedBal,
        updatedAt: new Date().toISOString(),
      });
      if (onUpdate) {
        onUpdate({ currentBalance: calculatedBal, balance: calculatedBal });
      }
    }
  }, [resolvedId, loading, ledgerStats.officialBalance, customer?.currentBalance, customer?.balance, onUpdate]);

  /* ════════════════════════════════════════
     4. PRECISE RUNNING LEDGER MAP
  ════════════════════════════════════════ */
  const runningBalanceMap = useMemo(() => {
    const allAsc = [
      ...invoices.map((i) => ({ ...i, entryType: 'invoice' })),
      ...loans.map((l) => ({ ...l, entryType: 'loan' })),
      ...payments.map((p) => ({ ...p, entryType: 'payment' })),
    ].sort((a, b) => (a.tsMs || 0) - (b.tsMs || 0));
    const map = new Map();
    let running = toNum(customer?.openingBalance || 0);
    for (const item of allAsc) {
      const id = String(item.id || '');
      let before = running;
      let delta = 0;
      if (item.entryType === 'invoice') {
        delta = toNum(item.balance);
      } else if (item.entryType === 'loan') {
        delta = toNum(item.amount);
      } else if (item.entryType === 'payment') {
        delta = -(toNum(item.amount) + toNum(item.discount));
      }
      let after = before + delta;
      map.set(id, {
        balanceBefore: before,
        balanceAfter: after,
        previousBalance: before,
        newBalance: after,
        delta,
      });
      running = after;
    }
    return map;
  }, [invoices, loans, payments, customer?.openingBalance]);

  /* ════════════════════════════════════════
     5. EDIT CUSTOMER DETAILS (OFFLINE FIRST)
  ════════════════════════════════════════ */
  const handleProfileImageChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 320;
        let w = img.width;
        let h = img.height;
        if (w > h && w > maxDim) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else if (h > maxDim) {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.75);
        setCustomerForm((prev) => ({ ...prev, profilePicture: compressedBase64 }));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handleEditCustomerSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!customerForm.name.trim()) {
      return alert('කරුණාකර පාරිභෝගිකයාගේ නම ඇතුළත් කරන්න.');
    }
    setIsSavingCustomer(true);
    try {
      const nowIso = new Date().toISOString();
      const cleanPhone = customerForm.phone.trim();
      const updatedCust = {
        ...(customer || {}),
        id: resolvedId,
        customerId: customer?.customerId || resolvedId,
        name: customerForm.name.trim(),
        phone: cleanPhone,
        nic: customerForm.nic.trim(),
        address: customerForm.address.trim(),
        creditLimit: customerForm.creditLimit ? toNum(customerForm.creditLimit) : 0,
        notes: customerForm.notes.trim(),
        profilePicture: customerForm.profilePicture || '',
        uid: effectiveUid || 'local_user',
        updatedAt: nowIso,
        synced: isCloudEnabled ? 0 : 1,
        _isPendingSync: isCloudEnabled,
      };

      setCustomer(updatedCust);
      if (onUpdate) onUpdate(updatedCust);
      await safeSaveToLocalTable('customers', updatedCust);
      await safeLocalDbUpdate('customers', resolvedId, updatedCust);

      // Auto-save to Master JSON
      if (effectiveUid) {
        autoSaveSingleJsonDebounced(effectiveUid, activeUser?.email, 800);
        DualStorageManager.syncToMasterDiskJson();
      }

      setShowEditCustomerModal(false);
      showToast('✅ පාරිභෝගික තොරතුරු සාර්ථකව යාවත්කාලීන විය!');

      if (isCloudEnabled && isOnline && db && !quotaExceededRef.current) {
        setDoc(doc(db, 'customers', String(resolvedId).trim()), {
          ...updatedCust,
          uid: effectiveUid || 'local_user',
          synced: 1,
          updatedAt: serverTimestamp(),
        }, { merge: true })
          .then(() => {
            safeLocalDbUpdate('customers', resolvedId, { synced: 1, _isPendingSync: false });
          })
          .catch((err) => {
            if (String(err?.message || '').includes('resource-exhausted')) {
              quotaExceededRef.current = true;
            }
          });
      }
    } catch (err) {
      console.error('Error saving customer profile:', err);
      alert('පාරිභෝගික තොරතුරු සුරැකීමේදී දෝෂයක් ඇතිවිය.');
    } finally {
      setIsSavingCustomer(false);
    }
  };

  /* ════════════════════════════════════════
     6. ADD MANUAL LOAN (OFFLINE SAFE)
  ════════════════════════════════════════ */
  const handleAddLoanSubmit = async (e) => {
    if (e) e.preventDefault();
    const amt = toNum(loanForm.amount);
    if (amt <= 0) return alert('කරුණාකර වලංගු ණය මුදලක් ඇතුළත් කරන්න.');
    setIsSavingAction(true);
    const refNo = `CRD${Date.now().toString(36).toUpperCase().slice(-8)}`;
    const dateStr = loanForm.date || localDateStr();
    const timeStr = nowHHMM24();
    const nowIso = new Date().toISOString();
    const createdDocId = `crd_${Date.now()}`;
    const prevBal = toNum(ledgerStats.officialBalance);
    const newBal = prevBal + amt;
    const excessAmount = newBal < 0 ? Math.abs(newBal) : 0;

    const localRecord = {
      id: createdDocId,
      docId: createdDocId,
      uid: effectiveUid || 'local_user',
      customerId: resolvedId,
      cusId: customer?.customerId || customer?.id || resolvedId,
      customer_id: customer?.customerId || customer?.id || resolvedId,
      customerName: customer?.name || '',
      customerPhone: customer?.phone || '',
      type: 'credit',
      entryType: 'loan',
      amount: amt,
      note: loanForm.notes.trim() || 'ණය එකතු කිරීම',
      notes: loanForm.notes.trim() || 'ණය එකතු කිරීම',
      refNo,
      status: 'confirmed',
      source: 'manual_credit',
      date: dateStr,
      time: timeStr,
      timestamp: Date.now(),
      createdAt: nowIso,
      updatedAt: nowIso,
      synced: isCloudEnabled ? 0 : 1,
      _isPendingSync: isCloudEnabled,
      balanceBefore: prevBal,
      balanceAfter: newBal,
      previousBalance: prevBal,
      newBalance: newBal,
      excessAmount: excessAmount,
      advanceAmount: excessAmount,
    };

    const normLoan = normalizeLoan(localRecord, createdDocId);
    const dedupKey = getTxnDedupKey(normLoan, 'loan');
    optimisticLoansRef.current.set(dedupKey, normLoan);
    setLoans((prev) => [normLoan, ...prev.filter((l) => l.id !== normLoan.id)]);
    setCustomer((prev) => ({
      ...prev,
      currentBalance: newBal,
      balance: newBal,
      advanceBalance: excessAmount,
      excessAmount: excessAmount,
    }));
    lastSyncedBalRef.current = newBal;
    if (onUpdate) onUpdate({ currentBalance: newBal, balance: newBal, advanceBalance: excessAmount });
    setShowAddLoanModal(false);
    setLoanForm({ amount: '', notes: '', date: localDateStr() });
    setIsSavingAction(false);
    showToast(`✅ ණය මුදල සාර්ථකව එකතු විය! (Rs.${fmt(amt)})`);
    handlePrintLoanVoucher(normLoan);
    saveLocalStorageTxn(localRecord);

    await Promise.all([
      safeSaveToLocalTable('customerTransactions', localRecord),
      safeSaveToLocalTable('transactions', localRecord),
      safeSaveToLocalTable('loans', localRecord),
      safeSaveToLocalTable('debts', localRecord),
      safeLocalDbUpdate('customers', resolvedId, {
        currentBalance: newBal,
        balance: newBal,
        advanceBalance: excessAmount,
        excessAmount: excessAmount,
        updatedAt: nowIso,
        synced: isCloudEnabled ? 0 : 1,
        _isPendingSync: isCloudEnabled,
      }),
    ]);

    // Save to Single Master JSON
    if (effectiveUid) {
      autoSaveSingleJsonDebounced(effectiveUid, activeUser?.email, 800);
      DualStorageManager.syncToMasterDiskJson();
    }

    if (isCloudEnabled) {
      triggerBackgroundPendingSync(newBal);
    }
  };

  /* ════════════════════════════════════════
     7. RECEIVE PAYMENT (OFFLINE SAFE)
  ════════════════════════════════════════ */
  const handleReceivePaymentSubmit = async (e) => {
    if (e) e.preventDefault();
    const amt = toNum(payForm.amount);
    const disc = toNum(payForm.discount);
    const totalDeducted = amt + disc;
    if (totalDeducted <= 0) return alert('කරුණාකර වලංගු ගෙවීම් මුදලක් ඇතුළත් කරන්න.');
    setIsSavingAction(true);
    const refNo = `PAY${Date.now().toString(36).toUpperCase().slice(-8)}`;
    const dateStr = payForm.date || localDateStr();
    const timeStr = nowHHMM24();
    const nowIso = new Date().toISOString();
    const createdDocId = `pay_${Date.now()}`;
    const prevBal = toNum(ledgerStats.officialBalance);
    const rawNewBal = prevBal - totalDeducted;
    const excessAmount = rawNewBal < 0 ? Math.abs(rawNewBal) : 0;
    const newDebt = Math.max(0, rawNewBal);

    const localRecord = {
      id: createdDocId,
      docId: createdDocId,
      uid: effectiveUid || 'local_user',
      customerId: resolvedId,
      cusId: customer?.customerId || customer?.id || resolvedId,
      customer_id: customer?.customerId || customer?.id || resolvedId,
      customerName: customer?.name || '',
      customerPhone: customer?.phone || '',
      type: 'payment',
      entryType: 'payment',
      amount: amt,
      discount: disc,
      method: payForm.paymentMethod || 'cash',
      paymentMethod: payForm.paymentMethod || 'cash',
      note: payForm.notes.trim() || (excessAmount > 0 ? `මුදල් ලබාගැනීම (අතිරික්තය: Rs. ${fmt(excessAmount)})` : 'මුදල් ලබාගැනීම'),
      notes: payForm.notes.trim() || (excessAmount > 0 ? `මුදල් ලබාගැනීම (අතිරික්තය: Rs. ${fmt(excessAmount)})` : 'මුදල් ලබාගැනීම'),
      receiptNo: refNo,
      refNo,
      status: 'confirmed',
      source: 'manual',
      date: dateStr,
      time: timeStr,
      timestamp: Date.now(),
      createdAt: nowIso,
      updatedAt: nowIso,
      synced: isCloudEnabled ? 0 : 1,
      _isPendingSync: isCloudEnabled,
      balanceBefore: prevBal,
      balanceAfter: rawNewBal,
      previousBalance: prevBal,
      newBalance: rawNewBal,
      debtBefore: Math.max(0, prevBal),
      debtAfter: newDebt,
      excessAmount: excessAmount,
      advanceAmount: excessAmount,
      isExcess: excessAmount > 0,
    };

    const normPay = normalizePayment(localRecord, createdDocId);
    const dedupKey = getTxnDedupKey(normPay, 'pay');
    optimisticPaysRef.current.set(dedupKey, normPay);
    setPayments((prev) => [normPay, ...prev.filter((p) => p.id !== normPay.id)]);
    setCustomer((prev) => ({
      ...prev,
      currentBalance: rawNewBal,
      balance: rawNewBal,
      advanceBalance: excessAmount,
      excessAmount: excessAmount,
    }));
    lastSyncedBalRef.current = rawNewBal;
    if (onUpdate) onUpdate({ currentBalance: rawNewBal, balance: rawNewBal, advanceBalance: excessAmount });
    setShowAddPayModal(false);
    setPayForm({
      amount: '',
      discount: '',
      paymentMethod: 'cash',
      notes: '',
      date: localDateStr(),
    });
    setIsSavingAction(false);
    showToast(`✅ මුදල් ලබාගැනීම සාර්ථකයි! (Rs.${fmt(amt)})`);
    handlePrintPaymentReceipt(normPay);
    saveLocalStorageTxn(localRecord);

    await Promise.all([
      safeSaveToLocalTable('customerTransactions', localRecord),
      safeSaveToLocalTable('transactions', localRecord),
      safeSaveToLocalTable('customerPayments', localRecord),
      safeSaveToLocalTable('payments', localRecord),
      safeLocalDbUpdate('customers', resolvedId, {
        currentBalance: rawNewBal,
        balance: rawNewBal,
        advanceBalance: excessAmount,
        excessAmount: excessAmount,
        lastPaymentAt: nowIso,
        updatedAt: nowIso,
        synced: isCloudEnabled ? 0 : 1,
        _isPendingSync: isCloudEnabled,
      }),
    ]);

    // Save to Single Master JSON
    if (effectiveUid) {
      autoSaveSingleJsonDebounced(effectiveUid, activeUser?.email, 800);
      DualStorageManager.syncToMasterDiskJson();
    }

    if (isCloudEnabled) {
      triggerBackgroundPendingSync(rawNewBal);
    }
  };

  /* ════════════════════════════════════════
     8. PRINT & STATEMENT HANDLERS
  ════════════════════════════════════════ */
  const handlePrintInvoice = (inv) => {
    const runData = runningBalanceMap.get(String(inv.id));
    const invoiceDebtAdded = toNum(inv.balance);
    let prevBal = 0;
    if (inv.previousBalance !== undefined) prevBal = toNum(inv.previousBalance);
    else if (inv.balanceBefore !== undefined) prevBal = toNum(inv.balanceBefore);
    else if (runData?.previousBalance !== undefined) prevBal = toNum(runData.previousBalance);
    else prevBal = toNum(ledgerStats.officialBalance) - invoiceDebtAdded;
    let newBal = 0;
    if (inv.newBalance !== undefined) newBal = toNum(inv.newBalance);
    else if (inv.balanceAfter !== undefined) newBal = toNum(inv.balanceAfter);
    else if (runData?.newBalance !== undefined) newBal = toNum(runData.newBalance);
    else newBal = prevBal + invoiceDebtAdded;
    const debtBefore = Math.max(0, prevBal);
    const debtAfter = Math.max(0, newBal);
    const excessAmount = newBal < 0 ? Math.abs(newBal) : 0;
    setOutputInvoice({
      ...inv,
      id: inv.id,
      invoiceNo: inv.invoiceNo,
      customerName: customer?.name || inv.customerName,
      customerPhone: customer?.phone || inv.customerPhone,
      customerAddress: customer?.address || inv.customerAddress,
      previousBalance: prevBal,
      prevBalance: prevBal,
      balanceBefore: prevBal,
      debtBefore: debtBefore,
      oldBalance: prevBal,
      newBalance: newBal,
      balanceAfter: newBal,
      debtAfter: debtAfter,
      currentBalance: newBal,
      customerBalance: newBal,
      excessAmount: excessAmount,
      balance: invoiceDebtAdded,
      invoiceBalance: invoiceDebtAdded,
      customer: {
        id: customer?.id || resolvedId,
        name: customer?.name || inv.customerName,
        phone: customer?.phone || inv.customerPhone,
        address: customer?.address || inv.customerAddress,
        previousBalance: prevBal,
        currentBalance: newBal,
        balance: newBal,
        newBalance: newBal,
        debtBalance: debtAfter,
        excessBalance: excessAmount,
      },
    });
  };

  const handlePrintPaymentReceipt = (pay) => {
    const amt = toNum(pay.amount);
    const disc = toNum(pay.discount);
    const totalSettled = amt + disc;
    const runData = runningBalanceMap.get(String(pay.id));
    let prevBal = 0;
    let rawNewBal = 0;
    if (pay.balanceBefore !== undefined) {
      prevBal = toNum(pay.balanceBefore);
      rawNewBal = pay.balanceAfter !== undefined ? toNum(pay.balanceAfter) : prevBal - totalSettled;
    } else if (pay.balanceAfter !== undefined) {
      rawNewBal = toNum(pay.balanceAfter);
      prevBal = rawNewBal + totalSettled;
    } else if (runData) {
      prevBal = toNum(runData.balanceBefore);
      rawNewBal = toNum(runData.balanceAfter);
    } else {
      rawNewBal = toNum(ledgerStats.officialBalance);
      prevBal = rawNewBal + totalSettled;
    }
    const prevDebt = Math.max(0, prevBal);
    const actualNewDebt = Math.max(0, rawNewBal);
    const excessAmount = rawNewBal < 0 ? Math.abs(rawNewBal) : toNum(pay.excessAmount || 0);
    const payload = {
      _isReceipt: true,
      isReceipt: true,
      _receiptType: 'payment',
      receiptType: 'payment',
      type: 'payment',
      entryType: 'payment',
      id: pay.id,
      invoiceNo: pay.receiptNo,
      invoiceCode: pay.receiptNo,
      customerName: customer?.name || pay.customerName || 'පාරිභෝගිකයා',
      customerPhone: customer?.phone || pay.customerPhone || '',
      customerAddress: customer?.address || '',
      date: pay.date,
      time: pay.time,
      createdAt: pay.createdAt,
      paymentMethod: pay.paymentMethod || 'cash',
      grossTotal: totalSettled,
      netAmount: amt,
      payAmount: amt,
      paidAmount: amt,
      discount: disc,
      previousBalance: prevBal,
      prevBalance: prevBal,
      balanceBefore: prevBal,
      debtBefore: prevDebt,
      oldBalance: prevBal,
      newBalance: rawNewBal,
      balanceAfter: rawNewBal,
      currentBalance: rawNewBal,
      debtAfter: actualNewDebt,
      customerBalance: rawNewBal,
      balance: actualNewDebt,
      excessAmount: excessAmount,
      customer: {
        id: customer?.id || resolvedId,
        name: customer?.name || pay.customerName || 'පාරිභෝගිකයා',
        phone: customer?.phone || pay.customerPhone || '',
        address: customer?.address || '',
        previousBalance: prevBal,
        currentBalance: rawNewBal,
        balance: rawNewBal,
        newBalance: rawNewBal,
        debtBalance: actualNewDebt,
        excessBalance: excessAmount,
      },
      items: [
        {
          name: 'මුදල් ලබාගැනීම (Payment Received)',
          nameSi: 'ගෙවීම',
          qty: 1,
          sellingPrice: amt,
          lineTotal: amt,
          uom: 'රු.',
        },
      ],
      remarks: pay.notes || '',
    };
    setOutputInvoice(payload);
  };

  const handlePrintLoanVoucher = (ln) => {
    const amt = toNum(ln.amount);
    const runData = runningBalanceMap.get(String(ln.id));
    let prevBal = 0;
    let newBal = 0;
    if (ln.balanceBefore !== undefined) {
      prevBal = toNum(ln.balanceBefore);
      newBal = ln.balanceAfter !== undefined ? toNum(ln.balanceAfter) : prevBal + amt;
    } else if (ln.balanceAfter !== undefined) {
      newBal = toNum(ln.balanceAfter);
      prevBal = newBal - amt;
    } else if (runData) {
      prevBal = toNum(runData.balanceBefore);
      newBal = toNum(runData.balanceAfter);
    } else {
      newBal = toNum(ledgerStats.officialBalance);
      prevBal = newBal - amt;
    }
    const prevDebt = Math.max(0, prevBal);
    const actualNewDebt = Math.max(0, newBal);
    const excessAmount = newBal < 0 ? Math.abs(newBal) : 0;
    const payload = {
      _isReceipt: true,
      isReceipt: true,
      _receiptType: 'credit',
      receiptType: 'credit',
      type: 'credit',
      entryType: 'loan',
      id: ln.id,
      invoiceNo: ln.refNo,
      invoiceCode: ln.refNo,
      customerName: customer?.name || ln.customerName || 'පාරිභෝගිකයා',
      customerPhone: customer?.phone || ln.customerPhone || '',
      customerAddress: customer?.address || '',
      date: ln.date,
      time: ln.time,
      createdAt: ln.createdAt,
      paymentMethod: 'credit',
      grossTotal: amt,
      netAmount: amt,
      payAmount: 0,
      previousBalance: prevBal,
      prevBalance: prevBal,
      balanceBefore: prevBal,
      debtBefore: prevDebt,
      oldBalance: prevBal,
      newBalance: newBal,
      balanceAfter: newBal,
      currentBalance: newBal,
      debtAfter: actualNewDebt,
      customerBalance: newBal,
      balance: actualNewDebt,
      excessAmount: excessAmount,
      customer: {
        id: customer?.id || resolvedId,
        name: customer?.name || ln.customerName || 'පාරිභෝගිකයා',
        phone: customer?.phone || ln.customerPhone || '',
        address: customer?.address || '',
        previousBalance: prevBal,
        currentBalance: newBal,
        balance: newBal,
        newBalance: newBal,
        debtBalance: actualNewDebt,
        excessBalance: excessAmount,
      },
      items: [
        {
          name: 'ණය එකතු කිරීම (Debt Addition)',
          nameSi: 'ණය',
          qty: 1,
          sellingPrice: amt,
          lineTotal: amt,
          uom: 'රු.',
        },
      ],
      remarks: ln.notes || '',
    };
    setOutputInvoice(payload);
  };

  const combinedTimeline = useMemo(() => {
    const list = [
      ...invoices.map((i) => ({ ...i, entryType: 'invoice' })),
      ...loans.map((l) => ({ ...l, entryType: 'loan' })),
      ...payments.map((p) => ({ ...p, entryType: 'payment' })),
    ];
    return list.sort((a, b) => b.tsMs - a.tsMs);
  }, [invoices, loans, payments]);

  const filteredTimeline = useMemo(() => {
    let list = combinedTimeline;
    if (activeTab === 'invoices') {
      list = list.filter((it) => it.entryType === 'invoice');
    } else if (activeTab === 'loans') {
      list = list.filter((it) => it.entryType === 'loan');
    } else if (activeTab === 'payments') {
      list = list.filter((it) => it.entryType === 'payment');
    }
    const q = searchTerm.toLowerCase().trim();
    if (!q) return list;
    return list.filter((item) => {
      const itemNames = (item.items || []).map((it) => it.name).join(' ');
      const hay = [
        item.invoiceNo,
        item.refNo,
        item.receiptNo,
        item.notes,
        item.date,
        item.paymentMethod,
        item.amount,
        item.netAmount,
        item.type,
        item.entryType,
        itemNames,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [combinedTimeline, activeTab, searchTerm]);

  /* ════════════════════════════════════════
     9. LIVE BALANCE COMPUTATIONS FOR MODALS
  ════════════════════════════════════════ */
  const currentOfficialBal = toNum(ledgerStats.officialBalance);
  const enteredLoanAmt = toNum(loanForm.amount);
  const loanProjectedNewBal = currentOfficialBal + enteredLoanAmt;
  const enteredPayAmt = toNum(payForm.amount);
  const enteredPayDisc = toNum(payForm.discount);
  const totalPayDeduction = enteredPayAmt + enteredPayDisc;
  const payProjectedNewBal = currentOfficialBal - totalPayDeduction;

  return (
    <div style={S.container}>
      {toastMsg && <div style={S.toast}>{toastMsg}</div>}

      {/* ── TOP CUSTOMER PROFILE CARD ── */}
      <div style={S.profileCard}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div
            onClick={() => setShowEditCustomerModal(true)}
            title="පාරිභෝගික තොරතුරු සංස්කරණය කරන්න"
            style={{ position: 'relative', cursor: 'pointer', flexShrink: 0 }}
          >
            {customer?.profilePicture || customer?.photoUrl ? (
              <img
                src={customer.profilePicture || customer.photoUrl}
                alt={customer?.name || 'Customer'}
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: '50%',
                  objectFit: 'cover',
                  border: '3px solid #3b82f6',
                }}
              />
            ) : (
              <div style={S.avatarPlaceholder}>{(customer?.name || 'C')[0].toUpperCase()}</div>
            )}
            <div style={S.avatarCameraBadge}>📷</div>
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: '#0f172a' }}>
                {customer?.name || 'පාරිභෝගික විස්තර'}
              </h2>
              <button
                onClick={() => setShowEditCustomerModal(true)}
                style={S.btnEditProfile}
                title="තොරතුරු සංස්කරණය"
              >
                ✏️ සංස්කරණය
              </button>

              {/* Tier Badge */}
              <span style={{
                ...S.badge,
                background: isCloudEnabled ? '#dbeafe' : '#dcfce7',
                color: isCloudEnabled ? '#1d4ed8' : '#15803d',
                border: `1px solid ${isCloudEnabled ? '#bfdbfe' : '#bbf7d0'}`,
                fontWeight: 'bold'
              }}>
                {isCloudEnabled ? '☁️ PRO TIER (Cloud Sync)' : '🛡️ FREE TIER (100% PC Dual-Storage)'}
              </span>

              {!isOnline && (
                <span style={{ ...S.badge, background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca' }}>
                  ⚡ Offline Mode (Local DB)
                </span>
              )}
              {syncing && (
                <span style={{ ...S.badge, background: '#fef3c7', color: '#92400e' }}>
                  🔄 Syncing...
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 16, marginTop: 6, fontSize: 13, color: '#475569', flexWrap: 'wrap' }}>
              {customer?.phone && <span>📞 <strong>{customer.phone}</strong></span>}
              {customer?.nic && <span>🪪 NIC: <strong>{customer.nic}</strong></span>}
              {customer?.address && <span>📍 {customer.address}</span>}
              {customer?.creditLimit > 0 && <span>🛡️ සීමාව: Rs. {fmt(customer.creditLimit)}</span>}
            </div>
          </div>
          <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end' }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                වත්මන් ණය ශේෂය (Current Balance)
              </div>
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 900,
                  color: ledgerStats.officialBalance > 0.01 ? '#dc2626' : '#16a34a',
                }}
              >
                Rs. {fmt(ledgerStats.officialBalance)}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={() => setShowAddPayModal(true)} style={S.btnPay}>
                💵 මුදල් ලබාගැනීම
              </button>
              <button onClick={() => setShowAddLoanModal(true)} style={S.btnLoan}>
                ➕ ණය එකතු කිරීම
              </button>
              <button
                onClick={() => {
                  if (isCloudEnabled) {
                    quotaExceededRef.current = false;
                    triggerBackgroundPendingSync(ledgerStats.officialBalance);
                    loadCustomerData(true);
                    showToast('🔄 Cloud Sync Started...');
                  } else {
                    DualStorageManager.syncToMasterDiskJson();
                    loadCustomerData(true);
                    showToast('✅ PC Storage Refreshed (0% Cloud Quota Used)');
                  }
                }}
                disabled={syncing}
                style={S.btnSync}
              >
                🔄 Refresh
              </button>
            </div>
          </div>
        </div>

        {/* ── SUMMARY STATS BAR ── */}
        <div style={S.statsGrid}>
          <div style={S.statItem}>
            <span style={S.statLabel}>මුළු ණය එකතුවීම් (Total Debt Added):</span>
            <span style={{ ...S.statVal, color: '#dc2626' }}>Rs. {fmt(ledgerStats.totalDebtsAdded)}</span>
          </div>
          <div style={S.statItem}>
            <span style={S.statLabel}>ණයට ගත් බිල්පත් (Credit Sales):</span>
            <span style={S.statVal}>Rs. {fmt(ledgerStats.totalInvoiceDebtAdded)} ({invoices.length})</span>
          </div>
          <div style={S.statItem}>
            <span style={S.statLabel}>මුළු ගෙවීම් (Total Settled):</span>
            <span style={{ ...S.statVal, color: '#16a34a' }}>Rs. {fmt(ledgerStats.totalSettled)}</span>
          </div>
        </div>
      </div>

      {/* ── TABS & SEARCH BAR ── */}
      <div style={S.tabsContainer}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { id: 'all', label: `📑 සියල්ල (${combinedTimeline.length})` },
            { id: 'invoices', label: `🧾 බිල්පත් / ණයට ගැනීම් (${invoices.length})` },
            { id: 'loans', label: `➕ අමතර ණය (${loans.length})` },
            { id: 'payments', label: `💵 ගෙවීම් (${payments.length})` },
          ].map((tb) => (
            <button
              key={tb.id}
              onClick={() => setActiveTab(tb.id)}
              style={{
                ...S.tabBtn,
                background: activeTab === tb.id ? '#2563eb' : '#f1f5f9',
                color: activeTab === tb.id ? '#ffffff' : '#475569',
              }}
            >
              {tb.label}
            </button>
          ))}
        </div>
        <div style={{ position: 'relative', minWidth: 220 }}>
          <input
            type="text"
            placeholder="ගනුදෙනු හෝ භාණ්ඩ සොයන්න..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={S.searchInput}
          />
        </div>
      </div>

      {/* ── DATA TABLE WITH REALTIME RUNNING BALANCE ── */}
      <div style={S.tableCard}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
            ⏳ ගනුදෙනු පූරණය වෙමින් පවතී...
          </div>
        ) : (
          <table style={S.table}>
            <thead>
              <tr style={S.thRow}>
                <th style={S.th}>දිනය & වේලාව</th>
                <th style={S.th}>වර්ගය</th>
                <th style={S.th}>අංකය / භාණ්ඩ විස්තර (Items)</th>
                <th style={{ ...S.th, textAlign: 'right' }}>ණය එකතු වීම (+)</th>
                <th style={{ ...S.th, textAlign: 'right' }}>මුදල් ලැබීම (-)</th>
                <th style={{ ...S.th, textAlign: 'right' }}>ශේෂය (Balance)</th>
                <th style={{ ...S.th, textAlign: 'center' }}>ක්‍රියා</th>
              </tr>
            </thead>
            <tbody>
              {filteredTimeline.length === 0 ? (
                <tr>
                  <td colSpan={7} style={S.emptyTd}>ගනුදෙනු කිසිවක් හමු නොවීය.</td>
                </tr>
              ) : (
                filteredTimeline.map((item, idx) => {
                  const runData = runningBalanceMap.get(String(item.id));
                  const rowBal = runData ? runData.newBalance : 0;
                  return (
                    <tr key={item.id || idx} style={S.tr}>
                      <td style={S.td}>
                        <div style={{ fontWeight: 800, color: '#1e293b' }}>{item.date}</div>
                        <div style={{ fontSize: 11, color: '#64748b' }}>{item.time}</div>
                      </td>
                      <td style={S.td}>
                        {item.entryType === 'invoice' && (
                          <span style={{ ...S.typeBadge, background: '#dbeafe', color: '#1e40af' }}>
                            🧾 බිල්පත
                          </span>
                        )}
                        {item.entryType === 'loan' && (
                          <span style={{ ...S.typeBadge, background: '#ffedd5', color: '#9a3412' }}>
                            ➕ ණය
                          </span>
                        )}
                        {item.entryType === 'payment' && (
                          <span style={{ ...S.typeBadge, background: '#dcfce7', color: '#166534' }}>
                            💵 ලැබීම
                          </span>
                        )}
                      </td>
                      <td style={S.td}>
                        <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{item.invoiceNo || item.refNo || item.receiptNo || '-'}</span>
                          {item.entryType === 'invoice' && item.balance > 0 && (
                            <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: '#fee2e2', color: '#dc2626', fontWeight: 700 }}>
                              ණයට
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: '#475569', marginTop: 2, maxWidth: 300, wordBreak: 'break-word' }}>
                          {item.entryType === 'invoice' && item.items && item.items.length > 0 ? (
                            <span style={{ color: '#0369a1', fontWeight: 600 }}>
                              📦 {item.items.map((it) => `${it.name || it.nameSi || 'භාණ්ඩය'}${it.qty > 1 ? ` (x${it.qty})` : ''}`).join(', ')}
                            </span>
                          ) : (
                            <span>{item.notes || '-'}</span>
                          )}
                        </div>
                      </td>
                      <td style={{ ...S.td, textAlign: 'right', fontWeight: 800, color: '#dc2626' }}>
                        {item.entryType === 'invoice' && item.balance > 0 && `+Rs. ${fmt(item.balance)}`}
                        {item.entryType === 'invoice' && item.balance === 0 && (
                          <span style={{ color: '#16a34a', fontSize: 11 }}>සම්පූර්ණයෙන් ගෙවා ඇත</span>
                        )}
                        {item.entryType === 'loan' && item.amount > 0 && `+Rs. ${fmt(item.amount)}`}
                      </td>
                      <td style={{ ...S.td, textAlign: 'right', fontWeight: 800, color: '#16a34a' }}>
                        {item.entryType === 'payment' && `-Rs. ${fmt(item.amount)}`}
                      </td>
                      <td style={{ ...S.td, textAlign: 'right', fontWeight: 900, color: rowBal > 0.01 ? '#dc2626' : (rowBal < -0.01 ? '#2563eb' : '#16a34a') }}>
                        Rs. {fmt(Math.abs(rowBal))}
                        {rowBal < -0.01 && ' (CR)'}
                      </td>
                      <td style={{ ...S.td, textAlign: 'center' }}>
                        {item.entryType === 'invoice' && (
                          <button onClick={() => handlePrintInvoice(item)} style={S.actionBtn}>
                            🖨️ බිල
                          </button>
                        )}
                        {item.entryType === 'loan' && (
                          <button onClick={() => handlePrintLoanVoucher(item)} style={S.actionBtn}>
                            🖨️ වවුචරය
                          </button>
                        )}
                        {item.entryType === 'payment' && (
                          <button onClick={() => handlePrintPaymentReceipt(item)} style={S.actionBtn}>
                            🖨️ රිසිට්පත
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* ── 10. EDIT CUSTOMER PROFILE MODAL ── */}
      {showEditCustomerModal && (
        <div style={S.modalOverlay}>
          <div style={{ ...S.modalBox, maxWidth: 520 }}>
            <div style={S.modalHead}>
              <h3 style={{ margin: 0, fontSize: 18, color: '#0f172a' }}>
                👤 පාරිභෝගික තොරතුරු සංස්කරණය (Edit Profile)
              </h3>
              <button onClick={() => setShowEditCustomerModal(false)} style={S.closeModalBtn}>✕</button>
            </div>
            <form onSubmit={handleEditCustomerSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px', background: '#f8fafc', borderRadius: 12 }}>
                {customerForm.profilePicture ? (
                  <img
                    src={customerForm.profilePicture}
                    alt="Preview"
                    style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', border: '2px solid #3b82f6' }}
                  />
                ) : (
                  <div style={{ ...S.avatarPlaceholder, width: 56, height: 56, fontSize: 20 }}>
                    {(customerForm.name || 'C')[0]?.toUpperCase()}
                  </div>
                )}
                <div style={{ flex: 1 }}>
                  <label style={{ ...S.label, marginBottom: 4 }}>පාරිභෝගික ඡායාරූපය (Photo)</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleProfileImageChange}
                    style={{ fontSize: 12 }}
                  />
                </div>
              </div>
              <div>
                <label style={S.label}>පාරිභෝගිකයාගේ සම්පූර්ණ නම *</label>
                <input
                  type="text"
                  required
                  value={customerForm.name}
                  onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })}
                  style={S.input}
                  placeholder="නම ඇතුළත් කරන්න..."
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={S.label}>දුරකථන අංකය</label>
                  <input
                    type="text"
                    value={customerForm.phone}
                    onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })}
                    style={S.input}
                    placeholder="07XXXXXXXX"
                  />
                </div>
                <div>
                  <label style={S.label}>ජාතික හැඳුනුම්පත් අංකය (NIC)</label>
                  <input
                    type="text"
                    value={customerForm.nic}
                    onChange={(e) => setCustomerForm({ ...customerForm, nic: e.target.value })}
                    style={S.input}
                    placeholder="NIC No"
                  />
                </div>
              </div>
              <div>
                <label style={S.label}>ලිපිනය (Address)</label>
                <input
                  type="text"
                  value={customerForm.address}
                  onChange={(e) => setCustomerForm({ ...customerForm, address: e.target.value })}
                  style={S.input}
                  placeholder="ලිපිනය..."
                />
              </div>
              <div>
                <label style={S.label}>ණය සීමාව (Credit Limit Rs.)</label>
                <input
                  type="number"
                  step="0.01"
                  value={customerForm.creditLimit}
                  onChange={(e) => setCustomerForm({ ...customerForm, creditLimit: e.target.value })}
                  style={S.input}
                  placeholder="උදා: 50000"
                />
              </div>
              <div>
                <label style={S.label}>විශේෂ සටහන් (Notes)</label>
                <input
                  type="text"
                  value={customerForm.notes}
                  onChange={(e) => setCustomerForm({ ...customerForm, notes: e.target.value })}
                  style={S.input}
                  placeholder="වෙනත් විස්තර..."
                />
              </div>
              <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowEditCustomerModal(false)}
                  style={S.btnCancel}
                >
                  අවලංගු කරන්න
                </button>
                <button
                  type="submit"
                  disabled={isSavingCustomer}
                  style={S.btnSaveCustomer}
                >
                  {isSavingCustomer ? 'සුරැකෙමින් පවතී...' : '💾 වෙනස්කම් සුරකින්න'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 11. ADD LOAN MODAL WITH REALTIME BALANCE PREVIEW ── */}
      {showAddLoanModal && (
        <div style={S.modalOverlay}>
          <div style={S.modalBox}>
            <div style={S.modalHead}>
              <h3 style={{ margin: 0, color: '#9a3412', fontSize: 18 }}>➕ ණය එකතු කිරීම (Add Debt)</h3>
              <button onClick={() => setShowAddLoanModal(false)} style={S.closeModalBtn}>✕</button>
            </div>
            <form onSubmit={handleAddLoanSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={S.label}>ණය මුදල (Rs.) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  autoFocus
                  value={loanForm.amount}
                  onChange={(e) => setLoanForm({ ...loanForm, amount: e.target.value })}
                  style={{ ...S.input, fontSize: 20, color: '#dc2626', fontWeight: 900 }}
                  placeholder="0.00"
                />
              </div>
              <div style={S.liveBalanceCard}>
                <div style={S.liveBalRow}>
                  <span style={{ color: '#64748b', fontSize: 12 }}>පෙර ණය ශේෂය (Previous Balance):</span>
                  <span style={{ fontWeight: 800, color: '#0f172a' }}>Rs. {fmt(currentOfficialBal)}</span>
                </div>
                <div style={S.liveBalRow}>
                  <span style={{ color: '#dc2626', fontSize: 12 }}>එකතු වන ණය මුදල (+ Addition):</span>
                  <span style={{ fontWeight: 900, color: '#dc2626' }}>+ Rs. {fmt(enteredLoanAmt)}</span>
                </div>
                <div style={{ ...S.liveBalRow, borderTop: '1px dashed #cbd5e1', paddingTop: 8, marginTop: 4 }}>
                  <span style={{ fontWeight: 900, color: '#1e293b', fontSize: 13 }}>නව ණය ශේෂය (Projected New Debt):</span>
                  <span style={{ fontWeight: 900, color: '#dc2626', fontSize: 16 }}>Rs. {fmt(loanProjectedNewBal)}</span>
                </div>
              </div>
              <div>
                <label style={S.label}>සටහන් (Notes)</label>
                <input
                  type="text"
                  value={loanForm.notes}
                  onChange={(e) => setLoanForm({ ...loanForm, notes: e.target.value })}
                  style={S.input}
                  placeholder="හේතුව / භාණ්ඩ විස්තර..."
                />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" onClick={() => setShowAddLoanModal(false)} style={S.btnCancel}>අවලංගු කරන්න</button>
                <button type="submit" disabled={isSavingAction} style={S.btnSaveLoan}>
                  {isSavingAction ? 'සුරැකෙමින්...' : 'සුරකින්න & Print'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 12. RECEIVE PAYMENT MODAL WITH REALTIME BALANCE PREVIEW ── */}
      {showAddPayModal && (
        <div style={S.modalOverlay}>
          <div style={S.modalBox}>
            <div style={S.modalHead}>
              <h3 style={{ margin: 0, color: '#166534', fontSize: 18 }}>💵 මුදල් ලබාගැනීම (Receive Payment)</h3>
              <button onClick={() => setShowAddPayModal(false)} style={S.closeModalBtn}>✕</button>
            </div>
            <form onSubmit={handleReceivePaymentSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={S.label}>ලැබුණු මුදල (Rs.) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  autoFocus
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                  style={{ ...S.input, fontSize: 20, color: '#16a34a', fontWeight: 900 }}
                  placeholder="0.00"
                />
              </div>
              <div>
                <label style={S.label}>පියවීම් වට්ටම් (Settlement Discount Rs.)</label>
                <input
                  type="number"
                  step="0.01"
                  value={payForm.discount}
                  onChange={(e) => setPayForm({ ...payForm, discount: e.target.value })}
                  style={S.input}
                  placeholder="0.00"
                />
              </div>
              <div style={{ ...S.liveBalanceCard, background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
                <div style={S.liveBalRow}>
                  <span style={{ color: '#475569', fontSize: 12 }}>පෙර ණය ශේෂය (Previous Balance):</span>
                  <span style={{ fontWeight: 800, color: '#0f172a' }}>Rs. {fmt(currentOfficialBal)}</span>
                </div>
                <div style={S.liveBalRow}>
                  <span style={{ color: '#16a34a', fontSize: 12 }}>ලැබුණු මුදල (- Payment):</span>
                  <span style={{ fontWeight: 900, color: '#16a34a' }}>- Rs. {fmt(enteredPayAmt)}</span>
                </div>
                {enteredPayDisc > 0 && (
                  <div style={S.liveBalRow}>
                    <span style={{ color: '#2563eb', fontSize: 12 }}>වට්ටම් (- Discount):</span>
                    <span style={{ fontWeight: 900, color: '#2563eb' }}>- Rs. {fmt(enteredPayDisc)}</span>
                  </div>
                )}
                <div style={{ ...S.liveBalRow, borderTop: '1px dashed #86efac', paddingTop: 8, marginTop: 4 }}>
                  <span style={{ fontWeight: 900, color: '#1e293b', fontSize: 13 }}>
                    {payProjectedNewBal < 0 ? 'අතිරික්ත / අත්තිකාරම් (Advance):' : 'නව ණය ශේෂය (Projected New Debt):'}
                  </span>
                  <span
                    style={{
                      fontWeight: 900,
                      fontSize: 16,
                      color: payProjectedNewBal < 0 ? '#2563eb' : (payProjectedNewBal === 0 ? '#16a34a' : '#dc2626'),
                    }}
                  >
                    Rs. {fmt(Math.abs(payProjectedNewBal))}
                    {payProjectedNewBal < 0 && ' (CR)'}
                  </span>
                </div>
              </div>
              <div>
                <label style={S.label}>ගෙවීම් ක්‍රමය (Method)</label>
                <select
                  value={payForm.paymentMethod}
                  onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
                  style={S.input}
                >
                  <option value="cash">💵 මුදල් (Cash)</option>
                  <option value="card">💳 කාඩ්පත් (Card)</option>
                  <option value="bank_transfer">🏦 බැංකු තැන්පතු (Bank Transfer)</option>
                  <option value="cheque">📄 චෙක්පත් (Cheque)</option>
                </select>
              </div>
              <div>
                <label style={S.label}>සටහන් (Notes)</label>
                <input
                  type="text"
                  value={payForm.notes}
                  onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                  style={S.input}
                  placeholder="රිසිට්පත් අංක / බැංකු විස්තර..."
                />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" onClick={() => setShowAddPayModal(false)} style={S.btnCancel}>අවලංගු කරන්න</button>
                <button type="submit" disabled={isSavingAction} style={S.btnSavePay}>
                  {isSavingAction ? 'සුරැකෙමින්...' : 'ගෙවීම සුරකින්න & Print'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── INVOICE OUTPUT MANAGER ── */}
      {outputInvoice && (
        <InvoiceOutputManager
          invoice={outputInvoice}
          invoiceData={outputInvoice}
          isOpen={Boolean(outputInvoice)}
          initialMode="whatsapp"
          onClose={() => setOutputInvoice(null)}
        />
      )}
    </div>
  );
}

/* ════════════════════════════════════════
   STYLES
════════════════════════════════════════ */
const S = {
  container: { padding: '16px 20px', background: '#f8fafc', minHeight: '100%', fontFamily: 'sans-serif' },
  toast: { position: 'fixed', top: 20, left: '50%', transform: 'translateX(-50%)', background: '#0f172a', color: '#fff', padding: '10px 22px', borderRadius: 10, zIndex: 10005, fontWeight: 800, fontSize: 14, boxShadow: '0 10px 25px -5px rgba(0,0,0,0.3)' },
  profileCard: { background: '#ffffff', padding: 18, borderRadius: 16, border: '1px solid #e2e8f0', marginBottom: 16, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' },
  avatarPlaceholder: { width: 68, height: 68, borderRadius: '50%', background: '#3b82f6', color: '#fff', fontSize: 26, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  avatarCameraBadge: { position: 'absolute', bottom: -2, right: -2, background: '#fff', borderRadius: '50%', width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, border: '1px solid #cbd5e1', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' },
  btnEditProfile: { padding: '4px 10px', background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe', borderRadius: 8, fontWeight: 800, fontSize: 12, cursor: 'pointer' },
  badge: { background: '#f1f5f9', color: '#475569', padding: '3px 8px', borderRadius: 6, fontSize: 12, fontWeight: 700 },
  statsGrid: { display: 'flex', gap: 20, marginTop: 14, paddingTop: 12, borderTop: '1px solid #f1f5f9', flexWrap: 'wrap' },
  statItem: { display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 },
  statLabel: { color: '#64748b', fontWeight: 700 },
  statVal: { color: '#0f172a', fontWeight: 900 },
  tabsContainer: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 },
  tabBtn: { padding: '8px 16px', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: 'pointer', transition: 'all 0.15s ease' },
  searchInput: { padding: '8px 14px', borderRadius: 10, border: '2px solid #e2e8f0', fontSize: 13, width: '100%', boxSizing: 'border-box' },
  tableCard: { background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', overflowX: 'auto', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  thRow: { background: '#f8fafc', borderBottom: '2px solid #e2e8f0' },
  th: { padding: '12px 14px', textAlign: 'left', fontWeight: 800, color: '#475569', fontSize: 12 },
  tr: { borderBottom: '1px solid #f1f5f9' },
  td: { padding: '12px 14px', color: '#1e293b', verticalAlign: 'middle' },
  emptyTd: { padding: 40, textAlign: 'center', color: '#94a3b8', fontWeight: 700 },
  typeBadge: { padding: '4px 8px', borderRadius: 6, fontSize: 11, fontWeight: 800, display: 'inline-block' },
  actionBtn: { padding: '6px 12px', background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe', borderRadius: 8, fontWeight: 800, fontSize: 11, cursor: 'pointer' },
  btnPay: { padding: '8px 14px', background: '#10b981', color: '#ffffff', border: 'none', borderRadius: 8, fontWeight: 800, fontSize: 12, cursor: 'pointer', boxShadow: '0 2px 4px rgba(16,185,129,0.2)' },
  btnLoan: { padding: '8px 14px', background: '#ea580c', color: '#ffffff', border: 'none', borderRadius: 8, fontWeight: 800, fontSize: 12, cursor: 'pointer', boxShadow: '0 2px 4px rgba(234,88,12,0.2)' },
  btnSync: { padding: '8px 12px', background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', borderRadius: 8, fontWeight: 800, fontSize: 12, cursor: 'pointer' },
  modalOverlay: { position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10001, padding: 16, backdropFilter: 'blur(2px)' },
  modalBox: { background: '#ffffff', borderRadius: 18, padding: 22, width: '100%', maxWidth: 460, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' },
  modalHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  closeModalBtn: { background: '#f1f5f9', border: 'none', width: 32, height: 32, borderRadius: '50%', cursor: 'pointer', fontWeight: 800, color: '#475569' },
  label: { display: 'block', marginBottom: 5, fontSize: 12, fontWeight: 800, color: '#475569' },
  input: { width: '100%', padding: 10, borderRadius: 10, border: '2px solid #e2e8f0', fontSize: 14, boxSizing: 'border-box', outline: 'none' },
  liveBalanceCard: { background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 6 },
  liveBalRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  btnCancel: { flex: 1, padding: 12, background: '#f1f5f9', border: 'none', borderRadius: 10, color: '#64748b', fontWeight: 800, cursor: 'pointer' },
  btnSaveLoan: { flex: 1, padding: 12, background: '#ea580c', border: 'none', borderRadius: 10, color: '#ffffff', fontWeight: 800, cursor: 'pointer', boxShadow: '0 2px 6px rgba(234,88,12,0.3)' },
  btnSavePay: { flex: 1, padding: 12, background: '#10b981', border: 'none', borderRadius: 10, color: '#ffffff', fontWeight: 800, cursor: 'pointer', boxShadow: '0 2px 6px rgba(16,185,129,0.3)' },
  btnSaveCustomer: { flex: 1, padding: 12, background: '#2563eb', border: 'none', borderRadius: 10, color: '#ffffff', fontWeight: 800, cursor: 'pointer', boxShadow: '0 2px 6px rgba(37,99,235,0.3)' },
};
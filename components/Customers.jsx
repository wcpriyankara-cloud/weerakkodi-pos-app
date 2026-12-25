'use client';
// components/Customers.jsx · v11.0 (100% Strict Active UID Isolation + Zero Cross-Tenant Leakage)
// 🛡️ Zero cross-tenant leakage. Strict Active UID & Email Protection.
// ⚡ Free Tier: 100% Offline-First (Dexie DB + Hard Disk Master JSON, 0% Firebase Quota)
// ☁️ Pro Tier & Super Admin (wcpriyankara@gmail.com): Live Bi-directional Firestore Sync
// 🚀 Dynamic Ledger Calculation: Strictly scoped to Active User's Invoices, Debts & Payments.

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { db, auth } from '@/lib/firebase';
import {
  collection,
  doc,
  getDocs,
  setDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { useRouter } from 'next/navigation';
import { useUserAuth } from '@/context/UserContext';
import localDb, { ensureDbOpen } from '@/lib/localDb';
import { normalizeDate } from '@/lib/utils';
import PlanManager from '@/lib/planManager';
import DualStorageManager, { autoSaveSingleJsonDebounced } from '@/lib/dualStorageManager';
import CustomerDetailClient from '@/app/(dashboard)/customers/[id]/CustomerDetailClient';

/* ════════════════════════════════════════
   HELPERS & IMAGE COMPRESSION
════════════════════════════════════════ */
const nn = (v) => {
  const n = parseFloat(String(v ?? 0).replace(/,/g, ''));
  return isNaN(n) ? 0 : n;
};

const fmt = (v) =>
  nn(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const slugify = (s) =>
  String(s || 'customer').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const makePortalKey = (name) =>
  `${slugify(name)}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// Extract last 9 digits of phone for 100% reliable matching (+9477... vs 077... vs 77...)
const normalizePhone9 = (ph) => {
  const digits = String(ph || '').replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : digits;
};

const getLocalStorageTxns = (activeUid) => {
  try {
    if (typeof window === 'undefined' || !activeUid) return [];
    const raw = localStorage.getItem('pos_offline_customer_txns');
    const list = raw ? JSON.parse(raw) : [];
    return list.filter(t => {
      if (!t) return false;
      const u = String(t.uid || t.userId || '').trim();
      return !u || u === activeUid;
    });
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

// Canvas-based client-side image compression (max 320x320 JPEG)
const compressImage = (file, maxWidth = 320, maxHeight = 320, quality = 0.75) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

/* ════════════════════════════════════════
   TRANSLATIONS
════════════════════════════════════════ */
const T = {
  si: {
    title: 'පාරිභෝගිකයින්', addNew: 'නව පාරිභෝගිකයෙක්', refresh: '🔄 Refresh',
    search: 'නම / දුරකථනය / NIC සොයන්න...', showCredit: 'ණය ඇති අය පමණක්',
    showAllBtn: '👁️ සියල්ල එකවර පෙන්වන්න', showPaginatedBtn: '📄 පිටු අනුව පෙන්වන්න',
    name: 'නම', mobile: 'දුරකථන', address: 'ලිපිනය', balance: 'වත්මන් ණය ශේෂය', action: 'ක්‍රියා',
    loading: 'පූරණය වෙමින්...', noData: 'පාරිභෝගිකයින් හමු නොවීය',
    save: 'සුරකින්න', cancel: 'අවලංගු කරන්න', adding: 'එකතු කරමින්...',
    success: 'සාර්ථකව ඇතුළත් කරන ලදී!', loginRequired: 'කරුණාකර පළමුව ලොග් වන්න',
    totalReceivables: 'ලබාගත යුතු මුළු හිඟ මුදල', settled: 'පියවා ඇත',
    totalCustomers: 'මුළු පාරිභෝගිකයින්', creditCustomers: 'ණය ඇති අය',
    settledCustomers: 'පියවා ඇති අය', showing: 'පෙන්වන්නේ', of: 'න්',
    sortBalHigh: 'ශේෂය (වැඩි→අඩු)', sortBalLow: 'ශේෂය (අඩු→වැඩි)',
    sortNameAZ: 'නම (අ-ඔ)', sortNameZA: 'නම (ඔ-අ)',
    perPage: 'පිටුවකට පේළි', prev: 'පෙර', next: 'ඊළඟ', page: 'පිටුව',
    photo: 'පාරිභෝගික ඡායාරූපය', uploadPhoto: 'ඡායාරූපයක් එක් කරන්න', removePhoto: 'ඉවත් කරන්න',
    viewDetail: '👁️ විස්තර', closeDetail: '✕ වසන්න',
    planFreeBadge: '💾 නොමිලේ (100% Offline PC / 0% Quota)',
    planProBadge: '⚡ Pro Plan (Cloud Sync සක්‍රීයයි)',
    planAdminBadge: '🛡️ Super Admin (Cloud Sync සක්‍රීයයි)',
  },
  en: {
    title: 'Customers', addNew: 'New Customer', refresh: 'Refresh',
    search: 'Search Name / Mobile / NIC...', showCredit: 'Credit Only',
    showAllBtn: '👁️ Show All Customers', showPaginatedBtn: '📄 Paginated View',
    name: 'Name', mobile: 'Mobile', address: 'Address', balance: 'Current Balance', action: 'Action',
    loading: 'Loading...', noData: 'No customers found',
    save: 'Save', cancel: 'Cancel', adding: 'Adding...',
    success: 'Customer added successfully!', loginRequired: 'Please login first',
    totalReceivables: 'Total Receivables', settled: 'Settled',
    totalCustomers: 'Total Customers', creditCustomers: 'Credit Customers',
    settledCustomers: 'Settled Customers', showing: 'Showing', of: 'of',
    sortBalHigh: 'Balance (High→Low)', sortBalLow: 'Balance (Low→High)',
    sortNameAZ: 'Name (A-Z)', sortNameZA: 'Name (Z-A)',
    perPage: 'Per Page', prev: 'Prev', next: 'Next', page: 'Page',
    photo: 'Profile Photo', uploadPhoto: 'Upload Photo', removePhoto: 'Remove',
    viewDetail: '👁️ Details', closeDetail: '✕ Close',
    planFreeBadge: '💾 Free Plan (100% Local PC / 0% Quota)',
    planProBadge: '⚡ Pro Plan (Cloud Sync Active)',
    planAdminBadge: '🛡️ Super Admin (Cloud Sync Active)',
  },
};

/* ════════════════════════════════════════
   OFFLINE-FIRST ADVANCED LEDGER AGGREGATOR
   (Strictly isolated to Active UID)
════════════════════════════════════════ */
const aggregateAllCustomerBalances = async (customerList = [], activeUid = '') => {
  try {
    await ensureDbOpen();
    if (!activeUid) return { balanceMap: new Map(), hasAnyTxnMap: new Map() };

    const filterByUser = (list) => {
      return (list || []).filter(item => {
        if (!item) return false;
        const rUid = String(item.uid || item.userId || item.user_id || '').trim();
        // Disallow records that explicitly belong to another user
        if (rUid && rUid !== activeUid) return false;
        return true;
      });
    };

    // 1. Safe scan of all offline storage tables in Dexie filtered by activeUid
    const [rawInvs, rawSales, rawLns, rawDebts, rawCusPays, rawPays, rawCustTxns, rawGenTxns] = await Promise.all([
      localDb.invoices ? localDb.invoices.toArray().catch(() => []) : [],
      localDb.sales ? localDb.sales.toArray().catch(() => []) : [],
      localDb.loans ? localDb.loans.toArray().catch(() => []) : [],
      localDb.debts ? localDb.debts.toArray().catch(() => []) : [],
      localDb.customerPayments ? localDb.customerPayments.toArray().catch(() => []) : [],
      localDb.payments ? localDb.payments.toArray().catch(() => []) : [],
      localDb.customerTransactions ? localDb.customerTransactions.toArray().catch(() => []) : [],
      localDb.transactions ? localDb.transactions.toArray().catch(() => []) : [],
    ]);

    const invs = filterByUser(rawInvs);
    const sales = filterByUser(rawSales);
    const lns = filterByUser(rawLns);
    const debts = filterByUser(rawDebts);
    const cusPays = filterByUser(rawCusPays);
    const pays = filterByUser(rawPays);
    const custTxns = filterByUser(rawCustTxns);
    const genTxns = filterByUser(rawGenTxns);
    const lsTxns = getLocalStorageTxns(activeUid);

    // 2. Build multi-field fast lookup mapping for active user's customers only
    const idToCanonicalId = new Map();
    const phoneToCanonicalId = new Map();
    const nameToCanonicalId = new Map();

    customerList.forEach((c) => {
      if (!c) return;
      const canonicalId = String(c.id || c.customerId || c._id || '').trim();
      if (!canonicalId) return;

      idToCanonicalId.set(canonicalId, canonicalId);
      if (c.id) idToCanonicalId.set(String(c.id).trim(), canonicalId);
      if (c.customerId) idToCanonicalId.set(String(c.customerId).trim(), canonicalId);
      if (c._id) idToCanonicalId.set(String(c._id).trim(), canonicalId);

      const p9 = normalizePhone9(c.phone || c.mobile || c.telephone);
      if (p9) phoneToCanonicalId.set(p9, canonicalId);

      const n = String(c.name || '').toLowerCase().trim();
      if (n) nameToCanonicalId.set(n, canonicalId);
    });

    const resolveCanonicalId = (r) => {
      if (!r) return null;
      const rUid = String(r.uid || r.userId || r.user_id || '').trim();
      if (rUid && rUid !== activeUid) return null; // Reject cross-tenant records

      const rawCusId =
        r.customerId ??
        r.customer_id ??
        r.cusId ??
        r.cus_id ??
        r.partyId ??
        r.clientId ??
        r.customerRef ??
        r.customer?.id ??
        r.customer?.customerId ??
        '';

      const recCusId = String(rawCusId).trim();
      const ignoreIds = new Set(['walk_in', 'walk-in', 'cash', 'guest', 'none', 'null', 'undefined', '0', '']);

      if (recCusId && !ignoreIds.has(recCusId.toLowerCase())) {
        if (idToCanonicalId.has(recCusId)) return idToCanonicalId.get(recCusId);
      }

      const p9 = normalizePhone9(r.customerPhone || r.phone || r.mobile || r.partyPhone || r.customer?.phone);
      if (p9 && p9.length === 9 && phoneToCanonicalId.has(p9)) {
        return phoneToCanonicalId.get(p9);
      }

      const name = String(r.customerName || r.customer || r.name || r.partyName || r.customer?.name || '').toLowerCase().trim();
      if (name && name.length >= 2 && nameToCanonicalId.has(name)) {
        return nameToCanonicalId.get(name);
      }

      return recCusId && !ignoreIds.has(recCusId.toLowerCase()) && idToCanonicalId.has(recCusId) ? recCusId : null;
    };

    const balanceMap = new Map();
    const hasAnyTxnMap = new Map();
    const knownInvoiceRefs = new Set();
    const invMap = new Map();

    const addDelta = (canonicalId, amount) => {
      if (!canonicalId) return;
      hasAnyTxnMap.set(canonicalId, true);
      balanceMap.set(canonicalId, (balanceMap.get(canonicalId) || 0) + amount);
    };

    // ── STEP A: COMBINED INVOICES & OFFLINE POS SALES ──
    const seenInvoiceKeys = new Set();
    const allInvoicesAndSales = [...invs, ...sales];

    for (const inv of allInvoicesAndSales) {
      if (!inv) continue;
      const status = String(inv.status || '').toLowerCase();
      if (status === 'cancelled' || status === 'void' || status === 'draft') continue;

      const invNo = String(inv.invoiceNo || inv.invoiceNumber || inv.billNo || inv.refNo || '').trim();
      const invId = String(inv.id || inv._id || inv.docId || '').trim();
      const dedupKey = invNo ? `ref_${invNo.toLowerCase()}` : `id_${invId.toLowerCase()}`;

      if (seenInvoiceKeys.has(dedupKey)) continue;
      seenInvoiceKeys.add(dedupKey);

      if (invNo) knownInvoiceRefs.add(invNo.toLowerCase());
      if (invId) knownInvoiceRefs.add(invId.toLowerCase());

      const net = nn(inv.netAmount ?? inv.grandTotal ?? inv.total ?? inv.finalAmount ?? inv.subTotal ?? 0);
      const paid = nn(inv.payAmount ?? inv.paidAmount ?? inv.paid ?? inv.tendered ?? 0);

      let debtAdded = 0;
      if (inv.balance !== undefined && inv.balance !== null) debtAdded = nn(inv.balance);
      else if (inv.dueAmount !== undefined && inv.dueAmount !== null) debtAdded = nn(inv.dueAmount);
      else if (inv.creditAmount !== undefined && inv.creditAmount !== null) debtAdded = nn(inv.creditAmount);
      else debtAdded = Math.max(0, net - paid);

      const payMethod = String(inv.paymentMethod || inv.payMethod || inv.method || '').toLowerCase();
      if (payMethod === 'credit' && paid === 0 && debtAdded === 0) {
        debtAdded = net;
      }

      invMap.set(dedupKey, { net, paid, debtAdded });

      const canonicalId = resolveCanonicalId(inv);
      if (canonicalId && debtAdded !== 0) {
        addDelta(canonicalId, debtAdded);
      }
    }

    // ── STEP B: LOANS / MANUAL DEBTS ──
    const seenLoanKeys = new Set();
    for (const ln of [...lns, ...debts]) {
      if (!ln) continue;
      const refCheck = String(ln.refNo || ln.invoiceNo || ln.id || '').toLowerCase().trim();
      if (knownInvoiceRefs.has(refCheck)) continue;

      const dedupKey = getTxnDedupKey(ln, 'loan');
      if (seenLoanKeys.has(dedupKey)) continue;
      seenLoanKeys.add(dedupKey);

      const amt = nn(ln.amount ?? ln.loanAmount ?? ln.debtAmount ?? ln.totalAmount ?? ln.debit ?? ln.value ?? 0);
      const canonicalId = resolveCanonicalId(ln);
      if (canonicalId && amt > 0) {
        addDelta(canonicalId, amt);
      }
    }

    // ── STEP C: PAYMENTS & SETTLEMENT DISCOUNTS ──
    const seenPayKeys = new Set();
    for (const p of [...cusPays, ...pays]) {
      if (!p) continue;
      const pInvRef = String(p.invoiceNo || p.refNo || p.invoiceId || '').toLowerCase().trim();
      if (pInvRef && knownInvoiceRefs.has(pInvRef) && p.source !== 'manual') {
        continue;
      }

      const dedupKey = getTxnDedupKey(p, 'pay');
      if (seenPayKeys.has(dedupKey)) continue;
      seenPayKeys.add(dedupKey);

      const amt = nn(p.amount ?? p.paidAmount ?? p.newPaid ?? p.payAmount ?? p.totalPaid ?? p.amountPaid ?? p.credit ?? p.receivedAmount ?? 0);
      const disc = nn(p.discount ?? p.settlementDiscount ?? p.discountAmount ?? 0);
      const totalDeduction = amt + disc;

      const canonicalId = resolveCanonicalId(p);
      if (canonicalId && totalDeduction > 0) {
        addDelta(canonicalId, -totalDeduction);
      }
    }

    // ── STEP D: UNIFIED CUSTOMER TRANSACTIONS & LOCAL STORAGE ──
    for (const tr of [...custTxns, ...genTxns, ...lsTxns]) {
      if (!tr) continue;
      const tType = String(tr.type || tr.transType || tr.category || '').toLowerCase();
      const trRef = String(tr.refNo || tr.invoiceNo || tr.receiptNo || tr.id || '').toLowerCase().trim();

      if (tType.includes('loan') || tType.includes('debt') || tType.includes('credit')) {
        if (knownInvoiceRefs.has(trRef)) continue;
        const dedupKey = getTxnDedupKey(tr, 'loan');
        if (!seenLoanKeys.has(dedupKey)) {
          seenLoanKeys.add(dedupKey);
          const amt = nn(tr.amount ?? tr.loanAmount ?? tr.debtAmount ?? tr.totalAmount ?? 0);
          const canonicalId = resolveCanonicalId(tr);
          if (canonicalId && amt > 0) addDelta(canonicalId, amt);
        }
      } else if (tType.includes('payment') || tType.includes('settle') || tType.includes('receipt') || String(tr.id || '').startsWith('pay_')) {
        if (trRef && knownInvoiceRefs.has(trRef) && tr.source !== 'manual') continue;
        const dedupKey = getTxnDedupKey(tr, 'pay');
        if (!seenPayKeys.has(dedupKey)) {
          seenPayKeys.add(dedupKey);
          const amt = nn(tr.amount ?? tr.paidAmount ?? tr.payAmount ?? 0);
          const disc = nn(tr.discount ?? 0);
          const canonicalId = resolveCanonicalId(tr);
          if (canonicalId && (amt + disc) > 0) addDelta(canonicalId, -(amt + disc));
        }
      }
    }

    return { balanceMap, hasAnyTxnMap };
  } catch (err) {
    console.warn('Advanced balance aggregator notice:', err);
    return { balanceMap: new Map(), hasAnyTxnMap: new Map() };
  }
};

/* ════════════════════════════════════════
   MAIN COMPONENT
════════════════════════════════════════ */
export default function Customers({ lang = 'si' }) {
  const t = T[lang] || T.si;
  const router = useRouter();
  const { user: contextUser } = useUserAuth();

  const [fbUser, setFbUser] = useState(auth?.currentUser || null);
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setFbUser(u));
    return () => unsub();
  }, []);
  const activeUser = fbUser || contextUser || auth?.currentUser || null;
  const activeUid = String(activeUser?.uid || activeUser?.id || '').trim();
  const activeEmail = String(activeUser?.email || '').trim().toLowerCase();

  // 🛡️ Strict Subscription Plan & Super Admin Verification
  const isSuperAdmin = activeEmail === 'wcpriyankara@gmail.com';
  const [planStatus, setPlanStatus] = useState({ isCloudEnabled: false, plan: 'free' });

  useEffect(() => {
    let mounted = true;
    const checkPlan = async () => {
      if (!activeUser) {
        if (mounted) setPlanStatus({ isCloudEnabled: false, plan: 'free' });
        return;
      }
      if (isSuperAdmin) {
        if (mounted) setPlanStatus({ isCloudEnabled: true, plan: 'pro', isSuperAdmin: true });
        return;
      }
      try {
        const res = await PlanManager?.verifyUserSubscription?.(activeUser);
        if (mounted && res) {
          setPlanStatus({
            isCloudEnabled: Boolean(res.isCloudEnabled || res.plan === 'pro'),
            plan: res.plan || 'free',
            isSuperAdmin: false,
          });
        }
      } catch {
        const isPro = contextUser?.plan === 'pro' || contextUser?.isPro;
        if (mounted) setPlanStatus({ isCloudEnabled: isPro, plan: isPro ? 'pro' : 'free' });
      }
    };
    checkPlan();
    return () => { mounted = false; };
  }, [activeUser, isSuperAdmin, contextUser]);

  const isCloudEnabled = Boolean(planStatus.isCloudEnabled || isSuperAdmin);

  const [rawCustomers, setRawCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreditOnly, setShowCreditOnly] = useState(false);
  const [sortBy, setSortBy] = useState('balHigh');

  // Instant Customer Detail Modal
  const [selectedDetailCustId, setSelectedDetailCustId] = useState(null);

  // Pagination
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [showAllView, setShowAllView] = useState(false);

  // Add Customer Modal & State
  const [showAddModal, setShowAddModal] = useState(false);
  const [newCust, setNewCust] = useState({
    name: '',
    phone: '',
    address: '',
    email: '',
    nic: '',
    notes: '',
    profilePicture: '',
  });
  const [phoneSuffix, setPhoneSuffix] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  const showToast = useCallback((m) => {
    setToastMsg(m);
    setTimeout(() => setToastMsg(''), 3000);
  }, []);

  // 🛡️ When user changes or logs out, flush cached state immediately
  useEffect(() => {
    setRawCustomers([]);
    setLoading(true);
  }, [activeUid]);

  // 🛡️ 100% AIRTIGHT UID ISOLATION: NEVER return rawCustomers if activeUid is not ready!
  const customers = useMemo(() => {
    if (!activeUid) return [];
    return rawCustomers.filter((c) => {
      if (!c) return false;
      const recUid = String(c.uid || c.userId || '').trim();
      const recEmail = String(c.userEmail || c.email_owner || '').trim().toLowerCase();
      // Strict match: must equal activeUid or activeEmail
      if (recUid === activeUid) return true;
      if (activeEmail && recEmail && recEmail === activeEmail) return true;
      return false;
    });
  }, [rawCustomers, activeUid, activeEmail]);

  const selectedCustomerObj = useMemo(() => {
    if (!selectedDetailCustId || !activeUid) return null;
    return customers.find(c =>
      String(c.id) === String(selectedDetailCustId) ||
      String(c._id) === String(selectedDetailCustId) ||
      String(c.customerId) === String(selectedDetailCustId)
    ) || null;
  }, [customers, selectedDetailCustId, activeUid]);

  /* ── 1. Fetch Customers & Calculate Accurate Live Offline Ledger Balances ── */
  const isFetchingRef = useRef(false);

  const fetchCustomers = useCallback(async () => {
    if (!activeUid) {
      setRawCustomers([]);
      setLoading(false);
      return;
    }
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    try {
      await ensureDbOpen();
      let localData = [];
      try {
        const allLocal = await localDb.customers.toArray();
        // Strict isolation filter: No leaking other tenants' records
        localData = allLocal.filter(c => {
          if (!c) return false;
          const recUid = String(c.uid || c.userId || '').trim();
          const recEmail = String(c.userEmail || c.email_owner || '').trim().toLowerCase();
          if (recUid === activeUid) return true;
          if (activeEmail && recEmail && recEmail === activeEmail) return true;
          return false;
        });
      } catch (e) {
        console.error('Local customer fetch error:', e);
      }

      // Fast Dynamic Balance Ledger Aggregation strictly for active user
      const { balanceMap, hasAnyTxnMap } = await aggregateAllCustomerBalances(localData, activeUid);

      const dexieUpdates = [];

      const sortedLocal = localData.map(c => {
        const cid = String(c.id || c.customerId || c._id || '').trim();
        const hasLedgerTxns = hasAnyTxnMap.get(cid) || balanceMap.has(cid);
        const dynamicDelta = balanceMap.get(cid) || 0;
        const openingBal = nn(c.openingBalance || 0);

        const calculatedBal = hasLedgerTxns ? (openingBal + dynamicDelta) : nn(c.currentBalance ?? c.balance ?? openingBal);
        const storedBal = nn(c.currentBalance ?? c.balance);

        if (Math.abs(calculatedBal - storedBal) > 0.01) {
          dexieUpdates.push({
            id: c.id,
            currentBalance: calculatedBal,
            balance: calculatedBal,
            updatedAt: new Date().toISOString(),
          });
        }

        return {
          ...c,
          uid: activeUid,
          userId: activeUid,
          currentBalance: calculatedBal,
          balance: calculatedBal,
          createdAt: normalizeDate(c.createdAt),
          updatedAt: normalizeDate(c.updatedAt),
        };
      }).sort((a, b) => b.createdAt - a.createdAt);

      setRawCustomers(sortedLocal);

      if (dexieUpdates.length > 0) {
        Promise.all(
          dexieUpdates.map(u => localDb.customers.update(u.id, { currentBalance: u.currentBalance, balance: u.balance, updatedAt: u.updatedAt }).catch(() => {}))
        ).catch(() => {});
      }

      // ── CLOUD FETCH GATED: ONLY FOR PRO & SUPER ADMIN (0% Quota for Free Tier) ──
      if (isCloudEnabled && navigator.onLine && db && activeUid) {
        try {
          const snap = await getDocs(query(collection(db, 'customers'), where('uid', '==', activeUid)));
          const cloudList = snap.docs.map(d => {
            const data = d.data();
            const cid = d.id;
            const hasLedgerTxns = hasAnyTxnMap.get(cid) || balanceMap.has(cid);
            const dynamicDelta = balanceMap.get(cid) || 0;
            const openingBal = nn(data.openingBalance || 0);
            const calculatedBal = hasLedgerTxns ? (openingBal + dynamicDelta) : nn(data.currentBalance ?? data.balance ?? openingBal);

            return {
              id: cid,
              ...data,
              uid: activeUid,
              userId: activeUid,
              currentBalance: calculatedBal,
              balance: calculatedBal,
              synced: 1,
            };
          });

          if (cloudList.length > 0) {
            await localDb.customers.bulkPut(cloudList);
            const all = await localDb.customers.toArray();
            setRawCustomers(all.filter(c => {
              if (!c) return false;
              const recUid = String(c.uid || c.userId || '').trim();
              return recUid === activeUid;
            }));
          }
        } catch (cloudErr) {
          console.warn('Cloud sync offline or quota reached:', cloudErr);
        }
      } else if (!isCloudEnabled && activeUid) {
        autoSaveSingleJsonDebounced?.(activeUid, activeUser?.email, 1200);
      }
    } catch (err) {
      console.error('Database connection error:', err);
    } finally {
      setLoading(false);
      isFetchingRef.current = false;
    }
  }, [activeUid, activeEmail, isCloudEnabled, activeUser]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  /* ── 2. Realtime Tab Focus & Fast 5s Offline Polling Engine ── */
  useEffect(() => {
    if (!activeUid) return;
    const onWindowFocus = () => fetchCustomers();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') fetchCustomers();
    };

    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibility);

    const pollInterval = setInterval(() => {
      fetchCustomers();
    }, 5000);

    return () => {
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(pollInterval);
    };
  }, [fetchCustomers, activeUid]);

  /* ── 3. Realtime Firestore Sync (GATED: ONLY PRO & SUPER ADMIN) ── */
  useEffect(() => {
    if (!isCloudEnabled || !activeUid || !navigator.onLine || !db) return;

    try {
      const q = query(collection(db, 'customers'), where('uid', '==', activeUid));
      const unsub = onSnapshot(q, async (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        const allLocal = await localDb.customers.toArray().catch(() => []);
        const isolatedLocal = allLocal.filter(c => String(c?.uid || c?.userId || '').trim() === activeUid);
        const { balanceMap, hasAnyTxnMap } = await aggregateAllCustomerBalances(isolatedLocal, activeUid);

        const cloudDocs = snap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .filter(d => String(d.uid || d.userId || '').trim() === activeUid)
          .map(data => {
            const cid = data.id;
            const hasLedgerTxns = hasAnyTxnMap.get(cid) || balanceMap.has(cid);
            const dynamicDelta = balanceMap.get(cid) || 0;
            const openingBal = nn(data.openingBalance || 0);
            const calculatedBal = hasLedgerTxns ? (openingBal + dynamicDelta) : nn(data.currentBalance ?? data.balance ?? openingBal);

            return {
              ...data,
              uid: activeUid,
              userId: activeUid,
              currentBalance: calculatedBal,
              balance: calculatedBal,
              synced: 1,
            };
          });

        if (cloudDocs.length > 0) {
          await localDb.customers.bulkPut(cloudDocs);
          setRawCustomers(prev => {
            const map = new Map(prev.filter(c => String(c.uid || c.userId || '').trim() === activeUid).map(c => [c.id, c]));
            cloudDocs.forEach(c => map.set(c.id, c));
            return Array.from(map.values());
          });
        }
      }, (err) => {
        console.warn('Customers realtime cloud listener disabled:', err);
      });
      return () => unsub();
    } catch {}
  }, [activeUid, isCloudEnabled]);

  /* ── 4. Handle Photo Upload ── */
  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file, 300, 300, 0.75);
      setNewCust(prev => ({ ...prev, profilePicture: compressed }));
    } catch (err) {
      console.error('Image compression failed:', err);
      alert('ඡායාරූපය සැකසීමට නොහැකි විය.');
    }
  };

  /* ── 5. Open Customer Detail Modal ── */
  const handleOpenCustomerDetail = useCallback((cusId) => {
    if (!cusId) return;
    setSelectedDetailCustId(String(cusId));
  }, []);

  /* ── 6. Add Customer (Dual Save: Dexie + Master Disk JSON + Conditional Cloud Sync) ── */
  const handleAdd = async (e) => {
    if (e) e.preventDefault();
    if (!activeUid) return alert(t.loginRequired);
    if (!newCust.name || !phoneSuffix) return alert('Name + Phone required');
    setIsSaving(true);

    const customerId = 'cust_' + Date.now();
    const timestamp = new Date().toISOString();
    const fullPhone = `+94${phoneSuffix.trim()}`;

    const newCustomerObj = {
      id: customerId,
      customerId: customerId,
      uid: activeUid,
      userId: activeUid,
      userEmail: activeEmail,
      name: newCust.name.trim(),
      phone: fullPhone,
      address: newCust.address.trim() || '',
      email: newCust.email.trim() || '',
      nic: newCust.nic.trim() || '',
      notes: newCust.notes.trim() || '',
      profilePicture: newCust.profilePicture || '',
      photoUrl: newCust.profilePicture || '',
      currentBalance: 0,
      balance: 0,
      portalAccessKey: makePortalKey(newCust.name),
      synced: isCloudEnabled ? 0 : 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    try {
      await ensureDbOpen();
      // Step A: Save to Local Dexie IndexedDB
      await localDb.customers.put(newCustomerObj);
      setRawCustomers(prev => [newCustomerObj, ...prev.filter(c => String(c.uid || c.userId || '').trim() === activeUid)]);
      setShowAddModal(false);
      setNewCust({ name: '', phone: '', address: '', email: '', nic: '', notes: '', profilePicture: '' });
      setPhoneSuffix('');
      showToast(t.success);

      // Step B: Auto-save to Local Hard Disk Master JSON
      autoSaveSingleJsonDebounced?.(activeUid, activeUser?.email, 300);
      DualStorageManager?.syncToMasterDiskJson?.().catch(() => {});

      // Step C: Cloud Sync ONLY IF Cloud Enabled (Pro or Super Admin)
      if (isCloudEnabled && navigator.onLine && db && activeUid) {
        setDoc(doc(db, 'customers', customerId), {
          ...newCustomerObj,
          synced: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).then(() => {
          localDb.customers.update(customerId, { synced: 1 });
        }).catch((err) => {
          console.warn('Deferred customer cloud write:', err);
        });
      }
    } catch (err) {
      alert('Error: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const stats = useMemo(() => ({
    total: customers.length,
    totalRec: customers.reduce((s, c) => s + Math.max(0, nn(c.currentBalance)), 0),
    creditCnt: customers.filter(c => nn(c.currentBalance) > 0.01).length,
    settledCnt: customers.filter(c => Math.abs(nn(c.currentBalance)) <= 0.01).length,
  }), [customers]);

  const filtered = useMemo(() => {
    const words = searchTerm.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let res = customers.filter(c => {
      const hay = [c.name, c.phone, c.address, c.email, c.nic].filter(Boolean).join(' ').toLowerCase();
      return (words.length === 0 || words.every(w => hay.includes(w))) &&
             (!showCreditOnly || nn(c.currentBalance) > 0.01);
    });
    if (sortBy === 'nameAZ')  res = [...res].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    if (sortBy === 'nameZA')  res = [...res].sort((a, b) => (b.name || '').localeCompare(a.name || ''));
    if (sortBy === 'balHigh') res = [...res].sort((a, b) => nn(b.currentBalance) - nn(a.currentBalance));
    if (sortBy === 'balLow')  res = [...res].sort((a, b) => nn(a.currentBalance) - nn(b.currentBalance));
    return res;
  }, [customers, searchTerm, showCreditOnly, sortBy]);

  const isShowAll = showAllView || perPage === 'all';
  const effectivePerPage = isShowAll ? filtered.length || 1 : Number(perPage);
  const totalPages = isShowAll ? 1 : Math.max(1, Math.ceil(filtered.length / effectivePerPage));

  const paged = useMemo(() => {
    if (isShowAll) return filtered;
    const p = Math.max(1, page);
    return filtered.slice((p - 1) * effectivePerPage, p * effectivePerPage);
  }, [filtered, page, effectivePerPage, isShowAll]);

  const BalBadge = ({ bal }) => {
    const b = nn(bal);
    if (b > 0.01)  return <div style={{ fontWeight: 900, color: '#dc2626', fontSize: 15 }}>Rs. {fmt(b)}</div>;
    if (b < -0.01) return <div style={{ fontWeight: 900, color: '#2563eb', fontSize: 14 }}>-Rs. {fmt(Math.abs(b))} (ඉදිරියට)</div>;
    return <div style={{ fontWeight: 700, color: '#16a34a', fontSize: 12, background: '#dcfce7', padding: '4px 10px', borderRadius: 20, display: 'inline-block' }}>✅ {t.settled}</div>;
  };

  return (
    <div style={S.container}>
      {toastMsg && (
        <div style={{ position:'fixed', top:16, left:'50%', transform:'translateX(-50%)', background:'#1e293b', color:'#fff', padding:'10px 20px', borderRadius:10, zIndex:10002, fontWeight:700, fontSize:14, boxShadow:'0 10px 25px rgba(0,0,0,0.2)' }}>
          {toastMsg}
        </div>
      )}

      {/* ── 🚀 INSTANT CUSTOMER DETAIL VIEW MODAL ── */}
      {selectedDetailCustId && (
        <div style={S.detailModalOverlay} onClick={() => { setSelectedDetailCustId(null); fetchCustomers(); }}>
          <div style={S.detailModalContent} onClick={e => e.stopPropagation()}>
            <div style={S.detailModalBar}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {selectedCustomerObj?.profilePicture ? (
                  <img src={selectedCustomerObj.profilePicture} style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover', border: '2px solid #fff' }} alt="" />
                ) : (
                  <span style={{ fontSize: 22 }}>👤</span>
                )}
                <div>
                  <span style={{ fontWeight: 800, fontSize: 16 }}>{selectedCustomerObj?.name || t.title}</span>
                  {selectedCustomerObj?.phone && (
                    <span style={{ fontSize: 12, opacity: 0.8, marginLeft: 8 }}>({selectedCustomerObj.phone})</span>
                  )}
                </div>
              </div>
              <button
                onClick={() => { setSelectedDetailCustId(null); fetchCustomers(); }}
                style={S.detailCloseBtn}
              >
                ✕ {t.closeDetail}
              </button>
            </div>
            <div style={{ maxHeight: 'calc(92vh - 60px)', overflowY: 'auto' }}>
              <CustomerDetailClient
                customerId={selectedDetailCustId}
                initialCustomer={selectedCustomerObj}
                lang={lang}
                onClose={() => { setSelectedDetailCustId(null); fetchCustomers(); }}
                onUpdate={(updatedData) => {
                  if (!updatedData) return;
                  const newBal = nn(updatedData.currentBalance !== undefined ? updatedData.currentBalance : updatedData.balance);
                  setRawCustomers(prev => prev.map(c =>
                    (String(c.id) === String(selectedDetailCustId) || String(c._id) === String(selectedDetailCustId) || String(c.customerId) === String(selectedDetailCustId))
                      ? { ...c, ...updatedData, currentBalance: newBal, balance: newBal }
                      : c
                  ));
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Header with Plan & Quota Indicator */}
      <div style={S.header}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 32 }}>👥</span>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 style={S.title}>{t.title}</h2>
              {/* Storage & Plan Tier Badge */}
              <span style={{
                fontSize: 11,
                fontWeight: 800,
                padding: '4px 10px',
                borderRadius: 20,
                background: isSuperAdmin ? '#fef3c7' : isCloudEnabled ? '#e0f2fe' : '#f1f5f9',
                color: isSuperAdmin ? '#b45309' : isCloudEnabled ? '#0369a1' : '#475569',
                border: `1px solid ${isSuperAdmin ? '#fcd34d' : isCloudEnabled ? '#7dd3fc' : '#cbd5e1'}`,
              }}>
                {isSuperAdmin ? t.planAdminBadge : isCloudEnabled ? t.planProBadge : t.planFreeBadge}
              </span>
            </div>
            <p style={{ margin: '4px 0 0 0', fontSize: 13, color: '#64748b', fontWeight: 600 }}>
              {stats.total} {t.totalCustomers}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => fetchCustomers()} disabled={loading}
            style={{ padding: '10px 16px', background: '#f1f5f9', color: '#374151', border: '1px solid #e2e8f0', borderRadius: 10, cursor: 'pointer', fontWeight: 700, fontSize: 14 }}>
            {t.refresh}
          </button>
          <button onClick={() => setShowAddModal(true)} style={S.addBtn}>➕ {t.addNew}</button>
        </div>
      </div>

      {/* Stats Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, marginBottom: 16 }}>
        {[
          { bg: 'linear-gradient(135deg,#fef2f2,#fee2e2)', bc: '#fca5a5', tc: '#991b1b', vc: '#dc2626', icon: '💸', label: t.totalReceivables, value: `Rs. ${fmt(stats.totalRec)}` },
          { bg: 'linear-gradient(135deg,#eff6ff,#dbeafe)', bc: '#93c5fd', tc: '#1e40af', vc: '#2563eb', icon: '👥', label: t.totalCustomers, value: stats.total },
          { bg: 'linear-gradient(135deg,#fff7ed,#fed7aa)', bc: '#fdba74', tc: '#9a3412', vc: '#ea580c', icon: '⚠️', label: t.creditCustomers, value: stats.creditCnt },
          { bg: 'linear-gradient(135deg,#f0fdf4,#dcfce7)', bc: '#86efac', tc: '#166534', vc: '#16a34a', icon: '✅', label: t.settledCustomers, value: stats.settledCnt },
        ].map((s, i) => (
          <div key={i} style={{ padding: '14px 16px', borderRadius: 14, background: s.bg, border: `2px solid ${s.bc}` }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: s.tc }}>{s.icon} {s.label}</div>
            <div style={{ fontSize: 20, fontWeight: 900, color: s.vc, marginTop: 4 }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Search & Filters */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center', background: '#f8fafc', padding: 14, borderRadius: 12, border: '1px solid #e2e8f0' }}>
        <div style={{ position: 'relative', flex: 2, minWidth: 200 }}>
          <span style={{ position: 'absolute', left: 12, top: 12, color: '#94a3b8' }}>🔍</span>
          <input type="text" placeholder={t.search} value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            style={{ padding: '11px 32px 11px 38px', borderRadius: 10, border: '2px solid #e2e8f0', fontSize: 14, width: '100%', boxSizing: 'border-box', background: 'white' }} />
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer', background: showCreditOnly ? '#fef2f2' : 'white', padding: '8px 14px', borderRadius: 10, border: `2px solid ${showCreditOnly ? '#dc2626' : '#e2e8f0'}` }}>
          <input type="checkbox" checked={showCreditOnly} onChange={e => setShowCreditOnly(e.target.checked)} style={{ accentColor: '#dc2626' }} />
          <span style={{ color: showCreditOnly ? '#dc2626' : '#475569', fontWeight: 700 }}>💳 {t.showCredit}</span>
        </label>
        <select value={sortBy} onChange={e => setSortBy(e.target.value)}
          style={{ padding: '10px 12px', borderRadius: 10, border: '2px solid #e2e8f0', fontSize: 13, background: 'white', fontWeight: 600 }}>
          <option value="balHigh">📉 {t.sortBalHigh}</option>
          <option value="balLow">📈 {t.sortBalLow}</option>
          <option value="nameAZ">🔤 {t.sortNameAZ}</option>
          <option value="nameZA">🔤 {t.sortNameZA}</option>
        </select>
      </div>

      {/* ── TABLE VIEW ── */}
      <div style={{ overflowX: 'auto', borderRadius: 12, border: '1px solid #e2e8f0', background: 'white', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ background: '#f8fafc' }}>
              {['#', '', t.name, t.mobile, t.address, t.balance, t.action].map((h, i) => (
                <th key={i} style={{ padding: '14px 12px', borderBottom: '2px solid #e2e8f0', color: '#475569', fontWeight: 700, fontSize: 12, textAlign: i === 5 ? 'right' : i === 6 ? 'center' : 'left' }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="7" style={{ padding: 50, textAlign: 'center', color: '#64748b', fontWeight: 600 }}>⏳ {t.loading}</td></tr>
            ) : !activeUid ? (
              <tr><td colSpan="7" style={{ padding: 50, textAlign: 'center', color: '#dc2626', fontWeight: 700 }}>🔒 {t.loginRequired}</td></tr>
            ) : paged.length === 0 ? (
              <tr><td colSpan="7" style={{ padding: 50, textAlign: 'center', color: '#94a3b8', fontWeight: 600 }}>{t.noData}</td></tr>
            ) : paged.map((cus, idx) => {
              const rowNumber = isShowAll ? idx + 1 : (page - 1) * effectivePerPage + idx + 1;
              return (
                <tr key={cus.id || idx} style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer', transition: 'background 0.15s ease' }}
                  onClick={() => handleOpenCustomerDetail(cus.id)}
                  onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  <td style={S.td}>{rowNumber}</td>
                  <td style={{ ...S.td, width: 48 }}>
                    {cus.profilePicture || cus.photoUrl ? (
                      <img src={cus.profilePicture || cus.photoUrl} style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover', border: '1px solid #e2e8f0' }} alt="" />
                    ) : (
                      <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'linear-gradient(135deg,#3b82f6,#6366f1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', color: 'white', fontSize: 16 }}>
                        {(cus.name || '?')[0].toUpperCase()}
                      </div>
                    )}
                  </td>
                  <td style={S.td}>
                    <div style={{ fontWeight: 800, color: '#2563eb', fontSize: 15, textDecoration: 'underline', textUnderlineOffset: 3 }}>
                      {cus.name}
                    </div>
                    {cus.nic && <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>🆔 {cus.nic}</div>}
                  </td>
                  <td style={{ ...S.td, fontWeight: 600 }}>{cus.phone || '-'}</td>
                  <td style={{ ...S.td, color: '#64748b' }}>{cus.address || '-'}</td>
                  <td style={{ ...S.td, textAlign: 'right' }}><BalBadge bal={cus.currentBalance} /></td>
                  <td style={{ ...S.td, textAlign: 'center' }}>
                    <button
                      onClick={(e) => { e.stopPropagation(); handleOpenCustomerDetail(cus.id); }}
                      style={{ padding: '7px 16px', background: '#2563eb', color: 'white', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer', boxShadow: '0 2px 4px rgba(37,99,235,0.2)' }}
                    >
                      {t.viewDetail}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ fontSize: 13, color: '#64748b' }}>
          {t.showing} <strong>{paged.length}</strong> {t.of} <strong>{filtered.length}</strong> {t.totalCustomers}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={() => setShowAllView(prev => !prev)}
            style={{ padding: '6px 14px', background: showAllView ? '#e0e7ff' : '#f8fafc', color: showAllView ? '#4338ca' : '#475569', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
          >
            {showAllView ? t.showPaginatedBtn : t.showAllBtn}
          </button>
          {!showAllView && totalPages > 1 && (
            <>
              <button
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                style={{ padding: '6px 12px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: page <= 1 ? 'not-allowed' : 'pointer', opacity: page <= 1 ? 0.5 : 1 }}
              >
                ◀ {t.prev}
              </button>
              <span style={{ fontSize: 13, fontWeight: 700, color: '#334155' }}>
                {t.page} {page} / {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                style={{ padding: '6px 12px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: page >= totalPages ? 'not-allowed' : 'pointer', opacity: page >= totalPages ? 0.5 : 1 }}
              >
                {t.next} ▶
              </button>
            </>
          )}
        </div>
      </div>

      {/* ── Add Customer Modal ── */}
      {showAddModal && (
        <div style={S.overlay}>
          <div style={S.modal}>
            <div style={S.modalHead}>
              <h3 style={{ margin: 0, fontSize: 18, color: '#1e293b' }}>👤 {t.addNew}</h3>
              <button onClick={() => setShowAddModal(false)} style={S.closeBtn}>✕</button>
            </div>
            <form onSubmit={handleAdd} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: '#f8fafc', padding: 12, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                <div style={{
                  width: 64, height: 64, borderRadius: '50%',
                  background: '#e2e8f0', border: '2px dashed #94a3b8',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  overflow: 'hidden', flexShrink: 0,
                }}>
                  {newCust.profilePicture ? (
                    <img src={newCust.profilePicture} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <span style={{ fontSize: 24, color: '#94a3b8' }}>📷</span>
                  )}
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ ...S.label, marginBottom: 4 }}>{t.photo}</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <label style={{
                      padding: '6px 12px', background: '#e0e7ff', color: '#4338ca',
                      borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                      display: 'inline-block',
                    }}>
                      📁 {t.uploadPhoto}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoChange}
                        style={{ display: 'none' }}
                      />
                    </label>
                    {newCust.profilePicture && (
                      <button
                        type="button"
                        onClick={() => setNewCust(prev => ({ ...prev, profilePicture: '' }))}
                        style={{ padding: '6px 10px', background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                      >
                        ✕ {t.removePhoto}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label style={S.label}>{t.name} *</label>
                <input style={S.input} value={newCust.name} onChange={e => setNewCust({ ...newCust, name: e.target.value })} required autoFocus placeholder="උදා: කේ. ඒ. පෙරේරා" />
              </div>

              <div>
                <label style={S.label}>{t.mobile} *</label>
                <div style={{ display: 'flex', alignItems: 'center', border: '2px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                  <span style={{ padding: '10px 12px', background: '#f1f5f9', fontWeight: 'bold', color: '#475569' }}>+94</span>
                  <input style={{ ...S.input, border: 'none' }} type="tel" value={phoneSuffix} onChange={e => setPhoneSuffix(e.target.value.replace(/\D/g, ''))} placeholder="771234567" required maxLength={9} />
                </div>
              </div>

              <div>
                <label style={S.label}>{t.address}</label>
                <input style={S.input} value={newCust.address} onChange={e => setNewCust({ ...newCust, address: e.target.value })} placeholder="ලිපිනය..." />
              </div>

              <div>
                <label style={S.label}>NIC (ජාතික හැඳුනුම්පත් අංකය)</label>
                <input style={S.input} value={newCust.nic} onChange={e => setNewCust({ ...newCust, nic: e.target.value })} placeholder="උදා: 199012345678" />
              </div>

              <div style={{ display: 'flex', gap: 12, marginTop: 6 }}>
                <button type="button" onClick={() => setShowAddModal(false)} style={S.cancelBtn}>{t.cancel}</button>
                <button type="submit" disabled={isSaving} style={S.saveBtn}>{isSaving ? t.adding : t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ════════════════════════════════════════
   STYLES
════════════════════════════════════════ */
const S = {
  container: { padding: 20, maxWidth: 1400, margin: '0 auto', fontFamily: 'sans-serif' },
  header:    { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 },
  title:     { margin: 0, color: '#1e293b', fontSize: 24, fontWeight: 800 },
  addBtn:    { padding: '10px 20px', background: 'linear-gradient(135deg,#3b82f6,#2563eb)', color: 'white', border: 'none', borderRadius: 10, cursor: 'pointer', fontWeight: 700, fontSize: 14, boxShadow: '0 4px 10px rgba(37,99,235,0.25)' },
  td:        { padding: '12px 12px', color: '#334155', verticalAlign: 'middle' },
  overlay:   { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 },
  modal:     { background: 'white', padding: 24, borderRadius: 20, width: '100%', maxWidth: 480, maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' },
  modalHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  closeBtn:  { background: '#f1f5f9', border: 'none', width: 34, height: 34, borderRadius: '50%', fontSize: 16, cursor: 'pointer', fontWeight: 'bold' },
  input:     { width: '100%', padding: 12, borderRadius: 10, border: '2px solid #e2e8f0', fontSize: 14, boxSizing: 'border-box' },
  label:     { display: 'block', marginBottom: 5, fontWeight: 700, fontSize: 13, color: '#475569' },
  cancelBtn: { flex: 1, padding: 13, background: '#f1f5f9', color: '#64748b', border: 'none', borderRadius: 10, cursor: 'pointer', fontWeight: 700 },
  saveBtn:   { flex: 1, padding: 13, background: 'linear-gradient(135deg,#10b981,#059669)', color: 'white', border: 'none', borderRadius: 10, cursor: 'pointer', fontWeight: 700 },

  detailModalOverlay: {
    position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.75)',
    backdropFilter: 'blur(5px)', zIndex: 9999, display: 'flex',
    justifyContent: 'center', alignItems: 'center', padding: 16,
  },
  detailModalContent: {
    background: '#ffffff', borderRadius: 20, width: '100%', maxWidth: 1050,
    maxHeight: '94vh', overflow: 'hidden', boxShadow: '0 25px 60px rgba(0,0,0,0.3)',
    border: '2px solid #e2e8f0', display: 'flex', flexDirection: 'column',
  },
  detailModalBar: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '14px 20px', background: '#1e293b', color: 'white',
  },
  detailCloseBtn: {
    padding: '6px 14px', background: 'rgba(255,255,255,0.2)', border: 'none',
    color: 'white', borderRadius: 8, cursor: 'pointer', fontWeight: 800, fontSize: 13,
  },
};
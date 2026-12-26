'use client';
// components/UserCloudBackup.jsx · v5.2 (Unified Auto-Mirroring & Complete Schema Sync)
// 👑 Super Admin: wcpriyankara@gmail.com has exclusive rights to approve/revoke Pro Cloud Sync
// 🔒 Gated Firebase Queries: Free users use 0% Firebase Quota (PC IndexedDB + Hard Disk JSON)
// 🛡️ Auto-Mirroring Engine: Syncs to Single JSON instantly upon 'dexie-data-mutated' event

import React, { useState, useEffect, useCallback, useRef } from 'react';
import localDb, { ensureDbOpen, setupBackupDirectory, restoreFromBackup, getBackupDirHandle } from '@/lib/localDb';
import { db, auth } from '@/firebaseConfig';
import { 
  collection, 
  query, 
  where, 
  getDocs, 
  doc, 
  setDoc, 
  deleteDoc, 
  serverTimestamp 
} from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { PlanManager, SUPER_ADMIN_EMAIL } from '@/lib/planManager';
import { DualStorageManager } from '@/lib/dualStorageManager';
import {
  SYNC_SCHEMAS,
  saveAllRecordsToSingleJson,
  readAllRecordsFromSingleJson,
  getJsonFileCounts,
  autoSaveSingleJsonDebounced,
  collectAllSystemRecords,
} from '@/lib/universalJsonStore';

// Comprehensive Schemas covering Invoices, Production, Items, Purchases, Expenses, etc.
const SCHEMAS = [
  { key: 'invoices', label: '📄 Invoices & Sales', localTables: ['invoices', 'sales'], firestoreCols: ['invoices', 'sales'] },
  { key: 'customers', label: '👥 Customers', localTables: ['customers'], firestoreCols: ['customers'] },
  { key: 'customerTransactions', label: '🧾 Transactions', localTables: ['customerTransactions', 'transactions', 'cashTransactions'], firestoreCols: ['customerTransactions', 'transactions'] },
  { key: 'customerLoans', label: '💰 Loans & Debts', localTables: ['customerLoans', 'loans', 'debts'], firestoreCols: ['customerLoans', 'loans', 'debts'] },
  { key: 'payments', label: '💵 Payments', localTables: ['customerPayments', 'payments'], firestoreCols: ['customerPayments', 'payments'] },
  { key: 'items', label: '📦 Items & Stock', localTables: ['items', 'products'], firestoreCols: ['items', 'products'] },
  { key: 'productions', label: '🏭 Production Entries', localTables: ['productions', 'productionEntries', 'outputTypes', 'businessTypes'], firestoreCols: ['productions', 'productionEntries'] },
  { key: 'purchases', label: '🛒 Purchases & GRN', localTables: ['purchases', 'grn'], firestoreCols: ['purchases', 'grn'] },
  { key: 'suppliers', label: '🏭 Suppliers', localTables: ['suppliers', 'vendors'], firestoreCols: ['suppliers', 'vendors'] },
  { key: 'expenses', label: '💸 Expenses', localTables: ['expenses', 'dailyExpenses'], firestoreCols: ['expenses', 'dailyExpenses'] },
  { key: 'returns', label: '↩️ Returns', localTables: ['returns'], firestoreCols: ['returns', 'salesReturns'] },
  { key: 'bankAccounts', label: '🏦 Banks & Cash', localTables: ['bankAccounts'], firestoreCols: ['bankAccounts'] },
  { key: 'vehicleIncome', label: '🚚 Vehicle Income', localTables: ['vehicleIncome', 'vehicles'], firestoreCols: ['vehicleIncome', 'vehicles'] },
  { key: 'categories', label: '🏷️ Categories', localTables: ['categories'], firestoreCols: ['categories'] }
];

const MASTER_ADMIN_EMAIL = 'wcpriyankara@gmail.com';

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

export default function UserCloudBackup({ user: propUser }) {
  const [user, setUser] = useState(propUser || auth?.currentUser || null);
  const [stats, setStats] = useState({ _total: 0 });
  const [firebaseCounts, setFirebaseCounts] = useState(null);
  const [jsonCounts, setJsonCounts] = useState(null);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [status, setStatus] = useState('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [backupPath, setBackupPath] = useState('PC Default Storage');
  const [pulling, setPulling] = useState(false);
  const [savingJson, setSavingJson] = useState(false);
  const [planStatus, setPlanStatus] = useState({ isPaid: false, isCloudEnabled: false, tier: 'FREE_LOCAL_DUAL' });
  const [viewer, setViewer] = useState({ open: false, source: '', category: '', records: [], loading: false, search: '' });

  // 👑 Super Admin Management States
  const [adminSubs, setAdminSubs] = useState([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [targetEmail, setTargetEmail] = useState('');
  const [durationMonths, setDurationMonths] = useState('12');
  const [paymentNote, setPaymentNote] = useState('');
  const [adminMsg, setAdminMsg] = useState('');

  const fileInputRef = useRef(null);
  const isMountedRef = useRef(true);
  const isElectron = typeof window !== 'undefined' && !!window.electronAPI;

  const rawUid = String(user?.uid || user?.id || user?.activeUid || auth?.currentUser?.uid || '').trim();
  const cleanUid = rawUid || 'local_user';
  const cleanEmail = String(user?.email || auth?.currentUser?.email || '').trim().toLowerCase();
  const isSuperAdmin = cleanEmail === MASTER_ADMIN_EMAIL.toLowerCase();

  // 1. Auth Listener & Pro Subscription Verification
  useEffect(() => {
    isMountedRef.current = true;
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (isMountedRef.current) {
        const activeUser = u || propUser || null;
        setUser(activeUser);

        if (activeUser) {
          try {
            const verified = await PlanManager.verifyUserSubscription(activeUser);
            if (isMountedRef.current) setPlanStatus(verified);
          } catch {
            if (isMountedRef.current) setPlanStatus(PlanManager.getPlanStatus());
          }
        } else {
          if (isMountedRef.current) setPlanStatus(PlanManager.getPlanStatus());
        }
      }
    });

    return () => {
      isMountedRef.current = false;
      unsub();
    };
  }, [propUser]);

  // Load custom backup path
  useEffect(() => {
    try {
      const s = localStorage.getItem('pos_backup_path');
      if (s) setBackupPath(s);
    } catch {}
  }, []);

  // 2. 💻 LOAD INDEXED DB STATS (Local PC Browser)
  const loadStats = useCallback(async () => {
    try {
      const database = await ensureDbOpen();
      const s = { _total: 0 };
      for (const item of SCHEMAS) {
        const idSet = new Set();
        for (const tName of item.localTables) {
          if (database && database[tName]) {
            try {
              const all = await database[tName].toArray();
              all.forEach((r) => {
                const rUid = String(r.uid || r.userId || '').trim();
                if (r && (!rawUid || rUid === rawUid || !rUid || rUid === 'local_user')) {
                  idSet.add(r.id || r.docId || JSON.stringify(r));
                }
              });
            } catch {}
          }
        }
        s[item.key] = idSet.size;
        s._total += idSet.size;
      }
      if (isMountedRef.current) setStats(s);
    } catch (e) {
      console.warn('loadStats error:', e);
    }
  }, [rawUid]);

  // 3. ☁️ LOAD FIREBASE CLOUD COUNTS (Strictly Gated for Approved Paid Users only)
  const loadFirebaseCounts = useCallback(async () => {
    const currentPlan = PlanManager.getPlanStatus();
    if (!currentPlan.isCloudEnabled && !isSuperAdmin) {
      if (isMountedRef.current) {
        setFirebaseCounts({ _total: 0, _isGated: true });
        setLoadingCloud(false);
      }
      return;
    }

    if (!rawUid || !db || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      if (isMountedRef.current) setFirebaseCounts({ _total: 0 });
      return;
    }
    if (isMountedRef.current) setLoadingCloud(true);
    try {
      const counts = { _total: 0 };
      for (const item of SCHEMAS) {
        const ids = new Set();
        for (const col of item.firestoreCols) {
          try {
            const s1 = await getDocs(query(collection(db, col), where('uid', '==', rawUid)));
            s1.forEach((d) => ids.add(d.id));
            const s2 = await getDocs(query(collection(db, col), where('userId', '==', rawUid)));
            s2.forEach((d) => ids.add(d.id));
          } catch {}
        }
        counts[item.key] = ids.size;
        counts._total += ids.size;
      }
      if (isMountedRef.current) setFirebaseCounts(counts);
    } catch (e) {
      console.warn('Firebase count error:', e);
    } finally {
      if (isMountedRef.current) setLoadingCloud(false);
    }
  }, [rawUid, isSuperAdmin]);

  // 4. 📄 LOAD SINGLE JSON FILE COUNTS (Hard Disk)
  const loadJsonCounts = useCallback(async () => {
    try {
      let c = await getJsonFileCounts(cleanUid);
      if (!c || c._total === undefined) {
        const fileData = await readAllRecordsFromSingleJson(cleanUid);
        if (fileData?.data) {
          c = { _total: 0, _path: fileData.path || '' };
          SCHEMAS.forEach((s) => {
            const len = Array.isArray(fileData.data[s.key]) ? fileData.data[s.key].length : 0;
            c[s.key] = len;
            c._total += len;
          });
        }
      }
      if (isMountedRef.current && c) setJsonCounts(c);
    } catch (e) {
      console.warn('JSON count load warning:', e);
    }
  }, [cleanUid]);

  // 5. 👑 SUPER ADMIN: Fetch all subscriptions from Firestore
  const fetchAdminSubscriptions = useCallback(async () => {
    if (!isSuperAdmin || !db) return;
    setAdminLoading(true);
    try {
      const snap = await getDocs(collection(db, 'subscriptions'));
      const list = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
      if (isMountedRef.current) setAdminSubs(list);
    } catch (err) {
      console.error('Error fetching admin subscriptions:', err);
    } finally {
      if (isMountedRef.current) setAdminLoading(false);
    }
  }, [isSuperAdmin]);

  // Refresh data on initial mount
  useEffect(() => {
    loadStats();
    loadFirebaseCounts();
    loadJsonCounts();
    if (isSuperAdmin) {
      fetchAdminSubscriptions();
    }
  }, [cleanUid, isSuperAdmin, loadStats, loadFirebaseCounts, loadJsonCounts, fetchAdminSubscriptions]);

  // ⚡ 6. REAL-TIME EVENT LISTENER FOR 'dexie-data-mutated'
  // Dispatched by Production, Sales, Invoices, Purchases whenever any mutation occurs!
  useEffect(() => {
    const handleDexieMutation = async () => {
      console.log('⚡ [UserCloudBackup] dexie-data-mutated detected! Triggering JSON auto-save...');
      try {
        await autoSaveSingleJsonDebounced(cleanUid, user?.email, 1000);
        await DualStorageManager.syncToMasterDiskJson();
        await loadStats();
        await loadJsonCounts();
      } catch (err) {
        console.warn('Auto-save on mutation error:', err);
      }
    };

    window.addEventListener('dexie-data-mutated', handleDexieMutation);

    // Initial backup trigger on mount
    autoSaveSingleJsonDebounced(cleanUid, user?.email, 1500);
    DualStorageManager.syncToMasterDiskJson();

    // Periodic safety heartbeat (every 15s)
    const interval = setInterval(() => {
      autoSaveSingleJsonDebounced(cleanUid, user?.email, 1000);
      DualStorageManager.syncToMasterDiskJson();
      loadJsonCounts();
    }, 15000);

    return () => {
      window.removeEventListener('dexie-data-mutated', handleDexieMutation);
      clearInterval(interval);
    };
  }, [cleanUid, user?.email, loadJsonCounts, loadStats]);

  // ── 3-WAY INDEPENDENT VIEWER ──
  const handleViewRecords = async (source, key) => {
    setViewer({ open: true, source, category: key, records: [], loading: true, search: '' });
    try {
      if (source === 'local') {
        const database = await ensureDbOpen();
        const schema = SCHEMAS.find((s) => s.key === key);
        const map = new Map();
        if (schema) {
          for (const tName of schema.localTables) {
            if (database && database[tName]) {
              const all = await database[tName].toArray();
              all.forEach((r) => {
                const rUid = String(r.uid || r.userId || '').trim();
                if (r && (!rawUid || rUid === rawUid || !rUid || rUid === 'local_user')) {
                  map.set(r.id || r.docId || JSON.stringify(r), r);
                }
              });
            }
          }
        }
        setViewer((v) => ({ ...v, records: Array.from(map.values()), loading: false }));
      } else if (source === 'json') {
        const res = await readAllRecordsFromSingleJson(cleanUid);
        const arr = res?.data?.[key] || [];
        setViewer((v) => ({ ...v, records: Array.isArray(arr) ? arr : [], loading: false }));
      } else if (source === 'cloud') {
        if (!planStatus.isCloudEnabled && !isSuperAdmin) {
          alert('🔒 Cloud View පහසුකම wcpriyankara@gmail.com මඟින් තහවුරු කළ Paid Pro Plan පාරිභෝගිකයන්ට පමණක් විවෘතයි.');
          setViewer((v) => ({ ...v, loading: false }));
          return;
        }
        if (!navigator.onLine) {
          alert('⚠️ Cloud Records බැලීමට Internet අවශ්‍යයි.');
          setViewer((v) => ({ ...v, loading: false }));
          return;
        }
        const schema = SCHEMAS.find((s) => s.key === key);
        const map = new Map();
        if (schema) {
          for (const col of schema.firestoreCols) {
            try {
              const s1 = await getDocs(query(collection(db, col), where('uid', '==', rawUid)));
              s1.docs.forEach((d) => map.set(d.id, { id: d.id, ...d.data() }));
              const s2 = await getDocs(query(collection(db, col), where('userId', '==', rawUid)));
              s2.docs.forEach((d) => {
                if (!map.has(d.id)) map.set(d.id, { id: d.id, ...d.data() });
              });
            } catch {}
          }
        }
        setViewer((v) => ({ ...v, records: Array.from(map.values()), loading: false }));
      }
    } catch (e) {
      setViewer((v) => ({ ...v, loading: false }));
    }
  };

  // 🛡️ DIRECT JSON FILE RESTORE
  const handleDirectFileRestore = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!window.confirm(`"${file.name}" වෙතින් ඔබගේ ගිණුමට අදාළ දත්ත Restore කිරීමට අවශ්‍යද?`)) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setStatus('exporting');
    setStatusMessage('⏳ ගොනුව පරීක්ෂා කරමින් දත්ත Restore වෙමින් පවතී...');

    try {
      const fileText = await file.text();
      let raw;
      try {
        raw = JSON.parse(fileText);
      } catch (jsonErr) {
        throw new Error('තෝරාගත් ගොනුව නිවැරදි JSON ආකෘතියක නැත.');
      }

      let tableSource = null;
      if (raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)) {
        tableSource = raw.data;
      } else if (raw.tables && typeof raw.tables === 'object') {
        tableSource = raw.tables;
      } else if (raw.exportData && typeof raw.exportData === 'object') {
        tableSource = raw.exportData;
      } else if (typeof raw === 'object' && !Array.isArray(raw)) {
        tableSource = raw;
      }

      if (!tableSource) {
        throw new Error('ගොනුවේ Database Tables හඳුනාගත නොහැකි විය.');
      }

      const isolatedData = {};
      let userRecordCount = 0;

      for (const [tblName, rows] of Object.entries(tableSource)) {
        if (tblName.startsWith('_') || tblName === 'version' || tblName === 'metadata') continue;
        if (Array.isArray(rows)) {
          const filteredRows = rows
            .filter((rec) => {
              if (!rec || typeof rec !== 'object') return false;
              const recUid = String(rec.uid || rec.userId || '').trim();
              return recUid === cleanUid || !recUid || recUid === 'local_user' || !rawUid;
            })
            .map((rec) => ({
              ...sanitizeForDexie(rec),
              uid: cleanUid,
              userId: cleanUid,
              synced: 1,
              _synced: true,
              _localSaved: true
            }));

          isolatedData[tblName] = filteredRows;
          userRecordCount += filteredRows.length;
        }
      }

      if (userRecordCount === 0) {
        throw new Error('මෙම Backup ගොනුවේ Records කිසිවක් හමු නොවීය.');
      }

      const standardPayload = {
        version: raw.version || 1,
        type: 'pos_backup',
        activeUid: cleanUid,
        uid: cleanUid,
        timestamp: new Date().toISOString(),
        data: isolatedData,
        ...isolatedData,
      };

      let restoreSuccess = false;
      try {
        restoreSuccess = await restoreFromBackup(standardPayload, cleanUid, { activeUid: cleanUid });
      } catch (backupErr) {
        console.warn('Standard restore failed, using direct bulk injection:', backupErr);
      }

      if (!restoreSuccess) {
        const database = await ensureDbOpen();
        for (const [tblName, rows] of Object.entries(isolatedData)) {
          if (database[tblName] && Array.isArray(rows) && rows.length > 0) {
            try {
              await database[tblName].bulkPut(rows);
            } catch {
              for (const r of rows) {
                try { await database[tblName].put(r); } catch (e) {}
              }
            }
          }
        }
        restoreSuccess = true;
      }

      if (restoreSuccess) {
        await saveAllRecordsToSingleJson(cleanUid, user?.email);
        await DualStorageManager.syncToMasterDiskJson();

        setStatus('success');
        setStatusMessage(`✅ ඔබගේ Records ${userRecordCount}ක් සාර්ථකව Restore විය!`);
        alert(`🎉 සාර්ථකයි!\n\nRecords ${userRecordCount}ක් සාර්ථකව Restore කර PC Hard Disk ගොනුවටද Update කරන ලදී.`);
        window.location.reload();
      } else {
        throw new Error('දත්ත ගබඩා කිරීමේදී ගැටලුවක් සිදු විය.');
      }
    } catch (err) {
      console.error('Restore Error:', err);
      setStatus('error');
      setStatusMessage('❌ Restore අසාර්ථකයි: ' + (err?.message || err));
      alert('❌ Restore අසාර්ථකයි: ' + (err?.message || err));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Pull Cloud to PC (Pro feature)
  const handlePullCloudToPc = async () => {
    if (!planStatus.isCloudEnabled && !isSuperAdmin) {
      alert('🔒 Cloud Sync පහසුකම ලබා ගැනීමට කරුණාකර Super Admin (wcpriyankara@gmail.com) අමතා ඔබගේ Pro Subscription එක සක්‍රීය කරගන්න.\n\nFree Plan එකේදී ඔබගේ දත්ත PC IndexedDB සහ Hard Disk JSON File එක තුළ 100% නොමිලේ සහ ආරක්‍ෂිතව සුරැකේ.');
      return;
    }
    if (!window.navigator.onLine) {
      alert('⚠️ Offline. Cloud එකෙන් ලබා ගැනීමට Internet සම්බන්ධතාවය අවශ්‍යයි.');
      return;
    }
    setPulling(true);
    setStatus('exporting');
    setStatusMessage('📥 Cloud -> PC බාගත වෙමින් පවතී...');
    try {
      const database = await ensureDbOpen();
      let total = 0;

      for (const schema of SCHEMAS) {
        const map = new Map();
        for (const colName of schema.firestoreCols) {
          try {
            const s1 = await getDocs(query(collection(db, colName), where('uid', '==', rawUid)));
            s1.docs.forEach((d) => map.set(d.id, { ...d.data(), _firestoreCol: colName }));
            const s2 = await getDocs(query(collection(db, colName), where('userId', '==', rawUid)));
            s2.docs.forEach((d) => {
              if (!map.has(d.id)) map.set(d.id, { ...d.data(), _firestoreCol: colName });
            });
          } catch {}
        }

        const docs = [];
        for (const [docId, raw] of map.entries()) {
          const clean = sanitizeForDexie(raw);
          docs.push({
            id: String(docId),
            docId: String(docId),
            ...clean,
            uid: cleanUid,
            userId: cleanUid,
            synced: 1,
            _synced: true,
            _localSaved: false,
          });
        }

        if (docs.length > 0) {
          for (const t of schema.localTables) {
            if (database[t]) {
              try {
                await database[t].bulkPut(docs);
              } catch {
                for (const r of docs) {
                  try { await database[t].put(r); } catch {}
                }
              }
            }
          }
          total += docs.length;
        }
      }

      const saveRes = await saveAllRecordsToSingleJson(cleanUid, user?.email);
      await DualStorageManager.syncToMasterDiskJson();
      await loadStats();
      await loadFirebaseCounts();
      await loadJsonCounts();
      setStatus('success');
      setStatusMessage(`✅ Cloud දත්ත සහ Local Records ${saveRes.total}ක් Single JSON File එකට සුරැකිණි.`);
      alert(`🎉 සාර්ථකයි!\n\nCloud දත්ත සහ PC Records ${saveRes.total}ක් Hard Disk හි Single JSON ගොනුවට සාර්ථකව Save විය.\n📁 ${saveRes.path}`);
    } catch (e) {
      setStatus('error');
      setStatusMessage('❌ ' + (e?.message || e));
    } finally {
      if (isMountedRef.current) setPulling(false);
    }
  };

  const handleSaveSingleJsonNow = async () => {
    setSavingJson(true);
    setStatusMessage('💾 සියලුම Records තනි JSON ගොනුවට Hard Disk එකට Save වෙමින්...');
    try {
      const res = await saveAllRecordsToSingleJson(cleanUid, user?.email);
      await DualStorageManager.syncToMasterDiskJson();
      await loadStats();
      await loadJsonCounts();
      setStatus('success');
      setStatusMessage(`✅ Records ${res.total}ක් "${res.path}" ලෙස Hard Disk එකට Save විය.`);
      alert(`🎉 Single JSON Save සාර්ථකයි!\n\n📦 මුළු Records ගණන: ${res.total}\n📁 ගොනුව: ${res.path}`);
    } catch (e) {
      setStatus('error');
      setStatusMessage('❌ ' + (e?.message || e));
    } finally {
      setSavingJson(false);
    }
  };

  const handleSelectBackupPath = async () => {
    try {
      if (isElectron && window.electronAPI?.selectBackupFolder) {
        const r = await window.electronAPI.selectBackupFolder();
        const p = typeof r === 'string' ? r : r?.path || '';
        if (p) {
          setBackupPath(p);
          localStorage.setItem('pos_backup_path', p);
        }
        return;
      }
      if (typeof window.showDirectoryPicker === 'function') {
        const ok = await setupBackupDirectory();
        if (ok) {
          const h = await getBackupDirHandle();
          const d = '📁 ' + (h?.name || 'Selected Folder');
          setBackupPath(d);
          localStorage.setItem('pos_backup_path', d);
        }
      }
    } catch (err) {
      setStatusMessage('❌ ' + (err?.message || err));
    }
  };

  const handleUpgradePrompt = () => {
    alert(
      `🔒 PRO CLOUD SYNC සක්‍රීය කරගැනීම:\n\n` +
      `Firebase Cloud Sync පහසුකම සක්‍රීය කරගැනීමට කරුණාකර Master Admin (${MASTER_ADMIN_EMAIL}) අමතන්න.\n\n` +
      `ඔබ දැනට Free Plan එකේ සිටින බැවින් ඔබගේ සියලු දත්ත PC IndexedDB සහ Hard Disk Master JSON File එකේ 100% නොමිලේ සුරැකේ.`
    );
  };

  const handleAdminGrantPro = async (e) => {
    e.preventDefault();
    if (!targetEmail.trim()) {
      alert('පාරිභෝගිකයාගේ Email ලිපිනය ඇතුළත් කරන්න.');
      return;
    }

    const emailKey = targetEmail.trim().toLowerCase();
    const docId = emailKey.replace(/[^a-zA-Z0-9]/g, '_');

    let validUntilDate = new Date();
    if (durationMonths === 'lifetime') {
      validUntilDate = new Date('2099-12-31');
    } else {
      validUntilDate.setMonth(validUntilDate.getMonth() + parseInt(durationMonths, 10));
    }

    try {
      setAdminMsg('⏳ Pro License සක්‍රීය වෙමින් පවතී...');
      await setDoc(doc(db, 'subscriptions', docId), {
        email: emailKey,
        status: 'active',
        plan: 'pro_cloud_sync',
        approvedBy: MASTER_ADMIN_EMAIL,
        validUntil: validUntilDate.toISOString(),
        notes: paymentNote.trim() || 'Payment Verified by Admin',
        updatedAt: serverTimestamp(),
      });

      setAdminMsg(`✅ සාර්ථකයි! ${emailKey} සඳහා Pro Cloud Sync සක්‍රීය කරන ලදී.`);
      setTargetEmail('');
      setPaymentNote('');
      fetchAdminSubscriptions();
    } catch (err) {
      setAdminMsg('❌ දෝෂයකි: ' + err.message);
    }
  };

  const handleAdminRevokePro = async (subId, email) => {
    if (!window.confirm(`⚠️ ${email} ගිණුමේ Pro Cloud Sync අයිතිය අහෝසි (Revoke) කිරීමට අවශ්‍යද?`)) return;

    try {
      await deleteDoc(doc(db, 'subscriptions', subId));
      alert(`✅ ${email} ගිණුමේ Pro License එක අහෝසි කරන ලදී.`);
      fetchAdminSubscriptions();
    } catch (err) {
      alert('❌ අහෝසි කිරීම අසාර්ථකයි: ' + err.message);
    }
  };

  const filteredViewerRecords = viewer.records
    .filter((r) => {
      if (!viewer.search) return true;
      try {
        return JSON.stringify(r).toLowerCase().includes(viewer.search.toLowerCase());
      } catch {
        return true;
      }
    })
    .slice(0, 200);

  return (
    <div style={{ background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 100%)', borderRadius: '16px', padding: '24px', color: '#fff', boxShadow: '0 10px 25px rgba(0,0,0,0.2)' }}>
      <input ref={fileInputRef} type="file" accept=".json" style={{ display: 'none' }} onChange={handleDirectFileRestore} />

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ fontSize: '26px' }}>🗄️</span>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '700' }}>Universal Backup - 3 Sources Viewer (v5.2)</h2>
            <div style={{ fontSize: '12px', color: '#93c5fd', marginTop: '4px' }}>
              👤 {user?.email || (cleanUid !== 'local_user' ? cleanUid.slice(0, 8) : 'Local / Offline User')}{' '}
              <span style={{ background: rawUid ? '#059669' : '#0284c7', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', marginLeft: '6px' }}>
                {rawUid ? '🔒 Active Tenant' : '💻 Local Mode (Dual-Storage)'}
              </span>
              <span style={{ background: (planStatus.isPaid || isSuperAdmin) ? '#0284c7' : '#10b981', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', marginLeft: '6px', fontWeight: 'bold' }}>
                {(planStatus.isPaid || isSuperAdmin) ? '☁️ PRO TIER (Cloud Sync Active)' : '🛡️ FREE TIER (100% PC Dual-Storage)'}
              </span>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          {!(planStatus.isPaid || isSuperAdmin) && (
            <button onClick={handleUpgradePrompt} style={{ padding: '6px 14px', background: '#eab308', color: '#000', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
              ⚡ Upgrade to Pro
            </button>
          )}
          <button onClick={() => { loadStats(); loadFirebaseCounts(); loadJsonCounts(); }} style={{ padding: '6px 14px', background: '#38bdf8', color: '#000', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
            🔄 Refresh All 3
          </button>
        </div>
      </div>

      {/* ── 3 SEPARATE COLUMNS (IndexedDB vs JSON vs Cloud) ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', marginBottom: '20px' }}>
        
        {/* Column 1: IndexedDB (Local PC DB) */}
        <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: '12px', padding: '16px', border: '1px solid rgba(56,189,248,0.4)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
            <span style={{ fontWeight: '700', color: '#38bdf8', fontSize: '14px' }}>💻 1. PC IndexedDB (Free)</span>
            <strong style={{ color: '#38bdf8' }}>{stats._total || 0}</strong>
          </div>
          <div style={{ fontSize: '12px', color: '#cbd5e1' }}>
            {SCHEMAS.map((s) => (
              <div key={s.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                <span>{s.label}:</span>
                <span style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <strong>{stats[s.key] ?? 0}</strong>
                  <button onClick={() => handleViewRecords('local', s.key)} style={{ background: '#0ea5e9', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', padding: '2px 6px', color: '#fff' }}>
                    👁️ DB
                  </button>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Column 2: Single JSON File (PC Hard Disk) */}
        <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: '12px', padding: '16px', border: '1px solid rgba(251,191,36,0.5)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
            <span style={{ fontWeight: '700', color: '#fbbf24', fontSize: '14px' }}>📄 2. PC Single JSON File (Free)</span>
            <strong style={{ color: '#fbbf24' }}>{jsonCounts?._total ?? 0}</strong>
          </div>
          <div style={{ fontSize: '11px', color: '#fde68a', wordBreak: 'break-all', marginBottom: '8px' }}>
            {jsonCounts?._path || `WeerakkodiPOS_ALL_DATA_${cleanUid.slice(0, 8)}.json`}
          </div>
          <div style={{ fontSize: '12px', color: '#cbd5e1' }}>
            {SCHEMAS.map((s) => (
              <div key={s.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                <span>{s.label}:</span>
                <span style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <strong>{jsonCounts?.[s.key] ?? 0}</strong>
                  <button onClick={() => handleViewRecords('json', s.key)} style={{ background: '#f59e0b', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', padding: '2px 6px', color: '#000', fontWeight: 'bold' }}>
                    👁️ JSON
                  </button>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Column 3: Firebase Cloud (Gated by wcpriyankara@gmail.com) */}
        <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: '12px', padding: '16px', border: `1px solid ${(planStatus.isCloudEnabled || isSuperAdmin) ? 'rgba(34,197,94,0.4)' : 'rgba(148,163,184,0.3)'}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
            <span style={{ fontWeight: '700', color: (planStatus.isCloudEnabled || isSuperAdmin) ? '#22c55e' : '#94a3b8', fontSize: '14px' }}>
              ☁️ 3. Firebase Cloud {(planStatus.isCloudEnabled || isSuperAdmin) ? '(Pro Active)' : '(Locked)'}
            </span>
            <strong style={{ color: (planStatus.isCloudEnabled || isSuperAdmin) ? '#22c55e' : '#94a3b8' }}>
              {!(planStatus.isCloudEnabled || isSuperAdmin) ? '🔒 OFF' : loadingCloud ? '⏳' : `${firebaseCounts?._total || 0}`}
            </strong>
          </div>
          <div style={{ fontSize: '12px', color: '#cbd5e1' }}>
            {!(planStatus.isCloudEnabled || isSuperAdmin) ? (
              <div style={{ padding: '20px 10px', textAlign: 'center', color: '#94a3b8' }}>
                <div style={{ fontSize: '24px', marginBottom: '8px' }}>🔒</div>
                <strong>Free Tier Active</strong>
                <p style={{ fontSize: '11px', margin: '6px 0 12px' }}>
                  Cloud Sync සක්‍රීය වන්නේ Admin අනුමත Pro Users සඳහා පමණි. දත්ත පරිගණකයේ IndexedDB සහ Single JSON ගොනුවේ සුරැකේ.
                </p>
                <button onClick={handleUpgradePrompt} style={{ padding: '6px 12px', background: '#0284c7', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}>
                  ⚡ Activate Pro License
                </button>
              </div>
            ) : (
              SCHEMAS.map((s) => (
                <div key={s.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                  <span>{s.label}:</span>
                  <span style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <strong>{firebaseCounts?.[s.key] ?? 0}</strong>
                    <button onClick={() => handleViewRecords('cloud', s.key)} style={{ background: '#22c55e', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', padding: '2px 6px', color: '#fff' }}>
                      👁️ Cloud
                    </button>
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Main Buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '16px' }}>
        <button 
          onClick={handlePullCloudToPc} 
          disabled={pulling} 
          style={{ 
            padding: '14px', 
            borderRadius: '10px', 
            border: 'none', 
            background: (planStatus.isCloudEnabled || isSuperAdmin) ? '#0284c7' : '#475569', 
            color: 'white', 
            fontWeight: '700', 
            fontSize: '14px', 
            cursor: (planStatus.isCloudEnabled || isSuperAdmin) ? 'pointer' : 'not-allowed' 
          }}
        >
          {pulling ? '⏳ බාගත වෙමින්...' : (planStatus.isCloudEnabled || isSuperAdmin) ? '☁️ ➔ 💻 Pull Cloud to PC + JSON' : '🔒 Pull Cloud (Pro Only)'}
        </button>
        <button onClick={handleSaveSingleJsonNow} disabled={savingJson} style={{ padding: '14px', borderRadius: '10px', border: 'none', background: '#d97706', color: 'white', fontWeight: '700', fontSize: '14px', cursor: 'pointer' }}>
          {savingJson ? '⏳ Saving...' : '📄 Save ALL to Single JSON NOW'}
        </button>
        <button onClick={() => fileInputRef.current?.click()} style={{ padding: '14px', borderRadius: '10px', border: 'none', background: '#ea580c', color: 'white', fontWeight: '700', fontSize: '14px', cursor: 'pointer' }}>
          📂 Restore JSON File
        </button>
      </div>

      {/* Auto Backup Path */}
      <div style={{ padding: '12px 16px', background: 'rgba(255,255,255,0.05)', borderRadius: '12px', border: '1px dashed rgba(255,255,255,0.2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <div style={{ fontSize: '13px', fontWeight: '700', color: '#fbbf24' }}>
            📄 Auto Single JSON: WeerakkodiPOS_ALL_DATA_{cleanUid.slice(0, 8)}.json
          </div>
          <div style={{ fontSize: '11px', color: '#cbd5e1' }}>Storage Directory: {backupPath}</div>
        </div>
        <button onClick={handleSelectBackupPath} style={{ padding: '8px 14px', background: '#fbbf24', color: '#000', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
          📂 CHANGE FOLDER
        </button>
      </div>

      {statusMessage && (
        <div style={{ marginTop: '12px', padding: '10px 14px', background: status === 'error' ? 'rgba(239,68,68,0.2)' : 'rgba(16,185,129,0.2)', border: `1px solid ${status === 'error' ? '#ef4444' : '#10b981'}`, borderRadius: '8px', fontSize: '13px' }}>
          {statusMessage}
        </div>
      )}

      {/* 👑 SUPER ADMIN LICENSING CONSOLE */}
      {isSuperAdmin && (
        <div style={{ marginTop: '24px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', border: '2px solid #38bdf8', borderRadius: '16px', padding: '24px', color: '#fff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(56,189,248,0.3)', paddingBottom: '14px', marginBottom: '18px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '18px', color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '8px' }}>
                👑 Super Admin Pro Licensing Console
              </h3>
              <span style={{ fontSize: '12px', color: '#94a3b8' }}>
                Logged as Master Admin: <strong>{MASTER_ADMIN_EMAIL}</strong>
              </span>
            </div>
            <button onClick={fetchAdminSubscriptions} style={{ padding: '6px 14px', background: '#38bdf8', color: '#000', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
              🔄 Refresh Users ({adminSubs.length})
            </button>
          </div>

          <form onSubmit={handleAdminGrantPro} style={{ background: 'rgba(255,255,255,0.05)', padding: '16px', borderRadius: '12px', marginBottom: '20px' }}>
            <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', color: '#fbbf24' }}>
              ➕ නව පාරිභෝගිකයෙකුට Cloud Sync (Pro) සක්‍රීය කරන්න:
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '12px' }}>
              <div>
                <label style={{ fontSize: '11px', color: '#cbd5e1' }}>User Email (අනිවාර්යයි)*</label>
                <input
                  type="email"
                  required
                  placeholder="customer@gmail.com"
                  value={targetEmail}
                  onChange={(e) => setTargetEmail(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #475569', background: '#0f172a', color: '#fff', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '11px', color: '#cbd5e1' }}>Duration (වලංගු කාලය)</label>
                <select
                  value={durationMonths}
                  onChange={(e) => setDurationMonths(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #475569', background: '#0f172a', color: '#fff', boxSizing: 'border-box' }}
                >
                  <option value="1">මාස 1 (1 Month)</option>
                  <option value="3">මාස 3 (3 Months)</option>
                  <option value="6">මාස 6 (6 Months)</option>
                  <option value="12">වසර 1 (1 Year - Standard)</option>
                  <option value="lifetime">Lifetime (සදාකාලික)</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: '11px', color: '#cbd5e1' }}>Payment / Slip Reference</label>
                <input
                  type="text"
                  placeholder="Slip #00124"
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #475569', background: '#0f172a', color: '#fff', boxSizing: 'border-box' }}
                />
              </div>
            </div>
            <button type="submit" style={{ padding: '10px 20px', background: '#22c55e', color: '#000', border: 'none', borderRadius: '8px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}>
              ⚡ Activate Pro Cloud Sync
            </button>
          </form>

          {adminMsg && (
            <div style={{ marginBottom: '16px', padding: '10px', background: adminMsg.startsWith('✅') ? 'rgba(34,197,94,0.2)' : 'rgba(239,68,68,0.2)', border: '1px solid #334155', borderRadius: '8px', fontSize: '12px' }}>
              {adminMsg}
            </div>
          )}

          <h4 style={{ margin: '0 0 10px 0', fontSize: '14px', color: '#38bdf8' }}>
            📋 Pro License ලබාදී ඇති පාරිභෝගිකයන්:
          </h4>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: '#1e293b', textAlign: 'left', color: '#94a3b8' }}>
                  <th style={{ padding: '8px' }}>User Email</th>
                  <th style={{ padding: '8px' }}>Status</th>
                  <th style={{ padding: '8px' }}>Valid Until</th>
                  <th style={{ padding: '8px' }}>Payment Reference</th>
                  <th style={{ padding: '8px' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {adminLoading ? (
                  <tr><td colSpan={5} style={{ padding: '16px', textAlign: 'center' }}>⏳ Loading Pro Users...</td></tr>
                ) : adminSubs.length === 0 ? (
                  <tr><td colSpan={5} style={{ padding: '16px', textAlign: 'center', color: '#94a3b8' }}>දැනට කිසිදු Pro පාරිභෝගිකයෙකු නැත.</td></tr>
                ) : (
                  adminSubs.map((s) => {
                    const isExpired = s.validUntil && new Date(s.validUntil) < new Date();
                    return (
                      <tr key={s.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                        <td style={{ padding: '8px', fontWeight: 'bold' }}>{s.email}</td>
                        <td style={{ padding: '8px' }}>
                          <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '10px', background: isExpired ? '#ef4444' : '#22c55e', color: isExpired ? '#fff' : '#000', fontWeight: 'bold' }}>
                            {isExpired ? 'EXPIRED' : 'ACTIVE PRO'}
                          </span>
                        </td>
                        <td style={{ padding: '8px', color: '#fbbf24' }}>
                          {s.validUntil ? new Date(s.validUntil).toLocaleDateString('si-LK') : 'Lifetime'}
                        </td>
                        <td style={{ padding: '8px', color: '#cbd5e1' }}>{s.notes || '-'}</td>
                        <td style={{ padding: '8px' }}>
                          <button onClick={() => handleAdminRevokePro(s.id, s.email)} style={{ background: '#ef4444', color: '#fff', border: 'none', padding: '4px 8px', borderRadius: '4px', fontSize: '11px', cursor: 'pointer', fontWeight: 'bold' }}>
                            Revoke ✖
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── 3-WAY VIEWER MODAL ── */}
      {viewer.open && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }} onClick={() => setViewer((v) => ({ ...v, open: false }))}>
          <div style={{ background: '#1e293b', borderRadius: '12px', width: '100%', maxWidth: '900px', maxHeight: '85vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid rgba(255,255,255,0.1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>
                👁️ {viewer.source === 'local' ? '💻 IndexedDB' : viewer.source === 'json' ? '📄 JSON File' : '☁️ Cloud'} - {viewer.category} ({viewer.records.length})
              </strong>
              <button onClick={() => setViewer((v) => ({ ...v, open: false }))} style={{ background: '#ef4444', color: '#fff', border: 'none', borderRadius: '6px', padding: '6px 12px', cursor: 'pointer', fontWeight: 'bold' }}>
                ✖ Close
              </button>
            </div>
            <div style={{ padding: '10px 18px' }}>
              <input value={viewer.search} onChange={(e) => setViewer((v) => ({ ...v, search: e.target.value }))} placeholder="🔍 Search records..." style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #475569', background: '#0f172a', color: '#fff', boxSizing: 'border-box' }} />
            </div>
            <div style={{ overflow: 'auto', padding: '0 18px 18px', fontSize: '11px' }}>
              {viewer.loading ? (
                <div style={{ padding: '20px', textAlign: 'center' }}>⏳ Loading records...</div>
              ) : filteredViewerRecords.length === 0 ? (
                <div style={{ padding: '20px', textAlign: 'center', color: '#94a3b8' }}>No records found in this source.</div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: '#0f172a' }}>
                      {Object.keys(filteredViewerRecords[0] || {}).slice(0, 7).map((k) => (
                        <th key={k} style={{ padding: '6px', textAlign: 'left', borderBottom: '1px solid #334155', color: '#38bdf8' }}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredViewerRecords.map((r, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        {Object.keys(filteredViewerRecords[0]).slice(0, 7).map((k) => (
                          <td key={k} style={{ padding: '6px', maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {String(r[k] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div style={{ marginTop: '8px', color: '#94a3b8' }}>
                Showing {filteredViewerRecords.length} / {viewer.records.length} (max 200)
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
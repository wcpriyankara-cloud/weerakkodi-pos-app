'use client';
// components/UserCloudBackup.jsx · v5.5 (Multi-Device Google Drive Realtime JSON Engine)

import React, { useState, useEffect, useCallback, useRef } from 'react';
import localDb, { ensureDbOpen } from '@/lib/localDb';
import { auth, db } from '@/firebaseConfig';
import { onAuthStateChanged } from 'firebase/auth';
import { PlanManager } from '@/lib/planManager';
import { DualStorageManager } from '@/lib/dualStorageManager';
import { GDriveSync } from '@/lib/googleDriveJsonSync';
import { autoSaveSingleJsonDebounced, saveAllRecordsToSingleJson } from '@/lib/universalJsonStore';

const SCHEMAS = [
  { key: 'invoices', label: '📄 Invoices & Sales', localTables: ['invoices', 'sales'] },
  { key: 'customers', label: '👥 Customers', localTables: ['customers'] },
  { key: 'customerTransactions', label: '🧾 Transactions', localTables: ['customerTransactions', 'transactions'] },
  { key: 'customerLoans', label: '💰 Loans & Debts', localTables: ['customerLoans', 'loans'] },
  { key: 'payments', label: '💵 Payments', localTables: ['customerPayments', 'payments'] },
  { key: 'items', label: '📦 Items & Stock', localTables: ['items', 'products'] },
  { key: 'productions', label: '🏭 Production Entries', localTables: ['productions', 'productionEntries'] },
  { key: 'purchases', label: '🛒 Purchases & GRN', localTables: ['purchases', 'grn'] },
  { key: 'suppliers', label: '🏭 Suppliers', localTables: ['suppliers', 'vendors'] },
  { key: 'expenses', label: '💸 Expenses', localTables: ['expenses', 'dailyExpenses'] },
  { key: 'returns', label: '↩️ Returns', localTables: ['returns'] },
  { key: 'bankAccounts', label: '🏦 Banks & Cash', localTables: ['bankAccounts'] },
  { key: 'vehicleIncome', label: '🚚 Vehicle Income', localTables: ['vehicleIncome'] },
  { key: 'categories', label: '🏷️ Categories', localTables: ['categories'] }
];

export default function UserCloudBackup({ user: propUser }) {
  const [user, setUser] = useState(propUser || auth?.currentUser || null);
  const [stats, setStats] = useState({ _total: 0 });
  const [gdriveConnected, setGdriveConnected] = useState(false);
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [lastSyncTime, setLastSyncTime] = useState(null);

  const cleanUid = String(user?.uid || 'free_user').trim();

  // Google Scripts SDK Load කිරීම (OAuth2 සඳහා)
  useEffect(() => {
    if (typeof window !== 'undefined' && !window.google) {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.body.appendChild(script);
    }
    const token = localStorage.getItem('gdrive_sync_token');
    if (token) setGdriveConnected(true);
  }, []);

  // 1. Local IndexedDB සංඛ්‍යාලේඛන ගණනය කිරීම
  const loadStats = useCallback(async () => {
    try {
      const database = await ensureDbOpen();
      const s = { _total: 0 };
      for (const item of SCHEMAS) {
        let count = 0;
        for (const t of item.localTables) {
          if (database && database[t]) {
            count += await database[t].count();
          }
        }
        s[item.key] = count;
        s._total += count;
      }
      setStats(s);
    } catch (e) {
      console.warn('loadStats error:', e);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  // 2. Google Drive එක සම්බන්ධ කිරීම
  const handleConnectDrive = async () => {
    try {
      setStatusMessage('⏳ Google Drive ගිණුම සම්බන්ධ කරමින්...');
      await GDriveSync.signIn();
      await GDriveSync.getOrCreateSyncFile();
      setGdriveConnected(true);
      setStatusMessage('✅ Google Drive සාර්ථකව සම්බන්ධ විය! පළමු Sync එක සිදුවේ...');
      const res = await GDriveSync.mergeAndSync(cleanUid);
      if (res.success) {
        setLastSyncTime(new Date().toLocaleTimeString());
        setStatusMessage('✅ Google Drive Cloud JSON සමඟ සියලු දත්ත 100% සමමුහුර්ත විය.');
        loadStats();
      }
    } catch (err) {
      setStatusMessage('❌ Google Drive සම්බන්ධතාවය අසාර්ථකයි: ' + err.message);
    }
  };

  // 3. Manual Immediate Sync
  const handleManualDriveSync = async () => {
    setSyncingDrive(true);
    setStatusMessage('🔄 උපකරණ අතර Cloud JSON දත්ත Smart Merge වෙමින්...');
    try {
      const res = await GDriveSync.mergeAndSync(cleanUid);
      if (res.success) {
        setLastSyncTime(new Date().toLocaleTimeString());
        setStatusMessage('✅ සාර්ථකයි! නවතම දත්ත සියලු ජංගම දුරකථන සඳහා සූදානම්.');
        loadStats();
      } else {
        setStatusMessage('⚠️ Sync ගැටලුවක්: ' + res.error);
      }
    } catch (e) {
      setStatusMessage('❌ දෝෂයකි: ' + e.message);
    } finally {
      setSyncingDrive(false);
    }
  };

  // ⚡ 4. RAPID AUTO-SYNC: දත්ත වෙනස් වූ සැනින් Drive JSON Update වීම
  useEffect(() => {
    const onMutation = async () => {
      console.log('⚡ දත්ත වෙනස්වීමක් හඳුනාගැනිණි! ක්ෂණිකව Drive JSON Update වේ...');
      if (gdriveConnected) {
        await GDriveSync.mergeAndSync(cleanUid);
        loadStats();
      }
    };

    window.addEventListener('dexie-data-mutated', onMutation);

    // 5. RAPID POLLING (සෑම තත්පර 8 කට වරක් වෙනත් ජංගම දුරකථනයකින් දැමූ දත්ත තිබේදැයි බැලීම)
    const pollInterval = setInterval(async () => {
      if (gdriveConnected && !syncingDrive) {
        const hasChanges = await GDriveSync.checkRemoteChanges();
        if (hasChanges) {
          console.log('📥 අනෙක් උපකරණයකින් දත්ත යාවත්කාලීන කර ඇත. Local DB එකට ලබා ගනී...');
          await GDriveSync.mergeAndSync(cleanUid);
          setLastSyncTime(new Date().toLocaleTimeString());
          loadStats();
        }
      }
    }, 8000);

    return () => {
      window.removeEventListener('dexie-data-mutated', onMutation);
      clearInterval(pollInterval);
    };
  }, [gdriveConnected, cleanUid, syncingDrive, loadStats]);

  return (
    <div style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', borderRadius: '16px', padding: '24px', color: '#fff', boxShadow: '0 10px 25px rgba(0,0,0,0.3)', border: '1px solid #334155' }}>
      
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '18px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px', color: '#38bdf8' }}>
            <span>📱🔄</span> Multi-Device Realtime Cloud JSON Sync (100% Free)
          </h2>
          <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
            Google Drive JSON හරහා ඕනෑම ජංගම උපකරණ ගණනක් අතර 0% Firebase Quota එකකින් දත්ත හුවමාරු කරන්න.
          </div>
        </div>

        {/* Google Drive Status Button */}
        <div>
          {!gdriveConnected ? (
            <button onClick={handleConnectDrive} style={{ padding: '8px 16px', background: '#4285F4', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>📁</span> Connect Google Drive
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '11px', background: '#059669', color: '#fff', padding: '4px 8px', borderRadius: '6px', fontWeight: 'bold' }}>
                🟢 Drive Connected
              </span>
              <button onClick={handleManualDriveSync} disabled={syncingDrive} style={{ padding: '6px 12px', background: '#38bdf8', color: '#000', border: 'none', borderRadius: '6px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}>
                {syncingDrive ? '⏳ Syncing...' : '🔄 Sync Now'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sync Status Banner */}
      {statusMessage && (
        <div style={{ padding: '10px 14px', background: statusMessage.startsWith('❌') ? 'rgba(239,68,68,0.2)' : 'rgba(56,189,248,0.2)', border: '1px solid #38bdf8', borderRadius: '8px', fontSize: '12px', marginBottom: '16px' }}>
          {statusMessage} {lastSyncTime && <span style={{ opacity: 0.8 }}>(Last Synced: {lastSyncTime})</span>}
        </div>
      )}

      {/* Local IndexedDB vs Cloud Overview */}
      <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: '12px', padding: '16px', border: '1px solid rgba(255,255,255,0.08)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '8px' }}>
          <strong style={{ color: '#fbbf24', fontSize: '14px' }}>📊 ඔබගේ උපකරණයේ සුරක්ෂිත දත්ත (Total: {stats._total})</strong>
          <span style={{ fontSize: '12px', color: '#94a3b8' }}>ස්වයංක්‍රීයව නොමැකී සුරැකේ (Anti-Loss Protection)</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px', fontSize: '12px' }}>
          {SCHEMAS.map((s) => (
            <div key={s.key} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: 'rgba(255,255,255,0.02)', borderRadius: '6px' }}>
              <span style={{ color: '#cbd5e1' }}>{s.label}</span>
              <strong style={{ color: '#38bdf8' }}>{stats[s.key] ?? 0}</strong>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
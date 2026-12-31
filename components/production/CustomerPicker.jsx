'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  collection,
  addDoc,
  query,
  where,
  Timestamp,
  onSnapshot,
} from 'firebase/firestore';
import { db, auth } from '../../firebaseConfig';
import rawDexieDb from '@/lib/dexieDb';
import { T } from './translations';
import { S } from './styles';
import {
  normalizePhone,
  displayPhone,
  makePortalKey,
  getPortalLink,
  hasNativeContacts,
  blobToDataURL,
  readVCFFile,
  nn,
  fmt,
} from './utils';
import ContactPickerModal from './ContactPickerModal';

const SUPER_ADMIN_EMAIL = 'wcpriyankara@gmail.com';

// Resilient Dexie instance selector
const localDb = rawDexieDb?.db || rawDexieDb;

// Helper: Safe Dexie table selector
const getDexieTable = (dbInstance, tableName) => {
  const target = dbInstance?.db || dbInstance || localDb;
  if (!target) return null;
  try {
    if (target[tableName]) return target[tableName];
    if (typeof target.table === 'function') {
      return target.table(tableName);
    }
  } catch {
    return null;
  }
  return null;
};

// Helper: Real-time mutation notifier for Google Drive / Master JSON mirror
const notifyDexieMutated = (tableName, detail = {}) => {
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('dexie-data-mutated', {
          detail: { table: tableName, timestamp: Date.now(), ...detail },
        })
      );
    } catch (err) {
      console.warn('[CustomerPicker] Failed to dispatch dexie-data-mutated:', err);
    }
  }
};

export default function CustomerPicker({
  lang = 'si',
  value,
  onChange,
  uid,
  onCustomerData,
  isPro: propIsPro,
  user: propUser,
  userProfile: propUserProfile,
}) {
  const t = T?.[lang] || T?.si || {
    searchCustomer: 'පාරිභෝගිකයා සොයන්න...',
    addNewCustomer: 'නව පාරිභෝගිකයෙකු එක් කරන්න',
    newCustomerName: 'පාරිභෝගික නම',
    newCustomerPhone: 'දුරකථන අංකය',
    newCustomerAddress: 'ලිපිනය',
    addCustomer: 'එක් කරන්න',
    importContacts: 'Contacts',
    importVCF: 'VCF ගොනුව',
    customerAdded: 'පාරිභෝගිකයා සාර්ථකව එක් කරන ලදී!',
    existingCustomerFound: 'පවතින පාරිභෝගිකයෙකු හමු විය!',
    contactNotSupported: 'මෙම උපකරණය Contacts API සඳහා සහය නොදක්වයි',
    noResults: 'ප්‍රතිඵල හමු නොවීය',
    balance: 'ශේෂය',
    viewAccount: 'ගිණුම බලන්න',
  };

  const activeUser = propUser || auth?.currentUser || null;
  const activeProfile = propUserProfile || null;

  // Pro & Super Admin Resolution (Guarantees 0% Firebase Quota on Free Tier)
  const checkIsProUser = (u, p) => {
    if (propIsPro !== undefined && propIsPro !== null) return Boolean(propIsPro);
    const email = (u?.email || p?.email || '').toLowerCase().trim();
    if (email === SUPER_ADMIN_EMAIL.toLowerCase()) return true;
    if (p?.role === 'super_admin' || u?.role === 'super_admin') return true;
    if (p?.isPro === true || u?.isPro === true) return true;
    const plan = (p?.subscriptionPlan || u?.subscriptionPlan || p?.plan || '').toLowerCase();
    if (plan === 'pro' || plan === 'premium' || plan === 'lifetime') return true;
    return false;
  };

  const isPro = checkIsProUser(activeUser, activeProfile);
  const cleanUid = (uid || activeUser?.uid || '').trim();

  const [customers, setCustomers] = useState([]);
  const [sc, setSc] = useState('');
  const [open, setOpen] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [sel, setSel] = useState(null);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newPhoto, setNewPhoto] = useState('');
  const [adding, setAdding] = useState(false);
  const [addMsg, setAddMsg] = useState('');
  const [importing, setImporting] = useState(false);
  const [vcfContacts, setVcfContacts] = useState(null);

  const ref = useRef(null);
  const vcfRef = useRef(null);
  const supportsNative = useMemo(() => hasNativeContacts?.() ?? false, []);

  // 1. Fetch Customers from Local Dexie DB (0% Cloud Quota)
  const loadLocalCustomers = useCallback(async () => {
    if (!cleanUid) return;
    try {
      const custTable =
        getDexieTable(localDb, 'customers') || getDexieTable(localDb, 'contacts');
      if (!custTable) return;

      const all = await custTable.toArray();
      const filtered = all.filter((c) => {
        const itemUid = c.uid || c.userId || c.tenantId || '';
        return !itemUid || itemUid === cleanUid;
      });

      filtered.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      setCustomers(filtered);
    } catch (err) {
      console.warn('[CustomerPicker] Dexie local fetch error:', err);
    }
  }, [cleanUid]);

  // 2. Initial Load & Pro Real-Time Firestore Sync
  useEffect(() => {
    if (!cleanUid) return;

    loadLocalCustomers();

    // Free users strictly skip Firestore listeners to ensure 0% Quota consumption
    if (!isPro) return;

    let unsubscribe = () => {};
    try {
      const q = query(collection(db, 'customers'), where('uid', '==', cleanUid));
      unsubscribe = onSnapshot(
        q,
        async (snap) => {
          const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          docs.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
          setCustomers(docs);

          try {
            const custTable = getDexieTable(localDb, 'customers');
            if (custTable && docs.length > 0) {
              await custTable.bulkPut(docs);
            }
          } catch (cacheErr) {
            console.warn('[CustomerPicker] Dexie cache update error:', cacheErr);
          }
        },
        (error) => {
          console.warn('⚠️ Firestore customers listener error:', error?.code, error?.message);
          loadLocalCustomers();
        }
      );
    } catch (err) {
      console.warn('[CustomerPicker] Listener setup error:', err);
      loadLocalCustomers();
    }

    return () => unsubscribe();
  }, [cleanUid, isPro, loadLocalCustomers]);

  // 3. Auto-refresh on Cross-Device / Local Data Mutation
  useEffect(() => {
    const handleDexieMutated = (e) => {
      const mutatedTable = e.detail?.table;
      if (mutatedTable === 'customers' || mutatedTable === 'contacts') {
        loadLocalCustomers();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('dexie-data-mutated', handleDexieMutated);
      return () => window.removeEventListener('dexie-data-mutated', handleDexieMutated);
    }
  }, [loadLocalCustomers]);

  // 4. Click outside dropdown handler
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
        setShowAdd(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // 5. Sync selected customer with external value prop
  useEffect(() => {
    if (value && customers.length) {
      const found = customers.find(
        (c) =>
          (c.name || '').toLowerCase().trim() === String(value).toLowerCase().trim() ||
          c.id === value
      );
      if (found) setSel(found);
    } else if (!value) {
      setSel(null);
    }
  }, [value, customers]);

  // Filtered dropdown customer items
  const filtered = useMemo(() => {
    if (!sc.trim()) return customers.slice(0, 25);
    const s = sc.toLowerCase().trim();
    const sn = normalizePhone ? normalizePhone(s) : s;
    return customers
      .filter((c) => {
        const name = (c.name || '').toLowerCase();
        const phone = c.phone || '';
        const pn = normalizePhone ? normalizePhone(phone) : phone;
        const address = (c.address || '').toLowerCase();
        const vehicle = (c.vehicleNumber || c.vehicleNo || '').toLowerCase();
        return (
          name.includes(s) ||
          phone.includes(s) ||
          address.includes(s) ||
          vehicle.includes(s) ||
          (sn && pn.includes(sn))
        );
      })
      .slice(0, 25);
  }, [customers, sc]);

  // Apply contact details from Native picker or VCF file
  const applyContact = useCallback(
    (name, phone, photo) => {
      const np2 = normalizePhone ? normalizePhone(phone) : phone;
      const existing = customers.find(
        (c) =>
          (np2 && (normalizePhone ? normalizePhone(c.phone) : c.phone) === np2) ||
          (name.trim() && (c.name || '').toLowerCase().trim() === name.toLowerCase().trim())
      );
      if (existing) {
        setSel(existing);
        onChange?.(existing.name);
        onCustomerData?.(existing);
        setOpen(false);
        setShowAdd(false);
        setVcfContacts(null);
        alert(t.existingCustomerFound || 'පවතින පාරිභෝගිකයෙකු හමු විය!');
        return;
      }
      setNewName(name);
      setNewPhone(np2);
      setNewPhoto(photo || '');
      setShowAdd(true);
      setOpen(false);
      setVcfContacts(null);
      setSc('');
    },
    [customers, onChange, onCustomerData, t]
  );

  // Native Contacts API Handler
  const handleNative = async () => {
    if (!supportsNative) {
      alert(t.contactNotSupported || 'Contact Picker is not supported on this browser/device');
      return;
    }
    setImporting(true);
    try {
      const props = ['name', 'tel'];
      try {
        props.push('icon');
      } catch {}
      const contacts = await navigator.contacts.select(props, { multiple: false });
      if (!contacts || contacts.length === 0) return;
      const c = contacts[0];
      const name = Array.isArray(c.name) ? c.name[0] || '' : c.name || '';
      const phone = Array.isArray(c.tel) ? c.tel[0] || '' : c.tel || '';
      let photo = '';
      const icon = Array.isArray(c.icon) ? c.icon[0] : c.icon;
      if (icon instanceof Blob && typeof blobToDataURL === 'function') {
        try {
          photo = await blobToDataURL(icon);
        } catch {}
      } else if (typeof icon === 'string' && icon.length > 10) {
        photo = icon;
      }
      applyContact(name, phone, photo);
    } catch (err) {
      if (err?.name !== 'AbortError') {
        alert(t.contactNotSupported || 'Contacts could not be imported');
      }
    } finally {
      setImporting(false);
    }
  };

  // VCF File Handler
  const handleVCF = async (e) => {
    const file = e.target.files?.[0];
    if (!file || typeof readVCFFile !== 'function') return;
    setImporting(true);
    try {
      const importedList = await readVCFFile(file);
      if (!importedList || !importedList.length) {
        alert('VCF ගොනුව තුළ සබඳතා හමු නොවීය');
        return;
      }
      if (importedList.length === 1) {
        applyContact(
          importedList[0].name,
          importedList[0].phone,
          importedList[0].photoDataUrl
        );
      } else {
        setVcfContacts(importedList);
      }
    } catch {
      alert('VCF ගොනුව කියවීමේ දෝෂයක් පවතී');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handleVCFSel = useCallback(
    (c) => applyContact(c.name, c.phone, c.photoDataUrl),
    [applyContact]
  );

  // Add New Customer
  const handleAdd = async () => {
    const trimmedName = newName.trim();
    if (!trimmedName || !cleanUid) return;
    setAdding(true);
    try {
      const pk = typeof makePortalKey === 'function' ? makePortalKey(trimmedName) : `pk_${Date.now()}`;
      const nowIso = new Date().toISOString();
      const localId = `cust_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const cleanPhone = normalizePhone ? normalizePhone(newPhone) : newPhone.trim();

      let createdCustomer = {
        id: localId,
        uid: cleanUid,
        userId: cleanUid,
        tenantId: cleanUid,
        name: trimmedName,
        phone: cleanPhone,
        address: newAddress.trim(),
        currentBalance: 0,
        portalAccessKey: pk,
        profilePicture: newPhoto || '',
        photoURL: newPhoto || '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      // 1. Save to local Dexie IndexedDB (0% Firebase Quota on Free Tier)
      const custTable = getDexieTable(localDb, 'customers');
      if (custTable) {
        await custTable.put(createdCustomer);
        notifyDexieMutated('customers', { action: 'put', id: localId, data: createdCustomer });
      }

      // 2. Pro Tier Cloud Firestore Sync
      if (isPro) {
        try {
          const docRef = await addDoc(collection(db, 'customers'), {
            uid: cleanUid,
            userId: cleanUid,
            tenantId: cleanUid,
            name: trimmedName,
            phone: cleanPhone,
            address: newAddress.trim(),
            currentBalance: 0,
            profilePicture: newPhoto || '',
            photoURL: newPhoto || '',
            portalAccessKey: pk,
            createdAt: Timestamp.now(),
            updatedAt: Timestamp.now(),
          });

          if (docRef?.id) {
            const firestoreId = docRef.id;
            if (custTable) {
              await custTable.delete(localId);
              createdCustomer = { ...createdCustomer, id: firestoreId };
              await custTable.put(createdCustomer);
              notifyDexieMutated('customers', { action: 'sync', id: firestoreId });
            }
          }
        } catch (cloudErr) {
          console.warn('[CustomerPicker] Pro Firestore customer save error:', cloudErr);
        }
      }

      setCustomers((prev) => [
        ...prev.filter((c) => c.id !== localId && c.id !== createdCustomer.id),
        createdCustomer,
      ]);
      setSel(createdCustomer);
      onChange?.(createdCustomer.name);
      onCustomerData?.(createdCustomer);
      setAddMsg(t.customerAdded || 'පාරිභෝගිකයා සාර්ථකව එක් කරන ලදී!');
      setTimeout(() => setAddMsg(''), 2500);

      setNewName('');
      setNewPhone('');
      setNewAddress('');
      setNewPhoto('');
      setShowAdd(false);
      setOpen(false);
      setSc('');
    } catch (e) {
      alert(e.message || 'පාරිභෝගිකයා එක් කිරීමේදී දෝෂයක් සිදු විය');
    } finally {
      setAdding(false);
    }
  };

  const select = (c) => {
    setSel(c);
    onChange?.(c.name);
    onCustomerData?.(c);
    setOpen(false);
    setSc('');
    setShowAdd(false);
  };

  const clear = () => {
    setSel(null);
    onChange?.('');
    onCustomerData?.(null);
    setSc('');
  };

  const openAdd = () => {
    const isP = /^[\d+]/.test(sc.trim());
    if (isP) {
      setNewPhone(sc.trim());
      setNewName('');
    } else {
      setNewName(sc.trim());
      setNewPhone('');
    }
    setNewAddress('');
    setNewPhoto('');
    setShowAdd(true);
  };

  const AddForm = () => (
    <div
      style={{
        padding: 16,
        background: '#f0f9ff',
        borderTop: '2px solid #93c5fd',
        borderRadius: '0 0 12px 12px',
      }}
    >
      <div style={{ fontWeight: 800, fontSize: 13, color: '#1d4ed8', marginBottom: 10 }}>
        ➕ {t.addNewCustomer} {!isPro && <span style={{ fontSize: 11, color: '#64748b' }}>(PC Offline / Drive Mirror)</span>}
      </div>

      {newPhoto && (
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
          <div style={{ position: 'relative' }}>
            <img
              src={newPhoto}
              alt=""
              style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                objectFit: 'cover',
                border: '3px solid #3b82f6',
              }}
              onError={(e) => {
                e.target.style.display = 'none';
              }}
            />
            <button
              type="button"
              onClick={() => setNewPhoto('')}
              style={{
                position: 'absolute',
                top: -4,
                right: -4,
                width: 20,
                height: 20,
                borderRadius: '50%',
                border: 'none',
                background: '#dc2626',
                color: 'white',
                cursor: 'pointer',
                fontSize: 10,
              }}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={`${t.newCustomerName} *`}
          style={{ ...S?.inp, fontWeight: 600 }}
          autoFocus
        />
        <input
          value={newPhone}
          onChange={(e) => setNewPhone(e.target.value)}
          placeholder={t.newCustomerPhone}
          type="tel"
          inputMode="tel"
          style={S?.inp}
        />
        {newPhone && (
          <div style={{ fontSize: 11, color: '#2563eb', fontWeight: 600 }}>
            📱 {typeof displayPhone === 'function' ? displayPhone(newPhone) : newPhone}
          </div>
        )}
        <input
          value={newAddress}
          onChange={(e) => setNewAddress(e.target.value)}
          placeholder={t.newCustomerAddress}
          style={S?.inp}
        />

        <div style={{ display: 'flex', gap: 6 }}>
          {supportsNative && (
            <button
              type="button"
              onClick={handleNative}
              disabled={importing}
              style={{
                flex: 1,
                padding: '9px 12px',
                borderRadius: 8,
                border: '1px solid #c4b5fd',
                background: '#ede9fe',
                color: '#6d28d9',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: 12,
              }}
            >
              {importing ? '⏳' : '📇'} {t.importContacts}
            </button>
          )}
          <button
            type="button"
            onClick={() => vcfRef.current?.click()}
            disabled={importing}
            style={{
              flex: 1,
              padding: '9px 12px',
              borderRadius: 8,
              border: '1px solid #c4b5fd',
              background: '#ede9fe',
              color: '#6d28d9',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 12,
            }}
          >
            {importing ? '⏳' : '📁'} {t.importVCF}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <button
            type="button"
            onClick={handleAdd}
            disabled={adding || !newName.trim()}
            style={{
              flex: 1,
              padding: 11,
              borderRadius: 10,
              background: adding ? '#86efac' : '#16a34a',
              color: 'white',
              border: 'none',
              fontWeight: 900,
              cursor: adding || !newName.trim() ? 'not-allowed' : 'pointer',
              fontSize: 13,
            }}
          >
            {adding ? '⏳...' : `✅ ${t.addCustomer}`}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAdd(false);
              setNewName('');
              setNewPhone('');
              setNewAddress('');
              setNewPhoto('');
            }}
            style={{
              padding: '11px 16px',
              borderRadius: 10,
              background: '#f1f5f9',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 700,
              color: '#64748b',
            }}
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      {vcfContacts && (
        <ContactPickerModal
          contacts={vcfContacts}
          onSelect={handleVCFSel}
          onClose={() => setVcfContacts(null)}
        />
      )}
      <input
        type="file"
        ref={vcfRef}
        accept=".vcf,.vcard"
        style={{ display: 'none' }}
        onChange={handleVCF}
      />

      {value && sel ? (
        <div
          style={{
            padding: 12,
            background: '#f0fdf4',
            borderRadius: 12,
            border: '2px solid #86efac',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {sel.profilePicture || sel.photoURL ? (
                <img
                  src={sel.profilePicture || sel.photoURL}
                  alt=""
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    objectFit: 'cover',
                    border: '2px solid #10b981',
                  }}
                  onError={(e) => {
                    e.target.style.display = 'none';
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg,#10b981,#059669)',
                    color: 'white',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 900,
                    fontSize: 18,
                  }}
                >
                  {(sel.name || '?')[0]?.toUpperCase()}
                </div>
              )}
              <div>
                <div style={{ fontWeight: 800, fontSize: 14, color: '#166534' }}>
                  👤 {sel.name}
                </div>
                {sel.phone && (
                  <div style={{ fontSize: 11, color: '#64748b', marginTop: 1 }}>
                    📱 {typeof displayPhone === 'function' ? displayPhone(sel.phone) : sel.phone}
                  </div>
                )}
                {sel.portalAccessKey && typeof getPortalLink === 'function' && (
                  <a
                    href={getPortalLink(sel.portalAccessKey)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-block',
                      marginTop: 3,
                      fontSize: 10,
                      fontWeight: 700,
                      color: '#2563eb',
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      padding: '2px 8px',
                      borderRadius: 999,
                      textDecoration: 'none',
                    }}
                  >
                    {t.viewAccount} ↗
                  </a>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  background: (nn ? nn(sel.currentBalance) : Number(sel.currentBalance) || 0) > 0 ? '#fef2f2' : '#f0fdf4',
                  padding: '5px 10px',
                  borderRadius: 8,
                  border: `1px solid ${
                    (nn ? nn(sel.currentBalance) : Number(sel.currentBalance) || 0) > 0 ? '#fecaca' : '#bbf7d0'
                  }`,
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: 9,
                    color: (nn ? nn(sel.currentBalance) : Number(sel.currentBalance) || 0) > 0 ? '#dc2626' : '#16a34a',
                    fontWeight: 600,
                  }}
                >
                  {t.balance}
                </div>
                <div
                  style={{
                    fontWeight: 900,
                    color: (nn ? nn(sel.currentBalance) : Number(sel.currentBalance) || 0) > 0 ? '#dc2626' : '#16a34a',
                    fontSize: 13,
                  }}
                >
                  {(nn ? nn(sel.currentBalance) : Number(sel.currentBalance) || 0) > 0
                    ? `Rs.${fmt ? fmt(sel.currentBalance) : sel.currentBalance}`
                    : '✅ 0.00'}
                </div>
              </div>
              <button
                type="button"
                onClick={clear}
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#dc2626',
                  cursor: 'pointer',
                  fontSize: 14,
                  borderRadius: 8,
                  padding: '6px 10px',
                  fontWeight: 700,
                }}
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      ) : value ? (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: 10,
            background: '#f0fdf4',
            borderRadius: 10,
            border: '2px solid #86efac',
            alignItems: 'center',
          }}
        >
          <strong style={{ fontSize: 13 }}>👤 {value}</strong>
          <button
            type="button"
            onClick={clear}
            style={{
              background: 'none',
              border: 'none',
              color: '#dc2626',
              cursor: 'pointer',
              fontSize: 16,
              fontWeight: 700,
            }}
          >
            ✕
          </button>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 160 }}>
              <input
                value={sc}
                onChange={(e) => {
                  setSc(e.target.value);
                  setOpen(true);
                  setShowAdd(false);
                }}
                onFocus={() => setOpen(true)}
                placeholder={t.searchCustomer}
                style={{
                  width: '100%',
                  padding: '11px 14px 11px 36px',
                  borderRadius: 12,
                  border: '2px solid #3b82f6',
                  background: '#eff6ff',
                  boxSizing: 'border-box',
                  fontSize: 13,
                  fontWeight: 500,
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  fontSize: 14,
                  color: '#3b82f6',
                }}
              >
                🔍
              </span>
            </div>
            {supportsNative && (
              <button
                type="button"
                onClick={handleNative}
                disabled={importing}
                style={{
                  padding: '9px 12px',
                  background: importing
                    ? '#cbd5e1'
                    : 'linear-gradient(135deg,#6d28d9,#7c3aed)',
                  color: 'white',
                  border: 'none',
                  borderRadius: 10,
                  cursor: importing ? 'not-allowed' : 'pointer',
                  fontWeight: 700,
                  fontSize: 12,
                  whiteSpace: 'nowrap',
                }}
              >
                {importing ? '⏳' : '📇'} {t.importContacts}
              </button>
            )}
            <button
              type="button"
              onClick={() => vcfRef.current?.click()}
              disabled={importing}
              style={{
                padding: '9px 12px',
                background: importing ? '#cbd5e1' : '#ede9fe',
                color: importing ? '#64748b' : '#6d28d9',
                border: '1px solid #ddd6fe',
                borderRadius: 10,
                cursor: importing ? 'not-allowed' : 'pointer',
                fontWeight: 700,
                fontSize: 12,
                whiteSpace: 'nowrap',
              }}
            >
              {importing ? '⏳' : '📁'} {t.importVCF}
            </button>
          </div>
          {addMsg && (
            <div
              style={{
                padding: 8,
                background: '#dcfce7',
                borderRadius: 8,
                color: '#16a34a',
                fontWeight: 700,
                fontSize: 12,
                textAlign: 'center',
                marginTop: 6,
              }}
            >
              {addMsg}
            </div>
          )}
        </>
      )}

      {open && !value && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            background: 'white',
            border: '1px solid #e2e8f0',
            borderRadius: 12,
            boxShadow: '0 12px 40px rgba(0,0,0,0.15)',
            zIndex: 200,
            maxHeight: 380,
            overflowY: 'auto',
            marginTop: 4,
          }}
        >
          {filtered.map((c) => {
            const bal = nn ? nn(c.currentBalance) : Number(c.currentBalance) || 0;
            return (
              <div
                key={c.id}
                onClick={() => select(c)}
                style={{
                  padding: '10px 14px',
                  borderBottom: '1px solid #f1f5f9',
                  cursor: 'pointer',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#f0f9ff')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'white')}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {c.profilePicture || c.photoURL ? (
                    <img
                      src={c.profilePicture || c.photoURL}
                      alt=""
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        objectFit: 'cover',
                        border: '2px solid #10b981',
                      }}
                      onError={(e) => {
                        e.target.style.display = 'none';
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        background: '#667eea',
                        color: 'white',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: 13,
                      }}
                    >
                      {(c.name || '?')[0]?.toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13, color: '#1e293b' }}>
                      👤 {c.name}
                    </div>
                    {c.phone && (
                      <div style={{ fontSize: 11, color: '#64748b', marginTop: 1 }}>
                        📱 {typeof displayPhone === 'function' ? displayPhone(c.phone) : c.phone}
                      </div>
                    )}
                  </div>
                </div>

                {bal > 0 ? (
                  <div
                    style={{
                      background: '#fef2f2',
                      padding: '3px 8px',
                      borderRadius: 6,
                      fontWeight: 800,
                      color: '#dc2626',
                      fontSize: 11,
                      border: '1px solid #fecaca',
                    }}
                  >
                    Rs.{fmt ? fmt(bal) : bal}
                  </div>
                ) : (
                  <div
                    style={{
                      background: '#f0fdf4',
                      padding: '3px 6px',
                      borderRadius: 6,
                      fontWeight: 700,
                      color: '#16a34a',
                      fontSize: 10,
                    }}
                  >
                    ✅ 0.00
                  </div>
                )}
              </div>
            );
          })}

          {!filtered.length && sc.trim() && (
            <div
              style={{
                padding: 16,
                textAlign: 'center',
                color: '#94a3b8',
                fontSize: 12,
              }}
            >
              😕 {t.noResults}
            </div>
          )}

          {!showAdd && (
            <div
              onClick={openAdd}
              style={{
                padding: 12,
                textAlign: 'center',
                cursor: 'pointer',
                background: '#f0f9ff',
                color: '#2563eb',
                fontWeight: 800,
                fontSize: 13,
                borderTop: '2px dashed #bfdbfe',
                borderRadius: '0 0 12px 12px',
              }}
            >
              ➕ {t.addNewCustomer}
            </div>
          )}
          {showAdd && <AddForm />}
        </div>
      )}

      {showAdd && !open && (
        <div style={{ marginTop: 8 }}>
          <AddForm />
        </div>
      )}
    </div>
  );
}
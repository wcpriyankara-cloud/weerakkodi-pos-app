'use client';

import React, { useState, useEffect, useMemo, useCallback, memo } from 'react';
import {
  X,
  Search,
  UserPlus,
  Phone,
  User,
  Check,
  Building,
  Truck,
  Briefcase,
  Users,
  AlertCircle,
} from 'lucide-react';
import rawDexieDb from '@/lib/dexieDb';
import { auth, firestore } from '@/firebaseConfig';
import { collection, addDoc, Timestamp } from 'firebase/firestore';
import { displayPhone } from './utils';

const SUPER_ADMIN_EMAIL = 'wcpriyankara@gmail.com';

// Resilient Dexie instance
const localDb = rawDexieDb?.db || rawDexieDb;

const getDexieTable = (dbInstance, tableName) => {
  const target = dbInstance?.db || dbInstance || localDb;
  if (!target) return null;
  try {
    if (target[tableName]) return target[tableName];
    if (typeof target.table === 'function') return target.table(tableName);
  } catch {
    return null;
  }
  return null;
};

const notifyDexieMutated = (tableName, detail = {}) => {
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('dexie-data-mutated', {
          detail: { table: tableName, timestamp: Date.now(), ...detail },
        })
      );
    } catch (err) {
      console.warn('[ContactPickerModal] Mutation dispatch warning:', err);
    }
  }
};

const ContactPickerModal = memo(({ contacts: propContacts = [], onSelect, onClose }) => {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'customer' | 'supplier' | 'worker'
  const [localContacts, setLocalContacts] = useState([]);
  const [isLoadingLocal, setIsLoadingLocal] = useState(false);

  // New Contact Inline Form State
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newType, setNewType] = useState('customer'); // 'customer' | 'supplier' | 'worker' | 'driver'
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Fallback: If prop contacts is empty, load from Dexie local database (0% Firebase Quota)
  useEffect(() => {
    if (propContacts && propContacts.length > 0) {
      setLocalContacts(propContacts);
      return;
    }

    let isMounted = true;
    const fetchLocal = async () => {
      setIsLoadingLocal(true);
      try {
        const table =
          getDexieTable(localDb, 'contacts') ||
          getDexieTable(localDb, 'customers') ||
          getDexieTable(localDb, 'suppliers');

        if (table) {
          const list = await table.toArray();
          if (isMounted && Array.isArray(list) && list.length > 0) {
            setLocalContacts(list);
          }
        }
      } catch (e) {
        console.warn('[ContactPickerModal] Could not fetch fallback contacts:', e);
      } finally {
        if (isMounted) setIsLoadingLocal(false);
      }
    };

    fetchLocal();
    return () => {
      isMounted = false;
    };
  }, [propContacts]);

  // Combined contacts list
  const activeList = useMemo(() => {
    if (propContacts && propContacts.length > 0) return propContacts;
    return localContacts;
  }, [propContacts, localContacts]);

  // Filtered contacts based on search query and category tabs
  const filtered = useMemo(() => {
    let list = activeList;

    // Type filter
    if (activeTab !== 'all') {
      list = list.filter((c) => {
        const type = (c.type || c.category || c.role || '').toLowerCase();
        if (activeTab === 'customer') return type.includes('cust') || !type;
        if (activeTab === 'supplier') return type.includes('supp');
        if (activeTab === 'worker') return type.includes('work') || type.includes('oper') || type.includes('driv');
        return true;
      });
    }

    // Search query filter
    const query = search.trim().toLowerCase();
    if (!query) return list;

    return list.filter((c) => {
      const name = (c.name || '').toLowerCase();
      const phone = (c.phone || '').toString();
      const vehicle = (c.vehicleNumber || c.vehicleNo || '').toLowerCase();
      return name.includes(query) || phone.includes(query) || vehicle.includes(query);
    });
  }, [activeList, search, activeTab]);

  // Handle Quick Inline Contact Creation
  const handleSaveNewContact = useCallback(async (e) => {
    e?.preventDefault?.();
    const trimmedName = newName.trim();
    if (!trimmedName) {
      setFormError('කරුණාකර නම ඇතුළත් කරන්න (Name is required)');
      return;
    }

    setIsSaving(true);
    setFormError('');

    try {
      const user = auth?.currentUser;
      const uid = user?.uid || 'guest';
      const userEmail = (user?.email || '').toLowerCase().trim();
      const isSuperAdmin = userEmail === SUPER_ADMIN_EMAIL.toLowerCase();

      const newId = `ct_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const nowIso = new Date().toISOString();

      const newContactObj = {
        id: newId,
        uid,
        tenantId: uid,
        name: trimmedName,
        phone: newPhone.trim(),
        type: newType,
        category: newType,
        role: newType,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      // 1. Save to Dexie Local DB (0% Firebase Quota)
      const contactsTable =
        getDexieTable(localDb, 'contacts') ||
        getDexieTable(localDb, 'customers');

      if (contactsTable) {
        await contactsTable.put(newContactObj);
        notifyDexieMutated('contacts', { action: 'put', id: newId, data: newContactObj });
      }

      // 2. Pro tier cloud mirror
      if (isSuperAdmin && firestore) {
        try {
          await addDoc(collection(firestore, `users/${uid}/contacts`), {
            ...newContactObj,
            localId: newId,
            timestamp: Timestamp.now(),
          });
        } catch (cErr) {
          console.warn('[ContactPickerModal] Cloud contact write skipped:', cErr);
        }
      }

      // Update local state list
      setLocalContacts((prev) => [newContactObj, ...prev]);

      // Automatically select and close
      if (typeof onSelect === 'function') {
        onSelect(newContactObj);
      }
      if (typeof onClose === 'function') {
        onClose();
      }
    } catch (err) {
      console.error('[ContactPickerModal] Save contact error:', err);
      setFormError('සුරැකීමට නොහැකි විය: ' + (err.message || 'Unknown error'));
      setIsSaving(false);
    }
  }, [newName, newPhone, newType, onSelect, onClose]);

  // Safe phone display formatter
  const formatPhone = (phone) => {
    if (!phone) return '';
    if (typeof displayPhone === 'function') return displayPhone(phone);
    return phone;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden border border-slate-200">
        
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-600 rounded-lg">
              <Users className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight leading-snug">
                {isAddingNew ? 'නව සම්බන්ධතාවක් එක් කරන්න' : 'සම්බන්ධතාව තෝරන්න'}
              </h3>
              <p className="text-xs text-slate-400">
                {isAddingNew ? 'Quick Add New Contact' : 'Select Contact / Customer / Supplier'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Area */}
        {isAddingNew ? (
          /* Inline New Contact Form */
          <form onSubmit={handleSaveNewContact} className="p-5 flex-1 overflow-y-auto space-y-4 text-xs">
            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                සම්පූර්ණ නම (Full Name) *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="උදා: ඩී. එම්. පෙරේරා / Nimal Perera"
                className="w-full px-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800 transition"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                දුරකථන අංකය (Phone Number)
              </label>
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="077 123 4567"
                className="w-full px-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800 transition"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                වර්ගය (Contact Type)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'customer', label: 'පාරිභෝගිකයා (Customer)', icon: User },
                  { id: 'supplier', label: 'සැපයුම්කරු (Supplier)', icon: Building },
                  { id: 'worker', label: 'සේවකයා (Operator/Worker)', icon: Briefcase },
                  { id: 'driver', label: 'රියදුරු (Driver)', icon: Truck },
                ].map((item) => {
                  const Icon = item.icon;
                  const selected = newType === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setNewType(item.id)}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-left transition font-medium ${
                        selected
                          ? 'bg-blue-50 border-blue-500 text-blue-700 font-bold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${selected ? 'text-blue-600' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsAddingNew(false);
                  setFormError('');
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold transition text-center"
              >
                ආපසු (Cancel)
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow transition flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                {isSaving ? 'සුරකිමින්...' : 'සුරකින්න (Save & Select)'}
              </button>
            </div>
          </form>
        ) : (
          /* Contact Picker List View */
          <div className="flex-1 flex flex-col min-h-0">
            {/* Search Bar & Add Button */}
            <div className="p-3.5 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="නම හෝ දුරකථන අංකය සොයන්න..."
                  className="w-full pl-9 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsAddingNew(true);
                  setNewName(search);
                }}
                className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition shrink-0"
                title="නව සම්බන්ධතාවක් එක් කරන්න"
              >
                <UserPlus className="w-4 h-4" />
                <span>අලුත්</span>
              </button>
            </div>

            {/* Category Tabs */}
            <div className="flex px-3 pt-2 gap-1.5 border-b border-slate-100 bg-white text-[11px] font-semibold text-slate-500">
              {[
                { id: 'all', label: 'සියල්ල (All)' },
                { id: 'customer', label: 'ගනුදෙනුකරුවන්' },
                { id: 'supplier', label: 'සැපයුම්කරුවන්' },
                { id: 'worker', label: 'සේවක/රියදුරු' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`pb-2 px-2.5 border-b-2 transition ${
                    activeTab === tab.id
                      ? 'border-blue-600 text-blue-600 font-bold'
                      : 'border-transparent hover:text-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Scrollable List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {isLoadingLocal ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  සම්බන්ධතා පූරණය වෙමින් පවතී...
                </div>
              ) : filtered.length === 0 ? (
                <div className="py-12 px-4 text-center">
                  <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400 mb-2">
                    <Users className="w-6 h-6" />
                  </div>
                  <p className="text-xs font-bold text-slate-600">ගැලපෙන සබඳතා හමු නොවීය</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {search ? `"${search}" සෙවුමට කිසිවක් නැත` : 'සබඳතා ලැයිස්තුව හිස්ව ඇත'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingNew(true);
                      setNewName(search);
                    }}
                    className="mt-3 px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>&quot;{search || 'අලුත් නමක්'}&quot; ලෙස එක් කරන්න</span>
                  </button>
                </div>
              ) : (
                filtered.map((c, i) => {
                  const initial = (c.name || '?')[0]?.toUpperCase() || '?';
                  const roleType = (c.type || c.category || c.role || '').toLowerCase();
                  let roleBadge = null;

                  if (roleType.includes('supp')) {
                    roleBadge = (
                      <span className="px-1.5 py-0.5 bg-amber-50 text-amber-700 rounded text-[10px] font-bold">
                        සැපයුම්කරු
                      </span>
                    );
                  } else if (roleType.includes('work') || roleType.includes('oper')) {
                    roleBadge = (
                      <span className="px-1.5 py-0.5 bg-purple-50 text-purple-700 rounded text-[10px] font-bold">
                        සේවක
                      </span>
                    );
                  } else if (roleType.includes('driv')) {
                    roleBadge = (
                      <span className="px-1.5 py-0.5 bg-emerald-50 text-emerald-700 rounded text-[10px] font-bold">
                        රියදුරු
                      </span>
                    );
                  }

                  return (
                    <div
                      key={c.id || i}
                      onClick={() => {
                        if (typeof onSelect === 'function') onSelect(c);
                        if (typeof onClose === 'function') onClose();
                      }}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-blue-50/80 cursor-pointer transition group"
                    >
                      {c.photoDataUrl || c.avatar ? (
                        <img
                          src={c.photoDataUrl || c.avatar}
                          alt=""
                          className="w-10 h-10 rounded-full object-cover border border-blue-200 shrink-0"
                          onError={(e) => {
                            e.target.style.display = 'none';
                          }}
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-black text-sm shrink-0 shadow-sm">
                          {initial}
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-xs text-slate-800 truncate group-hover:text-blue-700 transition">
                            {c.name}
                          </span>
                          {roleBadge}
                        </div>

                        <div className="flex items-center gap-3 mt-0.5 text-[11px] text-slate-500">
                          {c.phone && (
                            <span className="flex items-center gap-1">
                              <Phone className="w-3 h-3 text-slate-400" />
                              {formatPhone(c.phone)}
                            </span>
                          )}
                          {(c.vehicleNumber || c.vehicleNo) && (
                            <span className="flex items-center gap-1 text-slate-600 font-mono">
                              <Truck className="w-3 h-3 text-slate-400" />
                              {c.vehicleNumber || c.vehicleNo}
                            </span>
                          )}
                        </div>
                      </div>

                      <span className="text-slate-300 group-hover:text-blue-600 font-bold transition text-xs">
                        ➜
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Summary */}
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
              <span>සම්බන්ධතා {filtered.length} ක් හමු විය</span>
              <button
                type="button"
                onClick={() => {
                  setIsAddingNew(true);
                  setNewName('');
                }}
                className="text-blue-600 hover:text-blue-800 font-bold transition"
              >
                + නව සම්බන්ධතාවක්
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
});

ContactPickerModal.displayName = 'ContactPickerModal';
export default ContactPickerModal;
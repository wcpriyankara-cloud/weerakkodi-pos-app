'use client';

/**
 * Weerakkodi POS - ItemFormPage v6.3 (Zero-Crash & Quota-Exhausted Safe Edition)
 * - Safe isSuperAdmin check with inline fallback
 * - Firestore Quota-Exceeded protection (Auto-fallback to Dexie & Disk Master JSON)
 * - ErrorBoundary + Suspense Protected
 */

import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Package, DollarSign, Layers, Shield, Image as ImageIcon,
  Settings, Save, ArrowLeft, Trash2, Plus, X, Upload,
  AlertCircle, CheckCircle, RefreshCw, Barcode, Eye, FileText, Lock
} from 'lucide-react';

import { localDb, ensureDbOpen } from '@/lib/localDb';
import * as PlanManagerModule from '@/lib/planManager';

// Safe Super Admin helper (Never crashes even if bundle fails)
const isSuperAdminSafe = (userOrEmail) => {
  try {
    if (typeof PlanManagerModule?.isSuperAdmin === 'function') {
      return PlanManagerModule.isSuperAdmin(userOrEmail);
    }
  } catch (_) {}
  const emailStr = typeof userOrEmail === 'object' ? (userOrEmail?.email || '') : String(userOrEmail || '');
  return emailStr.trim().toLowerCase() === 'wcpriyankara@gmail.com';
};

// Safe Single JSON Backup
const safeAutoSaveSingleJson = async (userId, userEmail) => {
  try {
    const jsonModule = await import('@/lib/universalJsonStore');
    if (jsonModule && typeof jsonModule.autoSaveSingleJson === 'function') {
      await jsonModule.autoSaveSingleJson(userId, userEmail);
    }
  } catch (_) {}
};

// Safe image compression
const compressImageBase64 = (file, maxWidth = 800, quality = 0.7) => {
  return new Promise((resolve) => {
    if (!file) return resolve('');
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let w = img.width;
          let h = img.height;
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (_) {
          resolve(e.target.result);
        }
      };
      img.onerror = () => resolve(e.target.result);
      img.src = e.target.result;
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
};

const INITIAL_FORM = {
  itemCode: '',
  barcode: '',
  sinhalaName: '',
  englishName: '',
  category: 'General',
  unit: 'PCS',
  costPrice: 0,
  sellingPrice: 0,
  wholesalePrice: 0,
  minSellingPrice: 0,
  mrp: 0,
  currentStock: 0,
  minStockLevel: 5,
  maxStockLevel: 100,
  reorderPoint: 10,
  location: '',
  hasWarranty: false,
  warrantyPeriod: 0,
  warrantyUnit: 'Months',
  hasSerial: false,
  isService: false,
  taxRate: 0,
  isActive: true,
  notes: '',
  images: [],
  brand: '',
  model: ''
};

class ItemFormErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error('ItemForm Error Boundary caught:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
          <div className="bg-slate-900 border border-red-500/50 rounded-2xl p-8 max-w-lg w-full text-center shadow-2xl">
            <div className="w-16 h-16 bg-red-500/10 text-red-400 rounded-full flex items-center justify-center mx-auto mb-4">
              <AlertCircle size={32} />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">භාණ්ඩ Form එකෙහි දෝෂයක් හඳුනා ගැනිණි</h2>
            <p className="text-sm text-slate-400 mb-6 font-mono text-left bg-slate-950 p-4 rounded-lg overflow-x-auto">
              {String(this.state.error?.message || this.state.error || 'නොදන්නා දෝෂයකි')}
            </p>
            <div className="flex gap-4 justify-center">
              <button
                onClick={() => window.location.reload()}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-medium transition"
              >
                නැවත උත්සාහ කරන්න (Reload)
              </button>
              <button
                onClick={() => { window.location.href = '/items'; }}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl font-medium transition"
              >
                භාණ්ඩ ලැයිස්තුවට
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ItemFormContent({ mode = 'new', itemId = null, id = null, onSuccess, onCancel }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const resolvedItemId = itemId || id || searchParams?.get('id') || '';
  const isEdit = mode === 'edit' || Boolean(resolvedItemId);

  const [activeTab, setActiveTab] = useState('basic');
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(isEdit);
  const [notification, setNotification] = useState(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [isCloudUser, setIsCloudUser] = useState(false);
  const fileInputRef = useRef(null);

  // User auth extraction
  useEffect(() => {
    let unsubscribe = () => {};
    const initAuth = async () => {
      try {
        const { auth } = await import('@/lib/firebase');
        const { onAuthStateChanged } = await import('firebase/auth');
        unsubscribe = onAuthStateChanged(auth, async (user) => {
          if (user) {
            setCurrentUser(user);
            const isSuper = isSuperAdminSafe(user.email);
            setIsCloudUser(isSuper);
          } else {
            try {
              const cached = localStorage.getItem('weerakkodi_pos_user');
              if (cached) {
                const u = JSON.parse(cached);
                setCurrentUser(u);
                setIsCloudUser(isSuperAdminSafe(u.email));
              }
            } catch (_) {}
          }
        });
      } catch (_) {
        try {
          const cached = localStorage.getItem('weerakkodi_pos_user');
          if (cached) {
            const u = JSON.parse(cached);
            setCurrentUser(u);
            setIsCloudUser(isSuperAdminSafe(u.email));
          }
        } catch (_) {}
      }
    };
    initAuth();
    return () => unsubscribe();
  }, []);

  const showNotification = (msg, type = 'info') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 4000);
  };

  // Generate Item Code for new items
  const generateNewCode = useCallback(async () => {
    try {
      await ensureDbOpen();
      const count = await localDb.items.count();
      const nextNum = (count + 1).toString().padStart(4, '0');
      return `ITM-${nextNum}`;
    } catch (_) {
      return `ITM-${Date.now().toString().slice(-4)}`;
    }
  }, []);

  // Fetch Item data if Edit mode
  useEffect(() => {
    if (!isEdit || !resolvedItemId) {
      if (!isEdit) {
        generateNewCode().then(code => {
          setFormData(prev => ({ ...prev, itemCode: code, barcode: code }));
        });
      }
      setFetching(false);
      return;
    }

    let isMounted = true;
    const loadItem = async () => {
      setFetching(true);
      try {
        await ensureDbOpen();
        let item = await localDb.items.get(resolvedItemId);
        if (!item) {
          item = await localDb.items.where('id').equals(resolvedItemId).first();
        }
        if (!item) {
          item = await localDb.items.where('itemCode').equals(resolvedItemId).first();
        }

        if (item && isMounted) {
          setFormData({ ...INITIAL_FORM, ...item });
          setFetching(false);
          return;
        }

        // Try Firestore if not in Dexie and user is Cloud enabled
        if (currentUser && isCloudUser) {
          try {
            const { db } = await import('@/lib/firebase');
            const { doc, getDoc } = await import('firebase/firestore');
            const snap = await getDoc(doc(db, 'items', resolvedItemId));
            if (snap.exists() && isMounted) {
              const cloudData = { id: snap.id, ...snap.data() };
              setFormData({ ...INITIAL_FORM, ...cloudData });
              await localDb.items.put(cloudData);
            }
          } catch (cloudErr) {
            console.warn('Firestore load failed (quota or offline):', cloudErr?.message);
          }
        }
      } catch (err) {
        console.error('Error loading item:', err);
      } finally {
        if (isMounted) setFetching(false);
      }
    };

    loadItem();
    return () => { isMounted = false; };
  }, [isEdit, resolvedItemId, currentUser, isCloudUser, generateNewCode]);

  const handleChange = (field, val) => {
    setFormData(prev => ({ ...prev, [field]: val }));
  };

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    showNotification('පින්තූර සකස් කරමින් පවතී...', 'info');
    const compressedList = [];
    for (const file of files) {
      const base64 = await compressImageBase64(file, 800, 0.7);
      if (base64) compressedList.push(base64);
    }

    setFormData(prev => ({
      ...prev,
      images: [...(prev.images || []), ...compressedList]
    }));
    showNotification('පින්තූර සාර්ථකව එක් විය!', 'success');
  };

  const removeImage = (index) => {
    setFormData(prev => ({
      ...prev,
      images: (prev.images || []).filter((_, i) => i !== index)
    }));
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    if (!formData.sinhalaName && !formData.englishName) {
      showNotification('කරුණාකර භාණ්ඩයේ නම ඇතුළත් කරන්න!', 'error');
      setActiveTab('basic');
      return;
    }

    setLoading(true);
    const userId = currentUser?.uid || 'offline_master_user';
    const userEmail = currentUser?.email || 'offline@weerakkodi.lk';
    const now = new Date().toISOString();

    const finalId = resolvedItemId || formData.id || `itm_${Date.now()}`;
    const payload = {
      ...formData,
      id: finalId,
      costPrice: parseFloat(formData.costPrice) || 0,
      sellingPrice: parseFloat(formData.sellingPrice) || 0,
      wholesalePrice: parseFloat(formData.wholesalePrice) || 0,
      minSellingPrice: parseFloat(formData.minSellingPrice) || 0,
      mrp: parseFloat(formData.mrp) || 0,
      currentStock: parseFloat(formData.currentStock) || 0,
      minStockLevel: parseFloat(formData.minStockLevel) || 0,
      maxStockLevel: parseFloat(formData.maxStockLevel) || 0,
      reorderPoint: parseFloat(formData.reorderPoint) || 0,
      warrantyPeriod: parseInt(formData.warrantyPeriod) || 0,
      userId: userId,
      userEmail: userEmail,
      updatedAt: now,
      createdAt: formData.createdAt || now,
      syncStatus: 'synced_local'
    };

    try {
      // 1. Local Dexie Database Save (Always Guaranteed & 100% Free)
      await ensureDbOpen();
      await localDb.items.put(payload);

      // 2. Hard Disk Master JSON Save
      await safeAutoSaveSingleJson(userId, userEmail);

      // 3. Cloud Sync (Only for Super Admin/Pro without crashing on Quota Limit)
      if (isCloudUser) {
        try {
          const { db } = await import('@/lib/firebase');
          const { doc, setDoc } = await import('firebase/firestore');
          await setDoc(doc(db, 'items', finalId), payload, { merge: true });
        } catch (cloudErr) {
          console.warn('Cloud Sync Skipped (Quota Exceeded or Offline):', cloudErr?.message);
        }
      }

      showNotification('භාණ්ඩය සාර්ථකව සුරැකිණි! ✅', 'success');
      setTimeout(() => {
        if (typeof onSuccess === 'function') onSuccess();
        else router.push('/items');
      }, 700);

    } catch (saveErr) {
      console.error('Save failed:', saveErr);
      showNotification('සුරැකීමේදී දෝෂයක් මතු විය: ' + saveErr.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!resolvedItemId) return;
    if (!confirm('මෙම භාණ්ඩය සම්පූර්ණයෙන්ම ඉවත් කිරීමට ඔබට සහතිකද?')) return;

    setLoading(true);
    try {
      await ensureDbOpen();
      await localDb.items.delete(resolvedItemId);

      const userId = currentUser?.uid || 'offline_master_user';
      const userEmail = currentUser?.email || 'offline@weerakkodi.lk';
      await safeAutoSaveSingleJson(userId, userEmail);

      if (isCloudUser) {
        try {
          const { db } = await import('@/lib/firebase');
          const { doc, deleteDoc } = await import('firebase/firestore');
          await deleteDoc(doc(db, 'items', resolvedItemId));
        } catch (_) {}
      }

      showNotification('භාණ්ඩය සාර්ථකව ඉවත් කෙරිණි!', 'success');
      setTimeout(() => {
        if (typeof onSuccess === 'function') onSuccess();
        else router.push('/items');
      }, 700);
    } catch (delErr) {
      showNotification('ඉවත් කිරීම අසාර්ථකයි: ' + delErr.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  if (fetching) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 bg-slate-900 border border-slate-800 px-6 py-4 rounded-2xl shadow-xl">
          <RefreshCw className="animate-spin text-blue-500" size={24} />
          <span className="font-medium">භාණ්ඩ විස්තර Local Database එකෙන් ලබා ගනිමින් පවතී...</span>
        </div>
      </div>
    );
  }

  const tabs = [
    { id: 'basic', label: 'මූලික විස්තර', icon: Package },
    { id: 'pricing', label: 'මිල ගණන්', icon: DollarSign },
    { id: 'stock', label: 'තොග පාලනය', icon: Layers },
    { id: 'warranty', label: 'වගකීම් සහ සීරියල්', icon: Shield },
    { id: 'images', label: 'පින්තූර', icon: ImageIcon },
    { id: 'advanced', label: 'අතිරේක විස්තර', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-6 pb-24">
      {/* Toast Notification */}
      {notification && (
        <div className={`fixed top-5 right-5 z-50 flex items-center gap-2 px-5 py-3 rounded-xl shadow-2xl border transition-all animate-bounce ${
          notification.type === 'error'
            ? 'bg-red-950 border-red-500 text-red-200'
            : notification.type === 'success'
            ? 'bg-emerald-950 border-emerald-500 text-emerald-200'
            : 'bg-blue-950 border-blue-500 text-blue-200'
        }`}>
          {notification.type === 'error' ? <AlertCircle size={20} /> : <CheckCircle size={20} />}
          <span className="font-medium text-sm">{notification.msg}</span>
        </div>
      )}

      {/* Header */}
      <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <button
            onClick={() => onCancel ? onCancel() : router.push('/items')}
            className="p-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-xl text-slate-300 transition"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-white flex items-center gap-2">
              {isEdit ? '✏️ භාණ්ඩ සංස්කරණය (Edit Item)' : '➕ නව භාණ්ඩ ලියාපදිංචිය (Add New Item)'}
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              100% Offline PC Master JSON + Dexie ආරක්ෂිතයි (Zero Quota Loss)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isEdit && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={loading}
              className="px-4 py-2.5 bg-red-950/60 hover:bg-red-900 border border-red-800/80 text-red-300 rounded-xl flex items-center gap-2 transition text-sm font-medium"
            >
              <Trash2 size={16} /> ඉවත් කරන්න
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={loading}
            className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl flex items-center gap-2 shadow-lg shadow-emerald-900/30 transition text-sm font-bold"
          >
            {loading ? <RefreshCw className="animate-spin" size={16} /> : <Save size={16} />}
            {isEdit ? 'වෙනස්කම් සුරකින්න (Save)' : 'භාණ්ඩය ඇතුළත් කරන්න (Save)'}
          </button>
        </div>
      </div>

      {/* Form Container */}
      <div className="max-w-6xl mx-auto bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        {/* Navigation Tabs */}
        <div className="flex overflow-x-auto border-b border-slate-800 bg-slate-950/50 p-2 gap-1.5 scrollbar-thin">
          {tabs.map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs md:text-sm font-medium transition whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-md'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                }`}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        <div className="p-6">
          {/* TAB 1: BASIC DETAILS */}
          {activeTab === 'basic' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">භාණ්ඩ කේතය (Item Code) *</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={formData.itemCode}
                    onChange={(e) => handleChange('itemCode', e.target.value)}
                    placeholder="ITM-0001"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-mono text-sm focus:border-blue-500 focus:outline-none"
                  />
                  {!isEdit && (
                    <button
                      type="button"
                      onClick={async () => {
                        const c = await generateNewCode();
                        handleChange('itemCode', c);
                        if (!formData.barcode) handleChange('barcode', c);
                      }}
                      className="px-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl text-xs text-blue-400 font-medium"
                    >
                      Auto
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">බාර්කෝඩ් (Barcode)</label>
                <div className="relative">
                  <input
                    type="text"
                    value={formData.barcode}
                    onChange={(e) => handleChange('barcode', e.target.value)}
                    placeholder="ස්කෑන් කරන්න හෝ ටයිප් කරන්න"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-10 pr-4 py-2.5 text-white font-mono text-sm focus:border-blue-500 focus:outline-none"
                  />
                  <Barcode className="absolute left-3 top-3 text-slate-500" size={18} />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">භාණ්ඩයේ නම (සිංහලෙන්) *</label>
                <input
                  type="text"
                  value={formData.sinhalaName}
                  onChange={(e) => handleChange('sinhalaName', e.target.value)}
                  placeholder="උදා: රතු කැකුළු සහල් 1kg"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Item Name (English / Receipt Name)</label>
                <input
                  type="text"
                  value={formData.englishName}
                  onChange={(e) => handleChange('englishName', e.target.value)}
                  placeholder="e.g. Red Raw Rice 1kg"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">කාණ්ඩය (Category)</label>
                <input
                  type="text"
                  value={formData.category}
                  onChange={(e) => handleChange('category', e.target.value)}
                  placeholder="General, Grocery, Electronics..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">මිනුම් ඒකකය (Unit of Measure)</label>
                <select
                  value={formData.unit}
                  onChange={(e) => handleChange('unit', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm focus:border-blue-500 focus:outline-none"
                >
                  <option value="PCS">PCS (කෑලි/Numbers)</option>
                  <option value="KG">KG (කිලෝග්‍රෑම්)</option>
                  <option value="G">G (ග්‍රෑම්)</option>
                  <option value="L">L (ලීටර්)</option>
                  <option value="ML">ML (මිලිලීටර්)</option>
                  <option value="M">M (මීටර්)</option>
                  <option value="BOX">BOX (පෙට්ටි)</option>
                  <option value="PACK">PACK (පැකට්)</option>
                  <option value="SET">SET (කට්ටල)</option>
                </select>
              </div>
            </div>
          )}

          {/* TAB 2: PRICING */}
          {activeTab === 'pricing' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">ගැනුම් මිල / වියදම (Cost Price Rs.)</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.costPrice}
                  onChange={(e) => handleChange('costPrice', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-emerald-400 font-bold font-mono text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">විකුණුම් මිල (Selling Price Rs.) *</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.sellingPrice}
                  onChange={(e) => handleChange('sellingPrice', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-blue-400 font-bold font-mono text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">තොග මිල (Wholesale Price Rs.)</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.wholesalePrice}
                  onChange={(e) => handleChange('wholesalePrice', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-mono text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">අවම විකිණුම් සීමාව (Min Selling Price Rs.)</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.minSellingPrice}
                  onChange={(e) => handleChange('minSellingPrice', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-mono text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">ලේබල් මිල (MRP Price Rs.)</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.mrp}
                  onChange={(e) => handleChange('mrp', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-mono text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">බදු ප්‍රතිශතය (Tax %)</label>
                <input
                  type="number"
                  step="0.1"
                  value={formData.taxRate}
                  onChange={(e) => handleChange('taxRate', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-mono text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* TAB 3: STOCK MANAGEMENT */}
          {activeTab === 'stock' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">වත්මන් තොගය (Current Stock)</label>
                <input
                  type="number"
                  step="1"
                  value={formData.currentStock}
                  onChange={(e) => handleChange('currentStock', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-amber-400 font-bold font-mono text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">නැවත ඇණවුම් මට්ටම (Reorder Point)</label>
                <input
                  type="number"
                  step="1"
                  value={formData.reorderPoint}
                  onChange={(e) => handleChange('reorderPoint', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-mono text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">අවම තොග සීමාව (Min Stock Alert)</label>
                <input
                  type="number"
                  step="1"
                  value={formData.minStockLevel}
                  onChange={(e) => handleChange('minStockLevel', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-mono text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">තබා ඇති රාක්කය / ස්ථානය (Rack Location)</label>
                <input
                  type="text"
                  value={formData.location}
                  onChange={(e) => handleChange('location', e.target.value)}
                  placeholder="Rack A-12, Shelf 3..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* TAB 4: WARRANTY & SERIAL */}
          {activeTab === 'warranty' && (
            <div className="space-y-6">
              <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between">
                <div>
                  <h4 className="font-semibold text-white text-sm">වගකීම් කාලය (Warranty Management)</h4>
                  <p className="text-xs text-slate-400">මෙම භාණ්ඩයට පාරිභෝගික වගකීම් සහතිකයක් ලබා දෙන්නේද?</p>
                </div>
                <input
                  type="checkbox"
                  checked={formData.hasWarranty}
                  onChange={(e) => handleChange('hasWarranty', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>

              {formData.hasWarranty && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-950/60 border border-slate-800 rounded-xl">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">කාල සීමාව (Period)</label>
                    <input
                      type="number"
                      value={formData.warrantyPeriod}
                      onChange={(e) => handleChange('warrantyPeriod', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">ඒකකය (Unit)</label>
                    <select
                      value={formData.warrantyUnit}
                      onChange={(e) => handleChange('warrantyUnit', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm"
                    >
                      <option value="Days">දින (Days)</option>
                      <option value="Months">මාස (Months)</option>
                      <option value="Years">වසර (Years)</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between">
                <div>
                  <h4 className="font-semibold text-white text-sm">සීරියල් අංක පාලනය (Serial Number Tracking)</h4>
                  <p className="text-xs text-slate-400">විකිණීමේදී සහ ගැනීමේදී Serial / IMEI අංක සටහන් කිරීම</p>
                </div>
                <input
                  type="checkbox"
                  checked={formData.hasSerial}
                  onChange={(e) => handleChange('hasSerial', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* TAB 5: IMAGES */}
          {activeTab === 'images' && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h4 className="font-semibold text-white text-sm">භාණ්ඩ පින්තූර (Item Images)</h4>
                  <p className="text-xs text-slate-400">Offline Dexie & Disk Master JSON එකට Canvas මඟින් Compress කර ගබඩා වේ.</p>
                </div>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  ref={fileInputRef}
                  onChange={handleImageUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <Upload size={14} /> පින්තූරයක් එක් කරන්න
                </button>
              </div>

              {formData.images && formData.images.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {formData.images.map((imgSrc, idx) => (
                    <div key={idx} className="relative group bg-slate-950 border border-slate-800 rounded-xl overflow-hidden aspect-square flex items-center justify-center p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imgSrc} alt="item" className="max-h-full max-w-full object-contain" />
                      <button
                        type="button"
                        onClick={() => removeImage(idx)}
                        className="absolute top-2 right-2 p-1.5 bg-red-600 hover:bg-red-500 text-white rounded-lg opacity-0 group-hover:opacity-100 transition shadow"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="border-2 border-dashed border-slate-800 rounded-2xl p-12 text-center">
                  <ImageIcon className="mx-auto text-slate-600 mb-2" size={36} />
                  <p className="text-sm text-slate-400">තවමත් පින්තූර එක් කර නොමැත.</p>
                </div>
              )}
            </div>
          )}

          {/* TAB 6: ADVANCED */}
          {activeTab === 'advanced' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">වෙළඳ නාමය (Brand)</label>
                <input
                  type="text"
                  value={formData.brand}
                  onChange={(e) => handleChange('brand', e.target.value)}
                  placeholder="Samsung, Maliban, Singer..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">මොඩලය (Model)</label>
                <input
                  type="text"
                  value={formData.model}
                  onChange={(e) => handleChange('model', e.target.value)}
                  placeholder="Model / Variation"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">විශේෂ සටහන් (Notes / Description)</label>
                <textarea
                  rows={3}
                  value={formData.notes}
                  onChange={(e) => handleChange('notes', e.target.value)}
                  placeholder="භාණ්ඩය පිළිබඳ වෙනත් සටහන්..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm"
                />
              </div>

              <div className="md:col-span-2 p-4 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between">
                <div>
                  <h4 className="font-semibold text-white text-sm">ක්‍රියාකාරී තත්ත්වය (Active Status)</h4>
                  <p className="text-xs text-slate-400">අක්‍රිය කළ විට POS සහ බිල්පත් වලදී තේරිය නොහැක.</p>
                </div>
                <input
                  type="checkbox"
                  checked={formData.isActive}
                  onChange={(e) => handleChange('isActive', e.target.checked)}
                  className="w-5 h-5 accent-emerald-500 rounded cursor-pointer"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ItemFormPage(props) {
  return (
    <ItemFormErrorBoundary>
      <Suspense fallback={
        <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center p-6">
          <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mr-3" />
          <span>භාණ්ඩ පද්ධතිය සූදානම් වෙමින් පවතී...</span>
        </div>
      }>
        <ItemFormContent {...props} />
      </Suspense>
    </ItemFormErrorBoundary>
  );
}
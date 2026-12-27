'use client';
// ═══════════════════════════════════════════════════════════════
// components/items/ItemFormPage.jsx · v6.2 (Bulletproof Dual-Tier Engine)
// 👑 Super Admin: wcpriyankara@gmail.com
// 🔒 Free Plan: 0% Firebase Quota (PC IndexedDB + Hard Disk Master JSON)
// ☁️ Pro Plan / Super Admin: Live Firebase Cloud Sync
// 🛡️ Strict Multi-Tenant Isolation & Zero Crash Protection
// ═══════════════════════════════════════════════════════════════
import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { auth, db, app } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection, addDoc, setDoc, deleteDoc,
  doc, query, where, getDoc, getDocs,
} from 'firebase/firestore';
import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';
import { localDb } from '@/lib/localDb';
import SafeItemImage from '@/components/common/SafeItemImage';
import * as PlanManagerModule from '@/lib/planManager';
import * as DualStorageModule from '@/lib/dualStorageManager';
import * as UniversalJsonModule from '@/lib/universalJsonStore';

// Safe PlanManager helpers (Prevents undefined.toLowerCase() crash)
const PlanManager = PlanManagerModule?.PlanManager || PlanManagerModule?.default || PlanManagerModule || {};
const SUPER_ADMIN_EMAIL = String(PlanManagerModule?.SUPER_ADMIN_EMAIL || 'wcpriyankara@gmail.com').trim().toLowerCase();
const isSuperAdminFn = PlanManagerModule?.isSuperAdmin || ((e) => String(e).trim().toLowerCase() === SUPER_ADMIN_EMAIL);

// Safe Firebase Storage Initialization
let storage = null;
try {
  if (app) {
    storage = getStorage(app);
  }
} catch (_) {}

/* ══════════════════════════════════════════
   CONSTANTS & PLACEHOLDERS
══════════════════════════════════════════ */
const DEFAULT_IMG = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect width='18' height='18' x='3' y='3' rx='2' ry='2'/%3E%3Ccircle cx='9' cy='9' r='2'/%3E%3Cpath d='m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21'/%3E%3C/svg%3E";

const WARRANTY_TYPES = [
  { value: '',             label: 'වගකීමක් නැත',    icon: '❌' },
  { value: 'manufacturer', label: 'නිෂ්පාදක වගකීම', icon: '🏭' },
  { value: 'shop',         label: 'සාප්පු වගකීම',   icon: '🏪' },
  { value: 'extended',     label: 'විස්තීරණ වගකීම', icon: '📋' },
  { value: 'limited',      label: 'සීමිත වගකීම',    icon: '⚠️' },
];

const WARRANTY_PERIODS = [
  { label: '7D',   value: '7 days',   desc: 'දින 7'     },
  { label: '1M',   value: '1 month',  desc: 'මාස 1'     },
  { label: '3M',   value: '3 months', desc: 'මාස 3'     },
  { label: '6M',   value: '6 months', desc: 'මාස 6'     },
  { label: '1Y',   value: '1 year',   desc: 'වසර 1'     },
  { label: '2Y',   value: '2 years',  desc: 'වසර 2'     },
  { label: 'Life', value: 'lifetime', desc: 'ජීවිත කාල' },
];

const INITIAL_FORM = {
  id: null,
  itemCode: '', barcode: '', barcodeImage: '',
  name: '', sinhalaName: '', modelKeyCode: '',
  brandId: '', brandName: '',
  categoryId: '', categoryName: '',
  subCategoryId: '', subCategoryName: '',
  uomId: '', uomName: '', availableUnits: [],
  displayUom: '', catalogUom: '', catalogPriceType: 'retail',
  isHidden: false, isPurchaseOnly: false,
  showPrice: true, showDiscount: true,
  allowOrderWhenOutOfStock: false,
  colorId: '', colorName: '',
  rackId: '', rackName: '',
  supplierId: '', supplierName: '',
  currentStock: '', minStockLevel: '', maxStockLevel: '',
  buyingPrice: '',
  sellingPriceRetail: '', retailDiscount: '', retailYourPrice: '',
  sellingPriceWholesale: '', wholesaleDiscount: '', wholesaleYourPrice: '',
  sellingPriceLoose: '', looseDiscount: '', looseYourPrice: '',
  vatEnabled: false, kot: false, description: '',
  images: [], imagePaths: [], picture: '',
  warrantyType: '', warrantyPeriod: '',
  warrantyTerms: '', warrantyNotes: '',
};

const ensureDbOpen = async () => {
  try {
    if (!localDb) return false;
    if (typeof localDb.isOpen === 'function' && !localDb.isOpen()) {
      await localDb.open().catch(() => {});
    }
    return true;
  } catch (err) {
    console.warn('[Dexie] Open notice:', err?.message);
    return false;
  }
};

const safeSyncToMasterJson = () => {
  try {
    const mgr = DualStorageModule.DualStorageManager || DualStorageModule.dualStorageManager || DualStorageModule.default;
    if (mgr && typeof mgr.syncToMasterDiskJson === 'function') {
      mgr.syncToMasterDiskJson();
    }
  } catch (_) {}
};

const safeAutoSaveSingleJson = (uid, email) => {
  try {
    const fn = UniversalJsonModule.autoSaveSingleJsonDebounced || UniversalJsonModule.default?.autoSaveSingleJsonDebounced;
    if (typeof fn === 'function') {
      fn(uid, email, 500);
    }
  } catch (_) {}
};

const safeTimeout = (promise, ms = 2000, fallbackVal = null) =>
  Promise.race([
    Promise.resolve(promise),
    new Promise((resolve) => setTimeout(() => resolve(fallbackVal), ms)),
  ]).catch(() => fallbackVal);

const sanitizeForStorage = (data) => {
  if (!data) return data;
  try {
    return JSON.parse(JSON.stringify(data, (key, value) => {
      if (value && typeof value === 'object') {
        if (typeof value.toDate === 'function') return value.toDate().toISOString();
        if (typeof value.seconds === 'number' && typeof value.nanoseconds === 'number') {
          return new Date(value.seconds * 1000).toISOString();
        }
      }
      return value;
    }));
  } catch (e) {
    return data;
  }
};

const calcNet = (price, discount) => {
  const p = parseFloat(price || 0);
  const d = parseFloat(discount || 0);
  if (isNaN(p)) return '0.00';
  return (p - (p * d) / 100).toFixed(2);
};

const calcWarrantyExpiry = (period) => {
  if (!period) return '';
  const txt = String(period).toLowerCase().trim();
  if (txt === 'lifetime') return '♾️ ජීවිත කාල';
  const match = txt.match(/^(\d+)\s*(day|days|month|months|year|years|d|m|y)s?$/i);
  if (!match) return '';
  const qty  = parseInt(match[1], 10);
  const unit = match[2].charAt(0).toLowerCase();
  const d    = new Date();
  if (unit === 'd') d.setDate(d.getDate() + qty);
  if (unit === 'm') d.setMonth(d.getMonth() + qty);
  if (unit === 'y') d.setFullYear(d.getFullYear() + qty);
  return d.toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
};

const compressImage = (source, maxWidth = 800, quality = 0.80) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let { width, height } = img;
      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width  = maxWidth;
      }
      canvas.width  = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Canvas to Blob failed'))),
        'image/jpeg', quality
      );
    };
    img.onerror = () => reject(new Error('Image loading failed'));
    if (typeof source === 'string') {
      img.src = source;
    } else if (source instanceof Blob || source instanceof File) {
      const reader = new FileReader();
      reader.onload  = (e) => { img.src = e.target.result; };
      reader.onerror = reject;
      reader.readAsDataURL(source);
    } else {
      reject(new Error('Unsupported source'));
    }
  });

const blobToBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

function Toast({ message, type, onClose }) {
  useEffect(() => {
    const t = setTimeout(() => {
      if (typeof onClose === 'function') onClose();
    }, 4000);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <div style={{
      position: 'fixed', top: 20, right: 20, zIndex: 9999,
      background: type === 'error' ? '#dc2626' : type === 'warning' ? '#d97706' : '#16a34a',
      color: 'white', padding: '14px 20px',
      borderRadius: 12, fontWeight: 700,
      boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
      maxWidth: 460,
    }}>
      {message}
    </div>
  );
}

function ToggleRow({ label, desc, checked, onChange, color = 'peer-checked:bg-blue-600' }) {
  return (
    <div className="flex items-center justify-between py-3">
      <div className="flex-1 pr-3">
        <div className="font-medium text-gray-800 text-sm">{label}</div>
        {desc && <div className="text-[11px] text-gray-400 mt-0.5">{desc}</div>}
      </div>
      <label className="relative inline-flex items-center cursor-pointer shrink-0">
        <input
          type="checkbox"
          className="sr-only peer"
          checked={!!checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <div className={`relative w-11 h-6 bg-gray-200 rounded-full
          after:content-[''] after:absolute after:top-[2px] after:left-[2px]
          after:bg-white after:border after:rounded-full
          after:h-5 after:w-5 after:transition-all
          peer-checked:after:translate-x-full
          ${color}`}
        />
      </label>
    </div>
  );
}

/* ══════════════════════════════════════════
   IMAGE UPLOAD SECTION (Free: Base64 / Pro: Storage)
══════════════════════════════════════════ */
function ImageUploadSection({ formData, uid, itemId, onImagesChange, isOnlineStatus, isCloudAllowed }) {
  const [uploading, setUploading]           = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const fileInputRef = useRef(null);

  const uploadToStorage = async (file) => {
    const compressedBlob = await compressImage(file, 800, 0.80);
    const filename = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
    const path     = `items/${uid || 'public'}/${itemId || 'new'}/${filename}`;
    const fileRef  = storageRef(storage, path);
    const snap     = await uploadBytes(fileRef, compressedBlob, { contentType: 'image/jpeg' });
    const url      = await getDownloadURL(snap.ref);
    return { url, path };
  };

  const handleFiles = async (files) => {
    if (!files?.length) return;
    setUploading(true);
    const newImages = [];
    const newPaths  = [];

    for (let i = 0; i < files.length; i++) {
      setUploadProgress(`පින්තූර සකසමින්... ${i + 1}/${files.length}`);
      try {
        if (isOnlineStatus && isCloudAllowed && storage) {
          const { url, path } = await uploadToStorage(files[i]);
          newImages.push(url);
          newPaths.push(path);
        } else {
          const compressedBlob = await compressImage(files[i], 500, 0.70);
          const base64 = await blobToBase64(compressedBlob);
          newImages.push(base64);
          newPaths.push(`local_disk_${Date.now()}_${i}`);
        }
      } catch (err) {
        try {
          const compressedBlob = await compressImage(files[i], 500, 0.70);
          const base64 = await blobToBase64(compressedBlob);
          newImages.push(base64);
          newPaths.push(`local_fallback_${Date.now()}_${i}`);
        } catch (e2) {}
      }
    }

    const updatedImages = [...(formData.images || []), ...newImages];
    const updatedPaths  = [...(formData.imagePaths || []), ...newPaths];

    onImagesChange({
      images: updatedImages,
      imagePaths: updatedPaths,
      picture: updatedImages[0] || '',
    });

    if (fileInputRef.current) fileInputRef.current.value = '';
    setUploading(false);
    setUploadProgress('');
  };

  const removeImage = async (idx) => {
    const imgs  = [...(formData.images || [])];
    const paths = [...(formData.imagePaths || [])];

    if (paths[idx] && isOnlineStatus && isCloudAllowed && !paths[idx].startsWith('local_') && storage) {
      try { await deleteObject(storageRef(storage, paths[idx])); } catch {}
    }

    imgs.splice(idx, 1);
    paths.splice(idx, 1);

    onImagesChange({
      images: imgs,
      imagePaths: paths,
      picture: imgs[0] || '',
    });
  };

  const setAsMainImage = (idx) => {
    if (idx === 0) return;
    const imgs = [...(formData.images || [])];
    const paths = [...(formData.imagePaths || [])];
    const targetImg = imgs.splice(idx, 1)[0];
    const targetPath = paths.splice(idx, 1)[0];
    imgs.unshift(targetImg);
    paths.unshift(targetPath);
    onImagesChange({
      images: imgs,
      imagePaths: paths,
      picture: imgs[0] || '',
    });
  };

  const safeImages = (formData.images || []).filter(Boolean);

  return (
    <div className="bg-white p-4 rounded-xl shadow-sm border">
      <div className="flex justify-between items-center mb-3">
        <label className="block font-bold text-gray-800 text-sm">📷 භාණ්ඩයේ පින්තූර (Images)</label>
        <span className="text-xs text-gray-500">පළමු රූපය Main Image එක වේ</span>
      </div>

      {safeImages.length > 0 ? (
        <div className="flex overflow-x-auto gap-3 pb-3 mb-3">
          {safeImages.map((img, idx) => (
            <div key={idx} className="relative shrink-0 group" style={{ minWidth: 110 }}>
              <div
                onClick={() => setAsMainImage(idx)}
                className={`w-28 h-28 border-2 rounded-xl overflow-hidden bg-gray-50 cursor-pointer transition-all ${
                  idx === 0 ? 'border-blue-600 ring-2 ring-blue-300' : 'border-gray-200 hover:border-gray-400'
                }`}
                title="ප්‍රධාන රූපය බවට පත් කිරීමට click කරන්න"
              >
                <SafeItemImage
                  src={img}
                  className="w-full h-full object-cover"
                  fallbackClassName="w-full h-full bg-gray-100 flex items-center justify-center text-gray-400"
                />
              </div>

              {idx === 0 ? (
                <span className="absolute bottom-1 left-1 bg-blue-600 text-white text-[9px] px-2 py-0.5 rounded-md font-bold shadow">
                  ⭐ Main
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setAsMainImage(idx)}
                  className="absolute bottom-1 left-1 bg-black/60 text-white text-[8px] px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  Set Main
                </button>
              )}

              <button
                type="button"
                onClick={() => removeImage(idx)}
                className="absolute -top-2 -right-2 bg-red-600 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold shadow-md hover:bg-red-700"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-gray-300 rounded-xl h-32 flex flex-col items-center justify-center mb-3 bg-gray-50 text-gray-400 cursor-pointer hover:bg-blue-50 hover:border-blue-300 transition-colors"
        >
          <div className="text-3xl mb-1">📷</div>
          <div className="text-sm font-bold text-gray-600">පින්තූරයක් එක් කිරීමට මෙතැන ඔබන්න</div>
          <div className="text-[11px] text-gray-400 mt-0.5">JPG, PNG, WEBP (උපරිම 5MB)</div>
        </div>
      )}

      {uploading && (
        <div className="mb-3 p-3 bg-blue-50 border border-blue-200 rounded-xl flex items-center gap-3">
          <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <span className="text-blue-700 text-sm font-bold">{uploadProgress}</span>
        </div>
      )}

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        disabled={uploading}
        className="w-full bg-blue-50 text-blue-700 border-2 border-blue-200 py-3 rounded-xl font-bold hover:bg-blue-100 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
      >
        <span>📁 ගැලරියෙන් පින්තූර තෝරන්න (Select Images)</span>
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(Array.from(e.target.files || []))}
      />
    </div>
  );
}

/* ══════════════════════════════════════════
   SMART SELECT WITH TENANT ISOLATION
══════════════════════════════════════════ */
function SmartSelectWithManage({
  label, icon = '📋', value, displayValue, options,
  onSelect, collectionName, uid, showToast, isCloudAllowed,
  colorPicker = false,
  parentFilter = null,
  parentRequired = false,
  parentLabel = '',
  extraFields = [],
}) {
  const [isOpen, setIsOpen]             = useState(false);
  const [search, setSearch]             = useState('');
  const [isSaving, setIsSaving]         = useState(false);
  const ref = useRef(null);
  const cleanUid = String(uid || '').trim();

  const filteredByParent = (options || []).filter(o => {
    if (!o) return false;
    const oUid = String(o.uid || o.userId || '').trim();
    const belongsToTenant = !cleanUid || oUid === cleanUid || oUid === 'local_user' || !oUid;
    if (!belongsToTenant) return false;
    if (parentFilter) return o[parentFilter.field] === parentFilter.value;
    return true;
  });

  const filtered = filteredByParent.filter((opt) =>
    (opt?.name || '').toLowerCase().includes(search.toLowerCase())
  );

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setIsOpen(false); setSearch('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleAdd = async (nameToAdd) => {
    if (!nameToAdd?.trim()) return null;
    const effectiveUid = cleanUid || 'local_user';
    setIsSaving(true);
    try {
      const localId = `loc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newDoc = {
        id: localId,
        name: nameToAdd.trim(),
        uid: effectiveUid,
        userId: effectiveUid,
        createdAt: new Date().toISOString()
      };
      if (parentFilter) newDoc[parentFilter.field] = parentFilter.value;

      await ensureDbOpen();
      if (localDb && localDb[collectionName]) {
        await localDb[collectionName].put(newDoc);
      }

      safeSyncToMasterJson();
      safeAutoSaveSingleJson(effectiveUid, '');

      if (isCloudAllowed && navigator.onLine && db) {
        try {
          const docRef = await addDoc(collection(db, collectionName), newDoc);
          showToast?.(`✅ "${nameToAdd.trim()}" එක් කරන ලදී`);
          return docRef.id;
        } catch (_) {}
      }

      showToast?.(`💾 "${nameToAdd.trim()}" Hard Disk එකට සුරකින ලදී`);
      return localId;
    } catch (e) {
      showToast?.('❌ Error: ' + e.message, 'error');
      return null;
    } finally { setIsSaving(false); }
  };

  const handleQuickAdd = async (e) => {
    e?.preventDefault();
    if (!search.trim()) return;
    const newId = await handleAdd(search.trim());
    if (newId) { onSelect(newId, search.trim()); setIsOpen(false); setSearch(''); }
  };

  const parentMissing = parentRequired && parentFilter && !parentFilter.value;

  return (
    <div className="relative" ref={ref}>
      <div className="flex items-center justify-between mb-1">
        <label className="block text-sm font-bold text-gray-800">{icon} {label}</label>
      </div>
      <div
        onClick={() => {
          if (parentMissing) { showToast?.(`කරුණාකර පළමුව ${parentLabel} තෝරන්න`, 'error'); return; }
          setIsOpen(!isOpen);
        }}
        className={`border-2 p-3 rounded-xl bg-white cursor-pointer flex justify-between items-center shadow-sm
          hover:border-blue-400 ${parentMissing ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {colorPicker && value && (() => {
            const sel = (options || []).find(o => o && String(o.id) === String(value));
            return sel?.color ? <div className="w-5 h-5 rounded-full border-2 border-gray-300 shrink-0" style={{ backgroundColor: sel.color }} /> : null;
          })()}
          <span className={`truncate ${value ? 'text-gray-900 font-medium' : 'text-gray-400'}`}>
            {value ? ((options || []).find(o => o && String(o.id) === String(value))?.name || displayValue || 'Selected')
              : parentMissing ? `පළමුව ${parentLabel} තෝරන්න` : 'තෝරන්න හෝ ටයිප් කර එක් කරන්න...'}
          </span>
        </div>
        <span className={`text-gray-500 transition-transform shrink-0 ml-2 ${isOpen ? 'rotate-180' : ''}`}>▼</span>
      </div>

      {isOpen && !parentMissing && (
        <div className="absolute z-30 w-full bg-white border-2 border-gray-200 mt-1 shadow-2xl max-h-72 overflow-hidden rounded-xl">
          <div className="sticky top-0 bg-white border-b">
            <input
              autoFocus
              className="w-full p-3 outline-none text-gray-900 bg-gray-50 text-sm"
              placeholder="🔍 සොයන්න හෝ නව නමක් ටයිප් කරන්න..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => { if (e.key === 'Enter' && search && filtered.length === 0) handleQuickAdd(e); }}
            />
          </div>
          <div className="max-h-52 overflow-y-auto">
            {value && (
              <div
                onMouseDown={(e) => { e.preventDefault(); onSelect('', ''); setIsOpen(false); }}
                className="p-3 hover:bg-red-50 cursor-pointer border-b text-red-600 font-medium flex items-center gap-2 text-sm"
              >
                ✕ ඉවත් කරන්න
              </div>
            )}
            {filtered.map((opt) => (
              <div
                key={opt.id}
                onMouseDown={(e) => { e.preventDefault(); onSelect(opt.id, opt.name); setIsOpen(false); setSearch(''); }}
                className={`p-3 hover:bg-blue-50 cursor-pointer border-b last:border-0 flex items-center gap-2 text-sm
                  ${String(value) === String(opt.id) ? 'bg-blue-100 text-blue-800 font-medium' : 'text-gray-800'}`}
              >
                {colorPicker && opt.color && <div className="w-4 h-4 rounded-full border shrink-0" style={{ backgroundColor: opt.color }} />}
                <span className="flex-1">{opt.name}</span>
                {String(value) === String(opt.id) && <span className="font-bold text-blue-600">✓</span>}
              </div>
            ))}
            {search && filtered.length === 0 && (
              <div
                onMouseDown={handleQuickAdd}
                className="p-3 bg-green-50 text-green-700 font-bold cursor-pointer hover:bg-green-100 flex justify-between items-center text-sm"
              >
                <span>➕ "{search}" එක් කරන්න</span>
                {isSaving && <span className="animate-spin">⏳</span>}
              </div>
            )}
            {!search && filtered.length === 0 && (
              <div className="p-4 text-center text-gray-400 text-sm">දත්ත නොමැත. නව නමක් ටයිප් කර එක් කරන්න</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════
   UOM SMART SELECT (Dual Mode)
══════════════════════════════════════════ */
function UomSmartSelect({ value, displayValue, uoms, onSelect, uid, showToast, isCloudAllowed }) {
  const [isOpen, setIsOpen]             = useState(false);
  const [search, setSearch]             = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newUomName, setNewUomName]     = useState('');
  const [newUomSymbol, setNewUomSymbol] = useState('');
  const [isSaving, setIsSaving]         = useState(false);
  const ref = useRef(null);
  const cleanUid = String(uid || '').trim();

  const tenantUoms = (uoms || []).filter(u => {
    if (!u) return false;
    const uUid = String(u.uid || u.userId || '').trim();
    return !cleanUid || uUid === cleanUid || uUid === 'local_user' || !uUid;
  });

  const selectedUom = tenantUoms.find(u => u && String(u.id) === String(value));
  const filtered = tenantUoms.filter(u => {
    const uName = String(u?.fromUnitName || u?.name || '');
    const uSym  = String(u?.symbol || '');
    return uName.toLowerCase().includes(search.toLowerCase()) || uSym.toLowerCase().includes(search.toLowerCase());
  });

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setIsOpen(false); setSearch('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const openCreate = () => { setNewUomName(''); setNewUomSymbol(''); setIsCreateOpen(true); };

  const saveNewUom = async () => {
    if (!newUomName.trim()) { showToast?.('කරුණාකර මිනුම් නම ඇතුළත් කරන්න', 'error'); return; }
    const effectiveUid = cleanUid || 'local_user';
    setIsSaving(true);
    try {
      const localId = `uom_${Date.now()}`;
      const uomData = {
        id: localId,
        fromUnitName: newUomName.trim(),
        symbol: newUomSymbol.trim(),
        conversions: [],
        uid: effectiveUid,
        userId: effectiveUid,
        createdAt: new Date().toISOString()
      };
      
      await ensureDbOpen();
      if (localDb && localDb.uoms) {
        await localDb.uoms.put(uomData);
      }
      safeSyncToMasterJson();
      safeAutoSaveSingleJson(effectiveUid, '');

      if (isCloudAllowed && navigator.onLine && db) {
        try {
          const docRef = await addDoc(collection(db, 'uoms'), uomData);
          showToast?.(`✅ "${newUomName.trim()}" UOM එක් කරන ලදී`);
          onSelect(docRef.id, newUomName.trim(), []);
          setIsCreateOpen(false);
          return;
        } catch (_) {}
      }
      showToast?.(`💾 "${newUomName.trim()}" Hard Disk එකට සුරකින ලදී`);
      onSelect(localId, newUomName.trim(), []);
      setIsCreateOpen(false);
    } catch (e) { showToast?.('❌ Error: ' + e.message, 'error'); }
    finally { setIsSaving(false); }
  };

  const selDisplay = selectedUom ? (selectedUom.fromUnitName || selectedUom.name || '') : '';

  return (
    <div className="relative" ref={ref}>
      <div className="flex items-center justify-between mb-1">
        <label className="block text-sm font-bold text-gray-800">📐 මූලික මිනුම් සැකසුම (Base UOM)</label>
        <button type="button" onClick={openCreate} className="text-xs bg-teal-100 text-teal-700 px-2 py-1 rounded-lg font-bold hover:bg-teal-200">➕ නව UOM</button>
      </div>
      <div onClick={() => setIsOpen(!isOpen)} className="border-2 p-3 rounded-xl bg-white cursor-pointer flex justify-between items-center shadow-sm hover:border-blue-400">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {selectedUom && <span className="bg-teal-100 text-teal-700 text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0">{selectedUom.symbol || String(selDisplay).slice(0, 3)}</span>}
          <span className={`truncate ${value ? 'text-gray-900 font-medium' : 'text-gray-400'}`}>{value ? (selDisplay || displayValue || 'Selected') : 'මිනුම් ක්‍රමය තෝරන්න...'}</span>
        </div>
        <span className={`text-gray-500 transition-transform shrink-0 ml-2 ${isOpen ? 'rotate-180' : ''}`}>▼</span>
      </div>
      {isOpen && (
        <div className="absolute z-30 w-full bg-white border-2 border-gray-200 mt-1 shadow-2xl max-h-72 overflow-hidden rounded-xl">
          <div className="sticky top-0 bg-white border-b">
            <input autoFocus className="w-full p-3 outline-none text-gray-900 bg-gray-50 text-sm" placeholder="🔍 UOM සොයන්න..." value={search} onChange={(e) => setSearch(e.target.value)} onClick={(e) => e.stopPropagation()} />
          </div>
          <div className="max-h-52 overflow-y-auto">
            {value && <div onMouseDown={(e) => { e.preventDefault(); onSelect('', '', []); setIsOpen(false); }} className="p-3 hover:bg-red-50 cursor-pointer border-b text-red-600 font-medium text-sm">✕ ඉවත් කරන්න</div>}
            {filtered.map(uom => (
              <div key={uom.id} onMouseDown={(e) => { e.preventDefault(); onSelect(uom.id, uom.fromUnitName || uom.name, uom.conversions || []); setIsOpen(false); setSearch(''); }}
                className={`p-3 hover:bg-blue-50 cursor-pointer border-b last:border-0 text-sm ${String(value) === String(uom.id) ? 'bg-blue-100 text-blue-800 font-medium' : 'text-gray-800'}`}>
                <span className="font-bold">{uom.fromUnitName || uom.name}</span> {uom.symbol && <span className="text-gray-500 text-xs">({uom.symbol})</span>}
              </div>
            ))}
          </div>
        </div>
      )}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" onClick={() => setIsCreateOpen(false)}>
          <div className="bg-white w-full max-w-md rounded-2xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="bg-teal-600 p-4 text-white font-bold flex justify-between items-center">
              <span>➕ නව UOM නිර්මාණය</span>
              <button onClick={() => setIsCreateOpen(false)}>✕</button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">නම (උදා: Piece, Box, Kg)</label>
                <input className="w-full border p-2 rounded-lg text-sm" value={newUomName} onChange={e => setNewUomName(e.target.value)} />
              </div>
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">සංකේතය (උදා: pcs, box, kg)</label>
                <input className="w-full border p-2 rounded-lg text-sm" value={newUomSymbol} onChange={e => setNewUomSymbol(e.target.value)} />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setIsCreateOpen(false)} className="flex-1 bg-gray-200 py-2 rounded-xl font-bold text-sm">✕ අවලංගු</button>
                <button type="button" onClick={saveNewUom} disabled={isSaving || !newUomName.trim()} className="flex-1 bg-teal-600 text-white py-2 rounded-xl font-bold text-sm disabled:opacity-50">
                  {isSaving ? '⏳' : '💾 සුරකින්න'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════
   MAIN ITEM FORM CONTENT
══════════════════════════════════════════ */
function ItemFormContent({ mode: propMode, itemId: propItemId, id: directId, onSuccess, onCancel }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [user, setUser] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('weerakkodi_pos_user') || localStorage.getItem('currentUser');
        if (cached) return JSON.parse(cached);
      } catch (_) {}
    }
    return auth?.currentUser || null;
  });

  useEffect(() => {
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      if (currentUser) {
        setUser(currentUser);
        try {
          localStorage.setItem('weerakkodi_pos_user', JSON.stringify({
            uid: currentUser.uid,
            email: currentUser.email,
            displayName: currentUser.displayName
          }));
        } catch (_) {}
      }
    });
    return () => unsub();
  }, []);

  const cleanUid = String(user?.uid || user?.id || user?.activeUid || '').trim();
  const cleanEmail = String(user?.email || '').trim().toLowerCase();
  
  // 🛡️ Super Admin Check with absolute Zero-Crash safety
  const isSuperAdminUser = cleanEmail === SUPER_ADMIN_EMAIL || isSuperAdminFn(cleanEmail);

  const rawParamId = searchParams?.get('id') || searchParams?.get('itemId') || '';
  const resolvedItemId = (directId || propItemId || rawParamId || '').trim() || null;
  const isEditMode = propMode === 'edit' || Boolean(resolvedItemId);

  const [formData, setFormData]         = useState(INITIAL_FORM);
  const [loading, setLoading]           = useState(Boolean(isEditMode && resolvedItemId));
  const [saving, setSaving]             = useState(false);
  const [toast, setToast]               = useState(null);
  const [activeTab, setActiveTab]       = useState('basic');
  const [online, setOnline]             = useState(() => typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [planStatus, setPlanStatus]     = useState({ isPaid: false, isCloudEnabled: false });

  const [brands,        setBrands]        = useState([]);
  const [categories,    setCategories]    = useState([]);
  const [subCategories, setSubCategories] = useState([]);
  const [uoms,          setUoms]          = useState([]);
  const [colors,        setColors]        = useState([]);
  const [racks,         setRacks]         = useState([]);
  const [suppliers,     setSuppliers]     = useState([]);

  const loadedIdRef   = useRef(null);
  const isFetchingRef = useRef(false);

  // 🛡️ CRITICAL: Auto-Unlock timer preventing infinite loading spinner freeze
  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(false);
    }, 2200);
    return () => clearTimeout(timer);
  }, []);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    const checkPlan = async () => {
      try {
        if (user && PlanManager?.verifyUserSubscription) {
          const verified = await PlanManager.verifyUserSubscription(user);
          setPlanStatus(verified || { isPaid: false, isCloudEnabled: false });
        } else if (PlanManager?.getPlanStatus) {
          setPlanStatus(PlanManager.getPlanStatus() || { isPaid: false, isCloudEnabled: false });
        }
      } catch (_) {
        setPlanStatus({ isPaid: false, isCloudEnabled: false });
      }
    };
    checkPlan();
    window.addEventListener('weerakkodi-plan-changed', checkPlan);
    return () => window.removeEventListener('weerakkodi-plan-changed', checkPlan);
  }, [user]);

  const isCloudAllowed = Boolean((planStatus?.isCloudEnabled || isSuperAdminUser) && cleanUid);

  useEffect(() => {
    const onOn = () => setOnline(true);
    const onOff = () => {
      setOnline(false);
      showToast('🔴 Offline — දත්ත Hard Disk එකට සුරැකේ', 'warning');
    };
    window.addEventListener('online', onOn);
    window.addEventListener('offline', onOff);
    return () => {
      window.removeEventListener('online', onOn);
      window.removeEventListener('offline', onOff);
    };
  }, [showToast]);

  // Load Reference Data
  useEffect(() => {
    let isMounted = true;
    const loadRefData = async () => {
      await ensureDbOpen();
      const collections = [
        { name: 'brands',        setter: setBrands },
        { name: 'categories',    setter: setCategories },
        { name: 'subCategories', setter: setSubCategories },
        { name: 'uoms',          setter: setUoms },
        { name: 'colors',        setter: setColors },
        { name: 'racks',         setter: setRacks },
        { name: 'suppliers',     setter: setSuppliers },
      ];

      for (const col of collections) {
        try {
          if (localDb && localDb[col.name]) {
            const rawLocal = await localDb[col.name].toArray().catch(() => []);
            const tenantLocal = (rawLocal || []).filter(r => {
              if (!r) return false;
              const rUid = String(r.uid || r.userId || '').trim();
              return !cleanUid || rUid === cleanUid || rUid === 'local_user' || !rUid;
            });
            if (isMounted && tenantLocal.length > 0) {
              col.setter(tenantLocal);
              continue;
            }
          }
        } catch (_) {}

        // Free users bypass Firestore queries (0% Quota Drain)
        if (isCloudAllowed && navigator.onLine && db && cleanUid) {
          try {
            const q = query(collection(db, col.name), where('uid', '==', cleanUid));
            safeTimeout(getDocs(q), 1500, null).then((snap) => {
              if (!isMounted || !snap) return;
              const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
              if (items.length > 0) {
                col.setter(items);
                if (localDb && localDb[col.name]) {
                  localDb[col.name].bulkPut(items).catch(() => {});
                }
              }
            }).catch(() => {});
          } catch (_) {}
        }
      }
    };
    loadRefData();
    return () => { isMounted = false; };
  }, [cleanUid, isCloudAllowed]);

  // Load Item for Edit Mode
  useEffect(() => {
    if (!isEditMode || !resolvedItemId) {
      setLoading(false);
      return;
    }
    if (loadedIdRef.current === resolvedItemId) {
      setLoading(false);
      return;
    }
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    let isMounted = true;

    const loadItemSafe = async () => {
      try {
        let rawData = null;
        await ensureDbOpen();
        const itemTable = localDb?.items || localDb?.products;
        if (itemTable) {
          rawData = await safeTimeout(itemTable.get(String(resolvedItemId)), 1000, null);
          if (!rawData) {
            const allLocal = await safeTimeout(itemTable.toArray(), 1200, []);
            if (Array.isArray(allLocal)) {
              const targetStr = String(resolvedItemId).trim().toLowerCase();
              rawData = allLocal.find(i => i && (
                String(i.id).toLowerCase() === targetStr ||
                String(i.itemCode).toLowerCase() === targetStr ||
                String(i.barcode).toLowerCase() === targetStr
              ));
            }
          }
        }

        if (!rawData && isCloudAllowed && navigator.onLine && db) {
          try {
            const snap = await safeTimeout(getDoc(doc(db, 'items', resolvedItemId)), 1500, null);
            if (snap?.exists()) {
              rawData = { id: snap.id, ...snap.data() };
              if (itemTable) itemTable.put(sanitizeForStorage(rawData)).catch(() => {});
            }
          } catch (_) {}
        }

        if (!isMounted) return;

        if (rawData) {
          loadedIdRef.current = resolvedItemId;
          const data = sanitizeForStorage(rawData);
          const retailPrice = data.sellingPriceRetail ?? data.sellingPrice ?? data.retailPrice ?? data.price ?? '';
          const wholesalePrice = data.sellingPriceWholesale ?? data.wholesalePrice ?? '';
          const loosePrice = data.sellingPriceLoose ?? data.loosePrice ?? '';
          const buyPrice = data.buyingPrice ?? data.costPrice ?? data.cost ?? '';
          const stockVal = data.currentStock ?? data.stock ?? data.quantity ?? '';

          setFormData({
            ...INITIAL_FORM,
            ...data,
            id: resolvedItemId,
            name: data.name || '',
            sinhalaName: data.sinhalaName || '',
            itemCode: data.itemCode || '',
            barcode: data.barcode || '',
            brandId: data.brandId || '',
            brandName: data.brandName || '',
            categoryId: data.categoryId || '',
            categoryName: data.categoryName || '',
            subCategoryId: data.subCategoryId || '',
            subCategoryName: data.subCategoryName || '',
            uomId: data.uomId || '',
            uomName: data.uomName || '',
            availableUnits: Array.isArray(data.availableUnits) ? data.availableUnits : [],
            displayUom: data.displayUom || data.catalogUom || data.uomName || '',
            currentStock: stockVal !== '' ? String(stockVal) : '',
            minStockLevel: data.minStockLevel !== undefined ? String(data.minStockLevel) : '',
            maxStockLevel: data.maxStockLevel !== undefined ? String(data.maxStockLevel) : '',
            buyingPrice: buyPrice !== '' ? String(buyPrice) : '',
            sellingPriceRetail: retailPrice !== '' ? String(retailPrice) : '',
            retailDiscount: data.retailDiscount !== undefined ? String(data.retailDiscount) : '',
            retailYourPrice: data.retailYourPrice || calcNet(retailPrice, data.retailDiscount),
            sellingPriceWholesale: wholesalePrice !== '' ? String(wholesalePrice) : '',
            wholesaleDiscount: data.wholesaleDiscount !== undefined ? String(data.wholesaleDiscount) : '',
            wholesaleYourPrice: data.wholesaleYourPrice || calcNet(wholesalePrice, data.wholesaleDiscount),
            sellingPriceLoose: loosePrice !== '' ? String(loosePrice) : '',
            looseDiscount: data.looseDiscount !== undefined ? String(data.looseDiscount) : '',
            looseYourPrice: data.looseYourPrice || calcNet(loosePrice, data.looseDiscount),
            images: Array.isArray(data.images) && data.images.length > 0 ? data.images : (data.picture ? [data.picture] : []),
            imagePaths: Array.isArray(data.imagePaths) ? data.imagePaths : [],
            picture: data.picture || (Array.isArray(data.images) ? data.images[0] : '') || '',
          });
        }
      } catch (_) {
      } finally {
        isFetchingRef.current = false;
        if (isMounted) setLoading(false);
      }
    };
    loadItemSafe();
    return () => {
      isMounted = false;
      isFetchingRef.current = false;
    };
  }, [isEditMode, resolvedItemId, isCloudAllowed]);

  const updateField = useCallback((field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  }, []);

  const updateFields = useCallback((updates) => {
    setFormData(prev => ({ ...prev, ...updates }));
  }, []);

  const handleGenerateBarcode = () => {
    const randomBarcode = `${Date.now().toString().slice(-8)}${Math.floor(1000 + Math.random() * 9000)}`;
    updateField('barcode', randomBarcode);
    showToast(`⚡ Barcode එකක් සෑදිණි: ${randomBarcode}`);
  };

  // GUARANTEED SAVE (Free: 0% Firebase Quota / Pro: Cloud Sync)
  const handleSave = async () => {
    if (!formData.name?.trim()) {
      showToast('කරුණාකර භාණ්ඩයේ නම ඇතුළත් කරන්න', 'error');
      return;
    }

    const effectiveUid = cleanUid || 'local_user';
    setSaving(true);

    try {
      const primaryPic = (formData.images && formData.images.length > 0)
        ? formData.images[0]
        : (formData.picture || '');

      let targetId = resolvedItemId;
      if (!isEditMode || !targetId) {
        targetId = `itm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      }

      const stockVal  = parseFloat(formData.currentStock) || 0;
      const sellPrice = parseFloat(formData.sellingPriceRetail) || 0;
      const buyPrice  = parseFloat(formData.buyingPrice) || 0;

      const rawPayload = {
        ...formData,
        id: String(targetId),
        localId: String(targetId),
        firestoreId: String(targetId),
        uid: effectiveUid,
        userId: effectiveUid,
        userEmail: cleanEmail,
        name: formData.name.trim(),
        sinhalaName: formData.sinhalaName?.trim() || '',
        itemCode: formData.itemCode?.trim() || '',
        barcode: formData.barcode?.trim() || '',
        picture: primaryPic,
        images: formData.images || [],
        imagePaths: formData.imagePaths || [],
        displayUom: formData.displayUom || formData.uomName || '',
        catalogUom: formData.displayUom || formData.uomName || '',
        sellingPrice: sellPrice,
        sellingPriceRetail: sellPrice,
        costPrice: buyPrice,
        buyingPrice: buyPrice,
        sellingPriceWholesale: parseFloat(formData.sellingPriceWholesale) || 0,
        sellingPriceLoose: parseFloat(formData.sellingPriceLoose) || 0,
        stock: stockVal,
        currentStock: stockVal,
        quantity: stockVal,
        minStockLevel: parseFloat(formData.minStockLevel) || 0,
        maxStockLevel: parseFloat(formData.maxStockLevel) || 0,
        updatedAt: new Date().toISOString(),
        synced: isCloudAllowed ? 0 : 1,
        _synced: !isCloudAllowed,
        _localSaved: true,
      };

      if (!isEditMode) {
        rawPayload.createdAt = formData.createdAt || new Date().toISOString();
      }

      const cleanPayload = sanitizeForStorage(rawPayload);

      // 💾 ස්ථාන 1: Local Dexie DB
      await ensureDbOpen();
      if (localDb?.items) await localDb.items.put(cleanPayload);
      if (localDb?.products) await localDb.products.put(cleanPayload);

      // 📄 ස්ථාන 2: Master JSON
      safeSyncToMasterJson();
      safeAutoSaveSingleJson(effectiveUid, cleanEmail);

      window.dispatchEvent(new CustomEvent('dexie-data-mutated', {
        detail: { table: 'items', id: targetId, action: 'put' }
      }));
      window.dispatchEvent(new CustomEvent('local-db-updated'));

      // ☁️ ස්ථාන 3: Pro / Super Admin Cloud Sync Only
      let cloudSaved = false;
      if (isCloudAllowed && navigator.onLine && db) {
        try {
          const firestorePayload = { ...cleanPayload };
          delete firestorePayload.id;
          await safeTimeout(setDoc(doc(db, 'items', targetId), firestorePayload, { merge: true }), 2500, null);
          cloudSaved = true;
          if (localDb?.items) await localDb.items.update(targetId, { synced: 1, _synced: 1 });
        } catch (_) {
          cloudSaved = false;
        }
      }

      if (cloudSaved) {
        showToast('✅ PC Hard Disk සහ Cloud දෙකෙහිම සාර්ථකව සුරැකිණි!');
      } else {
        showToast('💾 PC Hard Disk එකේ සාර්ථකව සුරැකිණි! (0% Quota)');
      }

      if (onSuccess) onSuccess(targetId);
      setTimeout(() => {
        if (onCancel) onCancel();
        else router.push('/items');
      }, 500);
    } catch (e) {
      showToast('❌ සුරැකීමේ දෝෂයක්: ' + e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!resolvedItemId) return;
    if (!confirm(`"${formData.name}" භාණ්ඩය මකා දැමීමට අවශ්‍ය බව සහතිකද?`)) return;

    const effectiveUid = cleanUid || 'local_user';
    setSaving(true);

    try {
      await ensureDbOpen();
      if (localDb?.items) await localDb.items.delete(resolvedItemId);
      if (localDb?.products) await localDb.products.delete(resolvedItemId);

      safeSyncToMasterJson();
      safeAutoSaveSingleJson(effectiveUid, cleanEmail);

      window.dispatchEvent(new CustomEvent('dexie-data-mutated', {
        detail: { table: 'items', id: resolvedItemId, action: 'delete' }
      }));
      window.dispatchEvent(new CustomEvent('local-db-updated'));

      if (isCloudAllowed && navigator.onLine && db && !String(resolvedItemId).startsWith('itm_')) {
        await deleteDoc(doc(db, 'items', resolvedItemId)).catch(() => {});
      }

      showToast('🗑️ භාණ්ඩය සාර්ථකව මකා දමන ලදී');
      setTimeout(() => {
        if (onCancel) onCancel();
        else router.push('/items');
      }, 500);
    } catch (e) {
      showToast('❌ Delete error: ' + e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-3" />
          <p className="text-gray-600 font-bold">භාණ්ඩ Form එක විවෘත වෙමින් පවතී...</p>
        </div>
      </div>
    );
  }

  const rawUnits = Array.isArray(formData.availableUnits) ? formData.availableUnits : [];
  const availableUomOptions = Array.from(new Set([
    formData.uomName,
    ...rawUnits.map(u => (typeof u === 'string' ? u : u?.toUnitName)),
  ].filter(Boolean)));

  return (
    <div className="min-h-screen bg-gray-50 pb-28">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-600 to-indigo-700 text-white p-4 shadow-lg sticky top-0 z-40">
        <div className="flex items-center justify-between max-w-4xl mx-auto">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => { if (onCancel) onCancel(); else router.back(); }}
              className="bg-white/20 hover:bg-white/30 rounded-full w-10 h-10 flex items-center justify-center font-bold text-xl transition-all"
            >
              ←
            </button>
            <div>
              <h1 className="font-bold text-lg flex items-center gap-2">
                {isEditMode ? '✏️ භාණ්ඩ සංස්කරණය (Edit Item)' : '➕ නව භාණ්ඩයක් එක් කරන්න (New Item)'}
              </h1>
              <div className="text-xs opacity-80">
                <span>{isCloudAllowed ? (online ? '☁️ Pro Dual-Save Mode' : '💾 Offline Mode') : '🛡️ Free PC Dual-Storage (0% Cloud Quota)'}</span>
              </div>
            </div>
          </div>
          {isEditMode && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={saving}
              className="bg-red-500/80 hover:bg-red-600 px-3 py-2 rounded-xl font-bold text-sm disabled:opacity-50 transition-colors shadow"
            >
              🗑️ Delete
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b sticky top-[68px] z-30 shadow-sm">
        <div className="max-w-4xl mx-auto flex overflow-x-auto">
          {[
            { key: 'basic',    label: '📝 මූලික විස්තර' },
            { key: 'pricing',  label: '💰 මිල ගණන්' },
            { key: 'stock',    label: '📦 Stock ප්‍රමාණය' },
            { key: 'warranty', label: '🛡️ වගකීම' },
            { key: 'images',   label: '📷 පින්තූර' },
            { key: 'advanced', label: '⚙️ උසස් සැකසුම්' },
          ].map(tab => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`shrink-0 px-4 py-3 text-sm font-bold border-b-2 transition-all whitespace-nowrap
                ${activeTab === tab.key ? 'border-blue-600 text-blue-600 bg-blue-50' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Form Content */}
      <div className="p-4 max-w-4xl mx-auto space-y-4">
        {activeTab === 'basic' && (
          <>
            <div className="bg-white p-4 rounded-xl shadow-sm border space-y-3">
              <div>
                <label className="block text-sm font-bold text-gray-800 mb-1">📦 භාණ්ඩයේ නම (Item Name) *</label>
                <input
                  className="w-full border-2 border-gray-200 p-3 rounded-xl font-bold text-gray-800 outline-none focus:border-blue-500 transition-colors"
                  value={formData.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder="උදා: Sunsilk Shampoo 180ml"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-800 mb-1">🇱🇰 සිංහල නම (නොමිලේ පෙන්වීමට)</label>
                <input
                  className="w-full border-2 border-gray-200 p-3 rounded-xl outline-none focus:border-blue-500"
                  value={formData.sinhalaName}
                  onChange={(e) => updateField('sinhalaName', e.target.value)}
                  placeholder="සිංහල නම"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-gray-800 mb-1">🔖 Item Code</label>
                  <input
                    className="w-full border-2 border-gray-200 p-3 rounded-xl outline-none focus:border-blue-500"
                    value={formData.itemCode}
                    onChange={(e) => updateField('itemCode', e.target.value)}
                    placeholder="ITM-001"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-sm font-bold text-gray-800">📊 Barcode</label>
                    <button
                      type="button"
                      onClick={handleGenerateBarcode}
                      className="text-[11px] bg-blue-50 text-blue-600 px-2 py-0.5 rounded font-bold hover:bg-blue-100"
                    >
                      ⚡ Barcode උත්පාදනය
                    </button>
                  </div>
                  <input
                    className="w-full border-2 border-gray-200 p-3 rounded-xl outline-none focus:border-blue-500 font-mono"
                    value={formData.barcode}
                    onChange={(e) => updateField('barcode', e.target.value)}
                    placeholder="890123456789"
                  />
                </div>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl shadow-sm border space-y-4">
              <SmartSelectWithManage
                label="වෙළඳ නාමය (Brand)" icon="🏷️"
                value={formData.brandId} displayValue={formData.brandName}
                options={brands}
                onSelect={(id, name) => updateFields({ brandId: id, brandName: name })}
                collectionName="brands" uid={cleanUid} showToast={showToast}
                isCloudAllowed={isCloudAllowed}
              />
              <SmartSelectWithManage
                label="වර්ගය (Category)" icon="📂"
                value={formData.categoryId} displayValue={formData.categoryName}
                options={categories}
                onSelect={(id, name) => updateFields({ categoryId: id, categoryName: name, subCategoryId: '', subCategoryName: '' })}
                collectionName="categories" uid={cleanUid} showToast={showToast}
                isCloudAllowed={isCloudAllowed}
              />
              <SmartSelectWithManage
                label="උප වර්ගය (Sub Category)" icon="📁"
                value={formData.subCategoryId} displayValue={formData.subCategoryName}
                options={subCategories}
                onSelect={(id, name) => updateFields({ subCategoryId: id, subCategoryName: name })}
                collectionName="subCategories" uid={cleanUid} showToast={showToast}
                parentFilter={{ field: 'categoryId', value: formData.categoryId }}
                parentRequired={true} parentLabel="වර්ගය (Category)"
                isCloudAllowed={isCloudAllowed}
              />
              <UomSmartSelect
                value={formData.uomId} displayValue={formData.uomName}
                uoms={uoms}
                onSelect={(id, name, conversions) => {
                  const defaultDisplay = name || '';
                  updateFields({
                    uomId: id,
                    uomName: name,
                    availableUnits: conversions || [],
                    displayUom: formData.displayUom || defaultDisplay,
                  });
                }}
                uid={cleanUid} showToast={showToast}
                isCloudAllowed={isCloudAllowed}
              />
              <div className="bg-teal-50/70 p-3.5 rounded-xl border-2 border-teal-200">
                <label className="block text-sm font-bold text-teal-900 mb-1">
                  👁️ ප්‍රදර්ශනය වන UOM එක (Display / Default UOM) *
                </label>
                <select
                  className="w-full border-2 border-teal-300 p-3 rounded-xl font-bold text-teal-900 bg-white outline-none focus:border-teal-600"
                  value={formData.displayUom || formData.uomName || ''}
                  onChange={(e) => updateField('displayUom', e.target.value)}
                >
                  <option value="">-- ප්‍රදර්ශනය වන UOM එක තෝරන්න --</option>
                  {availableUomOptions.map((unit, idx) => (
                    <option key={idx} value={unit}>
                      {unit} {unit === formData.uomName ? '(මූලික Unit)' : '(පරිවර්තන Unit)'}
                    </option>
                  ))}
                </select>
              </div>
              <SmartSelectWithManage
                label="වර්ණය (Color)" icon="🎨"
                value={formData.colorId} displayValue={formData.colorName}
                options={colors}
                onSelect={(id, name) => updateFields({ colorId: id, colorName: name })}
                collectionName="colors" uid={cleanUid} showToast={showToast}
                colorPicker={true}
                isCloudAllowed={isCloudAllowed}
              />
            </div>
          </>
        )}

        {activeTab === 'pricing' && (
          <div className="bg-white p-4 rounded-xl shadow-sm border space-y-4">
            <div>
              <label className="block text-sm font-bold text-gray-800 mb-1">💵 මිලදී ගත් මිල (Buying Cost Price)</label>
              <input
                type="number" step="any"
                className="w-full border-2 border-gray-200 p-3 rounded-xl font-bold outline-none focus:border-blue-500 text-lg"
                value={formData.buyingPrice}
                onChange={(e) => updateField('buyingPrice', e.target.value)}
                placeholder="0.00"
              />
            </div>
            {['Retail', 'Wholesale', 'Loose'].map(type => {
              const key = type.toLowerCase();
              const priceField = `sellingPrice${type}`;
              const discField  = `${key}Discount`;
              const netField   = `${key}YourPrice`;
              return (
                <div key={type} className="bg-gray-50 p-3.5 rounded-xl border">
                  <div className="font-bold text-sm text-gray-800 mb-2">💰 {type} Price සැකසුම</div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-xs font-bold text-gray-600 block mb-1">විකුණුම් මිල</label>
                      <input
                        type="number" step="any"
                        className="w-full border p-2.5 rounded-lg text-sm outline-none bg-white font-bold"
                        value={formData[priceField]}
                        onChange={(e) => {
                          const price = e.target.value;
                          updateFields({
                            [priceField]: price,
                            [netField]: calcNet(price, formData[discField]),
                          });
                        }}
                        placeholder="0.00"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-gray-600 block mb-1">වට්ටම %</label>
                      <input
                        type="number" step="any"
                        className="w-full border p-2.5 rounded-lg text-sm outline-none bg-white"
                        value={formData[discField]}
                        onChange={(e) => {
                          const disc = e.target.value;
                          updateFields({
                            [discField]: disc,
                            [netField]: calcNet(formData[priceField], disc),
                          });
                        }}
                        placeholder="0%"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-green-700 block mb-1">ශුද්ධ මිල (Net)</label>
                      <input
                        readOnly
                        className="w-full border p-2.5 rounded-lg text-sm bg-green-50 font-bold text-green-800"
                        value={formData[netField] || calcNet(formData[priceField], formData[discField])}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'stock' && (
          <div className="bg-white p-4 rounded-xl shadow-sm border space-y-4">
            <div className="bg-blue-50 p-4 rounded-xl border-2 border-blue-200">
              <label className="block text-sm font-bold text-blue-950 mb-1">
                📦 පවතින සම්පූර්ණ තොග ප්‍රමාණය (Current Available Stock) *
              </label>
              <input
                type="number" step="any" min="0"
                className="w-full border-2 border-blue-300 p-3 rounded-xl font-bold text-xl text-blue-900 outline-none focus:border-blue-600 bg-white"
                value={formData.currentStock}
                onChange={(e) => updateField('currentStock', e.target.value)}
                placeholder="0"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-bold text-gray-800 mb-1">📉 අවම මට්ටම (Min Stock)</label>
                <input
                  type="number"
                  className="w-full border-2 border-gray-200 p-3 rounded-xl outline-none focus:border-blue-400"
                  value={formData.minStockLevel}
                  onChange={(e) => updateField('minStockLevel', e.target.value)}
                  placeholder="5"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-800 mb-1">📈 උපරිම මට්ටම (Max Stock)</label>
                <input
                  type="number"
                  className="w-full border-2 border-gray-200 p-3 rounded-xl outline-none focus:border-blue-400"
                  value={formData.maxStockLevel}
                  onChange={(e) => updateField('maxStockLevel', e.target.value)}
                  placeholder="100"
                />
              </div>
            </div>
            <SmartSelectWithManage
              label="රාක්කය / ස්ථානය (Rack/Location)" icon="🗄️"
              value={formData.rackId} displayValue={formData.rackName}
              options={racks}
              onSelect={(id, name) => updateFields({ rackId: id, rackName: name })}
              collectionName="racks" uid={cleanUid} showToast={showToast}
              isCloudAllowed={isCloudAllowed}
            />
            <SmartSelectWithManage
              label="සැපයුම්කරු (Supplier)" icon="🚚"
              value={formData.supplierId} displayValue={formData.supplierName}
              options={suppliers}
              onSelect={(id, name) => updateFields({ supplierId: id, supplierName: name })}
              collectionName="suppliers" uid={cleanUid} showToast={showToast}
              isCloudAllowed={isCloudAllowed}
            />
            <ToggleRow
              label="Stock නැති විටත් විකිණීමට ඉඩ දෙන්න"
              desc="Stock = 0 වුවත් POS එකෙන් බිල් කිරීමට අවසර දේ"
              checked={formData.allowOrderWhenOutOfStock}
              onChange={(v) => updateField('allowOrderWhenOutOfStock', v)}
            />
          </div>
        )}

        {activeTab === 'warranty' && (
          <div className="bg-white p-4 rounded-xl shadow-sm border space-y-4">
            <div>
              <label className="block text-sm font-bold text-gray-800 mb-2">🛡️ වගකීම් වර්ගය</label>
              <div className="grid grid-cols-2 gap-2">
                {WARRANTY_TYPES.map(wt => (
                  <button
                    key={wt.value}
                    type="button"
                    onClick={() => updateField('warrantyType', wt.value)}
                    className={`p-3 rounded-xl border-2 text-sm font-bold transition-all text-left
                      ${formData.warrantyType === wt.value ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-gray-200 bg-white text-gray-700'}`}
                  >
                    {wt.icon} {wt.label}
                  </button>
                ))}
              </div>
            </div>
            {formData.warrantyType && (
              <>
                <div>
                  <label className="block text-sm font-bold text-gray-800 mb-2">⏱️ වගකීම් කාලය</label>
                  <div className="flex flex-wrap gap-2">
                    {WARRANTY_PERIODS.map(wp => (
                      <button
                        key={wp.value}
                        type="button"
                        onClick={() => updateField('warrantyPeriod', wp.value)}
                        className={`px-3 py-2 rounded-xl border-2 text-xs font-bold
                          ${formData.warrantyPeriod === wp.value ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-gray-200 bg-white text-gray-600'}`}
                      >
                        {wp.label} <span className="opacity-60">({wp.desc})</span>
                      </button>
                    ))}
                  </div>
                </div>
                {formData.warrantyPeriod && (
                  <div className="p-3 bg-green-50 border border-green-200 rounded-xl text-sm font-medium text-green-900">
                    <b>📅 කල් ඉකුත් වීම:</b> {calcWarrantyExpiry(formData.warrantyPeriod)}
                  </div>
                )}
                <div>
                  <label className="block text-sm font-bold text-gray-800 mb-1">📝 වගකීම් නියමයන් (Warranty Terms)</label>
                  <textarea
                    rows={3}
                    className="w-full border-2 border-gray-200 p-3 rounded-xl outline-none focus:border-blue-400"
                    value={formData.warrantyTerms}
                    onChange={(e) => updateField('warrantyTerms', e.target.value)}
                    placeholder="අමතර කොන්දේසි..."
                  />
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === 'images' && (
          <ImageUploadSection
            formData={formData}
            uid={cleanUid}
            itemId={resolvedItemId}
            onImagesChange={(imgs) => updateFields(imgs)}
            isOnlineStatus={online}
            isCloudAllowed={isCloudAllowed}
          />
        )}

        {activeTab === 'advanced' && (
          <div className="bg-white p-4 rounded-xl shadow-sm border divide-y">
            <ToggleRow label="භාණ්ඩය හංගන්න (Hidden)" desc="මෙම භාණ්ඩය POS ලැයිස්තුවේ නොපෙන්වයි" checked={formData.isHidden} onChange={(v) => updateField('isHidden', v)} />
            <ToggleRow label="මිලදී ගැනීම පමණයි (Purchase Only)" desc="විකිණීමට නොවේ" checked={formData.isPurchaseOnly} onChange={(v) => updateField('isPurchaseOnly', v)} />
            <ToggleRow label="මිල පෙන්වන්න" checked={formData.showPrice} onChange={(v) => updateField('showPrice', v)} />
            <ToggleRow label="වට්ටම පෙන්වන්න" checked={formData.showDiscount} onChange={(v) => updateField('showDiscount', v)} />
            <ToggleRow label="VAT බදු සක්‍රීය කරන්න" checked={formData.vatEnabled} onChange={(v) => updateField('vatEnabled', v)} />
            <ToggleRow label="KOT (Kitchen Order Ticket)" checked={formData.kot} onChange={(v) => updateField('kot', v)} />
            <div className="py-3">
              <label className="block text-sm font-bold text-gray-800 mb-1">📝 අමතර විස්තරය (Description)</label>
              <textarea
                rows={3}
                className="w-full border-2 border-gray-200 p-3 rounded-xl outline-none focus:border-blue-400"
                value={formData.description}
                onChange={(e) => updateField('description', e.target.value)}
                placeholder="භාණ්ඩය පිළිබඳ අමතර සටහනක්..."
              />
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t shadow-2xl p-3 z-40">
        <div className="max-w-4xl mx-auto flex gap-3">
          <button
            type="button"
            onClick={() => { if (onCancel) onCancel(); else router.push('/items'); }}
            className="flex-1 bg-gray-200 hover:bg-gray-300 py-3.5 rounded-xl font-bold text-sm transition-colors"
          >
            ❌ අවලංගු කරන්න
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !formData.name?.trim()}
            className={`flex-[2] py-3.5 rounded-xl font-bold text-sm text-white shadow-lg transition-all
              ${isCloudAllowed ? 'bg-gradient-to-r from-blue-600 to-indigo-700 hover:from-blue-700' : 'bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700'}
              disabled:opacity-50 flex items-center justify-center gap-2`}
          >
            {saving ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>සුරකිමින් පවතී...</span>
              </>
            ) : isEditMode ? (
              <span>💾 සංස්කරණය සුරකින්න (Update Item)</span>
            ) : (
              <span>💾 භාණ්ඩය සුරකින්න (Save Item)</span>
            )}
          </button>
        </div>
      </div>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

// React Error Boundary to catch any unexpected exceptions
class ItemFormErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error('[ItemFormPage] Crash caught by boundary:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6">
          <div className="bg-slate-800 p-6 rounded-2xl border border-red-500/50 max-w-md text-center shadow-2xl">
            <p className="text-red-400 text-xl font-bold mb-2">⚠️ පද්ධතියේ දෝෂයක් හටගැනිණි</p>
            <p className="text-slate-300 text-xs mb-4 bg-slate-950 p-3 rounded-lg font-mono text-left break-all">
              {this.state.error?.message || 'Client Exception'}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl text-sm transition-colors"
            >
              🔄 පිටුව Refresh කරන්න
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function ItemFormPage(props) {
  return (
    <ItemFormErrorBoundary>
      <Suspense fallback={
        <div className="min-h-screen bg-slate-900 text-slate-300 flex items-center justify-center p-6">
          <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mr-3" />
          <span className="font-medium text-slate-200">භාණ්ඩ Form එක සූදානම් වෙමින් පවතී...</span>
        </div>
      }>
        <ItemFormContent {...props} />
      </Suspense>
    </ItemFormErrorBoundary>
  );
}
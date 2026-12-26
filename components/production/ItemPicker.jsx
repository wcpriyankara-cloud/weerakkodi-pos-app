'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { auth } from '../../firebaseConfig';
import localDb from '@/lib/dexieDb';
import { T } from './translations';
import {
  getDocStock,
  getItemImg,
  getSinhala,
  getRack,
  getBaseUnit,
  onImgErr,
  fmt,
  nn,
} from './utils';
import StockBadge from './StockBadge';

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

export default function ItemPicker({
  lang,
  value,
  items: propItems,
  onChange,
  onItemSelect,
  stockControlEnabled = true,
  uid: propUid,
  user: propUser,
  userProfile: propUserProfile,
  isPro: propIsPro,
}) {
  const t = T[lang] || T.si;

  // Authentication & Tier Detection
  const authContext = useAuth?.() || {};
  const activeUser = propUser || authContext.user || auth?.currentUser || null;
  const activeProfile = propUserProfile || authContext.userProfile || null;

  const checkIsProUser = (u, p, explicitIsPro) => {
    if (explicitIsPro !== undefined && explicitIsPro !== null) return Boolean(explicitIsPro);
    const email = (u?.email || p?.email || '').toLowerCase().trim();
    if (email === 'wcpriyankara@gmail.com') return true;
    if (p?.role === 'super_admin' || u?.role === 'super_admin') return true;
    if (p?.isPro === true || u?.isPro === true) return true;
    if (p?.subscriptionPlan === 'pro' || u?.subscriptionPlan === 'pro') return true;
    return false;
  };

  const isPro = checkIsProUser(activeUser, activeProfile, propIsPro);
  const cleanUid = (propUid || activeUser?.uid || '').trim();

  const [open, setOpen] = useState(false);
  const [s, setS] = useState(value || '');
  const [localItems, setLocalItems] = useState([]);
  const r = useRef(null);

  useEffect(() => {
    setS(value || '');
  }, [value]);

  // Fallback: If propItems is empty or not passed, load from local Dexie IndexedDB (0% Cloud Quota)
  useEffect(() => {
    if (Array.isArray(propItems) && propItems.length > 0) return;
    if (!cleanUid) return;

    let isMounted = true;
    const loadFromDexie = async () => {
      try {
        const itemsTable = getDexieTable(localDb, 'items');
        if (itemsTable) {
          const all = await itemsTable.toArray();
          const userItems = all.filter((i) => {
            const u = i.uid || i.userId || '';
            return !u || u === cleanUid;
          });
          if (isMounted) setLocalItems(userItems);
        }
      } catch (err) {
        console.warn('[ItemPicker] Dexie fetch items error:', err);
      }
    };

    loadFromDexie();

    const handleDataMutated = (e) => {
      if (e.detail?.table === 'items') {
        loadFromDexie();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('dexie-data-mutated', handleDataMutated);
      return () => {
        isMounted = false;
        window.removeEventListener('dexie-data-mutated', handleDataMutated);
      };
    }
  }, [propItems, cleanUid]);

  // Close dropdown on outside click
  useEffect(() => {
    const h = (e) => {
      if (r.current && !r.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  // Strict multi-tenant isolation
  const activeItemList = useMemo(() => {
    const sourceList = Array.isArray(propItems) && propItems.length > 0 ? propItems : localItems;
    if (!cleanUid) return sourceList;
    return sourceList.filter((item) => {
      const itemUid = item.uid || item.userId || '';
      return !itemUid || itemUid === cleanUid;
    });
  }, [propItems, localItems, cleanUid]);

  const filtered = useMemo(() => {
    const q = (s || '').toLowerCase().trim();
    if (!q) return activeItemList.slice(0, 30);
    return activeItemList
      .filter((i) => {
        const x = [i.name, getSinhala(i), i.itemCode, i.barcode, getRack(i)]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return q.split(/\s+/).every((w) => x.includes(w));
      })
      .slice(0, 50);
  }, [activeItemList, s]);

  return (
    <div ref={r} style={{ position: 'relative', width: '100%' }}>
      <div style={{ position: 'relative' }}>
        <input
          value={s}
          onChange={(e) => {
            const val = e.target.value;
            setS(val);
            onChange?.(val);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={t.searchItem || 'Search...'}
          style={{
            width: '100%',
            padding: '12px 14px 12px 38px',
            borderRadius: 10,
            border: '2px solid #e2e8f0',
            fontSize: 14,
            boxSizing: 'border-box',
            background: open ? 'white' : '#f8fafc',
          }}
        />
        <span
          style={{
            position: 'absolute',
            left: 12,
            top: '50%',
            transform: 'translateY(-50%)',
            fontSize: 16,
            pointerEvents: 'none',
          }}
        >
          🔍
        </span>
        {s && (
          <button
            type="button"
            onClick={() => {
              setS('');
              onChange?.('');
            }}
            style={{
              position: 'absolute',
              right: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'none',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              fontSize: 16,
            }}
          >
            ✕
          </button>
        )}
      </div>

      {open && filtered.length > 0 && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            background: 'white',
            border: '1px solid #cbd5e1',
            borderRadius: 10,
            zIndex: 500,
            maxHeight: 360,
            overflowY: 'auto',
            boxShadow: '0 10px 40px rgba(0,0,0,0.15)',
            marginTop: 6,
          }}
        >
          <div
            style={{
              position: 'sticky',
              top: 0,
              zIndex: 2,
              padding: '8px 12px',
              background: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              fontSize: 12,
              color: '#64748b',
              fontWeight: 600,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span>🔍 {filtered.length}</span>
            <span style={{ fontSize: 11, color: isPro ? '#16a34a' : '#64748b' }}>
              {isPro ? '☁️ Pro Cloud' : '💻 PC Offline'}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              style={{
                background: 'none',
                border: 'none',
                fontSize: 16,
                color: '#94a3b8',
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>

          {filtered.map((i) => {
            const stock = getDocStock(i);
            const isOut = stock <= 0;
            const op = parseFloat(i.sellingPriceRetail || i.buyingPrice || i.price || 0);
            const disc = parseFloat(i.retailDiscount || i.discount || 0);
            const yp = disc > 0 ? op - (op * disc) / 100 : op;

            return (
              <div
                key={i.id}
                onClick={() => {
                  if (stockControlEnabled && isOut) return;
                  setS(i.name);
                  setOpen(false);
                  onItemSelect?.(i);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 14px',
                  cursor: stockControlEnabled && isOut ? 'not-allowed' : 'pointer',
                  borderBottom: '1px solid #f1f5f9',
                  opacity: stockControlEnabled && isOut ? 0.55 : 1,
                  background: stockControlEnabled && isOut ? '#fef2f2' : 'white',
                }}
                onMouseEnter={(e) => {
                  if (!(stockControlEnabled && isOut)) e.currentTarget.style.background = '#f0f9ff';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background =
                    stockControlEnabled && isOut ? '#fef2f2' : 'white';
                }}
              >
                <img
                  src={getItemImg(i)}
                  alt=""
                  onError={onImgErr}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 8,
                    objectFit: 'cover',
                    border: '1px solid #e2e8f0',
                    flexShrink: 0,
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 800,
                      fontSize: 14,
                      color: '#1e293b',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {i.name}
                    {getSinhala(i) && (
                      <span
                        style={{
                          color: '#64748b',
                          fontWeight: 600,
                          marginLeft: 6,
                          fontSize: 12,
                        }}
                      >
                        {getSinhala(i)}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                    {i.itemCode && (
                      <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>
                        #{i.itemCode}
                      </span>
                    )}
                    {getRack(i) && (
                      <span style={{ fontSize: 11, color: '#8b5cf6', fontWeight: 700 }}>
                        📍{getRack(i)}
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontWeight: 900, color: '#16a34a', fontSize: 15 }}>
                    Rs.{fmt(yp)}
                  </div>
                  <StockBadge stock={stock} uom={getBaseUnit(i)} />
                </div>
                <span
                  style={{
                    fontSize: 20,
                    color: isOut ? '#fca5a5' : '#cbd5e1',
                    flexShrink: 0,
                    marginLeft: 4,
                  }}
                >
                  {isOut ? '⛔' : '＋'}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {open && filtered.length === 0 && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            background: 'white',
            border: '1px solid #fecaca',
            borderRadius: 8,
            zIndex: 500,
            padding: 16,
            textAlign: 'center',
            color: '#dc2626',
            fontWeight: 'bold',
            boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
            marginTop: 4,
          }}
        >
          🔍 &quot;{s}&quot; {lang === 'si' ? 'සඳහා ප්‍රතිඵල නැත' : 'not found'}
        </div>
      )}
    </div>
  );
}
'use client';

import React, { useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import { auth } from '../../firebaseConfig';
import { S } from './styles';

export default function OutputTypeAddForm({
  t,
  lang,
  icons = [],
  color = '#3b82f6',
  newOutputName,
  setNewOutputName,
  newOutputNameEn,
  setNewOutputNameEn,
  newOutputIcon,
  setNewOutputIcon,
  newOutputUnit,
  setNewOutputUnit,
  onAdd,
  onCancel,
  customOutputTypes = [],
  businessType,
  onDelete,
  uid: propUid,
  user: propUser,
  userProfile: propUserProfile,
  isPro: propIsPro,
}) {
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

  // Strict multi-tenant isolation for custom output types
  const userCustomOutputs = useMemo(() => {
    if (!Array.isArray(customOutputTypes)) return [];
    return customOutputTypes.filter((c) => {
      if (c.businessType !== businessType) return false;
      if (!cleanUid) return true;
      const itemUid = c.uid || c.userId || '';
      return !itemUid || itemUid === cleanUid;
    });
  }, [customOutputTypes, businessType, cleanUid]);

  return (
    <div
      style={{
        padding: 16,
        borderRadius: 14,
        background: `${color}08`,
        border: `2px solid ${color}40`,
        marginBottom: 16,
      }}
    >
      {/* Title & Mode Indicator */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12,
        }}
      >
        <div style={{ fontWeight: 800, color, fontSize: 14 }}>
          ➕ {t?.addOutput || (lang === 'si' ? 'නිෂ්පාදන වර්ගය එක් කරන්න' : 'Add Output Product')}
        </div>
        <span
          style={{
            fontSize: 10,
            padding: '2px 8px',
            borderRadius: 6,
            background: isPro ? '#dcfce7' : '#f1f5f9',
            color: isPro ? '#16a34a' : '#64748b',
            fontWeight: 700,
            border: `1px solid ${isPro ? '#bbf7d0' : '#e2e8f0'}`,
          }}
        >
          {isPro ? '☁️ Pro Cloud' : '💻 PC Offline (0% Quota)'}
        </span>
      </div>

      {/* Icon Picker */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        {icons.map((icon) => (
          <button
            key={icon}
            type="button"
            onClick={() => setNewOutputIcon?.(icon)}
            style={{
              width: 38,
              height: 38,
              borderRadius: 8,
              border:
                newOutputIcon === icon
                  ? `3px solid ${color}`
                  : '2px solid #e2e8f0',
              background: newOutputIcon === icon ? `${color}15` : 'white',
              cursor: 'pointer',
              fontSize: 20,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {icon}
          </button>
        ))}
      </div>

      {/* Name Inputs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 10,
          marginBottom: 10,
        }}
      >
        <input
          value={newOutputName || ''}
          onChange={(e) => setNewOutputName?.(e.target.value)}
          placeholder={lang === 'si' ? 'සිංහල නම *' : 'Name *'}
          style={{ ...S.inp, fontWeight: 600 }}
          autoFocus
        />
        <input
          value={newOutputNameEn || ''}
          onChange={(e) => setNewOutputNameEn?.(e.target.value)}
          placeholder="English Name"
          style={S.inp}
        />
      </div>

      {/* Unit Input */}
      <input
        value={newOutputUnit || ''}
        onChange={(e) => setNewOutputUnit?.(e.target.value)}
        placeholder={
          lang === 'si' ? 'ඒකකය (cube, ton, kg, nos)' : 'Unit (cube, ton, kg, nos)'
        }
        style={{ ...S.inp, marginBottom: 10 }}
      />

      {/* Action Buttons */}
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          onClick={onCancel}
          style={{
            flex: 1,
            padding: 12,
            borderRadius: 10,
            border: '2px solid #e2e8f0',
            background: 'white',
            color: '#64748b',
            cursor: 'pointer',
            fontWeight: 700,
          }}
        >
          {t?.cancel || (lang === 'si' ? 'අවලංගු කරන්න' : 'Cancel')}
        </button>
        <button
          type="button"
          onClick={onAdd}
          disabled={!newOutputName?.trim()}
          style={{
            flex: 2,
            padding: 12,
            borderRadius: 10,
            border: 'none',
            background: !newOutputName?.trim() ? '#cbd5e1' : color,
            color: 'white',
            cursor: !newOutputName?.trim() ? 'not-allowed' : 'pointer',
            fontWeight: 800,
          }}
        >
          ✅ {t?.addOutput || (lang === 'si' ? 'එක් කරන්න' : 'Add')}
        </button>
      </div>

      {/* User Custom Output Types List (Strict Multi-tenant) */}
      {userCustomOutputs.length > 0 && (
        <div
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: `1px dashed ${color}40`,
          }}
        >
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color,
              marginBottom: 8,
            }}
          >
            {t?.customOutputs || (lang === 'si' ? 'ඔබගේ නිෂ්පාදන වර්ග' : 'Custom Outputs')}:
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {userCustomOutputs.map((co) => (
              <div
                key={co.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 10px',
                  borderRadius: 8,
                  background: 'white',
                  border: `1px solid ${color}40`,
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {co.icon} {lang === 'si' ? co.labelSi || co.label : co.label}
                <button
                  type="button"
                  onClick={() => onDelete?.(co.id)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#dc2626',
                    cursor: 'pointer',
                    fontSize: 14,
                    padding: 0,
                    marginLeft: 4,
                  }}
                  title={t?.delete || 'Delete'}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
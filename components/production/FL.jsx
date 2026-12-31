'use client';

// components/production/FL.jsx

import React from 'react';

/**
 * FL (Field Layout / Form Label) Component
 * A lightweight, resilient form field container for Production & POS modules.
 * Fully backwards compatible with existing `<FL label="...">children</FL>` usage.
 */
export default function FL({
  label,
  children,
  required = false,
  hint,
  error,
  icon,
  flex = 1,
  minWidth,
  className = '',
  style = {},
  htmlFor,
  ...rest
}) {
  const containerStyle = {
    flex: flex !== undefined ? flex : 1,
    minWidth: minWidth !== undefined ? minWidth : undefined,
    display: 'flex',
    flexDirection: 'column',
    ...style,
  };

  return (
    <div
      className={`flex-1 flex flex-col ${className}`}
      style={containerStyle}
      {...rest}
    >
      {label && (
        <div
          className="flex items-center justify-between mb-1 gap-1"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 4,
            gap: 4,
          }}
        >
          <label
            htmlFor={htmlFor}
            className="text-xs font-bold text-slate-700 flex items-center gap-1.5 select-none"
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: '#334155',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            {icon && <span style={{ color: '#64748b' }}>{icon}</span>}
            <span>{label}</span>
            {required && (
              <span
                className="text-rose-500 font-bold text-xs"
                style={{ color: '#ef4444', fontWeight: 800 }}
              >
                *
              </span>
            )}
          </label>

          {hint && !error && (
            <span
              className="text-[10px] text-slate-400 font-medium"
              style={{ fontSize: 10, color: '#94a3b8', fontWeight: 500 }}
            >
              {hint}
            </span>
          )}
        </div>
      )}

      {children}

      {error && (
        <p
          className="mt-1 text-[11px] text-rose-600 font-semibold flex items-center gap-1"
          style={{
            marginTop: 4,
            fontSize: 11,
            color: '#dc2626',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 4,
          }}
        >
          <span>⚠️</span>
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
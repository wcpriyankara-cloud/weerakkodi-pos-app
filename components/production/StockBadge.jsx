'use client';

// ============================================================================
// File: components/production/StockBadge.jsx
// Description: Multi-state Stock & Inventory Status Badge for Weerakkodi POS.
// Features:
//   - Zero Firebase Quota: Pure functional presentational component
//   - Multi-state rendering: In Stock (🟢), Low Stock (🟡), Out of Stock (🔴),
//     Negative / Oversold (⚠️), Non-Tracked / Service (♾️ / ⚪)
//   - Configurable low-stock thresholds & reorder levels
//   - Sizing variants: 'sm', 'md', 'lg' for tables, dropdowns, and cards
//   - Safe floating-point and unit-of-measure (UOM) formatting
// ============================================================================

import React, { useMemo } from 'react';

/**
 * Cleanly format numeric stock values, stripping unnecessary trailing zeros
 * (e.g., 5.00 -> 5, 2.30 -> 2.3, 0.125 -> 0.125)
 */
function formatStockValue(val) {
  if (val === null || val === undefined || isNaN(val)) return '0';
  const num = Number(val);
  if (Number.isInteger(num)) {
    return num.toLocaleString();
  }
  // Trim trailing decimal zeros cleanly
  return parseFloat(num.toFixed(3)).toString();
}

export default function StockBadge({
  stock,
  uom,
  unit,
  lowThreshold = 5,
  reorderLevel,
  isService = false,
  trackStock = true,
  size = 'md',
  showIcon = true,
  showUnit = true,
  showLabel = false,
  style = {},
  className = '',
  title,
}) {
  const displayUnit = uom || unit || '';
  const threshold = typeof reorderLevel === 'number' && reorderLevel > 0 ? reorderLevel : lowThreshold;

  // Determine inventory state
  const state = useMemo(() => {
    if (isService || trackStock === false || stock === 'unlimited' || stock === Infinity) {
      return {
        type: 'unlimited',
        icon: '♾️',
        label: 'Service / Unlimited',
        bg: '#f8fafc',
        color: '#475569',
        border: '#cbd5e1',
        tooltip: 'Non-inventory service or unlimited item',
      };
    }

    if (stock === null || stock === undefined || stock === '') {
      return {
        type: 'unknown',
        icon: '⚪',
        label: 'N/A',
        bg: '#f3f4f6',
        color: '#6b7280',
        border: '#e5e7eb',
        tooltip: 'Stock quantity not specified',
      };
    }

    const numericStock = parseFloat(stock);

    if (isNaN(numericStock)) {
      return {
        type: 'unknown',
        icon: '⚪',
        label: 'N/A',
        bg: '#f3f4f6',
        color: '#6b7280',
        border: '#e5e7eb',
        tooltip: 'Invalid stock count',
      };
    }

    if (numericStock < 0) {
      return {
        type: 'negative',
        icon: '⚠️',
        label: 'Oversold',
        bg: '#fff1f2',
        color: '#e11d48',
        border: '#fecdd3',
        tooltip: `Negative stock (${formatStockValue(numericStock)}). Immediate replenishment needed.`,
      };
    }

    if (numericStock === 0) {
      return {
        type: 'zero',
        icon: '🔴',
        label: 'Out of Stock',
        bg: '#fef2f2',
        color: '#dc2626',
        border: '#fee2e2',
        tooltip: 'Out of stock (0 items remaining)',
      };
    }

    if (numericStock <= threshold) {
      return {
        type: 'low',
        icon: '🟡',
        label: 'Low Stock',
        bg: '#fffbeb',
        color: '#d97706',
        border: '#fde68a',
        tooltip: `Low stock warning (${formatStockValue(numericStock)} <= threshold of ${threshold})`,
      };
    }

    return {
      type: 'ok',
      icon: '🟢',
      label: 'In Stock',
      bg: '#f0fdf4',
      color: '#16a34a',
      border: '#bbf7d0',
      tooltip: `In stock (${formatStockValue(numericStock)} available)`,
    };
  }, [stock, isService, trackStock, threshold]);

  // Dimension scaling by size
  const sizeStyles = useMemo(() => {
    switch (size) {
      case 'sm':
        return {
          fontSize: 10,
          padding: '1px 6px',
          borderRadius: 4,
          gap: 2,
        };
      case 'lg':
        return {
          fontSize: 13,
          padding: '4px 10px',
          borderRadius: 6,
          gap: 5,
        };
      case 'md':
      default:
        return {
          fontSize: 11,
          padding: '2px 8px',
          borderRadius: 5,
          gap: 3,
        };
    }
  }, [size]);

  // Clean UOM string ignoring redundant default identifiers
  const formattedUom = useMemo(() => {
    if (!showUnit || !displayUnit) return '';
    const clean = displayUnit.trim().toLowerCase();
    if (clean === 'unit' || clean === 'units' || clean === 'none' || clean === 'item') {
      return '';
    }
    return ` ${displayUnit.trim()}`;
  }, [displayUnit, showUnit]);

  return (
    <span
      className={className}
      title={title || state.tooltip}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 600,
        lineHeight: 1.2,
        letterSpacing: '0.01em',
        backgroundColor: state.bg,
        color: state.color,
        border: `1px solid ${state.border}`,
        whiteSpace: 'nowrap',
        userSelect: 'none',
        verticalAlign: 'middle',
        boxSizing: 'border-box',
        ...sizeStyles,
        ...style,
      }}
    >
      {showIcon && (
        <span
          style={{
            fontSize: size === 'sm' ? 8 : size === 'lg' ? 12 : 10,
            lineHeight: 1,
            display: 'inline-block',
          }}
        >
          {state.icon}
        </span>
      )}

      {state.type === 'unlimited' ? (
        <span>{showLabel ? state.label : 'Unlimited'}</span>
      ) : state.type === 'unknown' ? (
        <span>{state.label}</span>
      ) : (
        <span>
          {formatStockValue(stock)}
          {formattedUom}
        </span>
      )}

      {showLabel && state.type !== 'unlimited' && state.type !== 'unknown' && (
        <span
          style={{
            marginLeft: 3,
            fontSize: size === 'sm' ? 8 : 9,
            textTransform: 'uppercase',
            opacity: 0.85,
            fontWeight: 700,
          }}
        >
          • {state.label}
        </span>
      )}
    </span>
  );
}
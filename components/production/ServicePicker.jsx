'use client';

// ============================================================================
// File: components/production/ServicePicker.jsx
// Description: Zero-Quota Service Search & Auto-Suggest Picker for Weerakkodi POS.
// Features:
//   - Zero Firebase Quota: Aggregates from Dexie IndexedDB + Local Production History
//   - Built-in Common Service Presets (Vehicle Repair, Machining, Industrial Maintenance)
//   - Full Keyboard Accessibility (Arrow Up/Down, Enter to Select, Escape to Close)
//   - Auto Price/Rate detection from historical service records
//   - Multi-device & Mobile Touch Optimized (Click Outside / Touchstart Dismissal)
// ============================================================================

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { T } from './translations';
import { S } from './styles';
import { db } from '@/lib/dexieDb';

// Common automotive, machining, and industrial service presets for rapid zero-entry selection
const DEFAULT_SERVICE_PRESETS = [
  { name: 'Full Lubrication & Oil Service', category: 'Automotive', defaultRate: 3500 },
  { name: 'Engine Oil & Filter Change', category: 'Automotive', defaultRate: 2500 },
  { name: 'Brake Pad Replacement & Bleeding', category: 'Automotive', defaultRate: 3000 },
  { name: 'Clutch & Transmission Repair', category: 'Automotive', defaultRate: 7500 },
  { name: 'Suspension & Bush Replacement', category: 'Automotive', defaultRate: 4500 },
  { name: 'Wheel Alignment & Balancing', category: 'Automotive', defaultRate: 2000 },
  { name: 'Engine Tune-up & Diagnostics', category: 'Automotive', defaultRate: 4000 },
  { name: 'A/C Gas Refill & System Service', category: 'Automotive', defaultRate: 5500 },
  { name: 'Full Body Wash & Vacuum Clean', category: 'Detailing', defaultRate: 1800 },
  { name: 'Electrical & Battery Checkup', category: 'Electrical', defaultRate: 1500 },
  { name: 'Radiator Flush & Coolant Service', category: 'Cooling', defaultRate: 2200 },
  { name: 'Lathe Work / Precision Machining', category: 'Industrial', defaultRate: 5000 },
  { name: 'Welding & Custom Fabrication', category: 'Industrial', defaultRate: 4000 },
  { name: 'Hydraulic Cylinder Seal Repair', category: 'Heavy Machinery', defaultRate: 8500 },
  { name: 'Diesel Pump & Injector Service', category: 'Fuel System', defaultRate: 9500 },
];

export default function ServicePicker({
  lang = 'si',
  value = '',
  entries = [],
  onChange,
  onSelectService,
  placeholder,
  disabled = false,
  style = {},
  className = '',
  allowCustom = true,
  autoFocus = false,
}) {
  const t = T[lang] || T.si || {};
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(value || '');
  const [catalogServices, setCatalogServices] = useState([]);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  // Sync internal state when parent value changes
  useEffect(() => {
    setSearchQuery(value || '');
  }, [value]);

  // Load service-type items from local Dexie database without consuming Firebase Quota
  useEffect(() => {
    let isMounted = true;
    const fetchLocalServices = async () => {
      try {
        if (!db || !db.items) return;
        const localItems = await db.items.toArray();
        if (isMounted && Array.isArray(localItems)) {
          const serviceItems = localItems
            .filter((item) => {
              const itemType = (item.type || item.category || '').toLowerCase();
              return itemType === 'service' || item.isService === true;
            })
            .map((item) => ({
              name: item.name || item.title || '',
              category: item.category || 'Custom Service',
              defaultRate: Number(item.sellingPrice || item.price || item.rate || 0),
              unit: item.unit || 'job',
              id: item.id,
            }))
            .filter((item) => Boolean(item.name));

          setCatalogServices(serviceItems);
        }
      } catch (err) {
        console.warn('ServicePicker: Could not load services from local Dexie store', err);
      }
    };

    fetchLocalServices();

    const handleDexieMutation = (e) => {
      if (e?.detail?.table === 'items') {
        fetchLocalServices();
      }
    };

    window.addEventListener('dexie-data-mutated', handleDexieMutation);
    return () => {
      isMounted = false;
      window.removeEventListener('dexie-data-mutated', handleDexieMutation);
    };
  }, []);

  // Close dropdown on outside click or touch
  useEffect(() => {
    const handleOutsideInteraction = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setHighlightIndex(-1);
      }
    };

    document.addEventListener('mousedown', handleOutsideInteraction);
    document.addEventListener('touchstart', handleOutsideInteraction);
    return () => {
      document.removeEventListener('mousedown', handleOutsideInteraction);
      document.removeEventListener('touchstart', handleOutsideInteraction);
    };
  }, []);

  // Auto-focus input if requested
  useEffect(() => {
    if (autoFocus && inputRef.current) {
      inputRef.current.focus();
    }
  }, [autoFocus]);

  // Aggregate suggestions from historical entries, Dexie catalog, and built-in presets
  const suggestions = useMemo(() => {
    const serviceMap = new Map();

    // 1. Add Dexie Catalog Services
    catalogServices.forEach((cs) => {
      if (cs.name) {
        const key = cs.name.trim().toLowerCase();
        serviceMap.set(key, {
          name: cs.name.trim(),
          category: cs.category || 'Catalog Service',
          defaultRate: cs.defaultRate || 0,
          source: 'catalog',
        });
      }
    });

    // 2. Add Historical Production / Service entries
    if (Array.isArray(entries)) {
      entries.forEach((entry) => {
        if (Array.isArray(entry.serviceItems)) {
          entry.serviceItems.forEach((si) => {
            if (si && si.name) {
              const name = si.name.trim();
              const key = name.toLowerCase();
              if (!serviceMap.has(key)) {
                serviceMap.set(key, {
                  name,
                  category: 'History',
                  defaultRate: Number(si.cost || si.amount || si.price || 0),
                  source: 'history',
                });
              }
            }
          });
        }
      });
    }

    // 3. Add Common Default Presets
    DEFAULT_SERVICE_PRESETS.forEach((preset) => {
      const key = preset.name.toLowerCase();
      if (!serviceMap.has(key)) {
        serviceMap.set(key, {
          name: preset.name,
          category: preset.category || 'Preset',
          defaultRate: preset.defaultRate || 0,
          source: 'preset',
        });
      }
    });

    const allServices = Array.from(serviceMap.values());
    const query = (searchQuery || '').trim().toLowerCase();

    if (!query) {
      return allServices.slice(0, 15);
    }

    return allServices
      .filter((item) => {
        const n = item.name.toLowerCase();
        const c = (item.category || '').toLowerCase();
        return n.includes(query) || c.includes(query);
      })
      .slice(0, 15);
  }, [catalogServices, entries, searchQuery]);

  // Select a service item and emit callbacks
  const handleSelect = useCallback(
    (item) => {
      const serviceName = typeof item === 'string' ? item : item.name;
      setSearchQuery(serviceName);
      setOpen(false);
      setHighlightIndex(-1);

      if (onChange) {
        onChange(serviceName);
      }

      if (onSelectService && typeof item === 'object') {
        onSelectService(item);
      }
    },
    [onChange, onSelectService]
  );

  // Clear current input
  const handleClear = (e) => {
    e.stopPropagation();
    setSearchQuery('');
    setHighlightIndex(-1);
    if (onChange) onChange('');
    if (inputRef.current) inputRef.current.focus();
  };

  // Keyboard navigation handler (Up, Down, Enter, Escape)
  const handleKeyDown = (e) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        setOpen(true);
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightIndex >= 0 && highlightIndex < suggestions.length) {
        handleSelect(suggestions[highlightIndex]);
      } else if (allowCustom && searchQuery.trim()) {
        handleSelect({
          name: searchQuery.trim(),
          category: 'Custom Service',
          defaultRate: 0,
        });
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      setHighlightIndex(-1);
    }
  };

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        position: 'relative',
        flex: 2,
        minWidth: 180,
        ...style,
      }}
    >
      <div style={{ position: 'relative', width: '100%', display: 'flex', alignItems: 'center' }}>
        <input
          ref={inputRef}
          type="text"
          value={searchQuery}
          disabled={disabled}
          onChange={(e) => {
            const val = e.target.value;
            setSearchQuery(val);
            if (onChange) onChange(val);
            setOpen(true);
            setHighlightIndex(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder || t.searchService || 'Search or enter service name...'}
          style={{
            width: '100%',
            padding: '10px 32px 10px 12px',
            borderRadius: 8,
            border: open ? '1.5px solid #2563eb' : '1px solid #d1d5db',
            fontSize: 14,
            outline: 'none',
            boxSizing: 'border-box',
            backgroundColor: disabled ? '#f3f4f6' : '#ffffff',
            color: '#111827',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
            boxShadow: open ? '0 0 0 3px rgba(37, 99, 235, 0.12)' : 'none',
          }}
        />

        {searchQuery && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            tabIndex={-1}
            title={t.clear || 'Clear'}
            style={{
              position: 'absolute',
              right: 8,
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'transparent',
              border: 'none',
              color: '#9ca3af',
              fontSize: 14,
              cursor: 'pointer',
              padding: '4px 6px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        )}
      </div>

      {open && !disabled && (
        <div
          style={{
            ...(S.dropdown || {}),
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 350,
            backgroundColor: '#ffffff',
            borderRadius: 8,
            border: '1px solid #e5e7eb',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
            maxHeight: 260,
            overflowY: 'auto',
          }}
        >
          {suggestions.length > 0 ? (
            suggestions.map((item, index) => {
              const isHighlighted = index === highlightIndex;
              return (
                <div
                  key={`${item.name}-${index}`}
                  onClick={() => handleSelect(item)}
                  onMouseEnter={() => setHighlightIndex(index)}
                  style={{
                    ...(S.dropItem || {}),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 12px',
                    cursor: 'pointer',
                    backgroundColor: isHighlighted ? '#eff6ff' : '#ffffff',
                    borderBottom: index === suggestions.length - 1 ? 'none' : '1px solid #f3f4f6',
                    transition: 'background-color 0.1s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
                    <span style={{ fontSize: 15, flexShrink: 0 }}>
                      {item.category === 'Detailing' ? '🧼' : item.category === 'Electrical' ? '⚡' : '🛠️'}
                    </span>
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 500,
                        color: isHighlighted ? '#1d4ed8' : '#1f2937',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.name}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {item.defaultRate > 0 && (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: '#059669',
                          backgroundColor: '#ecfdf5',
                          padding: '2px 6px',
                          borderRadius: 4,
                        }}
                      >
                        Rs. {item.defaultRate.toLocaleString()}
                      </span>
                    )}
                    <span
                      style={{
                        fontSize: 10,
                        color: '#6b7280',
                        backgroundColor: '#f3f4f6',
                        padding: '2px 5px',
                        borderRadius: 4,
                        textTransform: 'uppercase',
                      }}
                    >
                      {item.category}
                    </span>
                  </div>
                </div>
              );
            })
          ) : (
            <div style={{ padding: '12px 14px', textAlign: 'center', color: '#6b7280', fontSize: 13 }}>
              {allowCustom && searchQuery.trim() ? (
                <div
                  onClick={() =>
                    handleSelect({
                      name: searchQuery.trim(),
                      category: 'Custom Service',
                      defaultRate: 0,
                    })
                  }
                  style={{
                    cursor: 'pointer',
                    color: '#2563eb',
                    fontWeight: 500,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <span>➕</span>
                  <span>
                    {t.useCustomService || 'Use custom service'}: &ldquo;<strong>{searchQuery.trim()}</strong>&rdquo;
                  </span>
                </div>
              ) : (
                <span>{t.noServicesFound || 'No matching services found'}</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
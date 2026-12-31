'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Search, X, Tag, Sparkles, Clock, ArrowRight } from 'lucide-react';
import rawDexieDb from '@/lib/dexieDb';
import { T } from './translations';
import { S } from './styles';

// Resilient Dexie instance selector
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

// Common Default Industrial / Production Expense Suggestions
const DEFAULT_EXPENSE_SUGGESTIONS = [
  'විදුලි බිල (Electricity Bill)',
  'ජල බිල (Water Bill)',
  'ඉන්ධන / ඩීසල් (Fuel & Diesel)',
  'යන්ත්‍ර නඩත්තු සහ අලුත්වැඩියා (Machine Repair & Maintenance)',
  'දෛනික කම්කරු වැටුප් (Daily Labor Wages)',
  'ප්‍රවාහන සහ පැටවුම් ගාස්තු (Transport & Loading Fees)',
  'ඇසුරුම් ද්‍රව්‍ය සහ බෑග් (Packaging Materials & Sacks)',
  'යන්ත්‍ර ලිහිසි තෙල් / ග්‍රීස් (Lubricant & Machine Grease)',
  'ආරක්ෂිත උපකරණ සහ ඇඳුම් (Safety Equipment & PPE)',
  'කර්මාන්තශාලා පිරිසිදු කිරීම් (Factory Cleaning Supplies)',
  'අමතර කොටස් මිලදී ගැනීම් (Spare Parts Purchase)',
  'ආහාර සහ තේ පැන් වියදම් (Staff Meals & Tea Expense)',
];

export default function ExpenseNamePicker({
  lang = 'si',
  value = '',
  entries = [],
  onChange,
  onSelectExpense,
  placeholder,
  className = '',
  style = {},
  disabled = false,
}) {
  const t = T?.[lang] || T?.si || {
    searchExpense: 'වියදම් වර්ගය හෝ නම සොයන්න...',
  };

  const [open, setOpen] = useState(false);
  const [queryText, setQueryText] = useState(value || '');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [historicalSuggestions, setHistoricalSuggestions] = useState([]);
  
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const dropdownRef = useRef(null);

  // Sync internal query when value prop changes
  useEffect(() => {
    setQueryText(value || '');
  }, [value]);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch historical expense names from Local Dexie DB (0% Firebase Quota)
  useEffect(() => {
    let isMounted = true;
    const fetchHistoricalNames = async () => {
      try {
        const uniqueNames = new Set();

        // 1. Read from Dexie expenses table
        const expTable = getDexieTable(localDb, 'expenses');
        if (expTable) {
          const recentExpenses = await expTable.limit(100).toArray();
          recentExpenses.forEach((exp) => {
            const desc = exp.description || exp.name || exp.title || exp.expenseName;
            if (desc && typeof desc === 'string' && desc.trim().length > 1) {
              uniqueNames.add(desc.trim());
            }
          });
        }

        // 2. Read from Dexie cashTransactions (where type == 'out')
        const cashTable = getDexieTable(localDb, 'cashTransactions');
        if (cashTable) {
          const recentCashOut = await cashTable
            .filter((tx) => tx.type === 'out')
            .limit(100)
            .toArray();
          recentCashOut.forEach((tx) => {
            if (tx.description && typeof tx.description === 'string') {
              const clean = tx.description.replace(/^[📉🏭🌿\s]+/, '').trim();
              if (clean.length > 1) uniqueNames.add(clean);
            }
          });
        }

        // 3. Read from Dexie productionEntries (where expenseItems exists)
        const prodTable = getDexieTable(localDb, 'productionEntries');
        if (prodTable) {
          const recentProd = await prodTable.limit(100).toArray();
          recentProd.forEach((p) => {
            p.expenseItems?.forEach((item) => {
              const desc = item.description || item.itemName || item.name;
              if (desc && typeof desc === 'string' && desc.trim().length > 1) {
                uniqueNames.add(desc.trim());
              }
            });
          });
        }

        if (isMounted) {
          setHistoricalSuggestions(Array.from(uniqueNames));
        }
      } catch (err) {
        console.warn('[ExpenseNamePicker] Dexie historical suggestions fetch skipped:', err);
      }
    };

    fetchHistoricalNames();
    return () => {
      isMounted = false;
    };
  }, []);

  // Combine prop entries, local Dexie history, and defaults
  const suggestions = useMemo(() => {
    const namesSet = new Set();

    // 1. Collect from prop entries
    if (Array.isArray(entries)) {
      entries.forEach((e) => {
        e.expenseItems?.forEach((x) => {
          const desc = x.description || x.itemName || x.name;
          if (desc && typeof desc === 'string') {
            namesSet.add(desc.trim());
          }
        });
      });
    }

    // 2. Collect from Dexie database history
    historicalSuggestions.forEach((name) => namesSet.add(name));

    // 3. Append default industrial suggestions
    DEFAULT_EXPENSE_SUGGESTIONS.forEach((def) => namesSet.add(def));

    const allList = Array.from(namesSet);
    const q = (queryText || '').toLowerCase().trim();

    if (!q) {
      return allList.slice(0, 12);
    }

    return allList
      .filter((item) => item.toLowerCase().includes(q))
      .slice(0, 15);
  }, [entries, historicalSuggestions, queryText]);

  // Handle selection of suggestion
  const handleSelect = useCallback(
    (selectedName) => {
      setQueryText(selectedName);
      onChange?.(selectedName);
      onSelectExpense?.(selectedName);
      setOpen(false);
      setActiveIndex(-1);
    },
    [onChange, onSelectExpense]
  );

  // Keyboard navigation handler (Arrow Up, Down, Enter, Escape)
  const handleKeyDown = (e) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter') {
      if (open && activeIndex >= 0 && activeIndex < suggestions.length) {
        e.preventDefault();
        handleSelect(suggestions[activeIndex]);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  // Scroll active item into view
  useEffect(() => {
    if (activeIndex >= 0 && dropdownRef.current) {
      const activeEl = dropdownRef.current.children[activeIndex];
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [activeIndex]);

  return (
    <div
      ref={containerRef}
      className={`relative flex-1 ${className}`}
      style={{ position: 'relative', flex: 1, ...style }}
    >
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          disabled={disabled}
          value={queryText}
          onChange={(e) => {
            const nextVal = e.target.value;
            setQueryText(nextVal);
            onChange?.(nextVal);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder || t.searchExpense || 'Search or enter expense name...'}
          className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800 placeholder-slate-400 transition pr-8"
        />

        {queryText && !disabled && (
          <button
            type="button"
            onClick={() => {
              setQueryText('');
              onChange?.('');
              setOpen(true);
              inputRef.current?.focus();
            }}
            className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 rounded-md transition"
            title="මකන්න (Clear)"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Autocomplete Dropdown */}
      {open && suggestions.length > 0 && (
        <div
          ref={dropdownRef}
          className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-2xl z-[300] max-h-60 overflow-y-auto divide-y divide-slate-100 text-xs animate-in fade-in duration-100"
          style={{ ...S?.dropdown, zIndex: 300 }}
        >
          <div className="px-3 py-1.5 bg-slate-50/80 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-3 h-3 text-blue-500" />
            <span>යෝජිත වියදම් වර්ග (Suggested Expense Names)</span>
          </div>

          {suggestions.map((name, idx) => {
            const isSelected = activeIndex === idx;
            return (
              <div
                key={idx}
                onClick={() => handleSelect(name)}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`px-3.5 py-2.5 cursor-pointer flex items-center justify-between transition group ${
                  isSelected ? 'bg-blue-50 text-blue-700 font-bold' : 'hover:bg-slate-50 text-slate-700'
                }`}
                style={S?.dropItem}
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="text-amber-600 shrink-0">💸</span>
                  <span className="truncate">{name}</span>
                </div>
                <ArrowRight
                  className={`w-3.5 h-3.5 text-slate-300 transition shrink-0 ${
                    isSelected ? 'text-blue-600 translate-x-0.5' : 'group-hover:text-slate-400'
                  }`}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
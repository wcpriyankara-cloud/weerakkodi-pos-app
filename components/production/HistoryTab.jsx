'use client';

import React, { useState, useMemo, useCallback } from 'react';
import {
  Search,
  Calendar,
  Filter,
  X,
  Printer,
  Trash2,
  FileText,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Layers,
  ChevronDown,
  ChevronUp,
  CreditCard,
  User,
  Truck,
  Package,
  Wrench,
  CheckCircle,
  Clock,
  AlertCircle,
  Share2,
} from 'lucide-react';
import { auth } from '../../firebaseConfig';
import { nn, fmt, todayStr, getWeekStart, getMonthStart } from './utils';
import { PAY_OPTIONS } from './constants';
import ShareActions from './ShareActions';
import BillModal from './BillModal';

const SUPER_ADMIN_EMAIL = 'wcpriyankara@gmail.com';

export default function HistoryTab({
  entries = [],
  onDelete,
  t: propT,
  lang = 'si',
  invSettings,
  uid,
  user: propUser,
  userProfile: propUserProfile,
  isPro: propIsPro,
}) {
  const activeUser = propUser || auth?.currentUser || null;
  const activeProfile = propUserProfile || null;

  // Language Dictionary Fallback
  const t = propT || {
    searchHistory: 'ඉතිහාසය සොයන්න (Batch #, පාරිභෝගිකයා, වාහනය)...',
    today: 'අද',
    thisWeek: 'මෙම සතිය',
    thisMonth: 'මෙම මාසය',
    allTime: 'සියල්ල',
    fromDate: 'සිට',
    toDate: 'දක්වා',
    allCustomers: 'සියලුම පාරිභෝගිකයන්',
    all: 'සියලු වර්ග',
    incomeOnly: 'ආදායම් පමණක්',
    expenseOnly: 'වියදම් පමණක්',
    clearFilters: 'පෙරහන් මකන්න',
    totalEntries: 'මුළු සටහන්',
    income: 'මුළු ආදායම',
    expense: 'මුළු වියදම',
    profit: 'ශුද්ධ ලාභය',
    noData: 'දත්ත කිසිවක් හමු නොවීය',
    outputProducts: 'නිෂ්පාදිත භාණ්ඩ (Outputs)',
    services: 'සේවාවන් (Services)',
    parts: 'අමතර කොටස් (Parts)',
    paymentMethod: 'ගෙවීම් ක්‍රමය',
    balanceDue: 'ඉතිරි ශේෂය',
    remark: 'සටහන් / Remarks',
    deleteConfirm: 'මෙම නිෂ්පාදන සටහන ස්ථිරවම මකා දැමීමට අවශ්‍යද?',
    printBill: 'බිල්පත මුද්‍රණය',
  };

  // Super Admin & Pro Tier Resolution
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

  // Filter States
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState('allTime');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [filterCust, setFilterCust] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [expanded, setExpanded] = useState(null);

  // Bill Modal Print Engine State (Routed to InvoiceOutputManager)
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [selectedEntryForBill, setSelectedEntryForBill] = useState(null);

  // Quick Date Preset Handler
  const preset = (p) => {
    setDateRange(p);
    if (p === 'today') {
      const td = typeof todayStr === 'function' ? todayStr() : new Date().toISOString().split('T')[0];
      setFromDate(td);
      setToDate(td);
    } else if (p === 'thisWeek') {
      const ws = typeof getWeekStart === 'function' ? getWeekStart() : new Date().toISOString().split('T')[0];
      const td = typeof todayStr === 'function' ? todayStr() : new Date().toISOString().split('T')[0];
      setFromDate(ws);
      setToDate(td);
    } else if (p === 'thisMonth') {
      const ms = typeof getMonthStart === 'function' ? getMonthStart() : new Date().toISOString().split('T')[0];
      const td = typeof todayStr === 'function' ? todayStr() : new Date().toISOString().split('T')[0];
      setFromDate(ms);
      setToDate(td);
    } else {
      setFromDate('');
      setToDate('');
    }
  };

  // Filter user tenant entries
  const userEntries = useMemo(() => {
    if (!cleanUid) return entries;
    return entries.filter((e) => {
      const itemUid = e.uid || e.userId || e.tenantId || '';
      return !itemUid || itemUid === cleanUid;
    });
  }, [entries, cleanUid]);

  // Unique customers for dropdown filter
  const custs = useMemo(() => {
    const n = new Set();
    userEntries.forEach((e) => {
      if (e.customerName && typeof e.customerName === 'string' && e.customerName.trim()) {
        n.add(e.customerName.trim());
      }
    });
    return Array.from(n).sort((a, b) => a.localeCompare(b));
  }, [userEntries]);

  // Main filtered entries list
  const filtered = useMemo(() => {
    return userEntries.filter((e) => {
      if (fromDate && e.date < fromDate) return false;
      if (toDate && e.date > toDate) return false;
      if (filterCust && (e.customerName || '').trim() !== filterCust) return false;
      if (filterType === 'incomeOnly' && nn(e.totalIncome) <= 0) return false;
      if (filterType === 'expenseOnly' && nn(e.totalCost) <= 0 && !e.isStandaloneExpense)
        return false;

      if (search.trim()) {
        const s = search.toLowerCase();
        const targetStr = `${e.customerName || ''} ${e.vehicleNumber || ''} ${
          e.batchNumber || ''
        } ${e.invoiceNumber || ''} ${e.id || ''} ${e.date || ''} ${e.shift || ''} ${
          e.supervisor || ''
        } ${e.machineName || ''}`.toLowerCase();
        if (!targetStr.includes(s)) return false;
      }
      return true;
    });
  }, [userEntries, fromDate, toDate, filterCust, filterType, search]);

  // Financial totals
  const totalIncome = useMemo(
    () => filtered.reduce((sum, e) => sum + (nn(e.totalIncome) || 0), 0),
    [filtered]
  );
  const totalCost = useMemo(
    () => filtered.reduce((sum, e) => sum + (nn(e.totalCost) || 0), 0),
    [filtered]
  );
  const netProfit = totalIncome - totalCost;

  const clearFilters = () => {
    setSearch('');
    setDateRange('allTime');
    setFromDate('');
    setToDate('');
    setFilterCust('');
    setFilterType('all');
  };

  const hasFilter = Boolean(search || fromDate || toDate || filterCust || filterType !== 'all');

  const pmIcon = (m) => {
    const f = PAY_OPTIONS?.find((p) => p.key === m);
    return f ? `${f.icon} ${f.label}` : m || 'Cash';
  };

  // Open Bill Modal (InvoiceOutputManager)
  const handleOpenBill = useCallback((e, entry) => {
    e?.stopPropagation?.();
    setSelectedEntryForBill(entry);
    setBillModalOpen(true);
  }, []);

  return (
    <div className="space-y-4">
      {/* Bill Output Modal Engine */}
      {billModalOpen && selectedEntryForBill && (
        <BillModal
          isOpen={billModalOpen}
          onClose={() => {
            setBillModalOpen(false);
            setSelectedEntryForBill(null);
          }}
          entry={selectedEntryForBill}
        />
      )}

      {/* Storage Tier Banner */}
      <div
        className={`flex items-center justify-between px-4 py-2.5 rounded-xl border text-xs font-bold transition ${
          isPro
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-slate-50 border-slate-200 text-slate-700'
        }`}
      >
        <span className="flex items-center gap-1.5">
          {isPro ? '☁️ Cloud Sync Active (Pro Plan)' : '💻 PC Offline Storage (Free Tier - 0% Firebase Quota)'}
        </span>
        <span className="text-[11px] text-slate-500 font-semibold">
          👤 User Records: {userEntries.length}
        </span>
      </div>

      {/* Filter Card */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchHistory}
            className="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Date Presets */}
        <div className="flex gap-1.5 flex-wrap">
          {[
            ['today', t.today],
            ['thisWeek', t.thisWeek],
            ['thisMonth', t.thisMonth],
            ['allTime', t.allTime],
          ].map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => preset(k)}
              className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold border transition ${
                dateRange === k
                  ? 'bg-blue-50 border-blue-500 text-blue-700'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {l}
            </button>
          ))}
        </div>

        {/* Custom Date Range */}
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">{t.fromDate}</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setDateRange('');
              }}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 font-medium"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">{t.toDate}</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setDateRange('');
              }}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 font-medium"
            />
          </div>
        </div>

        {/* Customer & Type Dropdowns */}
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <select
            value={filterCust}
            onChange={(e) => setFilterCust(e.target.value)}
            className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:bg-white focus:outline-none"
          >
            <option value="">{t.allCustomers}</option>
            {custs.map((c) => (
              <option key={c} value={c}>
                👤 {c}
              </option>
            ))}
          </select>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:bg-white focus:outline-none"
          >
            <option value="all">{t.all}</option>
            <option value="incomeOnly">⬇️ {t.incomeOnly}</option>
            <option value="expenseOnly">⬆️ {t.expenseOnly}</option>
          </select>
        </div>

        {/* Clear Filters Button */}
        {hasFilter && (
          <button
            type="button"
            onClick={clearFilters}
            className="w-full py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5"
          >
            <X className="w-3.5 h-3.5" />
            <span>{t.clearFilters}</span>
          </button>
        )}
      </div>

      {/* Financial Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
          <span className="text-[10px] font-bold text-slate-400 block">{t.totalEntries}</span>
          <span className="text-base font-black text-slate-800">{filtered.length}</span>
        </div>

        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
          <span className="text-[10px] font-bold text-emerald-600 block">{t.income}</span>
          <span className="text-base font-black text-emerald-700">Rs.{fmt ? fmt(totalIncome) : totalIncome.toFixed(2)}</span>
        </div>

        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-center">
          <span className="text-[10px] font-bold text-rose-600 block">{t.expense}</span>
          <span className="text-base font-black text-rose-700">Rs.{fmt ? fmt(totalCost) : totalCost.toFixed(2)}</span>
        </div>

        <div className={`rounded-xl p-3 text-center border ${netProfit >= 0 ? 'bg-blue-50 border-blue-200' : 'bg-amber-50 border-amber-200'}`}>
          <span className="text-[10px] font-bold text-slate-500 block">{t.profit}</span>
          <span className={`text-base font-black ${netProfit >= 0 ? 'text-blue-700' : 'text-amber-700'}`}>
            Rs.{fmt ? fmt(netProfit) : netProfit.toFixed(2)}
          </span>
        </div>
      </div>

      {/* Records List */}
      {!filtered.length ? (
        <div className="bg-white border border-slate-200 rounded-2xl py-12 px-4 text-center text-slate-400 text-xs">
          📭 {t.noData}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((e) => {
            const isO = expanded === e.id;
            return (
              <div
                key={e.id}
                className={`bg-white rounded-2xl border transition-all overflow-hidden shadow-sm ${
                  isO ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Header Row */}
                <div
                  onClick={() => setExpanded(isO ? null : e.id)}
                  className="flex items-center justify-between p-4 cursor-pointer select-none gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-xs text-slate-800 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-blue-600" />
                        {e.date}
                      </span>

                      {e.shift && (
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-[10px] font-bold rounded-md">
                          {t[e.shift] || e.shift}
                        </span>
                      )}

                      {e.paymentStatus === 'paid' && (
                        <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-extrabold rounded-md flex items-center gap-1">
                          <CheckCircle className="w-3 h-3 text-emerald-600" /> Paid
                        </span>
                      )}
                      {e.paymentStatus === 'partial' && (
                        <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-extrabold rounded-md flex items-center gap-1">
                          <Clock className="w-3 h-3 text-amber-600" /> Partial
                        </span>
                      )}
                      {e.paymentStatus === 'pending' && (
                        <span className="px-2 py-0.5 bg-rose-100 text-rose-800 text-[10px] font-extrabold rounded-md flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 text-rose-600" /> Pending
                        </span>
                      )}
                      {e.isStandaloneExpense && (
                        <span className="px-2 py-0.5 bg-rose-50 text-rose-700 text-[10px] font-bold rounded-md">
                          💸 Expense
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 truncate">
                      {e.customerName && <span className="truncate">👤 {e.customerName}</span>}
                      {e.vehicleNumber && <span>🚗 {e.vehicleNumber}</span>}
                      {e.batchNumber && <span className="font-mono">📋 #{e.batchNumber}</span>}
                    </div>
                  </div>

                  {/* Financials & Quick Print Button */}
                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-right">
                      {nn(e.totalIncome) > 0 && (
                        <div className="font-black text-xs text-emerald-600">
                          ⬇️ Rs.{fmt ? fmt(e.totalIncome) : e.totalIncome}
                        </div>
                      )}
                      {nn(e.totalCost) > 0 && (
                        <div className="font-bold text-[11px] text-rose-600">
                          ⬆️ Rs.{fmt ? fmt(e.totalCost) : e.totalCost}
                        </div>
                      )}
                    </div>

                    {/* Direct Print Bill Button */}
                    <button
                      type="button"
                      onClick={(ev) => handleOpenBill(ev, e)}
                      className="p-2 bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-600 rounded-xl transition shadow-sm"
                      title="බිල්පත මුද්‍රණය කරන්න (Print Bill / Voucher)"
                    >
                      <Printer className="w-4 h-4" />
                    </button>

                    <div className="text-slate-400">
                      {isO ? <ChevronUp className="w-4 h-4 text-blue-600" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </div>
                </div>

                {/* Expanded Details Section */}
                {isO && (
                  <div className="border-t border-slate-100 p-4 bg-slate-50/60 text-xs space-y-4 animate-in fade-in duration-100">
                    {/* Invoice & Batch Tags */}
                    {(e.invoiceNumber || e.batchNumber) && (
                      <div className="flex gap-2 flex-wrap">
                        {e.invoiceNumber && (
                          <div className="bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg text-blue-800 font-bold text-[11px]">
                            🧾 Invoice #{e.invoiceNumber}
                          </div>
                        )}
                        {e.batchNumber && (
                          <div className="bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg text-slate-700 font-bold text-[11px]">
                            📋 Batch #{e.batchNumber}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Output Finished Goods */}
                    {e.outputs?.length > 0 && (
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <div className="font-extrabold text-xs text-amber-700 mb-2 flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5" />
                          <span>{t.outputProducts}</span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {e.outputs.map((o, i) => {
                            const lineTotal = nn(o.qty) * (nn(o.unitPrice) || nn(o.unitCost) || 0);
                            return (
                              <div key={i} className="py-1.5 flex justify-between items-center text-[11px]">
                                <span className="font-medium text-slate-800">
                                  {o.product || o.name || o.itemName}: {nn(o.qty)} {o.unit || 'units'}
                                  {nn(o.unitPrice) > 0 ? ` × Rs.${fmt ? fmt(o.unitPrice) : o.unitPrice}` : ''}
                                </span>
                                {lineTotal > 0 && (
                                  <span className="font-bold text-emerald-600">
                                    Rs.{fmt ? fmt(lineTotal) : lineTotal}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Raw Material Inputs */}
                    {e.inputs?.length > 0 && (
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <div className="font-extrabold text-xs text-slate-700 mb-2 flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5 text-slate-500" />
                          <span>යොදාගත් අමුද්‍රව්‍ය (Raw Material Inputs)</span>
                        </div>
                        <div className="divide-y divide-slate-100 text-[11px]">
                          {e.inputs.map((inp, i) => (
                            <div key={i} className="py-1.5 flex justify-between items-center">
                              <span className="text-slate-700 font-medium">
                                {inp.name || inp.itemName}: {nn(inp.qty)} {inp.unit || 'units'}
                              </span>
                              <span className="font-bold text-slate-800">
                                Rs.{fmt ? fmt(inp.totalCost || nn(inp.qty) * nn(inp.unitCost)) : inp.totalCost}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Services Items */}
                    {e.serviceItems?.length > 0 && (
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <div className="font-extrabold text-xs text-slate-800 mb-2 flex items-center gap-1.5">
                          <Wrench className="w-3.5 h-3.5 text-blue-600" />
                          <span>{t.services}</span>
                        </div>
                        <table className="w-full text-[11px]">
                          <thead>
                            <tr className="border-b border-slate-100 text-slate-400 text-left">
                              <th className="py-1 font-semibold">Service</th>
                              <th className="py-1 text-right font-semibold">Rate</th>
                              <th className="py-1 text-right font-semibold">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {e.serviceItems.map((si, i) => (
                              <tr key={i}>
                                <td className="py-1 text-slate-800 font-medium">{si.name || '-'}</td>
                                <td className="py-1 text-right text-slate-600">Rs.{fmt ? fmt(si.rate) : si.rate}</td>
                                <td className="py-1 text-right font-bold text-slate-900">
                                  Rs.{fmt ? fmt(nn(si.qty || 1) * nn(si.rate)) : nn(si.rate)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Expense Breakdown */}
                    {e.expenseItems?.length > 0 && (
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <div className="font-extrabold text-xs text-rose-700 mb-2 flex items-center gap-1.5">
                          <TrendingDown className="w-3.5 h-3.5" />
                          <span>වියදම් විස්තරය (Expenses)</span>
                        </div>
                        <div className="divide-y divide-slate-100 text-[11px]">
                          {e.expenseItems.map((ex, i) => {
                            const expAmt =
                              nn(ex.qty) > 0 && nn(ex.unitPrice) > 0
                                ? nn(ex.qty) * nn(ex.unitPrice)
                                : nn(ex.amount || ex.total);
                            return (
                              <div key={i} className="py-1.5 flex justify-between items-center">
                                <span className="text-slate-700">
                                  {t[ex.category] || ex.category} — {ex.description || ex.itemName || 'Expense'}
                                  {nn(ex.qty) > 0 ? ` (${nn(ex.qty)} × Rs.${fmt ? fmt(ex.unitPrice) : ex.unitPrice})` : ''}
                                </span>
                                <span className="font-bold text-rose-600">Rs.{fmt ? fmt(expAmt) : expAmt}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Harvest Items */}
                    {e.harvests?.length > 0 && (
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <div className="font-extrabold text-xs text-emerald-700 mb-2 flex items-center gap-1.5">
                          <span>🌿 අස්වනු විකිණුම් (Harvest)</span>
                        </div>
                        <div className="divide-y divide-slate-100 text-[11px]">
                          {e.harvests.map((h, i) => (
                            <div key={i} className="py-1.5 flex justify-between items-center">
                              <span className="text-slate-700">
                                {h.crop}: {nn(h.qty)} {h.unit || 'kg'} × Rs.{fmt ? fmt(h.pricePerUnit) : h.pricePerUnit}
                              </span>
                              <span className="font-bold text-emerald-700">
                                Rs.{fmt ? fmt(nn(h.qty) * nn(h.pricePerUnit)) : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Payment Transactions */}
                    {e.payments?.length > 0 && (
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <div className="font-extrabold text-xs text-blue-700 mb-2 flex items-center gap-1.5">
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>{t.paymentMethod}</span>
                        </div>
                        <div className="divide-y divide-slate-100 text-[11px]">
                          {e.payments.map((p, i) => (
                            <div key={i} className="py-1.5 flex justify-between items-center">
                              <span className="text-slate-700 font-medium">{pmIcon(p.method)}</span>
                              <span className="font-bold text-slate-900">Rs.{fmt ? fmt(p.amount) : p.amount}</span>
                            </div>
                          ))}
                        </div>
                        {nn(e.balanceDue) > 0 && (
                          <div className="mt-2 pt-2 border-t border-dashed border-rose-200 text-right font-extrabold text-xs text-rose-600">
                            📌 {t.balanceDue}: Rs.{fmt ? fmt(e.balanceDue) : e.balanceDue}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Remarks / Notes */}
                    {e.remark && (
                      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-[11px]">
                        <span className="font-bold text-amber-800 block mb-1">📝 {t.remark}</span>
                        <p className="text-amber-900 whitespace-pre-wrap">{e.remark}</p>
                      </div>
                    )}

                    {/* Share Actions */}
                    <div className="pt-2">
                      <ShareActions
                        entry={e}
                        invSettings={invSettings}
                        lang={lang}
                        phone={e.customerPhone || ''}
                      />
                    </div>

                    {/* Footer Actions: Print Bill & Delete */}
                    <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                      <button
                        type="button"
                        onClick={(ev) => handleOpenBill(ev, e)}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-sm transition flex items-center gap-1.5"
                      >
                        <Printer className="w-4 h-4" />
                        <span>{t.printBill || 'බිල්පත මුද්‍රණය'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          if (window.confirm(t.deleteConfirm)) {
                            onDelete?.(e.id);
                          }
                        }}
                        className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>මකන්න</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
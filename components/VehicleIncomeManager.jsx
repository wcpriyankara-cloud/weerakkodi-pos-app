'use client';
// ═══════════════════════════════════════════════════════════════════════════════
// components/VehicleIncomeManager.jsx
// v39.0 — Dual-Tier Architecture: Free (0% Firebase Quota) vs Pro Cloud Sync
//        + Strict Multi-Tenant Data Isolation (Filtered by uid / userId)
//        + Super Admin Bypass (wcpriyankara@gmail.com)
//        + Local Dexie IndexedDB (Schema v18) + Synchronous LocalStorage Mirroring
//        + Zero Data Loss on F5 Refresh
//        + Full Vehicle & Trip Lifecycle (Cargo Picker, Stock Refill, Meters, Damage)
//        + Isolated Hidden Iframe Printing (A4 & 80mm POS Thermal)
// ═══════════════════════════════════════════════════════════════════════════════
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  collection, addDoc, updateDoc, doc, setDoc, deleteDoc,
  onSnapshot, query, where, orderBy, getDoc,
  Timestamp, serverTimestamp, increment, writeBatch
} from 'firebase/firestore';
import { db, auth } from '@/firebaseConfig';
import { getAuth, onAuthStateChanged } from 'firebase/auth';
import {
  localDb,
  db as dexieDb,
  getDexieTableSafe,
  getLocalRecords,
  saveLocalRecord,
  deleteLocalRecord
} from '@/lib/localDb';
import VehicleExpenseTab from './VehicleExpenseTab';
import InvoiceOutputManager from './InvoiceOutputManager';

// ─────────────────────────────────────────────────────────────────────────────
// Safe Dexie Local DB Table Lookup with Fallback
// ─────────────────────────────────────────────────────────────────────────────
const getTable = (tableName) => {
  try {
    if (typeof getDexieTableSafe === 'function') {
      const safe = getDexieTableSafe(tableName);
      if (safe) return safe;
    }
    const dbInst = dexieDb || localDb;
    if (dbInst?.table) {
      const registeredTables = dbInst.tables?.map((t) => t.name) || [];
      if (registeredTables.includes(tableName)) return dbInst.table(tableName);
      if (tableName === 'vehicleTrips' && registeredTables.includes('vehicleIncome')) return dbInst.table('vehicleIncome');
      if (tableName === 'vehicleIncome' && registeredTables.includes('vehicleTrips')) return dbInst.table('vehicleTrips');
      return dbInst.table(tableName);
    }
    if (dbInst?.[tableName]) return dbInst[tableName];
  } catch (e) {
    console.warn(`[Dexie] Table '${tableName}' lookup error:`, e);
  }
  return null;
};

// Dispatch mutation event for Cross-Device / Hard Disk JSON sync
const notifyDataMutation = (table, action, data) => {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('dexie-data-mutated', {
          detail: { table, action, data, timestamp: Date.now() },
        })
      );
      if (table === 'vehicleTrips') {
        window.dispatchEvent(
          new CustomEvent('dexie-data-mutated', {
            detail: { table: 'vehicleIncome', action, data, timestamp: Date.now() },
          })
        );
      }
    }
  } catch (e) {
    console.warn('Failed to dispatch dexie-data-mutated:', e);
  }
};

const generateLocalId = (prefix = 'id') =>
  `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

const SUPER_ADMIN_EMAIL = 'wcpriyankara@gmail.com';

const checkIsProUser = (user, userProfile, planStatus) => {
  if (!user) return false;
  if (user.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()) return true;
  if (userProfile?.role === 'super_admin' || userProfile?.role === 'admin') return true;
  if (userProfile?.isPro === true || userProfile?.subscriptionPlan === 'pro' || userProfile?.tier === 'pro') return true;
  if (planStatus?.isCloudEnabled) return true;
  return false;
};

const isMatchingTenant = (record, targetUid) => {
  if (!record) return false;
  const rUid = String(record.uid || record.userId || record.tenantId || '').trim();
  if (!rUid || rUid === 'default_tenant' || !targetUid || targetUid === 'default_tenant') return true;
  return rUid === targetUid;
};

/* ═══════════════════════════════════════
   1. CONSTANTS & TRANSLATIONS
   ═══════════════════════════════════════ */
const DP = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23e2e8f0' rx='10'/%3E%3Cpath d='M35 60l10-10 10 10 15-15 10 15' stroke='%2394a3b8' stroke-width='4' fill='none'/%3E%3Ccircle cx='65' cy='40' r='5' fill='%2394a3b8'/%3E%3C/svg%3E";

const TRANSLATIONS = {
  si: {
    title: 'වාහන ආදායම් කළමනාකරණය',
    vehicles: 'වාහන', trips: 'ගමන්', incomeTab: 'ආදායම්',
    expenses: 'වියදම්', reports: 'වාර්තා',
    addVehicle: 'වාහනයක් එකතු කරන්න', editVehicle: 'වාහන විස්තර සංස්කරණය',
    addTrip: 'ගමනක් එකතු කරන්න', editTrip: 'ගමන් විස්තර සංස්කරණය',
    edit: 'සංස්කරණය', delete: 'මකන්න',
    vehicleNo: 'වාහන අංකය', vehicleType: 'වාහන වර්ගය',
    driverName: 'රියදුරු නම', driverPhone: 'දුරකථනය',
    status: 'තත්ත්වය', active: 'සක්‍රීය', inactive: 'නිෂ්ක්‍රීය',
    tripDate: 'ගමන් දිනය', customer: 'පාරිභෝගිකයා',
    fare: 'ප්‍රවාහන ගාස්තුව', paidAmount: 'ගෙවන ලද මුදල',
    balanceDue: 'ඉතිරි ණය', save: 'සුරකින්න', cancel: 'අවලංගු',
    saving: 'සුරකිමින්...', noData: 'දත්ත නොමැත', amount: 'මුදල',
    totalIncome: 'මුළු ආදායම', totalExpense: 'මුළු වියදම',
    netProfit: 'ශුද්ධ ලාභය', allVehicles: 'සියලුම වාහන',
    selectVehicle: 'වාහනයක් තෝරන්න', totalBill: 'මුළු බිල්පත',
    received: 'ලැබුණු', close: 'වසන්න', print: 'මුද්‍රණය',
    sendBill: 'යවන්න', truck: 'ට්‍රක්', van: 'වෑන්',
    lorry: 'ලොරි', pickup: 'පිකප්', threewheel: 'ත්‍රීවීලර්',
    car: 'මෝටර් රථ', bus: 'බස් රථ', tractor: 'ට්‍රැක්ටර්', bike: 'යතුරුපැදි',
    guestCustomer: 'ආගන්තුක', from: 'සිට', to: 'දක්වා',
    searchCustomer: 'පාරිභෝගිකයා සොයන්න...',
    searchTrips: 'ගමන් සොයන්න...',
    paymentMethod: 'ගෙවීම් ක්‍රමය', cash: 'මුදල්', bank: 'බැංකු', credit: 'ණය',
    addGoods: '📦 භාණ්ඩ එකතු කරන්න', goodsName: 'භාණ්ඩ නම',
    qty: 'ප්‍රමාණය', unitPrice: 'එකක මිල', total: 'එකතුව',
    fromLocation: 'ආරම්භ ස්ථානය', toLocation: 'ගමනාන්තය',
    notes: 'සටහන්', vehicle: 'වාහනය', capacity: 'ධාරිතාව',
    noVehicles: 'වාහන නොමැත', tripCount: 'ගමන් ගණන',
    income: 'ආදායම', actions: 'ක්‍රියා', share: 'බෙදා ගන්න (WhatsApp)',
    fullyPaid: 'ගෙවා ඇත', cargo: 'භාණ්ඩ', search: 'සොයන්න...',
    filter: 'පෙරහන', headerSubtitle: 'වාහන', tripCountLabel: 'ගමන්',
    totalTrips: 'මුළු ගමන්', totalBilled: 'මුළු බිල්',
    totalReceived: 'මුළු ලැබුණු', totalDue: 'මුළු ඉතිරි',
    date: 'දිනය', route: 'මාර්ගය', paid: 'ගෙවූ', due: 'ඉතිරි',
    summary: 'සාරාංශය', noMatches: 'ගැලපෙන ප්‍රතිඵල නැත',
    notRegistered: 'ලියාපදිංචි නැත', customerName: 'ගනුදෙනුකරු නම',
    phone: 'දුරකථනය', searchResults: 'ප්‍රතිඵල',
    addNewCustomer: 'නව පාරිභෝගිකයකු එකතු කරන්න',
    newCustomer: 'නව පාරිභෝගිකයා',
    customerNotFound: 'පාරිභෝගිකයා හමු නොවීය',
    saveAsNew: 'නව පාරිභෝගිකයකු ලෙස සුරකින්න',
    address: 'ලිපිනය',
    customerSaved: 'පාරිභෝගිකයා සුරකින ලදි!',
    customerSaveError: 'පාරිභෝගිකයා සුරැකීමේ දෝෂයකි',
    orAddNew: 'හෝ නව පාරිභෝගිකයකු එකතු කරන්න',
    meterKm: '🛣️ මීටර් / KM',
    meterHours: '⏱️ පැය ගාස්තු',
    meterDays: '📅 දින ගාස්තු',
    meterMonths: '📆 මාස ගාස්තු',
    damage: '⚠️ හානි අය කිරීම',
    meterUnits: 'ගමන් ඒකක (km)',
    meterRate: 'ඒකක ගාස්තුව (Rs./km)',
    hoursCount: 'පැය ගණන',
    hourlyRate: 'පැය ගාස්තුව (Rs./hr)',
    daysCount: 'දින ගණන',
    dailyRate: 'දින ගාස්තුව (Rs./day)',
    monthsCount: 'මාස ගණන',
    monthlyRate: 'මාස ගාස්තුව (Rs./month)',
    damageAmount: 'හානි මුදල (Rs.)',
    damageNote: 'හානි විස්තරය',
    baseFare: 'ප්‍රවාහන ගාස්තු',
    extraCharges: 'අමතර ගාස්තු',
    guestWarning: '⚠️ පාරිභෝගිකයකු තෝරා නොමැති විට සම්පූර්ණ මුදල ගෙවීම අනිවාර්ය වේ!',
    payFullBtn: 'සම්පූර්ණ මුදල ගෙවන්න',
    searchGoods: 'භාණ්ඩය සොයන්න (නම, කේතය, බාර්කෝඩ්)...',
    stock: 'තොග',
    noItemResults: 'භාණ්ඩ හමු නොවීය',
    manualEntry: '✏️ අතින් ඇතුළත් කරන්න',
    orSearchCatalog: 'හෝ catalog එකෙන් සොයන්න',
    stockOff: '🔓 තොග පාලනය අක්‍රීයයි',
    stockOn: '🔒 තොග පාලනය සක්‍රීයයි',
    outOfStock: '⚠️ තොග අවසන් වී ඇත!',
    quickPurchase: '⚡ ඉක්මන් මිලදී ගැනීම',
    insufficientStock: '⚠️ තොග ප්‍රමාණවත් නැත!',
    searchVehicleType: 'වාහන වර්ගය සොයන්න...',
    addCustomVehicleType: 'නව වාහන වර්ගය ලෙස එක් කරන්න',
    newestFirst: 'අලුත්ම පළමුව',
    oldestFirst: 'පැරණිම පළමුව',
    amountHighLow: 'මුදල (වැඩි→අඩු)',
    amountLowHigh: 'මුදල (අඩු→වැඩි)',
    nameAZ: 'නම (අ-ඔ)',
    nameZA: 'නම (ඔ-අ)',
    all: 'සියල්ල',
    unpaid: 'ණය ඇති',
    billSummary: '📋 බිල්පත් සාරාංශය',
    optional: 'අත්‍යවශ්‍ය නොවේ',
    payFull: 'සම්පූර්ණ',
    quickStockRefill: 'ඉක්මන් තොග පිරවීම',
    itemToPurchase: 'මිලදී ගැනීමට භාණ්ඩය',
    supplier: 'සැපයුම්කරු',
    selectSupplier: 'සැපයුම්කරු තෝරන්න!',
    searchSupplier: 'සැපයුම්කරු සොයන්න (නම, දුරකථන, සමාගම)...',
    prevCredit: 'පෙර ණය',
    newCredit: 'නව ණය',
    supplierNotFound: 'හමු නොවීය',
    saveAsNewSupplier: 'නව සැපයුම්කරු ලෙස Save',
    addNewSupplier: 'නව සැපයුම්කරුවෙකු එකතු කරන්න',
    addSupplierBig: 'නව සැපයුම්කරු එකතු කරන්න',
    supplierName: 'සැපයුම්කරු නම *',
    company: 'සමාගම',
    saveSelect: 'Save & Select',
    qtyPurchase: 'ප්‍රමාණය (Qty)',
    unitCost: 'මිලදී ගන්නා මිල (Cost)',
    totalBillLbl: 'මුළු බිල්පත (Total)',
    paymentMethodLbl: '💳 ගෙවීම් ක්‍රමය',
    cashMethod: '💵 මුදල්',
    bankMethod: '🏦 බැංකු',
    creditMethod: '🔴 ණය',
    selectBankAcc: '🏦 බැංකු ගිණුම තෝරන්න',
    chooseAcc: '-- ගිණුමක් තෝරන්න --',
    paidAmountLbl: '💵 ගෙවන මුදල (Rs.)',
    balanceDueLbl: '🔴 ණය ශේෂය (Balance Due)',
    cancelBtn: 'අවලංගු කරන්න',
    confirmBtn: 'තහවුරු කරන්න',
    savingIn: 'සුරකිමින්...',
    validQtyErr: 'වලංගු ප්‍රමාණයක් ඇතුළත් කරන්න!',
    supplierErr: 'සැපයුම්කරුවෙකු තෝරන්න!',
    bankAccErr: 'බැංකු ගිණුම තෝරන්න!',
    supplierNameErr: '❌ සැපයුම්කරු නම අවශ්‍යයි',
    stockUpdatedMsg: 'තොග යාවත්කාලීන විය!',
    paidAmountText: 'ගෙවා ඇත',
    creditBalText: 'ණය ශේෂය',
    fullyPaidText: 'සම්පූර්ණයෙන් ගෙවා ඇත',
    noItems: 'භාණ්ඩ නොමැත',
    pressAddGoods: 'ඔබන්න',
    orAddManually: 'POS Catalog එකෙන් සොයන්න හෝ අතින් ඇතුළත් කරන්න',
    payFullLbl: 'Pay Full',
    driverInfo: 'රියදුරු',
    weightCap: 'ධාරිතාව',
    confirmDelete: 'මෙම වාර්තාව මැකීමට ඔබට විශ්වාසද?',
    actionCannotBeUndone: 'මෙය ආපසු හැරවිය නොහැක.',
  },
  en: {
    title: 'Vehicle Income Manager',
    vehicles: 'Vehicles', trips: 'Trips', incomeTab: 'Income',
    expenses: 'Expenses', reports: 'Reports',
    addVehicle: 'Add Vehicle', editVehicle: 'Edit Vehicle Details',
    addTrip: 'Add Trip', editTrip: 'Edit Trip Details',
    edit: 'Edit', delete: 'Delete',
    vehicleNo: 'Vehicle No', vehicleType: 'Vehicle Type',
    driverName: 'Driver Name', driverPhone: 'Phone',
    status: 'Status', active: 'Active', inactive: 'Inactive',
    tripDate: 'Trip Date', customer: 'Customer',
    fare: 'Transport Fare', paidAmount: 'Paid Amount',
    balanceDue: 'Balance Due', save: 'Save', cancel: 'Cancel',
    saving: 'Saving...', noData: 'No data', amount: 'Amount',
    totalIncome: 'Total Income', totalExpense: 'Total Expense',
    netProfit: 'Net Profit', allVehicles: 'All Vehicles',
    selectVehicle: 'Select Vehicle', totalBill: 'Total Bill',
    received: 'Received', close: 'Close', print: 'Print',
    sendBill: 'Send', truck: 'Truck', van: 'Van',
    lorry: 'Lorry', pickup: 'Pickup', threewheel: 'Three-Wheel',
    car: 'Car', bus: 'Bus', tractor: 'Tractor', bike: 'Motorbike',
    guestCustomer: 'Guest', from: 'From', to: 'To',
    searchCustomer: 'Search customer...',
    searchTrips: 'Search trips...',
    paymentMethod: 'Payment Method', cash: 'Cash', bank: 'Bank', credit: 'Credit',
    addGoods: '📦 Add Goods', goodsName: 'Item Name',
    qty: 'Qty', unitPrice: 'Unit Price', total: 'Total',
    fromLocation: 'From', toLocation: 'To',
    notes: 'Notes', vehicle: 'Vehicle', capacity: 'Capacity',
    noVehicles: 'No vehicles', tripCount: 'Trip Count',
    income: 'Income', actions: 'Actions', share: 'Share',
    fullyPaid: 'Fully Paid', cargo: 'Cargo', search: 'Search...',
    filter: 'Filter', headerSubtitle: 'vehicles', tripCountLabel: 'trips',
    totalTrips: 'Total Trips', totalBilled: 'Total Billed',
    totalReceived: 'Total Received', totalDue: 'Total Due',
    date: 'Date', route: 'Route', paid: 'Paid', due: 'Due',
    summary: 'Summary', noMatches: 'No matches found',
    notRegistered: 'Not registered', customerName: 'Customer Name',
    phone: 'Phone', searchResults: 'results',
    addNewCustomer: 'Add New Customer',
    newCustomer: 'New Customer',
    customerNotFound: 'Customer not found',
    saveAsNew: 'Save as New Customer',
    address: 'Address',
    customerSaved: 'Customer saved successfully!',
    customerSaveError: 'Error saving customer',
    orAddNew: 'or add new customer',
    meterKm: '🛣️ Meter / KM',
    meterHours: '⏱️ Hours',
    meterDays: '📅 Days',
    meterMonths: '📆 Months',
    damage: '⚠️ Damage Charges',
    meterUnits: 'Units (km)',
    meterRate: 'Rate (Rs./km)',
    hoursCount: 'Hours',
    hourlyRate: 'Hourly Rate (Rs./hr)',
    daysCount: 'Days',
    dailyRate: 'Daily Rate (Rs./day)',
    monthsCount: 'Months',
    monthlyRate: 'Monthly Rate (Rs./month)',
    damageAmount: 'Damage Amount (Rs.)',
    damageNote: 'Damage Description',
    baseFare: 'Base Fare',
    extraCharges: 'Extra Charges',
    guestWarning: '⚠️ Full payment is mandatory when no registered customer is selected!',
    payFullBtn: 'Pay Full Amount',
    searchGoods: 'Search item (name, code, barcode)...',
    stock: 'Stock',
    noItemResults: 'No items found',
    manualEntry: '✏️ Manual Entry',
    orSearchCatalog: 'or search from catalog',
    stockOff: '🔓 Stock Control OFF',
    stockOn: '🔒 Stock Control ON',
    outOfStock: '⚠️ Out of Stock!',
    quickPurchase: '⚡ Quick Purchase',
    insufficientStock: '⚠️ Insufficient Stock!',
    searchVehicleType: 'Search vehicle type...',
    addCustomVehicleType: 'Add as new vehicle type',
    newestFirst: 'Newest First',
    oldestFirst: 'Oldest First',
    amountHighLow: 'Amount (High→Low)',
    amountLowHigh: 'Amount (Low→High)',
    nameAZ: 'Name (A-Z)',
    nameZA: 'Name (Z-A)',
    all: 'All',
    unpaid: 'Unpaid',
    billSummary: '📋 Bill Summary',
    optional: 'Optional',
    payFull: 'Full',
    quickStockRefill: 'Quick Stock Refill',
    itemToPurchase: 'ITEM TO PURCHASE',
    supplier: 'Supplier',
    selectSupplier: 'Please select a supplier!',
    searchSupplier: 'Search supplier (name, phone, company)...',
    prevCredit: 'Prev Credit',
    newCredit: 'New Credit',
    supplierNotFound: 'not found',
    saveAsNewSupplier: 'Save as new supplier',
    addNewSupplier: 'Add new supplier',
    addSupplierBig: 'Add New Supplier',
    supplierName: 'Supplier Name *',
    company: 'Company',
    saveSelect: 'Save & Select',
    qtyPurchase: 'Quantity (Qty)',
    unitCost: 'Unit Cost',
    totalBillLbl: 'Total Bill',
    paymentMethodLbl: '💳 Payment Method',
    cashMethod: '💵 Cash',
    bankMethod: '🏦 Bank',
    creditMethod: '🔴 Credit',
    selectBankAcc: '🏦 Select Bank Account',
    chooseAcc: '-- Choose Account --',
    paidAmountLbl: '💵 Paid Amount (Rs.)',
    balanceDueLbl: '🔴 Balance Due',
    cancelBtn: 'Cancel',
    confirmBtn: 'Confirm',
    savingIn: 'Saving...',
    validQtyErr: 'Enter a valid quantity!',
    supplierErr: 'Please select a supplier!',
    bankAccErr: 'Please select a bank account!',
    supplierNameErr: '❌ Supplier name required',
    stockUpdatedMsg: 'stock updated successfully!',
    paidAmountText: 'paid',
    creditBalText: 'Credit Balance',
    fullyPaidText: 'Fully Paid',
    noItems: 'No items',
    pressAddGoods: 'to add',
    orAddManually: 'Search from POS Catalog or enter manually',
    payFullLbl: 'Pay Full',
    driverInfo: 'Driver',
    weightCap: 'Capacity',
    confirmDelete: 'Are you sure you want to delete this record?',
    actionCannotBeUndone: 'This action cannot be undone.',
  },
};

/* ════════════════════════════════════════
   2. useLanguage HOOK
   ════════════════════════════════════════ */
function useLanguage() {
  const [lang, setLang] = useState('si');
  useEffect(() => {
    try {
      const saved = localStorage.getItem('language');
      if (saved === 'en' || saved === 'si') setLang(saved);
    } catch {}
    const handleLangEvent = (e) => {
      const newLang = e.detail || 'si';
      if (newLang === 'si' || newLang === 'en') setLang(newLang);
    };
    const handleStorage = (e) => {
      if (e.key === 'language') {
        try {
          const newLang = e.newValue;
          if (newLang === 'si' || newLang === 'en') setLang(newLang);
        } catch {}
      }
    };
    window.addEventListener('app-language-change', handleLangEvent);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('app-language-change', handleLangEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);
  const t = useMemo(() => TRANSLATIONS[lang] || TRANSLATIONS.si, [lang]);
  return { lang, t };
}

/* ═══════════════════════════════════════
   3. STYLES
   ═══════════════════════════════════════ */
const S = {
  container: { maxWidth: 1400, margin: '0 auto', padding: 20, minHeight: '100vh', fontFamily: 'inherit' },
  header: { background: 'linear-gradient(135deg,#1e293b 0%,#334155 100%)', padding: 30, borderRadius: 20, marginBottom: 25, color: 'white', textAlign: 'center', boxShadow: '0 10px 25px rgba(0,0,0,0.1)' },
  tabs: { display: 'flex', gap: 12, background: 'white', borderRadius: 16, padding: 10, marginBottom: 25, overflowX: 'auto' },
  card: { background: 'white', borderRadius: 20, padding: 26, boxShadow: '0 10px 40px rgba(0,0,0,0.06)', border: '1px solid #e2e8f0', marginBottom: 25 },
  th: { padding: '14px 16px', textAlign: 'left', background: '#f8fafc', borderBottom: '2px solid #e2e8f0', fontWeight: 700, fontSize: 13, color: '#475569', whiteSpace: 'nowrap' },
  td: { padding: '14px 16px', borderBottom: '1px solid #f1f5f9', fontSize: 14, color: '#1e293b' },
  input: { width: '100%', padding: '12px 14px', border: '1.5px solid #cbd5e1', borderRadius: 10, fontSize: 14, boxSizing: 'border-box', outline: 'none' },
  searchInput: { width: '100%', padding: '12px 16px', border: '2px solid #2563eb', borderRadius: 10, fontSize: 14, boxSizing: 'border-box', outline: 'none', background: '#f8f9ff' },
  label: { display: 'block', fontSize: 12, fontWeight: 700, color: '#374151', marginBottom: 5 },
  btn: (bg = '#2563eb', c = 'white') => ({ padding: '10px 20px', background: bg, color: c, border: 'none', borderRadius: 10, cursor: 'pointer', fontWeight: 700, fontSize: 13, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }),
  overlay: { position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.65)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 },
  modal: { background: 'white', borderRadius: 20, width: '100%', maxWidth: 740, maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 25px 60px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column' },
  modalHdr: (bg = '#2563eb') => ({ background: bg, padding: '20px 24px', borderRadius: '20px 20px 0 0', color: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }),
  grid2: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 },
  badge: (bg, c) => ({ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: bg, color: c, display: 'inline-block' }),
};

/* ═══════════════════════════════════════
   4. HELPER UTILITIES
   ═══════════════════════════════════════ */
const todayStr = () => new Date().toISOString().split('T')[0];

const toMs = (src) => {
  if (!src) return 0;
  if (typeof src?.toDate === 'function') return src.toDate().getTime();
  if (src?.seconds) return src.seconds * 1000;
  if (src?._seconds) return src._seconds * 1000;
  if (typeof src === 'number') return src;
  const d = new Date(src);
  return isNaN(d.getTime()) ? 0 : d.getTime();
};

const formatDate = (src, lang = 'si') => {
  if (!src) return '-';
  const ms = toMs(src);
  const locale = lang === 'en' ? 'en-GB' : 'si-LK';
  if (ms > 0) return new Date(ms).toLocaleDateString(locale);
  if (typeof src === 'string' && src.length >= 10) {
    const d = new Date(src + 'T00:00:00');
    return isNaN(d.getTime()) ? src : d.toLocaleDateString(locale);
  }
  return '-';
};

const formatCurrency = (v) =>
  'Rs. ' + (Number(v) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const R2 = (v) => {
  const n = parseFloat(String(v ?? 0).replace(/,/g, ''));
  return isNaN(n) || !isFinite(n) ? 0 : Math.round(n * 100) / 100;
};

const normalizePhone = (raw) => {
  if (!raw) return '';
  let p = String(raw).replace(/[\s\-\(\)]/g, '');
  if (p.startsWith('+94')) p = '0' + p.slice(3);
  else if (p.startsWith('94') && p.length >= 11) p = '0' + p.slice(2);
  else if (/^\d{9}$/.test(p)) p = '0' + p;
  return p;
};

const getCustomerPicture = (c) => c?.profilePicture || c?.picture || c?.photoURL || c?.photo || '';
const getCustomerBalance = (c) => R2(c?.currentBalance ?? c?.balance ?? 0);
const getItemImg = (i) => {
  if (!i) return DP;
  const u = i.picture || i.images?.[0] || i.photoURL || i.imageUrl || '';
  return u?.trim()?.length > 10 ? u.trim() : DP;
};
const getSinhala = (i) => i?.sinhalaName || i?.nameSi || '';
const getRack = (i) => i?.rackName || i?.rack || i?.rackNo || i?.location || '';

const getDocStock = (item) => {
  if (!item) return 0;
  if (item.stocks && typeof item.stocks === 'object') {
    const keys = Object.keys(item.stocks);
    if (keys.length > 0) {
      const t = keys.reduce((s, k) => s + R2(item.stocks[k]), 0);
      if (t >= 0) return R2(t);
    }
  }
  if (item.currentStock != null && item.currentStock !== '') return R2(item.currentStock);
  if (item.stock != null && item.stock !== '') return R2(item.stock);
  return 0;
};

const getOriginalPrice = (item) => {
  if (!item) return 0;
  return R2(item.sellingPriceRetail || item.retailPrice || item.sellingPrice || item.price || item.mrp || 0);
};

const getItemSearchStr = (i) =>
  [i?.name, i?.sinhalaName, i?.nameSi, i?.itemCode, i?.barcode, getRack(i)].filter(Boolean).join(' ');

const fuzzyMatch = (target, searchText) => {
  if (!searchText || !searchText.trim()) return true;
  if (!target) return false;
  const hay = String(target).toLowerCase();
  const tokens = String(searchText).toLowerCase().trim().split(/\s+/).filter(Boolean);
  return tokens.every((tok) => hay.includes(tok));
};

const customerSearchStr = (c) =>
  [c?.name, c?.customerName, c?.displayName, c?.phone, c?.mobile, c?.address, c?.email, c?.nic]
    .filter(Boolean).join(' ');

const tripSearchStr = (tr) =>
  [tr?.customerName, tr?.customerPhone, tr?.vehicleName, tr?.vehicleNo, tr?.fromLocation, tr?.toLocation, tr?.notes, tr?.paymentMethod]
    .filter(Boolean).join(' ');

const StockBadge = ({ stock, uom }) => {
  const s = R2(stock), z = s <= 0, l = s > 0 && s <= 5;
  const fmtQ = (v) => { const n = R2(v); return n % 1 === 0 ? String(n) : (Number(n) || 0).toFixed(2); };
  return (
    <span style={{
      fontWeight: 'bold', padding: '2px 8px', borderRadius: 4,
      background: z ? '#fef2f2' : l ? '#fffbeb' : '#f0fdf4',
      color: z ? '#dc2626' : l ? '#d97706' : '#16a34a',
      fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 3
    }}>
      {z ? '🔴' : l ? '🟡' : '🟢'} {fmtQ(s)}{uom && uom !== 'unit' ? ` ${uom}` : ''}
    </span>
  );
};

/* ═══════════════════════════════════════
   5. BUILD TRIP INVOICE FOR OUTPUT MANAGER
   ═══════════════════════════════════════ */
const buildTripInvoice = (trip, vehicles = [], t = TRANSLATIONS.si) => {
  if (!trip) return null;
  const tripId = trip.id || trip.receiptId || Date.now().toString(36);
  const invoiceNo = `TRP-${String(tripId).slice(-6).toUpperCase()}`;
  const vehicle = vehicles.find((v) => v.id === trip.vehicleId);
  const vehicleNo = trip.vehicleName || trip.vehicleNo || vehicle?.vehicleNo || '';
  const totalBill = R2(trip.totalBillAmount || trip.amount || 0);
  const paidAmt = R2(trip.paidAmount || 0);
  const balDue = R2(totalBill - paidAmt);
  const methodMap = { cash: 'cash', bank: 'etransfer', card: 'card', credit: 'credit' };
  const payMethod = methodMap[trip.paymentMethod] || 'cash';
  const items = [];

  if (R2(trip.fare) > 0) {
    items.push({
      name: `${t.baseFare}${vehicleNo ? ` (${vehicleNo})` : ''}`,
      nameSi: t.baseFare,
      qty: 1,
      sellingPrice: R2(trip.fare),
      yourPrice: R2(trip.fare),
      lineTotal: R2(trip.fare),
      uom: 'trip',
      warrantyCode: ''
    });
  }
  if (R2(trip.meterKmTotal) > 0) {
    const units = R2(trip.meterUnits) || 0;
    const rate = R2(trip.meterRate) || 0;
    items.push({
      name: `${t.meterKm}${units > 0 ? ` (${units} km)` : ''}`,
      nameSi: t.meterKm,
      qty: units > 0 ? units : 1,
      sellingPrice: rate > 0 ? rate : R2(trip.meterKmTotal),
      yourPrice: rate > 0 ? rate : R2(trip.meterKmTotal),
      lineTotal: R2(trip.meterKmTotal),
      uom: 'km',
      warrantyCode: ''
    });
  }
  if (R2(trip.meterHoursTotal) > 0) {
    const hrs = R2(trip.meterHours) || 0;
    const rate = R2(trip.hourlyRate) || 0;
    items.push({
      name: `${t.meterHours}${hrs > 0 ? ` (${hrs} hrs)` : ''}`,
      nameSi: t.meterHours,
      qty: hrs > 0 ? hrs : 1,
      sellingPrice: rate > 0 ? rate : R2(trip.meterHoursTotal),
      yourPrice: rate > 0 ? rate : R2(trip.meterHoursTotal),
      lineTotal: R2(trip.meterHoursTotal),
      uom: 'hrs',
      warrantyCode: ''
    });
  }
  if (R2(trip.meterDaysTotal) > 0) {
    const days = R2(trip.meterDays) || 0;
    const rate = R2(trip.dailyRate) || 0;
    items.push({
      name: `${t.meterDays}${days > 0 ? ` (${days} days)` : ''}`,
      nameSi: t.meterDays,
      qty: days > 0 ? days : 1,
      sellingPrice: rate > 0 ? rate : R2(trip.meterDaysTotal),
      yourPrice: rate > 0 ? rate : R2(trip.meterDaysTotal),
      lineTotal: R2(trip.meterDaysTotal),
      uom: 'days',
      warrantyCode: ''
    });
  }
  if (R2(trip.meterMonthsTotal) > 0) {
    const months = R2(trip.meterMonths) || 0;
    const rate = R2(trip.monthlyRate) || 0;
    items.push({
      name: `${t.meterMonths}${months > 0 ? ` (${months} months)` : ''}`,
      nameSi: t.meterMonths,
      qty: months > 0 ? months : 1,
      sellingPrice: rate > 0 ? rate : R2(trip.meterMonthsTotal),
      yourPrice: rate > 0 ? rate : R2(trip.meterMonthsTotal),
      lineTotal: R2(trip.meterMonthsTotal),
      uom: 'months',
      warrantyCode: ''
    });
  }
  (trip.cargoItems || []).forEach((ci, idx) => {
    if (!ci.goodsName && !ci.goodsId) return;
    const up = R2(ci.unitPrice || 0);
    const lt = R2(ci.total || R2(ci.qty) * up);
    items.push({
      name: ci.goodsName || `Cargo ${idx + 1}`,
      nameSi: ci.goodsNameSi || '',
      qty: R2(ci.qty) || 1,
      sellingPrice: R2(ci.originalPrice || up),
      yourPrice: up,
      lineTotal: lt,
      uom: 'unit',
      warrantyCode: ''
    });
  });
  if (R2(trip.damageAmount) > 0) {
    items.push({
      name: `${t.damage}${trip.damageNote ? ` — ${trip.damageNote}` : ''}`,
      nameSi: t.damage,
      qty: 1,
      sellingPrice: R2(trip.damageAmount),
      yourPrice: R2(trip.damageAmount),
      lineTotal: R2(trip.damageAmount),
      uom: 'charge',
      warrantyCode: ''
    });
  }

  const route = [trip.fromLocation, trip.toLocation].filter(Boolean).join(' → ');
  const remarks = [route, trip.notes, vehicleNo ? `${t.vehicle}: ${vehicleNo}` : ''].filter(Boolean).join(' | ');

  return {
    id: `trip-${tripId}`,
    invoiceNo,
    invoiceCode: invoiceNo,
    customerId: trip.customerId || '',
    customerName: trip.customerName || t.guestCustomer,
    customerPhone: trip.customerPhone || '',
    customerAddress: trip.customerAddress || '',
    items,
    grossTotal: totalBill,
    invoiceValue: totalBill,
    totalDiscount: 0,
    billDiscount: 0,
    billDiscountPercent: 0,
    exchangeAmount: 0,
    returnAmount: 0,
    netAmount: totalBill,
    payAmount: paidAmt,
    balance: balDue > 0 ? balDue : 0,
    paymentMethod: payMethod,
    remarks,
    invoiceRemark: remarks,
    createdAt: trip.tripDate || trip.createdAt || new Date().toISOString(),
    date: trip.tripDate
      ? (typeof trip.tripDate.toDate === 'function'
          ? trip.tripDate.toDate().toISOString().split('T')[0]
          : String(trip.tripDate).slice(0, 10))
      : new Date().toISOString().split('T')[0],
    status: balDue <= 0.01 ? 'paid' : 'partial',
    type: 'invoice',
  };
};

/* ═══════════════════════════════════════
   6. METER ROW (STANDALONE)
   ═══════════════════════════════════════ */
function MeterRow({ icon, label, useKey, unitsKey, rateKey, unitsLabel, rateLabel, unitSuffix, total, presets, form, setForm }) {
  const isUsed = !!form[useKey];
  return (
    <div style={{ background: isUsed ? '#f0f9ff' : '#f8fafc', borderRadius: 12, padding: 14, border: `2px solid ${isUsed ? '#bfdbfe' : '#e2e8f0'}`, marginBottom: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: isUsed ? 12 : 0 }}>
        <button
          type="button"
          onClick={() => setForm((p) => ({ ...p, [useKey]: !p[useKey] }))}
          style={{ width: 44, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer', background: isUsed ? '#2563eb' : '#cbd5e1', position: 'relative', padding: 0, flexShrink: 0, transition: 'background 0.2s' }}
        >
          <span style={{ position: 'absolute', top: 2, left: isUsed ? 22 : 2, width: 20, height: 20, borderRadius: '50%', background: 'white', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
        </button>
        <span style={{ fontSize: 13, fontWeight: 800, color: isUsed ? '#1d4ed8' : '#64748b' }}>{icon} {label}</span>
        {isUsed && total > 0 && (<span style={{ marginLeft: 'auto', fontWeight: 900, color: '#1d4ed8', fontSize: 15 }}>{formatCurrency(total)}</span>)}
      </div>
      {isUsed && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 8 }}>
            <div>
              <label style={S.label}>{unitsLabel}</label>
              <input
                type="number" inputMode="decimal" min="0" step="any"
                value={form[unitsKey]}
                onChange={(e) => setForm((p) => ({ ...p, [unitsKey]: e.target.value }))}
                style={{ ...S.input, color: '#1d4ed8', fontWeight: 800, fontSize: 16, textAlign: 'center' }}
                placeholder={`0 ${unitSuffix}`}
              />
            </div>
            <div>
              <label style={S.label}>{rateLabel}</label>
              <input
                type="number" inputMode="decimal" min="0" step="any"
                value={form[rateKey]}
                onChange={(e) => setForm((p) => ({ ...p, [rateKey]: e.target.value }))}
                style={{ ...S.input, color: '#16a34a', fontWeight: 800, fontSize: 16, textAlign: 'center' }}
                placeholder="0.00"
              />
            </div>
          </div>
          {presets && presets.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              {presets.map((p) => (
                <button
                  key={p.v}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, [unitsKey]: String(p.v) }))}
                  style={{
                    padding: '4px 10px', borderRadius: 8,
                    border: String(form[unitsKey]) === String(p.v) ? '2px solid #2563eb' : '1px solid #cbd5e1',
                    background: String(form[unitsKey]) === String(p.v) ? '#dbeafe' : '#ffffff',
                    color: String(form[unitsKey]) === String(p.v) ? '#1d4ed8' : '#475569',
                    fontWeight: 700, fontSize: 11, cursor: 'pointer'
                  }}
                >
                  {p.l}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ════════════════════════════════════════
   7. CARGO ITEM ROW COMPONENT
   ════════════════════════════════════════ */
function CargoItemRow({ idx, item, allItems, onChange, onRemove, onQuickPurchase, stockControlEnabled, t }) {
  const [searchQ, setSearchQ] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [isManual, setIsManual] = useState(!item.goodsId);
  const containerRef = useRef(null);

  useEffect(() => {
    const h = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) setShowDropdown(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const filtered = useMemo(() => {
    if (!searchQ.trim()) return [];
    return allItems.filter((i) => fuzzyMatch(getItemSearchStr(i), searchQ)).slice(0, 8);
  }, [allItems, searchQ]);

  const handleSelectItem = (catalogItem) => {
    const price = getOriginalPrice(catalogItem);
    onChange(idx, {
      goodsId: catalogItem.id,
      goodsName: catalogItem.name,
      goodsNameSi: getSinhala(catalogItem),
      goodsImage: getItemImg(catalogItem),
      qty: item.qty || 1,
      unitPrice: price,
      originalPrice: price,
      total: R2((item.qty || 1) * price),
    });
    setSearchQ('');
    setShowDropdown(false);
    setIsManual(false);
  };

  const handleFieldChange = (field, val) => {
    const updated = { ...item, [field]: val };
    if (field === 'qty' || field === 'unitPrice') {
      updated.total = R2(R2(updated.qty) * R2(updated.unitPrice));
    }
    onChange(idx, updated);
  };

  const selectedItem = item.goodsId ? allItems.find((i) => i.id === item.goodsId) : null;
  const stockCount = selectedItem ? getDocStock(selectedItem) : 0;
  const isOutOfStock = stockCount <= 0;
  const isStockInsufficient = stockCount < R2(item.qty);

  return (
    <div ref={containerRef} style={{
      padding: 12, borderRadius: 12, border: '1.5px solid #e2e8f0', marginBottom: 10,
      background: item.goodsId ? '#f0fdf4' : '#fafafa',
      position: 'relative',
    }}>
      <div style={{ marginBottom: 8 }}>
        {item.goodsId && !isManual ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <img
              src={item.goodsImage || getItemImg(selectedItem) || DP}
              alt=""
              onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = DP; }}
              style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover', border: '1px solid #e2e8f0' }}
            />
            <div style={{ flex: 1, minWidth: 150 }}>
              <div style={{ fontWeight: 800, fontSize: 13, color: '#166534' }}>{item.goodsName}</div>
              {item.goodsNameSi && <div style={{ fontSize: 11, color: '#15803d' }}>{item.goodsNameSi}</div>}
              <div style={{ display: 'flex', gap: 8, marginTop: 3, flexWrap: 'wrap', alignItems: 'center' }}>
                <StockBadge stock={stockCount} />
                {stockControlEnabled && isOutOfStock && (
                  <span style={{ fontSize: 11, color: '#dc2626', fontWeight: 800 }}>{t.outOfStock}</span>
                )}
                {stockControlEnabled && !isOutOfStock && isStockInsufficient && (
                  <span style={{ fontSize: 11, color: '#ea580c', fontWeight: 800 }}>{t.insufficientStock}</span>
                )}
              </div>
            </div>
            {item.goodsId && stockControlEnabled && (isOutOfStock || isStockInsufficient) && (
              <button
                type="button"
                onClick={() => onQuickPurchase(selectedItem)}
                style={{
                  padding: '5px 10px', background: '#2563eb', color: 'white', border: 'none',
                  borderRadius: 6, fontSize: 11, fontWeight: 800, cursor: 'pointer',
                }}
              >
                {t.quickPurchase}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onChange(idx, { ...item, goodsId: '', goodsName: '', goodsNameSi: '', goodsImage: '' });
                setIsManual(false);
                setSearchQ('');
              }}
              style={{ background: '#fee2e2', border: 'none', borderRadius: 6, width: 28, height: 28, cursor: 'pointer', color: '#dc2626', fontSize: 13, fontWeight: 900 }}
            >✕</button>
          </div>
        ) : (
          <div style={{ position: 'relative' }}>
            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              <button
                type="button"
                onClick={() => setIsManual(false)}
                style={{
                  flex: 1, padding: '5px 8px', borderRadius: 8, fontSize: 11, fontWeight: 700, cursor: 'pointer',
                  border: !isManual ? '2px solid #2563eb' : '1px solid #cbd5e1',
                  background: !isManual ? '#eff6ff' : 'white',
                  color: !isManual ? '#1d4ed8' : '#64748b',
                }}
              >
                🔍 {t.orSearchCatalog}
              </button>
              <button
                type="button"
                onClick={() => { setIsManual(true); setShowDropdown(false); }}
                style={{
                  flex: 1, padding: '5px 8px', borderRadius: 8, fontSize: 11, fontWeight: 700, cursor: 'pointer',
                  border: isManual ? '2px solid #f59e0b' : '1px solid #cbd5e1',
                  background: isManual ? '#fffbeb' : 'white',
                  color: isManual ? '#b45309' : '#64748b',
                }}
              >
                {t.manualEntry}
              </button>
            </div>
            {!isManual ? (
              <div>
                <input
                  value={searchQ}
                  onChange={(e) => { setSearchQ(e.target.value); setShowDropdown(true); }}
                  onFocus={() => { if (searchQ) setShowDropdown(true); }}
                  placeholder={t.searchGoods}
                  style={S.searchInput}
                />
                {showDropdown && searchQ.trim() && (
                  <div style={{
                    position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 200,
                    background: 'white', border: '1px solid #cbd5e1', borderRadius: 10,
                    boxShadow: '0 10px 30px rgba(0,0,0,0.15)', maxHeight: 250, overflowY: 'auto',
                    marginTop: 4,
                  }}>
                    {filtered.length === 0 ? (
                      <div style={{ padding: 16, textAlign: 'center', color: '#94a3b8' }}>
                        <div style={{ fontSize: 12, fontWeight: 700 }}>{t.noItemResults}</div>
                        <button
                          type="button"
                          onClick={() => { setIsManual(true); setShowDropdown(false); handleFieldChange('goodsName', searchQ); }}
                          style={{ marginTop: 6, ...S.btn('#f59e0b'), fontSize: 11, padding: '4px 10px' }}
                        >
                          ✏️ &quot;{searchQ}&quot; {t.manualEntry}
                        </button>
                      </div>
                    ) : (
                      filtered.map((catItem) => {
                        const price = getOriginalPrice(catItem);
                        const stock = getDocStock(catItem);
                        return (
                          <div
                            key={catItem.id}
                            onClick={() => handleSelectItem(catItem)}
                            style={{
                              padding: '8px 12px', borderBottom: '1px solid #f1f5f9',
                              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10,
                            }}
                            onMouseEnter={(e) => e.currentTarget.style.background = '#f0f9ff'}
                            onMouseLeave={(e) => e.currentTarget.style.background = 'white'}
                          >
                            <img
                              src={getItemImg(catItem)}
                              alt=""
                              onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = DP; }}
                              style={{ width: 36, height: 36, borderRadius: 6, objectFit: 'cover', border: '1px solid #e2e8f0', flexShrink: 0 }}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 700, fontSize: 13, color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {catItem.name}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, marginTop: 2 }}>
                                <StockBadge stock={stock} uom={catItem.packSize || catItem.uomName} />
                                <span style={{ fontWeight: 800, color: '#0369a1' }}>Rs.{(Number(price) || 0).toFixed(2)}</span>
                              </div>
                            </div>
                            <span style={{ fontSize: 18, color: '#2563eb', flexShrink: 0 }}>＋</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            ) : (
              <input
                value={item.goodsName}
                onChange={(e) => handleFieldChange('goodsName', e.target.value)}
                style={{ ...S.input, border: '1.5px solid #f59e0b', background: '#fffbeb' }}
                placeholder={t.goodsName}
              />
            )}
          </div>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr 1fr auto', gap: 8, alignItems: 'end' }}>
        <div>
          <label style={{ fontSize: 10, color: '#64748b', fontWeight: 800 }}>{t.qty}</label>
          <input
            type="number" inputMode="decimal" min="0" step="any"
            value={item.qty}
            onChange={(e) => handleFieldChange('qty', e.target.value)}
            style={{ ...S.input, padding: '7px 8px', fontSize: 14, fontWeight: 800, textAlign: 'center' }}
            placeholder="1"
          />
        </div>
        <div>
          <label style={{ fontSize: 10, color: '#64748b', fontWeight: 800 }}>{t.unitPrice}</label>
          <input
            type="number" inputMode="decimal" min="0" step="any"
            value={item.unitPrice}
            onChange={(e) => handleFieldChange('unitPrice', e.target.value)}
            style={{ ...S.input, padding: '7px 8px', fontSize: 14, fontWeight: 800, textAlign: 'center', color: '#0369a1' }}
            placeholder="0.00"
          />
        </div>
        <div>
          <label style={{ fontSize: 10, color: '#64748b', fontWeight: 800 }}>{t.total}</label>
          <div style={{
            padding: '8px 6px', background: '#f0fdf4', borderRadius: 8,
            textAlign: 'center', fontWeight: 900, fontSize: 13, color: '#16a34a',
            border: '1px solid #bbf7d0',
          }}>
            Rs.{R2(item.total).toLocaleString()}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onRemove(idx)}
          style={{
            background: '#fee2e2', border: 'none', borderRadius: 8,
            width: 36, height: 36, cursor: 'pointer', color: '#dc2626',
            fontSize: 16, fontWeight: 900,
          }}
        >✕</button>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════
   8. QUICK PURCHASE MODAL
   ════════════════════════════════════════ */
function QuickPurchaseModal({ isOpen, item, user, isPro, onClose, t }) {
  const [qty, setQty] = useState('10');
  const [unitCost, setUnitCost] = useState('');
  const [suppliers, setSuppliers] = useState([]);
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [saving, setSaving] = useState(false);
  const [supplierSearchQ, setSupplierSearchQ] = useState('');
  const [showSupplierDropdown, setShowSupplierDropdown] = useState(false);
  const [showAddNewSupplier, setShowAddNewSupplier] = useState(false);
  const [newSupplierForm, setNewSupplierForm] = useState({ name: '', phone: '', company: '', address: '' });
  const [savingSupplier, setSavingSupplier] = useState(false);
  const supplierRef = useRef(null);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paidAmount, setPaidAmount] = useState('');

  useEffect(() => {
    if (!isOpen || !item) return;
    setUnitCost(String(item.buyingNetPrice || item.buyingPrice || ''));
    const loadDexieData = async () => {
      const supTable = getTable('suppliers');
      if (supTable) {
        try {
          const list = await supTable.toArray();
          const filtered = list.filter(s => isMatchingTenant(s, user?.uid));
          setSuppliers(filtered.length ? filtered : list);
        } catch (e) {
          console.warn('Dexie suppliers load error:', e);
        }
      }
    };
    loadDexieData();
  }, [isOpen, item, user?.uid]);

  useEffect(() => {
    if (selectedSupplierId) {
      const found = suppliers.find(s => s.id === selectedSupplierId);
      setSelectedSupplier(found || null);
    } else {
      setSelectedSupplier(null);
    }
  }, [selectedSupplierId, suppliers]);

  const totalCost = R2(R2(qty) * R2(unitCost));
  const paid = R2(paymentMethod === 'credit' ? 0 : (paidAmount || totalCost));
  const balanceDue = R2(totalCost - paid);

  useEffect(() => {
    if (paymentMethod === 'cash' || paymentMethod === 'bank') {
      setPaidAmount(String(totalCost));
    } else if (paymentMethod === 'credit') {
      setPaidAmount('0');
    }
  }, [paymentMethod, totalCost]);

  const handleSaveNewSupplier = async () => {
    if (!newSupplierForm.name.trim()) return alert(t.supplierNameErr);
    setSavingSupplier(true);
    try {
      const newSupId = generateLocalId('sup');
      const payload = {
        id: newSupId,
        uid: user?.uid || 'default_tenant',
        userId: user?.uid || 'default_tenant',
        name: newSupplierForm.name.trim(),
        phone: normalizePhone(newSupplierForm.phone),
        company: newSupplierForm.company.trim(),
        address: newSupplierForm.address.trim(),
        balance: 0, currentBalance: 0, openingBalance: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const supTable = getTable('suppliers');
      if (supTable) await supTable.put(payload);
      saveLocalRecord('suppliers', payload);
      notifyDataMutation('suppliers', 'add', payload);

      setSuppliers(prev => [payload, ...prev]);
      setSelectedSupplierId(newSupId);
      setSelectedSupplier(payload);
      setShowAddNewSupplier(false);
      setShowSupplierDropdown(false);
      setSupplierSearchQ('');
    } catch (e) {
      alert('Error: ' + e.message);
    } finally {
      setSavingSupplier(false);
    }
  };

  const handleConfirmPurchase = async () => {
    if (R2(qty) <= 0) return alert(t.validQtyErr);
    if (!selectedSupplierId) return alert(t.supplierErr);
    setSaving(true);
    try {
      const purchaseId = generateLocalId('pur');
      const purchasePayload = {
        id: purchaseId,
        uid: user?.uid || 'default_tenant',
        userId: user?.uid || 'default_tenant',
        supplierId: selectedSupplierId,
        supplierName: selectedSupplier?.name || 'Unknown',
        billNo: `PUR-QP-${Date.now().toString().slice(-5).toUpperCase()}`,
        items: [{
          itemId: item.id,
          name: item.name,
          qty: R2(qty),
          buyingPrice: R2(unitCost),
          totalCost,
        }],
        grandTotal: totalCost,
        paidAmount: paid,
        balance: balanceDue,
        paymentMethod,
        date: todayStr(),
        createdAt: new Date().toISOString(),
      };

      const purchasesTable = getTable('purchases');
      if (purchasesTable) await purchasesTable.put(purchasePayload);
      saveLocalRecord('purchases', purchasePayload);

      const itemsTable = getTable('items');
      if (itemsTable) {
        const curItem = await itemsTable.get(item.id);
        const curStock = getDocStock(curItem || item);
        const updatedItem = {
          ...(curItem || item),
          stock: curStock + R2(qty),
          currentStock: curStock + R2(qty),
          buyingPrice: R2(unitCost),
          updatedAt: new Date().toISOString(),
        };
        await itemsTable.put(updatedItem);
        saveLocalRecord('items', updatedItem);
        notifyDataMutation('items', 'update', updatedItem);
      }

      notifyDataMutation('purchases', 'add', purchasePayload);
      alert(t.stockUpdatedMsg);
      onClose();
    } catch (e) {
      alert('Error: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;
  return (
    <div style={{ ...S.overlay, zIndex: 1100 }}>
      <div style={{ ...S.modal, maxWidth: 480 }}>
        <div style={S.modalHdr('#2563eb')}>
          <h3 style={{ margin: 0, fontSize: 16 }}>⚡ {t.quickStockRefill}</h3>
          <button type="button" onClick={onClose} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: 'white', borderRadius: '50%', width: 28, height: 28, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ background: '#f0f9ff', padding: 12, borderRadius: 10, border: '1px solid #bfdbfe' }}>
            <div style={{ fontSize: 11, color: '#0369a1', fontWeight: 800 }}>📦 {t.itemToPurchase}</div>
            <div style={{ fontWeight: 800, fontSize: 14, color: '#0369a1', marginTop: 2 }}>{item?.name}</div>
          </div>
          <div ref={supplierRef} style={{ position: 'relative' }}>
            <label style={S.label}>🏪 {t.supplier} *</label>
            {selectedSupplier ? (
              <div style={{ padding: 10, borderRadius: 10, border: '1.5px solid #10b981', background: '#f0fdf4', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 13, color: '#166534' }}>✓ {selectedSupplier.name}</div>
                  {selectedSupplier.phone && <div style={{ fontSize: 11, color: '#0284c7' }}>📞 {selectedSupplier.phone}</div>}
                </div>
                <button type="button" onClick={() => setSelectedSupplierId('')} style={{ background: '#fee2e2', border: 'none', borderRadius: 6, width: 26, height: 26, color: '#dc2626', cursor: 'pointer', fontWeight: 900 }}>✕</button>
              </div>
            ) : (
              <input
                value={supplierSearchQ}
                onChange={(e) => { setSupplierSearchQ(e.target.value); setShowSupplierDropdown(true); }}
                onFocus={() => setShowSupplierDropdown(true)}
                placeholder={t.searchSupplier}
                style={S.input}
              />
            )}
            {showSupplierDropdown && !selectedSupplier && (
              <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 300, background: 'white', border: '1px solid #cbd5e1', borderRadius: 10, boxShadow: '0 10px 30px rgba(0,0,0,0.15)', maxHeight: 200, overflowY: 'auto', marginTop: 4 }}>
                {suppliers.filter(s => fuzzyMatch(s.name + ' ' + (s.phone || ''), supplierSearchQ)).map(s => (
                  <div key={s.id} onClick={() => { setSelectedSupplierId(s.id); setShowSupplierDropdown(false); }} style={{ padding: '8px 12px', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', fontSize: 13 }}>
                    <b>{s.name}</b> {s.phone && <span style={{ color: '#64748b' }}>({s.phone})</span>}
                  </div>
                ))}
                <div onClick={() => setShowAddNewSupplier(true)} style={{ padding: '10px 12px', background: '#f0fdf4', color: '#16a34a', fontWeight: 800, cursor: 'pointer', fontSize: 12 }}>
                  ➕ {t.addNewSupplier}
                </div>
              </div>
            )}
          </div>
          {showAddNewSupplier && (
            <div style={{ background: '#f8fafc', padding: 12, borderRadius: 10, border: '1px solid #cbd5e1' }}>
              <input placeholder={t.supplierName} value={newSupplierForm.name} onChange={e => setNewSupplierForm(p => ({ ...p, name: e.target.value }))} style={{ ...S.input, marginBottom: 6, fontSize: 12 }} />
              <input placeholder={t.phone} value={newSupplierForm.phone} onChange={e => setNewSupplierForm(p => ({ ...p, phone: e.target.value }))} style={{ ...S.input, marginBottom: 6, fontSize: 12 }} />
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" onClick={() => setShowAddNewSupplier(false)} style={{ ...S.btn('#e2e8f0', '#475569'), flex: 1, padding: 6, fontSize: 11 }}>{t.cancel}</button>
                <button type="button" onClick={handleSaveNewSupplier} disabled={savingSupplier} style={{ ...S.btn('#16a34a'), flex: 1, padding: 6, fontSize: 11 }}>{t.saveSelect}</button>
              </div>
            </div>
          )}
          <div style={S.grid2}>
            <div>
              <label style={S.label}>{t.qtyPurchase}</label>
              <input type="number" min="1" value={qty} onChange={e => setQty(e.target.value)} style={{ ...S.input, fontWeight: 800, textAlign: 'center' }} />
            </div>
            <div>
              <label style={S.label}>{t.unitCost}</label>
              <input type="number" min="0" value={unitCost} onChange={e => setUnitCost(e.target.value)} style={{ ...S.input, fontWeight: 800, textAlign: 'center', color: '#dc2626' }} />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: 10, background: '#eff6ff', borderRadius: 10, fontWeight: 800, color: '#1e40af' }}>
            <span>{t.totalBillLbl}:</span>
            <span>Rs. {totalCost.toLocaleString()}</span>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            <button type="button" onClick={onClose} style={{ ...S.btn('#f1f5f9', '#475569'), flex: 1 }}>{t.cancel}</button>
            <button type="button" onClick={handleConfirmPurchase} disabled={saving} style={{ ...S.btn('#16a34a'), flex: 2 }}>
              {saving ? t.savingIn : t.confirmBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════
   9. ADD NEW CUSTOMER MINI FORM
   ════════════════════════════════════════ */
function AddNewCustomerInline({ uid, isPro, initialName, initialPhone, onSaved, onCancel, t }) {
  const [form, setForm] = useState({ name: initialName || '', phone: initialPhone || '', address: '' });
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!form.name.trim() && !form.phone.trim()) return;
    setSaving(true);
    try {
      const newCustId = generateLocalId('cust');
      const customerData = {
        id: newCustId,
        uid: uid || 'default_tenant',
        userId: uid || 'default_tenant',
        name: form.name.trim(),
        phone: normalizePhone(form.phone),
        address: form.address.trim(),
        currentBalance: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        source: 'vehicleTrip',
      };

      const custTable = getTable('customers');
      if (custTable) await custTable.put(customerData);
      saveLocalRecord('customers', customerData);
      notifyDataMutation('customers', 'add', customerData);

      if (isPro && navigator.onLine) {
        try {
          await setDoc(doc(db, 'customers', newCustId), {
            ...customerData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (e) {
          console.warn('Pro cloud customer save warning:', e);
        }
      }
      onSaved(customerData);
    } catch (e) {
      alert((t.customerSaveError || 'Error') + ': ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ padding: 14, background: '#f0fdf4', borderTop: '2px solid #10b981' }}>
      <div style={{ fontWeight: 800, color: '#10b981', fontSize: 13, marginBottom: 8 }}>➕ {t.addNewCustomer}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder={t.customerName + ' *'} style={{ ...S.input, fontSize: 13 }} autoFocus />
        <input value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} placeholder={t.phone + ' (07X XXX XXXX)'} style={{ ...S.input, fontSize: 13 }} />
        <input value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} placeholder={t.address} style={{ ...S.input, fontSize: 13 }} />
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onCancel} style={{ ...S.btn('#f1f5f9', '#64748b'), flex: 1, padding: '6px 12px', fontSize: 12 }}>{t.cancel}</button>
          <button onClick={handleSave} disabled={saving || (!form.name.trim() && !form.phone.trim())} style={{ ...S.btn('#10b981'), flex: 2, padding: '6px 12px', fontSize: 12 }}>
            {saving ? '⏳...' : `💾 ${t.saveAsNew}`}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════
   10. CUSTOMER SEARCH COMPONENT
   ════════════════════════════════════════ */
function CustomerSearch({ uid, isPro, value, onChange, placeholder, t }) {
  const [customers, setCustomers] = useState([]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [showAddNew, setShowAddNew] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const loadDexieCustomers = async () => {
      const table = getTable('customers');
      if (table) {
        try {
          const rows = await table.toArray();
          const filtered = rows.filter(c => isMatchingTenant(c, uid));
          setCustomers(filtered.length ? filtered : rows);
        } catch (e) {
          console.warn('Customer load error:', e);
        }
      }
      if (!customers.length) {
        const local = getLocalRecords('customers', uid);
        if (local?.length) setCustomers(local);
      }
    };
    loadDexieCustomers();

    const handleMutation = (e) => {
      if (e.detail?.table === 'customers') loadDexieCustomers();
    };
    window.addEventListener('dexie-data-mutated', handleMutation);
    return () => window.removeEventListener('dexie-data-mutated', handleMutation);
  }, [uid]);

  useEffect(() => {
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
        setShowAddNew(false);
      }
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const filtered = useMemo(() => {
    if (!q.trim()) return customers.slice(0, 10);
    return customers.filter((c) => fuzzyMatch(customerSearchStr(c), q)).slice(0, 10);
  }, [customers, q]);

  const selected = customers.find((c) => c.id === value);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <div
        onClick={() => setOpen((o) => !o)}
        style={{
          ...S.input, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10,
          background: selected ? '#f0fdf4' : 'white', borderColor: selected ? '#10b981' : '#cbd5e1'
        }}
      >
        {selected ? (
          <>
            <span style={{ fontSize: 16 }}>👤</span>
            <div style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span style={{ fontWeight: 800, fontSize: 13 }}>{selected.name}</span>
              {selected.phone && <span style={{ fontSize: 11, color: '#64748b', marginLeft: 8 }}>({selected.phone})</span>}
            </div>
            {getCustomerBalance(selected) > 0 && (
              <span style={S.badge('#fef2f2', '#dc2626')}>Due: Rs.{getCustomerBalance(selected).toLocaleString()}</span>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); onChange(null, null); setQ(''); }}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', fontSize: 14, fontWeight: 900 }}
            >✕</button>
          </>
        ) : (
          <span style={{ color: '#94a3b8', fontSize: 13 }}>{placeholder || t.searchCustomer}</span>
        )}
      </div>
      {open && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 120,
          background: 'white', border: '1.5px solid #cbd5e1', borderRadius: 12,
          boxShadow: '0 10px 30px rgba(0,0,0,0.15)', overflow: 'hidden', marginTop: 4
        }}>
          <div style={{ padding: 8, borderBottom: '1px solid #e2e8f0' }}>
            <input
              autoFocus
              value={q}
              onChange={(e) => { setQ(e.target.value); setShowAddNew(false); }}
              placeholder={t.searchCustomer}
              style={S.searchInput}
            />
          </div>
          {!showAddNew && (
            <div style={{ maxHeight: 220, overflowY: 'auto' }}>
              <div
                onClick={() => { onChange('guest', null); setOpen(false); setQ(''); }}
                style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}
              >
                <span>👤</span>
                <span style={{ fontWeight: 700, color: '#475569' }}>{t.guestCustomer} ({t.notRegistered})</span>
              </div>
              {filtered.map((c) => (
                <div
                  key={c.id}
                  onClick={() => { onChange(c.id, c); setOpen(false); setQ(''); }}
                  style={{
                    padding: '8px 12px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9',
                    display: 'flex', alignItems: 'center', gap: 8, fontSize: 13,
                    background: c.id === value ? '#f0fdf4' : 'white'
                  }}
                >
                  <span>👤</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>{c.name}</div>
                    {c.phone && <div style={{ fontSize: 11, color: '#64748b' }}>{c.phone}</div>}
                  </div>
                  {getCustomerBalance(c) > 0 && (
                    <span style={S.badge('#fef2f2', '#dc2626')}>Rs.{getCustomerBalance(c).toLocaleString()}</span>
                  )}
                </div>
              ))}
              <div
                onClick={() => setShowAddNew(true)}
                style={{ padding: '10px 12px', cursor: 'pointer', borderTop: '1px solid #e2e8f0', background: '#f0fdf4', color: '#10b981', fontWeight: 800, fontSize: 12 }}
              >
                ➕ {t.addNewCustomer}
              </div>
            </div>
          )}
          {showAddNew && (
            <AddNewCustomerInline
              uid={uid}
              isPro={isPro}
              initialName={q}
              initialPhone=""
              onSaved={(newC) => { onChange(newC.id, newC); setShowAddNew(false); setOpen(false); }}
              onCancel={() => setShowAddNew(false)}
              t={t}
            />
          )}
        </div>
      )}
    </div>
  );
}

/* ════════════════════════════════════════
   11. ADD / EDIT VEHICLE MODAL (Dual-Tier)
   ════════════════════════════════════════ */
function VehicleModal({ basePath, uid, isPro, vehicle, vehicles, onClose, onSaved, t }) {
  const [form, setForm] = useState({
    vehicleNo: '',
    vehicleType: 'truck',
    driverName: '',
    driverPhone: '',
    capacity: '',
    notes: '',
    isActive: true
  });
  const [saving, setSaving] = useState(false);
  const [typeSearchQ, setTypeSearchQ] = useState('');
  const [showTypeDropdown, setShowTypeDropdown] = useState(false);
  const typeDropdownRef = useRef(null);

  const baseTypes = useMemo(() => [
    { value: 'truck', label: `🚛 ${t.truck || 'Truck'}` },
    { value: 'lorry', label: `🚚 ${t.lorry || 'Lorry'}` },
    { value: 'van', label: `🚐 ${t.van || 'Van'}` },
    { value: 'pickup', label: `🛻 ${t.pickup || 'Pickup'}` },
    { value: 'threewheel', label: `🛺 ${t.threewheel || 'Three-Wheel'}` },
    { value: 'car', label: `🚗 ${t.car || 'Car'}` },
    { value: 'bus', label: `🚌 ${t.bus || 'Bus'}` },
    { value: 'tractor', label: `🚜 ${t.tractor || 'Tractor'}` },
    { value: 'bike', label: `🏍️ ${t.bike || 'Motorbike'}` },
  ], [t]);

  const vehicleTypesOptions = useMemo(() => {
    const options = [...baseTypes];
    (vehicles || []).forEach(v => {
      if (v.vehicleType && !options.some(opt => opt.value.toLowerCase() === v.vehicleType.toLowerCase())) {
        options.push({
          value: v.vehicleType,
          label: `🚗 ${v.vehicleType}`
        });
      }
    });
    return options;
  }, [vehicles, baseTypes]);

  useEffect(() => {
    if (vehicle) {
      setForm({
        vehicleNo: vehicle.vehicleNo || '',
        vehicleType: vehicle.vehicleType || 'truck',
        driverName: vehicle.driverName || '',
        driverPhone: vehicle.driverPhone || '',
        capacity: vehicle.capacity || '',
        notes: vehicle.notes || '',
        isActive: vehicle.isActive !== false
      });
    }
  }, [vehicle]);

  useEffect(() => {
    const h = (e) => {
      if (typeDropdownRef.current && !typeDropdownRef.current.contains(e.target)) {
        setShowTypeDropdown(false);
      }
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const filteredTypes = useMemo(() => {
    if (!typeSearchQ.trim()) return vehicleTypesOptions;
    const q = typeSearchQ.toLowerCase().trim();
    return vehicleTypesOptions.filter(opt =>
      opt.label.toLowerCase().includes(q) ||
      opt.value.toLowerCase().includes(q)
    );
  }, [vehicleTypesOptions, typeSearchQ]);

  const exactMatchExists = vehicleTypesOptions.some(
    opt => opt.value.toLowerCase() === typeSearchQ.toLowerCase().trim()
  );

  const selectedOpt = vehicleTypesOptions.find(
    opt => opt.value.toLowerCase() === form.vehicleType.toLowerCase()
  );
  const displayTypeLabel = selectedOpt ? selectedOpt.label : `🚗 ${form.vehicleType}`;

  const handleSave = async () => {
    if (!form.vehicleNo.trim()) return alert(t.vehicleNo + '!');
    setSaving(true);
    try {
      const payload = {
        ...form,
        vehicleNo: form.vehicleNo.trim().toUpperCase(),
        uid: uid || 'default_tenant',
        userId: uid || 'default_tenant',
        updatedAt: new Date().toISOString(),
      };
      const vehTable = getTable('vehicles');
      if (vehicle?.id) {
        const updatedVeh = { ...vehicle, ...payload };
        if (vehTable) await vehTable.put(updatedVeh);
        saveLocalRecord('vehicles', updatedVeh);
        notifyDataMutation('vehicles', 'update', updatedVeh);

        if (isPro && navigator.onLine && basePath) {
          try {
            await updateDoc(doc(db, `${basePath}/vehicles`, vehicle.id), {
              ...form,
              updatedAt: serverTimestamp(),
            });
          } catch (cloudErr) {
            console.warn('Pro cloud vehicle update warning:', cloudErr);
          }
        }
      } else {
        let newVehId = generateLocalId('veh');
        if (isPro && navigator.onLine && basePath) {
          try {
            const docRef = await addDoc(collection(db, `${basePath}/vehicles`), {
              ...form,
              uid: uid || 'default_tenant',
              userId: uid || 'default_tenant',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            newVehId = docRef.id;
          } catch (cloudErr) {
            console.warn('Pro cloud vehicle add warning:', cloudErr);
          }
        }
        const newVeh = { id: newVehId, ...payload, createdAt: new Date().toISOString() };
        if (vehTable) await vehTable.put(newVeh);
        saveLocalRecord('vehicles', newVeh);
        notifyDataMutation('vehicles', 'add', newVeh);
      }
      onSaved?.();
      onClose();
    } catch (e) {
      alert('Error: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={S.overlay}>
      <div style={S.modal}>
        <div style={S.modalHdr('#10b981')}>
          <h3 style={{ margin: 0, fontSize: 18 }}>
            🚛 {vehicle ? t.editVehicle : t.addVehicle}
          </h3>
          <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: 'white', borderRadius: '50%', width: 32, height: 32, cursor: 'pointer', fontSize: 16 }}>✕</button>
        </div>
        <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={S.grid2}>
            <div>
              <label style={S.label}>{t.vehicleNo} *</label>
              <input value={form.vehicleNo} onChange={(e) => setForm((p) => ({ ...p, vehicleNo: e.target.value.toUpperCase() }))} style={S.input} placeholder="ABC-1234" disabled={!!vehicle} />
            </div>
            <div ref={typeDropdownRef} style={{ position: 'relative' }}>
              <label style={S.label}>{t.vehicleType}</label>
              <div
                onClick={() => setShowTypeDropdown(!showTypeDropdown)}
                style={{
                  ...S.input, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  background: '#f0fdf4', borderColor: '#10b981', fontWeight: 'bold'
                }}
              >
                <span>{displayTypeLabel}</span>
                <span style={{ fontSize: 10, color: '#94a3b8' }}>{showTypeDropdown ? '▲' : '▼'}</span>
              </div>
              {showTypeDropdown && (
                <div style={{
                  position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 100,
                  background: 'white', border: '1px solid #cbd5e1', borderRadius: 10,
                  boxShadow: '0 8px 24px rgba(0,0,0,0.15)', marginTop: 4, overflow: 'hidden'
                }}>
                  <div style={{ padding: 8, borderBottom: '1px solid #e2e8f0' }}>
                    <input
                      autoFocus
                      placeholder={t.searchVehicleType}
                      value={typeSearchQ}
                      onChange={(e) => setTypeSearchQ(e.target.value)}
                      style={{ ...S.input, padding: '8px 10px', fontSize: 13 }}
                    />
                  </div>
                  <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                    {filteredTypes.map(opt => (
                      <div
                        key={opt.value}
                        onClick={() => {
                          setForm(p => ({ ...p, vehicleType: opt.value }));
                          setShowTypeDropdown(false);
                          setTypeSearchQ('');
                        }}
                        style={{ padding: '10px 14px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', fontSize: 13, fontWeight: 'bold' }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#f0f9ff'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'white'}
                      >
                        {opt.label}
                      </div>
                    ))}
                    {typeSearchQ.trim() && !exactMatchExists && (
                      <div
                        onClick={() => {
                          const val = typeSearchQ.trim();
                          setForm(p => ({ ...p, vehicleType: val }));
                          setShowTypeDropdown(false);
                          setTypeSearchQ('');
                        }}
                        style={{
                          padding: '12px 14px', background: '#f0fdf4', color: '#059669',
                          fontWeight: 'bold', cursor: 'pointer', borderTop: '2px solid #e2e8f0',
                          fontSize: 13, display: 'flex', alignItems: 'center', gap: 6
                        }}
                      >
                        <span>➕</span>
                        <span>&quot;{typeSearchQ}&quot; {t.addCustomVehicleType}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
          <div style={S.grid2}>
            <div>
              <label style={S.label}>{t.driverName}</label>
              <input value={form.driverName} onChange={(e) => setForm((p) => ({ ...p, driverName: e.target.value }))} style={S.input} />
            </div>
            <div>
              <label style={S.label}>{t.driverPhone}</label>
              <input value={form.driverPhone} onChange={(e) => setForm((p) => ({ ...p, driverPhone: e.target.value }))} style={S.input} placeholder="07X XXX XXXX" />
            </div>
          </div>
          <div style={S.grid2}>
            <div>
              <label style={S.label}>{t.capacity}</label>
              <input value={form.capacity} onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))} style={S.input} placeholder="10 Ton" />
            </div>
            {vehicle && (
              <div>
                <label style={S.label}>{t.status}</label>
                <select value={form.isActive ? 'active' : 'inactive'} onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.value === 'active' }))} style={S.input}>
                  <option value="active">● {t.active}</option>
                  <option value="inactive">● {t.inactive}</option>
                </select>
              </div>
            )}
          </div>
          <div>
            <label style={S.label}>{t.notes}</label>
            <textarea value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} style={{ ...S.input, height: 70, resize: 'vertical' }} />
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <button onClick={onClose} style={{ ...S.btn('#f1f5f9', '#475569'), flex: 1 }}>{t.cancel}</button>
            <button onClick={handleSave} disabled={saving} style={{ ...S.btn('#10b981'), flex: 2 }}>{saving ? t.saving : `💾 ${t.save}`}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════
   12. ADD TRIP MODAL (Dual-Tier Free 0% vs Pro)
   ════════════════════════════════════════ */
function AddTripModal({ basePath, uid, isPro, vehicles, onClose, onSaved, t, lang }) {
  const [form, setForm] = useState({
    tripDate: todayStr(), vehicleId: '', customerId: '', customerName: '', customerPhone: '',
    fromLocation: '', toLocation: '', fare: '', paidAmount: '', paymentMethod: 'cash', notes: '',
    useMeter: false, meterUnits: '', meterRate: '',
    useHours: false, meterHours: '', hourlyRate: '',
    useDays: false, meterDays: '', dailyRate: '',
    useMonths: false, meterMonths: '', monthlyRate: '',
    useDamage: false, damageAmount: '', damageNote: '',
  });
  const [cargoItems, setCargoItems] = useState([]);
  const [saving, setSaving] = useState(false);
  const [stockControlEnabled, setStockControlEnabled] = useState(true);
  const [quickPurchaseItem, setQuickPurchaseItem] = useState(null);
  const [allItems, setAllItems] = useState([]);

  useEffect(() => {
    if (!uid) return;
    if (!isPro) {
      const loadDexieItems = async () => {
        const table = getTable('items');
        if (table) {
          const rows = await table.filter(i => isMatchingTenant(i, uid)).toArray();
          setAllItems(rows || []);
        }
      };
      loadDexieItems();
      const handleMutation = (e) => {
        if (e.detail?.table === 'items') loadDexieItems();
      };
      window.addEventListener('dexie-data-mutated', handleMutation);
      return () => window.removeEventListener('dexie-data-mutated', handleMutation);
    } else {
      const unsub = onSnapshot(
        query(collection(db, 'items'), where('uid', '==', uid)),
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setAllItems(list);
          const table = getTable('items');
          if (table) list.forEach(i => table.put(i).catch(() => {}));
        },
        (error) => console.warn("Firestore items listener error:", error?.code)
      );
      return unsub;
    }
  }, [uid, isPro]);

  const fare = R2(form.fare);
  const meterTotal = form.useMeter ? R2(R2(form.meterUnits) * R2(form.meterRate)) : 0;
  const hoursTotal = form.useHours ? R2(R2(form.meterHours) * R2(form.hourlyRate)) : 0;
  const daysTotal = form.useDays ? R2(R2(form.meterDays) * R2(form.dailyRate)) : 0;
  const monthsTotal = form.useMonths ? R2(R2(form.meterMonths) * R2(form.monthlyRate)) : 0;
  const damageAmt = form.useDamage ? R2(form.damageAmount) : 0;
  const cargoTotal = cargoItems.reduce((s, ci) => s + R2(ci.total), 0);
  const totalBill = R2(fare + meterTotal + hoursTotal + daysTotal + monthsTotal + damageAmt + cargoTotal);
  const paid = R2(form.paidAmount);
  const balanceDue = R2(totalBill - paid);
  const isGuest = !form.customerId;

  const addCargoItem = () => setCargoItems((p) => [...p, { goodsId: '', goodsName: '', goodsNameSi: '', goodsImage: '', qty: 1, unitPrice: '', total: 0 }]);
  const updateCargo = (idx, updatedItem) => {
    setCargoItems((p) => { const n = [...p]; n[idx] = updatedItem; return n; });
  };
  const removeCargo = (idx) => setCargoItems((p) => p.filter((_, i) => i !== idx));

  const handleCustomerChange = (custId, custData) => {
    if (custId === 'guest' || !custId) {
      setForm((p) => ({ ...p, customerId: '', customerName: '', customerPhone: '' }));
    } else if (custData) {
      setForm((p) => ({ ...p, customerId: custId, customerName: custData.name || '', customerPhone: custData.phone || '' }));
    }
  };

  const handleSave = async () => {
    if (!form.vehicleId) return alert(t.selectVehicle + '!');
    if (!form.fare && cargoItems.length === 0 && !meterTotal && !hoursTotal && !daysTotal && !monthsTotal) return alert(t.fare + '!');
    if (isGuest && balanceDue > 0.01) { alert(t.guestWarning); return; }

    if (stockControlEnabled) {
      for (const ci of cargoItems) {
        if (ci.goodsId) {
          const catItem = allItems.find(i => i.id === ci.goodsId);
          const avStock = catItem ? getDocStock(catItem) : 0;
          if (avStock < R2(ci.qty)) {
            alert(`⚠️ "${ci.goodsName}" ${t.insufficientStock} (${avStock})`);
            return;
          }
        }
      }
    }

    setSaving(true);
    try {
      const vehicle = vehicles.find((v) => v.id === form.vehicleId);
      const tripId = generateLocalId('trp');
      const tripData = {
        id: tripId,
        uid: uid || 'default_tenant',
        userId: uid || 'default_tenant',
        tripDate: new Date(form.tripDate + 'T12:00:00').toISOString(),
        date: form.tripDate,
        vehicleId: form.vehicleId,
        vehicleName: vehicle?.vehicleNo || '',
        vehicleNo: vehicle?.vehicleNo || '',
        vehicleNumber: vehicle?.vehicleNo || '',
        vehicleType: vehicle?.vehicleType || '',
        customerId: form.customerId || null,
        customerName: form.customerName || t.guestCustomer,
        customer: form.customerName || t.guestCustomer,
        customerPhone: form.customerPhone || '',
        fromLocation: form.fromLocation,
        toLocation: form.toLocation,
        route: [form.fromLocation, form.toLocation].filter(Boolean).join(' ➔ '),
        fare,
        baseFare: fare,
        useMeterKm: form.useMeter,
        meterUnits: form.useMeter ? R2(form.meterUnits) : 0,
        meterRate: form.useMeter ? R2(form.meterRate) : 0,
        meterKmTotal: meterTotal,
        useMeterHours: form.useHours,
        meterHours: form.useHours ? R2(form.meterHours) : 0,
        hourlyRate: form.useHours ? R2(form.hourlyRate) : 0,
        meterHoursTotal: hoursTotal,
        useMeterDays: form.useDays,
        meterDays: form.useDays ? R2(form.meterDays) : 0,
        dailyRate: form.useDays ? R2(form.dailyRate) : 0,
        meterDaysTotal: daysTotal,
        useMeterMonths: form.useMonths,
        meterMonths: form.useMonths ? R2(form.meterMonths) : 0,
        monthlyRate: form.useMonths ? R2(form.monthlyRate) : 0,
        meterMonthsTotal: monthsTotal,
        useDamage: form.useDamage,
        damageAmount: damageAmt,
        damageNote: form.useDamage ? form.damageNote.trim() : '',
        cargoItems: cargoItems.map((ci) => ({
          goodsId: ci.goodsId || '',
          goodsName: ci.goodsName,
          goodsNameSi: ci.goodsNameSi || '',
          qty: R2(ci.qty),
          unitPrice: R2(ci.unitPrice),
          originalPrice: R2(ci.originalPrice || ci.unitPrice),
          total: R2(ci.total),
        })),
        totalBillAmount: totalBill,
        amount: totalBill,
        totalBill: totalBill,
        paidAmount: paid,
        balanceDue,
        paymentMethod: form.paymentMethod,
        notes: form.notes,
        category: 'Vehicle Income',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // 1. Dexie Local DB Mutation (Instant Offline Guarantee)
      const tripsTable = getTable('vehicleTrips') || getTable('vehicleIncome');
      if (tripsTable) await tripsTable.put(tripData);
      saveLocalRecord('vehicleTrips', tripData);
      notifyDataMutation('vehicleTrips', 'add', tripData);

      // Cargo stock reduction in Dexie
      const itemsTable = getTable('items');
      if (itemsTable) {
        for (const ci of cargoItems) {
          if (ci.goodsId) {
            const currentItem = await itemsTable.get(ci.goodsId);
            if (currentItem) {
              const curStock = getDocStock(currentItem);
              const updatedItem = {
                ...currentItem,
                stock: Math.max(0, curStock - R2(ci.qty)),
                currentStock: Math.max(0, curStock - R2(ci.qty)),
                stocks: {
                  ...(currentItem.stocks || {}),
                  Main_Store: Math.max(0, (R2(currentItem.stocks?.Main_Store) || 0) - R2(ci.qty)),
                },
                updatedAt: new Date().toISOString(),
              };
              await itemsTable.put(updatedItem);
              saveLocalRecord('items', updatedItem);
              notifyDataMutation('items', 'update', updatedItem);
            }
          }
        }
      }

      // Customer Balance & Transaction in Dexie
      if (form.customerId && balanceDue > 0) {
        const custTable = getTable('customers');
        if (custTable) {
          const cust = await custTable.get(form.customerId);
          if (cust) {
            const updatedCust = {
              ...cust,
              currentBalance: (Number(cust.currentBalance) || 0) + balanceDue,
              updatedAt: new Date().toISOString(),
            };
            await custTable.put(updatedCust);
            saveLocalRecord('customers', updatedCust);
            notifyDataMutation('customers', 'update', updatedCust);
          }
        }
        const txnTable = getTable('customerTransactions');
        if (txnTable) {
          const txnCredit = {
            id: generateLocalId('ctxn'),
            uid: uid || 'default_tenant', userId: uid || 'default_tenant', customerId: form.customerId, type: 'credit',
            amount: totalBill, date: form.tripDate, note: `${t.baseFare} (${vehicle?.vehicleNo || ''})`,
            source: 'vehicleTrip', tripId, createdAt: new Date().toISOString(), timestamp: Date.now()
          };
          await txnTable.put(txnCredit);
          saveLocalRecord('customerTransactions', txnCredit);
          notifyDataMutation('customerTransactions', 'add', txnCredit);

          if (paid > 0) {
            const txnPay = {
              id: generateLocalId('ctxn_pay'),
              uid: uid || 'default_tenant', userId: uid || 'default_tenant', customerId: form.customerId, type: 'payment',
              amount: paid, date: form.tripDate, note: `${t.paidAmount} (${vehicle?.vehicleNo || ''})`,
              source: 'vehicleTrip', tripId, paymentMethod: form.paymentMethod, createdAt: new Date().toISOString(), timestamp: Date.now() + 100
            };
            await txnTable.put(txnPay);
            saveLocalRecord('customerTransactions', txnPay);
            notifyDataMutation('customerTransactions', 'add', txnPay);
          }
        }
      }

      // Cash transaction in Dexie
      if (paid > 0) {
        const cashTable = getTable('cashTransactions');
        if (cashTable) {
          const cashTxn = {
            id: generateLocalId('ctxn_cash'),
            uid: uid || 'default_tenant', userId: uid || 'default_tenant', type: 'in', category: 'vehicleIncome', source: 'vehicleTrip',
            description: `${t.title} - ${form.customerName || t.guestCustomer}`,
            amount: paid, paymentMethod: form.paymentMethod, customerId: form.customerId || null,
            customerName: form.customerName || t.guestCustomer, tripId, date: form.tripDate,
            createdAt: new Date().toISOString(), isAutomatic: true
          };
          await cashTable.put(cashTxn);
          saveLocalRecord('cashTransactions', cashTxn);
          notifyDataMutation('cashTransactions', 'add', cashTxn);
        }
      }

      // 2. Cloud Sync if Pro User and Online
      if (isPro && navigator.onLine && basePath) {
        try {
          const batch = writeBatch(db);
          const tripRef = doc(collection(db, `${basePath}/vehicleTrips`), tripId);
          batch.set(tripRef, {
            ...tripData,
            tripDate: Timestamp.fromDate(new Date(form.tripDate + 'T12:00:00')),
            createdAt: serverTimestamp(),
          });

          cargoItems.forEach((ci) => {
            if (ci.goodsId) {
              const itemRef = doc(db, 'items', ci.goodsId);
              batch.update(itemRef, {
                stock: increment(-R2(ci.qty)),
                currentStock: increment(-R2(ci.qty)),
                'stocks.Main_Store': increment(-R2(ci.qty)),
              });
            }
          });

          if (form.customerId && balanceDue > 0) {
            batch.update(doc(db, 'customers', form.customerId), {
              currentBalance: increment(balanceDue),
              updatedAt: serverTimestamp()
            });

            const txnRef = doc(collection(db, 'customerTransactions'));
            batch.set(txnRef, {
              uid, customerId: form.customerId, type: 'credit', amount: totalBill,
              date: form.tripDate, note: `${t.baseFare} (${vehicle?.vehicleNo || ''})`,
              source: 'vehicleTrip', tripId, createdAt: serverTimestamp(), timestamp: Date.now()
            });

            if (paid > 0) {
              const payTxnRef = doc(collection(db, 'customerTransactions'));
              batch.set(payTxnRef, {
                uid, customerId: form.customerId, type: 'payment', amount: paid,
                date: form.tripDate, note: `${t.paidAmount} (${vehicle?.vehicleNo || ''})`,
                source: 'vehicleTrip', tripId, paymentMethod: form.paymentMethod,
                createdAt: serverTimestamp(), timestamp: Date.now() + 100
              });
            }
          }

          if (paid > 0) {
            const cashTxnRef = doc(collection(db, `users/${uid}/cashTransactions`));
            batch.set(cashTxnRef, {
              uid, type: 'in', category: 'vehicleIncome', source: 'vehicleTrip',
              description: `${t.title} - ${form.customerName || t.guestCustomer}`,
              amount: paid, paymentMethod: form.paymentMethod, customerId: form.customerId || null,
              customerName: form.customerName || t.guestCustomer, tripId, date: form.tripDate,
              timestamp: Timestamp.fromDate(new Date(form.tripDate + 'T12:00:00')),
              createdAt: serverTimestamp(), isAutomatic: true
            });
          }

          await batch.commit();
        } catch (cloudErr) {
          console.warn('Pro trip cloud sync deferment:', cloudErr.message);
        }
      }

      onSaved?.();
      onClose();
    } catch (e) {
      alert('Error: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={S.overlay}>
      {quickPurchaseItem && (
        <QuickPurchaseModal
          isOpen={!!quickPurchaseItem}
          item={quickPurchaseItem}
          user={{ uid }}
          isPro={isPro}
          onClose={() => setQuickPurchaseItem(null)}
          t={t}
        />
      )}

      <div style={{ ...S.modal, maxWidth: 720 }}>
        <div style={S.modalHdr('#2563eb')}>
          <h3 style={{ margin: 0, fontSize: 18 }}>🚛 {t.addTrip}</h3>
          <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: 'white', borderRadius: '50%', width: 32, height: 32, cursor: 'pointer', fontSize: 16 }}>✕</button>
        </div>
        <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>

          <div style={S.grid2}>
            <div><label style={S.label}>{t.tripDate} *</label><input type="date" value={form.tripDate} onChange={(e) => setForm((p) => ({ ...p, tripDate: e.target.value }))} style={S.input} /></div>
            <div><label style={S.label}>{t.vehicle} *</label><select value={form.vehicleId} onChange={(e) => setForm((p) => ({ ...p, vehicleId: e.target.value }))} style={S.input}><option value="">{t.selectVehicle}</option>{vehicles.filter((v) => v.isActive !== false).map((v) => (<option key={v.id} value={v.id}>{v.vehicleNo} — {v.vehicleType}</option>))}</select></div>
          </div>

          <div><label style={S.label}>{t.customer}</label><CustomerSearch uid={uid} isPro={isPro} value={form.customerId} onChange={handleCustomerChange} t={t} />
            {!form.customerId && (<div style={{ ...S.grid2, marginTop: 10 }}><input value={form.customerName} onChange={(e) => setForm((p) => ({ ...p, customerName: e.target.value }))} style={S.input} placeholder={`${t.customerName} (${t.guestCustomer})`} /><input value={form.customerPhone} onChange={(e) => setForm((p) => ({ ...p, customerPhone: e.target.value }))} style={S.input} placeholder={`${t.phone}`} /></div>)}
          </div>

          <div style={S.grid2}>
            <div><label style={S.label}>{t.fromLocation}</label><input value={form.fromLocation} onChange={(e) => setForm((p) => ({ ...p, fromLocation: e.target.value }))} style={S.input} /></div>
            <div><label style={S.label}>{t.toLocation}</label><input value={form.toLocation} onChange={(e) => setForm((p) => ({ ...p, toLocation: e.target.value }))} style={S.input} /></div>
          </div>

          <div><label style={S.label}>🚛 {t.baseFare} (Rs.)</label><input type="number" inputMode="decimal" step="any" min="0" value={form.fare} onChange={(e) => setForm((p) => ({ ...p, fare: e.target.value }))} style={{ ...S.input, fontSize: 20, fontWeight: 800, color: '#2563eb' }} placeholder="0.00" /></div>

          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#475569', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>⚙️ {t.extraCharges}</span><span style={{ fontSize: 11, background: '#e0e7ff', color: '#4338ca', padding: '2px 8px', borderRadius: 8 }}>{t.optional}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <MeterRow icon="🛣️" label={t.meterKm} useKey="useMeter" unitsKey="meterUnits" rateKey="meterRate" unitsLabel={t.meterUnits} rateLabel={t.meterRate} unitSuffix="km" total={meterTotal} presets={[{ v: 5, l: '5km' }, { v: 10, l: '10km' }, { v: 25, l: '25km' }, { v: 50, l: '50km' }, { v: 100, l: '100km' }]} form={form} setForm={setForm} />
              <MeterRow icon="⏱️" label={t.meterHours} useKey="useHours" unitsKey="meterHours" rateKey="hourlyRate" unitsLabel={t.hoursCount} rateLabel={t.hourlyRate} unitSuffix="hrs" total={hoursTotal} presets={[{ v: 1, l: '1hr' }, { v: 2, l: '2hrs' }, { v: 4, l: '4hrs' }, { v: 8, l: '8hrs' }]} form={form} setForm={setForm} />
              <MeterRow icon="📅" label={t.meterDays} useKey="useDays" unitsKey="meterDays" rateKey="dailyRate" unitsLabel={t.daysCount} rateLabel={t.dailyRate} unitSuffix="days" total={daysTotal} presets={[{ v: 1, l: '1 day' }, { v: 2, l: '2 days' }, { v: 7, l: '1 wk' }, { v: 30, l: '1 mo' }]} form={form} setForm={setForm} />
              <MeterRow icon="📆" label={t.meterMonths} useKey="useMonths" unitsKey="meterMonths" rateKey="monthlyRate" unitsLabel={t.monthsCount} rateLabel={t.monthlyRate} unitSuffix="months" total={monthsTotal} presets={[{ v: 1, l: '1 mo' }, { v: 3, l: '3 mos' }, { v: 6, l: '6 mos' }, { v: 12, l: '1 yr' }]} form={form} setForm={setForm} />

              <div style={{ background: form.useDamage ? '#fff7ed' : '#f8fafc', borderRadius: 12, padding: 14, border: `2px solid ${form.useDamage ? '#fed7aa' : '#e2e8f0'}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: form.useDamage ? 12 : 0 }}>
                  <button type="button" onClick={() => setForm((p) => ({ ...p, useDamage: !p.useDamage }))} style={{ width: 44, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer', background: form.useDamage ? '#f97316' : '#d1d5db', position: 'relative', padding: 0, flexShrink: 0, transition: 'background 0.2s' }}>
                    <span style={{ position: 'absolute', top: 2, left: form.useDamage ? 22 : 2, width: 20, height: 20, borderRadius: '50%', background: 'white', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
                  </button>
                  <span style={{ fontSize: 14, fontWeight: 700, color: form.useDamage ? '#ea580c' : '#64748b' }}>⚠️ {t.damage}</span>
                  {form.useDamage && damageAmt > 0 && (<span style={{ marginLeft: 'auto', fontWeight: 900, color: '#dc2626', fontSize: 16 }}>{formatCurrency(damageAmt)}</span>)}
                </div>
                {form.useDamage && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div><label style={S.label}>{t.damageAmount}</label><input type="number" inputMode="decimal" min="0" step="any" value={form.damageAmount} onChange={(e) => setForm((p) => ({ ...p, damageAmount: e.target.value }))} style={{ ...S.input, color: '#dc2626', fontWeight: 800, fontSize: 18, border: '2px solid #fecaca' }} placeholder="0.00" /></div>
                    <div><label style={S.label}>{t.damageNote}</label><input value={form.damageNote} onChange={(e) => setForm((p) => ({ ...p, damageNote: e.target.value }))} style={{ ...S.input, border: '2px solid #fecaca' }} /></div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <label style={{ ...S.label, margin: 0, fontSize: 14 }}>📦 {t.cargo} ({t.optional})</label>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => setStockControlEnabled(!stockControlEnabled)}
                  style={{
                    padding: '6px 12px', border: 'none', borderRadius: 8, fontSize: 11, fontWeight: 'bold', cursor: 'pointer',
                    background: stockControlEnabled ? '#ecfdf5' : '#fffbeb',
                    color: stockControlEnabled ? '#059669' : '#d97706',
                    border: `1px solid ${stockControlEnabled ? '#a7f3d0' : '#fde047'}`,
                  }}
                >
                  {stockControlEnabled ? t.stockOn : t.stockOff}
                </button>
                <button type="button" onClick={addCargoItem} style={S.btn('#2563eb')}>+ {t.addGoods}</button>
              </div>
            </div>

            {cargoItems.length === 0 && (
              <div style={{
                padding: 20, textAlign: 'center', border: '2px dashed #cbd5e1',
                borderRadius: 12, color: '#94a3b8', background: '#fafafa',
              }}>
                <div style={{ fontSize: 30, marginBottom: 6 }}>📦</div>
                <div style={{ fontSize: 13 }}>{t.noItems} — &quot;+ {t.addGoods}&quot; {t.pressAddGoods}</div>
                <div style={{ fontSize: 11, marginTop: 4, color: '#b0b0b0' }}>
                  {t.orAddManually}
                </div>
              </div>
            )}

            {cargoItems.map((ci, idx) => (
              <CargoItemRow
                key={idx}
                idx={idx}
                item={ci}
                allItems={allItems}
                onChange={updateCargo}
                onRemove={removeCargo}
                onQuickPurchase={setQuickPurchaseItem}
                stockControlEnabled={stockControlEnabled}
                t={t}
              />
            ))}
          </div>

          <div style={{ background: 'linear-gradient(135deg,#f0f9ff,#eff6ff)', borderRadius: 14, padding: 16, border: '2px solid #bfdbfe' }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#1e40af', marginBottom: 10 }}>{t.billSummary}</div>
            {fare > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}><span style={{ color: '#64748b' }}>🚛 {t.baseFare}:</span><span style={{ fontWeight: 700 }}>{formatCurrency(fare)}</span></div>}
            {meterTotal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}><span style={{ color: '#64748b' }}>🛣️ Meter ({form.meterUnits} km × Rs.{form.meterRate}):</span><span style={{ fontWeight: 700, color: '#1d4ed8' }}>{formatCurrency(meterTotal)}</span></div>}
            {hoursTotal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}><span style={{ color: '#64748b' }}>⏱️ Hours ({form.meterHours} hrs × Rs.{form.hourlyRate}):</span><span style={{ fontWeight: 700, color: '#1d4ed8' }}>{formatCurrency(hoursTotal)}</span></div>}
            {daysTotal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}><span style={{ color: '#64748b' }}>📅 Days ({form.meterDays} days × Rs.{form.dailyRate}):</span><span style={{ fontWeight: 700, color: '#1d4ed8' }}>{formatCurrency(daysTotal)}</span></div>}
            {monthsTotal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}><span style={{ color: '#64748b' }}>📆 Months ({form.meterMonths} mos × Rs.{form.monthlyRate}):</span><span style={{ fontWeight: 700, color: '#1d4ed8' }}>{formatCurrency(monthsTotal)}</span></div>}
            {cargoTotal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}><span style={{ color: '#64748b' }}>📦 {t.cargo}:</span><span style={{ fontWeight: 700 }}>{formatCurrency(cargoTotal)}</span></div>}
            {damageAmt > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}><span style={{ color: '#dc2626' }}>⚠️ {t.damage}:</span><span style={{ fontWeight: 700, color: '#dc2626' }}>{formatCurrency(damageAmt)}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderTop: '2px solid #bfdbfe', marginTop: 6 }}>
              <span style={{ fontWeight: 800, fontSize: 16 }}>{t.totalBill}:</span>
              <span style={{ fontWeight: 900, fontSize: 22, color: '#1d4ed8' }}>{formatCurrency(totalBill)}</span>
            </div>
          </div>

          <div style={S.grid2}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                <label style={{ ...S.label, margin: 0 }}>{t.paidAmount} (Rs.)</label>
                {totalBill > 0 && (<button type="button" onClick={() => setForm((p) => ({ ...p, paidAmount: String(totalBill) }))} style={{ background: '#dcfce7', border: '1px solid #86efac', color: '#15803d', fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 6, cursor: 'pointer' }}>⚡ {t.payFull}</button>)}
              </div>
              <input type="number" inputMode="decimal" step="any" min="0" value={form.paidAmount} onChange={(e) => setForm((p) => ({ ...p, paidAmount: e.target.value }))} style={{ ...S.input, fontSize: 18, fontWeight: 800, color: '#16a34a' }} placeholder="0.00" />
            </div>
            <div><label style={S.label}>{t.paymentMethod}</label><select value={form.paymentMethod} onChange={(e) => setForm((p) => ({ ...p, paymentMethod: e.target.value }))} style={S.input}>
              <option value="cash">💵 {t.cash}</option>
              <option value="bank">🏦 {t.bank}</option>
              <option value="credit">🔴 {t.credit}</option>
            </select></div>
          </div>

          {isGuest && balanceDue > 0.01 && (
            <div style={{ padding: '12px 16px', background: '#fef2f2', borderRadius: 10, border: '2px solid #fecaca', display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 24 }}>⚠️</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, color: '#dc2626', fontSize: 13 }}>{t.guestWarning}</div>
                <div style={{ fontSize: 11, color: '#991b1b', marginTop: 2 }}>{t.balanceDue}: {formatCurrency(balanceDue)}</div>
              </div>
              <button type="button" onClick={() => setForm((p) => ({ ...p, paidAmount: String(totalBill) }))} style={{ padding: '6px 12px', background: '#dc2626', color: 'white', border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}>{t.payFullLbl}</button>
            </div>
          )}

          {!isGuest && balanceDue > 0.01 && (
            <div style={{ padding: '10px 16px', background: '#fef2f2', borderRadius: 10, border: '2px solid #fecaca', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, color: '#dc2626' }}>⚠️ {t.balanceDue}:</span>
              <span style={{ fontWeight: 900, fontSize: 18, color: '#dc2626' }}>{formatCurrency(balanceDue)}</span>
            </div>
          )}

          <div><label style={S.label}>{t.notes}</label><textarea value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} style={{ ...S.input, height: 70, resize: 'vertical' }} /></div>

          <div style={{ display: 'flex', gap: 12 }}>
            <button onClick={onClose} style={{ ...S.btn('#f1f5f9', '#475569'), flex: 1 }}>{t.cancel}</button>
            <button onClick={handleSave} disabled={saving || (isGuest && balanceDue > 0.01)} style={{ ...S.btn(isGuest && balanceDue > 0.01 ? '#94a3b8' : '#2563eb'), flex: 2, cursor: (isGuest && balanceDue > 0.01) ? 'not-allowed' : 'pointer' }}>
              {saving ? t.saving : `💾 ${t.save}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════
   13. REPORTS TAB
   ════════════════════════════════════════ */
function ReportsTab({ trips, vehicles, t, lang }) {
  const [filterVehicle, setFilterVehicle] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const filtered = useMemo(() => {
    return trips.filter((tr) => {
      const ms = toMs(tr.tripDate);
      if (fromDate && ms < new Date(fromDate + 'T00:00:00').getTime()) return false;
      if (toDate && ms > new Date(toDate + 'T23:59:59').getTime()) return false;
      if (filterVehicle && tr.vehicleId !== filterVehicle) return false;
      return true;
    });
  }, [trips, fromDate, toDate, filterVehicle]);

  const totalBilled = filtered.reduce((s, x) => s + R2(x.totalBillAmount || x.amount || 0), 0);
  const totalReceived = filtered.reduce((s, x) => s + R2(x.paidAmount || 0), 0);
  const totalDue = filtered.reduce((s, x) => s + R2(x.balanceDue || 0), 0);

  const statCards = [
    { label: t.totalTrips, value: filtered.length, icon: '🚛', color: '#3b82f6' },
    { label: t.totalBilled, value: formatCurrency(totalBilled), icon: '📋', color: '#2563eb' },
    { label: t.totalReceived, value: formatCurrency(totalReceived), icon: '💰', color: '#10b981' },
    { label: t.totalDue, value: formatCurrency(totalDue), icon: '⚠️', color: '#dc2626' },
  ];

  return (
    <div>
      <div style={{ ...S.card, marginBottom: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
          <div><label style={S.label}>{t.from}</label><input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} style={S.input} /></div>
          <div><label style={S.label}>{t.to}</label><input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} style={S.input} /></div>
          <div><label style={S.label}>{t.vehicle}</label><select value={filterVehicle} onChange={(e) => setFilterVehicle(e.target.value)} style={S.input}><option value="">{t.allVehicles}</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.vehicleNo}</option>)}</select></div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 24 }}>
        {statCards.map((sc, i) => (<div key={i} style={{ ...S.card, padding: 20, marginBottom: 0, textAlign: 'center', borderTop: `4px solid ${sc.color}` }}><div style={{ fontSize: 30, marginBottom: 8 }}>{sc.icon}</div><div style={{ fontSize: 13, color: '#64748b', marginBottom: 4 }}>{sc.label}</div><div style={{ fontSize: 18, fontWeight: 900, color: sc.color }}>{sc.value}</div></div>))}
      </div>
      <div style={S.card}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{[t.date, t.vehicle, t.customer, t.route, t.totalBill, t.received, t.balanceDue].map((h) => (<th key={h} style={S.th}>{h}</th>))}</tr></thead>
            <tbody>
              {filtered.length === 0 ? (<tr><td colSpan={7} style={{ ...S.td, textAlign: 'center', color: '#94a3b8', padding: 40 }}>{t.noData}</td></tr>) : (
                filtered.map((tr) => {
                  const due = R2(tr.balanceDue || 0);
                  return (<tr key={tr.id}><td style={S.td}>{formatDate(tr.tripDate, lang)}</td><td style={S.td}><span style={S.badge('#e0e7ff', '#4338ca')}>{tr.vehicleName || tr.vehicleNo || '-'}</span></td><td style={S.td}>{tr.customerName || t.guestCustomer}</td><td style={{ ...S.td, fontSize: 12, color: '#64748b' }}>{[tr.fromLocation, tr.toLocation].filter(Boolean).join(' → ') || '-'}</td><td style={{ ...S.td, fontWeight: 700 }}>{formatCurrency(tr.totalBillAmount || tr.amount)}</td><td style={{ ...S.td, fontWeight: 700, color: '#16a34a' }}>{formatCurrency(tr.paidAmount)}</td><td style={S.td}>{due > 0.01 ? <span style={S.badge('#fef2f2', '#dc2626')}>Rs.{due.toLocaleString()}</span> : <span style={S.badge('#f0fdf4', '#16a34a')}>✅</span>}</td></tr>);
                })
              )}
            </tbody>
            {filtered.length > 0 && (<tfoot><tr style={{ background: '#f8fafc', fontWeight: 800 }}><td colSpan={4} style={{ ...S.td, textAlign: 'right' }}>{t.summary}:</td><td style={S.td}>{formatCurrency(totalBilled)}</td><td style={{ ...S.td, color: '#16a34a' }}>{formatCurrency(totalReceived)}</td><td style={{ ...S.td, color: '#dc2626' }}>{formatCurrency(totalDue)}</td></tr></tfoot>)}
          </table>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   14. MAIN COMPONENT EXPORT (Dual-Tier Free 0% vs Pro)
   ═══════════════════════════════════════════════════════════════ */
export default function VehicleIncomeManager({ user: propUser, userProfile: propUserProfile, planStatus: propPlanStatus }) {
  const [firebaseUser, setFirebaseUser] = useState(propUser || null);
  const [authChecking, setAuthChecking] = useState(!propUser);
  const { lang, t } = useLanguage();

  useEffect(() => {
    const activeAuth = auth || getAuth();
    const unsub = onAuthStateChanged(activeAuth, (u) => {
      setFirebaseUser(u);
      setAuthChecking(false);
    });
    return () => unsub();
  }, []);

  const user = propUser || firebaseUser || (auth ? auth.currentUser : null);
  const userProfile = propUserProfile || null;
  const planStatus = propPlanStatus || null;

  const [activeTab, setActiveTab] = useState('income');
  const [vehicles, setVehicles] = useState([]);
  const [trips, setTrips] = useState([]);
  const [outputInvoice, setOutputInvoice] = useState(null);
  const [showAddTrip, setShowAddTrip] = useState(false);
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState(null);
  const [filterVehicle, setFilterVehicle] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [sortBy, setSortBy] = useState('dateDesc');
  const [payFilter, setPayFilter] = useState('all');

  const isPro = useMemo(() => checkIsProUser(user, userProfile, planStatus), [user, userProfile, planStatus]);
  const basePath = useMemo(() => (user?.uid ? `users/${user.uid}` : null), [user]);

  // Dual-Tier Data Sync: Free -> Dexie only, Pro -> Firestore Sync
  useEffect(() => {
    const uid = user?.uid || 'default_tenant';

    const loadDexieData = async () => {
      const vTable = getTable('vehicles');
      let vList = [];
      if (vTable) {
        try {
          const rows = await vTable.toArray();
          vList = rows.filter(v => isMatchingTenant(v, uid));
          if (!vList.length && rows.length) vList = rows;
        } catch (e) {
          console.warn('Dexie vehicles load error:', e);
        }
      }
      if (!vList.length) vList = getLocalRecords('vehicles', uid);
      setVehicles(vList || []);

      const tTable = getTable('vehicleTrips') || getTable('vehicleIncome');
      let tList = [];
      if (tTable) {
        try {
          const rows = await tTable.toArray();
          tList = rows.filter(tr => isMatchingTenant(tr, uid));
          if (!tList.length && rows.length) tList = rows;
        } catch (e) {
          console.warn('Dexie vehicleTrips load error:', e);
        }
      }
      if (!tList.length) tList = getLocalRecords('vehicleTrips', uid);
      tList.sort((a, b) => toMs(b.tripDate || b.createdAt) - toMs(a.tripDate || a.createdAt));
      setTrips(tList || []);
    };

    loadDexieData();

    const handleMutation = (e) => {
      if (['vehicles', 'vehicleTrips', 'vehicleIncome'].includes(e.detail?.table)) {
        loadDexieData();
      }
    };

    window.addEventListener('dexie-data-mutated', handleMutation);

    if (isPro && user?.uid && basePath) {
      const unsubV = onSnapshot(
        collection(db, `${basePath}/vehicles`),
        (s) => {
          const list = s.docs.map((d) => ({ id: d.id, ...d.data() }));
          setVehicles(list);
          const vTable = getTable('vehicles');
          if (vTable) list.forEach(v => vTable.put(v).catch(() => {}));
        },
        (error) => console.warn("Firestore vehicles listener error:", error?.code)
      );

      const unsubT = onSnapshot(
        query(collection(db, `${basePath}/vehicleTrips`), orderBy('tripDate', 'desc')),
        (s) => {
          const list = s.docs.map((d) => ({ id: d.id, ...d.data() }));
          setTrips(list);
          const tTable = getTable('vehicleTrips') || getTable('vehicleIncome');
          if (tTable) list.forEach(tr => tTable.put(tr).catch(() => {}));
        },
        (error) => console.warn("Firestore trips listener error:", error?.code)
      );

      return () => {
        window.removeEventListener('dexie-data-mutated', handleMutation);
        unsubV();
        unsubT();
      };
    }

    return () => window.removeEventListener('dexie-data-mutated', handleMutation);
  }, [basePath, user?.uid, isPro]);

  const filteredTrips = useMemo(() => {
    let result = trips.filter((tr) => {
      if (filterVehicle && tr.vehicleId !== filterVehicle) return false;
      if (searchQ && !fuzzyMatch(tripSearchStr(tr), searchQ)) return false;
      if (payFilter === 'paid' && R2(tr.balanceDue || 0) > 0.01) return false;
      if (payFilter === 'unpaid' && R2(tr.balanceDue || 0) <= 0.01) return false;
      return true;
    });
    switch (sortBy) {
      case 'dateAsc': result.sort((a, b) => toMs(a.tripDate) - toMs(b.tripDate)); break;
      case 'amountDesc': result.sort((a, b) => R2(b.totalBillAmount || b.amount || 0) - R2(a.totalBillAmount || a.amount || 0)); break;
      case 'amountAsc': result.sort((a, b) => R2(a.totalBillAmount || a.amount || 0) - R2(b.totalBillAmount || b.amount || 0)); break;
      case 'nameAZ': result.sort((a, b) => (a.customerName || '').localeCompare(b.customerName || '')); break;
      case 'nameZA': result.sort((a, b) => (b.customerName || '').localeCompare(a.customerName || '')); break;
      default: result.sort((a, b) => toMs(b.tripDate) - toMs(a.tripDate)); break;
    }
    return result;
  }, [trips, filterVehicle, searchQ, sortBy, payFilter]);

  const openOutputManager = useCallback((trip) => setOutputInvoice(buildTripInvoice(trip, vehicles, t)), [vehicles, t]);

  const handleDeleteTrip = async (trId) => {
    if (!confirm(t.confirmDelete + '\n' + t.actionCannotBeUndone)) return;
    try {
      const tripTable = getTable('vehicleTrips') || getTable('vehicleIncome');
      if (tripTable) await tripTable.delete(trId);
      deleteLocalRecord('vehicleTrips', trId);
      notifyDataMutation('vehicleTrips', 'delete', { id: trId });

      if (isPro && navigator.onLine && basePath) {
        try {
          await deleteDoc(doc(db, `${basePath}/vehicleTrips`, trId));
        } catch (e) {
          console.warn('Pro trip cloud delete warning:', e);
        }
      }
      setTrips(p => p.filter(x => x.id !== trId));
    } catch (e) {
      alert('Delete error: ' + e.message);
    }
  };

  const tabs = [
    { key: 'income', icon: '💰', label: t.incomeTab || t.income },
    { key: 'expenses', icon: '💸', label: t.expenses },
    { key: 'vehicles', icon: '🚗', label: t.vehicles },
    { key: 'reports', icon: '📊', label: t.reports },
  ];

  if (authChecking) {
    return <div style={{ padding: 40, textAlign: 'center' }}>⏳ Loading...</div>;
  }

  return (
    <div style={S.container}>
      {outputInvoice && (
        <InvoiceOutputManager
          invoice={outputInvoice}
          isOpen={!!outputInvoice}
          initialMode="whatsapp"
          onClose={() => setOutputInvoice(null)}
          lang={lang}
        />
      )}

      {showAddTrip && (
        <AddTripModal
          basePath={basePath}
          uid={user?.uid || 'default_tenant'}
          isPro={isPro}
          vehicles={vehicles}
          onClose={() => setShowAddTrip(false)}
          onSaved={() => setShowAddTrip(false)}
          t={t}
          lang={lang}
        />
      )}

      {showAddVehicle && (
        <VehicleModal
          basePath={basePath}
          uid={user?.uid || 'default_tenant'}
          isPro={isPro}
          vehicle={editingVehicle}
          vehicles={vehicles}
          onClose={() => { setShowAddVehicle(false); setEditingVehicle(null); }}
          onSaved={() => { setShowAddVehicle(false); setEditingVehicle(null); }}
          t={t}
        />
      )}

      <div style={S.header}>
        <div style={{ fontSize: 50, marginBottom: 10 }}>🚛</div>
        <h1 style={{ fontSize: 28, fontWeight: 900, margin: 0 }}>{t.title}</h1>
        <p style={{ margin: '8px 0 0', opacity: 0.85, fontSize: 14 }}>
          {vehicles.length} {t.headerSubtitle} • {trips.length} {t.tripCountLabel}
          {!isPro && <span style={{ marginLeft: 10, background: 'rgba(255,255,255,0.2)', padding: '2px 8px', borderRadius: 6, fontSize: 11 }}>⚡ Free Offline Master Mode</span>}
        </p>
      </div>

      <div style={S.tabs}>
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            style={{
              padding: '12px 24px', borderRadius: 12, border: 'none', cursor: 'pointer',
              fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8,
              background: activeTab === tab.key ? '#2563eb' : '#f8fafc',
              color: activeTab === tab.key ? 'white' : '#64748b',
              boxShadow: activeTab === tab.key ? '0 4px 12px rgba(37,99,235,0.3)' : 'none',
              transition: 'all 0.2s'
            }}
          >
            <span>{tab.icon}</span><span>{tab.label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'expenses' && (
        <VehicleExpenseTab
          vehicles={vehicles}
          lang={lang}
          isPro={isPro}
          uid={user?.uid}
        />
      )}

      {activeTab === 'income' && (
        <div style={S.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>💰 {t.incomeTab || t.income}</h2>
            <button onClick={() => setShowAddTrip(true)} style={S.btn('#2563eb')}>+ {t.addTrip}</button>
          </div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ flex: 2, minWidth: 200 }}><input value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder={t.searchTrips} style={S.searchInput} /></div>
            <select value={filterVehicle} onChange={(e) => setFilterVehicle(e.target.value)} style={{ ...S.input, maxWidth: 160 }}><option value="">{t.allVehicles}</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.vehicleNo}</option>)}</select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} style={{ ...S.input, maxWidth: 180 }}>
              <option value="dateDesc">📅 {t.newestFirst}</option>
              <option value="dateAsc">📅 {t.oldestFirst}</option>
              <option value="amountDesc">💰 {t.amountHighLow}</option>
              <option value="amountAsc">💰 {t.amountLowHigh}</option>
              <option value="nameAZ">👤 {t.nameAZ}</option>
              <option value="nameZA">👤 {t.nameZA}</option>
            </select>
            <select value={payFilter} onChange={(e) => setPayFilter(e.target.value)} style={{ ...S.input, maxWidth: 140 }}>
              <option value="all">{t.all}</option>
              <option value="paid">✅ {t.fullyPaid}</option>
              <option value="unpaid">⚠️ {t.unpaid}</option>
            </select>
          </div>
          {searchQ && (<div style={{ marginBottom: 12, fontSize: 13, color: '#64748b' }}>🔍 &quot;{searchQ}&quot; — {filteredTrips.length} {t.searchResults}</div>)}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{[t.tripDate, t.vehicle, t.customer, t.fare, t.paidAmount, t.balanceDue, t.actions].map((h) => (<th key={h} style={S.th}>{h}</th>))}</tr></thead>
              <tbody>
                {filteredTrips.length === 0 ? (
                  <tr><td colSpan={7} style={{ ...S.td, textAlign: 'center', color: '#94a3b8', padding: 40 }}><div style={{ fontSize: 40, marginBottom: 10 }}>{searchQ ? '🔍' : '🚛'}</div>{searchQ ? `"${searchQ}" ${t.noMatches}` : t.noData}</td></tr>
                ) : (
                  filteredTrips.map((tr) => {
                    const due = R2(tr.balanceDue || 0);
                    const hasExtra = R2(tr.meterKmTotal) > 0 || R2(tr.meterHoursTotal) > 0 || R2(tr.meterDaysTotal) > 0 || R2(tr.meterMonthsTotal) > 0 || R2(tr.damageAmount) > 0;
                    return (
                      <tr key={tr.id} onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')} onMouseLeave={(e) => (e.currentTarget.style.background = 'white')}>
                        <td style={S.td}>{formatDate(tr.tripDate, lang)}</td>
                        <td style={S.td}><span style={S.badge('#e0e7ff', '#4338ca')}>{tr.vehicleName || tr.vehicleNo || '-'}</span></td>
                        <td style={S.td}>
                          <div style={{ fontWeight: 600 }}>{tr.customerName || t.guestCustomer}</div>
                          {tr.customerPhone && <div style={{ fontSize: 11, color: '#64748b' }}>{tr.customerPhone}</div>}
                          {(tr.fromLocation || tr.toLocation) && <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{[tr.fromLocation, tr.toLocation].filter(Boolean).join(' → ')}</div>}
                        </td>
                        <td style={{ ...S.td, fontWeight: 700, color: '#2563eb' }}>
                          {formatCurrency(tr.totalBillAmount || tr.amount)}
                          {hasExtra && (
                            <div style={{ fontSize: 10, marginTop: 3, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                              {R2(tr.meterKmTotal) > 0 && <span style={S.badge('#e0e7ff', '#4338ca')}>🛣️ {formatCurrency(tr.meterKmTotal)}</span>}
                              {R2(tr.meterHoursTotal) > 0 && <span style={S.badge('#fef3c7', '#92400e')}>⏱️ {formatCurrency(tr.meterHoursTotal)}</span>}
                              {R2(tr.meterDaysTotal) > 0 && <span style={S.badge('#f0fdf4', '#16a34a')}>📅 {formatCurrency(tr.meterDaysTotal)}</span>}
                              {R2(tr.meterMonthsTotal) > 0 && <span style={S.badge('#f5f3ff', '#6d28d9')}>📆 {formatCurrency(tr.meterMonthsTotal)}</span>}
                              {R2(tr.damageAmount) > 0 && <span style={S.badge('#fef2f2', '#dc2626')}>⚠️ {formatCurrency(tr.damageAmount)}</span>}
                            </div>
                          )}
                        </td>
                        <td style={{ ...S.td, fontWeight: 700, color: '#16a34a' }}>{formatCurrency(tr.paidAmount)}</td>
                        <td style={S.td}>{due > 0.01 ? <span style={S.badge('#fef2f2', '#dc2626')}>Rs.{due.toLocaleString()}</span> : <span style={S.badge('#f0fdf4', '#16a34a')}>✅ {t.fullyPaid}</span>}</td>
                        <td style={S.td}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button onClick={() => openOutputManager(tr)} style={{ padding: '7px 12px', background: '#2563eb', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: 12 }}>📤 {t.share}</button>
                            <button onClick={() => handleDeleteTrip(tr.id)} style={{ padding: '7px 10px', background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: 12 }}>🗑️</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'vehicles' && (
        <div style={S.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>🚗 {t.vehicles}</h2>
            <button onClick={() => { setEditingVehicle(null); setShowAddVehicle(true); }} style={S.btn('#10b981')}>+ {t.addVehicle}</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 16 }}>
            {vehicles.length === 0 ? (
              <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: 40, color: '#94a3b8' }}><div style={{ fontSize: 50, marginBottom: 10 }}>🚗</div><div>{t.noVehicles}</div></div>
            ) : (
              vehicles.map((v) => {
                const vTrips = trips.filter((x) => x.vehicleId === v.id);
                const vIncome = vTrips.reduce((s, x) => s + R2(x.paidAmount || 0), 0);
                const typeEmoji = {
                  truck: '🚛', lorry: '🚚', van: '🚐', pickup: '🛻',
                  threewheel: '🛺', car: '🚗', bus: '🚌', tractor: '🚜', bike: '🏍️'
                }[v.vehicleType] || '🚗';

                return (
                  <div key={v.id} style={{ ...S.card, marginBottom: 0, border: '2px solid #e2e8f0', padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                        <span style={{ fontSize: 36 }}>{typeEmoji}</span>
                        <div><div style={{ fontWeight: 900, fontSize: 18 }}>{v.vehicleNo}</div><div style={{ fontSize: 12, color: '#64748b' }}>{v.vehicleType}</div></div>
                        <span style={{ marginLeft: 'auto', ...S.badge(v.isActive !== false ? '#f0fdf4' : '#f1f5f9', v.isActive !== false ? '#16a34a' : '#94a3b8') }}>● {v.isActive !== false ? t.active : t.inactive}</span>
                      </div>
                      {v.driverName && <div style={{ fontSize: 13, color: '#475569', marginBottom: 6 }}>👨‍💼 {v.driverName} {v.driverPhone && `• ${v.driverPhone}`}</div>}
                      {v.capacity && <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>⚖️ {t.weightCap}: {v.capacity}</div>}
                    </div>

                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12, paddingTop: 12, borderTop: '1px solid #e2e8f0', marginBottom: 12 }}>
                        <div style={{ textAlign: 'center' }}><div style={{ fontSize: 11, color: '#94a3b8' }}>{t.tripCount}</div><div style={{ fontWeight: 800, color: '#2563eb' }}>{vTrips.length}</div></div>
                        <div style={{ textAlign: 'center' }}><div style={{ fontSize: 11, color: '#94a3b8' }}>{t.income}</div><div style={{ fontWeight: 800, color: '#16a34a', fontSize: 13 }}>Rs.{vIncome.toLocaleString()}</div></div>
                      </div>
                      <button
                        onClick={() => { setEditingVehicle(v); setShowAddVehicle(true); }}
                        style={{ ...S.btn('#2563eb', 'white'), width: '100%', padding: '8px 12px', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                      >
                        ✏️ {t.edit}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {activeTab === 'reports' && <ReportsTab trips={trips} vehicles={vehicles} t={t} lang={lang} />}
    </div>
  );
}
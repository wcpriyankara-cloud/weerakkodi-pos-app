"use client";

import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import { useRouter } from "next/navigation";
import { db } from "@/firebaseConfig";
import { useUserAuth } from "@/context/UserAuthContext";
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  getDocs,
  Timestamp,
  increment,
} from "firebase/firestore";
import dexieDb from "@/lib/dexieDb";

// ═══════════════════════════════════════════════════════════════
// DUAL-TIER & PRO HELPERS
// ═══════════════════════════════════════════════════════════════
const checkIsProUser = (user, profile) => {
  if (!user) return false;
  if ((user.email || "").trim().toLowerCase() === "wcpriyankara@gmail.com")
    return true;
  if (profile?.role === "super_admin") return true;
  if (profile?.isPro === true) return true;
  const plan = (profile?.subscriptionPlan || profile?.plan || "").toLowerCase();
  return plan === "pro" || plan === "premium" || plan === "lifetime";
};

const getDexieTable = (tableName) => {
  try {
    if (dexieDb && dexieDb[tableName]) return dexieDb[tableName];
    if (dexieDb && dexieDb.tables && Array.isArray(dexieDb.tables)) {
      const exists = dexieDb.tables.some((t) => t.name === tableName);
      if (exists) return dexieDb.table(tableName);
    }
    if (dexieDb && typeof dexieDb.table === "function") {
      try {
        return dexieDb.table(tableName);
      } catch {
        return null;
      }
    }
    return null;
  } catch {
    return null;
  }
};

const notifyDexieMutated = (table, action, data = null, id = null) => {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent("dexie-data-mutated", {
        detail: {
          table,
          action,
          data,
          id,
          timestamp: Date.now(),
        },
      })
    );
  } catch (err) {
    console.warn("notifyDexieMutated error:", err);
  }
};

const filterByUid = (items, uid) => {
  if (!Array.isArray(items) || !uid) return [];
  return items.filter((item) => {
    const itemUid = item.uid || item.userId;
    return !itemUid || itemUid === uid;
  });
};

// ═══════════════════════════════════════════════════════════════
// GENERAL HELPERS
// ═══════════════════════════════════════════════════════════════
const toNum = (v) => {
  const n = Number(v);
  return isNaN(n) ? 0 : n;
};

const fmtC = (v) =>
  toNum(v).toLocaleString("en-LK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const todayISO = () => new Date().toISOString().split("T")[0];

const nowHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
};

const normalizeHHMM = (val) => {
  if (!val) return "";
  const s = String(val).trim();
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return "";
  return `${String(Number(m[1])).padStart(2, "0")}:${m[2]}`;
};

const buildLocalDateTime = (dateStr, timeStr) => {
  const d = dateStr || todayISO();
  const t = normalizeHHMM(timeStr) || nowHHMM();
  const [yyyy, mm, dd] = d.split("-").map(Number);
  const [hh, min] = t.split(":").map(Number);
  const dt = new Date(yyyy, (mm || 1) - 1, dd || 1, hh || 0, min || 0, 0, 0);
  return isNaN(dt.getTime()) ? new Date() : dt;
};

const localTimestampFromInputs = (dateStr, timeStr) => {
  const dt = buildLocalDateTime(dateStr, timeStr);
  return Timestamp.fromDate(dt);
};

const tsMs = (ts) => {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.toDate === "function") return ts.toDate().getTime();
  if (ts.seconds !== undefined)
    return ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1000000);
  if (typeof ts === "number") return ts;
  if (typeof ts === "string") {
    const p = Date.parse(ts);
    return isNaN(p) ? 0 : p;
  }
  return 0;
};

const getExpenseEventDate = (exp) => {
  if (exp?.date && /^\d{4}-\d{2}-\d{2}$/.test(exp.date)) return exp.date;
  const ms = tsMs(exp?.expenseTimestamp) || tsMs(exp?.createdAt);
  if (ms > 0) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return todayISO();
};

const getExpenseEventTime = (exp) => {
  const norm = normalizeHHMM(exp?.time);
  if (norm) return norm;
  const ms = tsMs(exp?.expenseTimestamp) || tsMs(exp?.createdAt);
  if (ms > 0) {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, "0")}:${String(
      d.getMinutes()
    ).padStart(2, "0")}`;
  }
  return "00:00";
};

const getExpenseEventMs = (exp) => {
  const ed = getExpenseEventDate(exp);
  const et = getExpenseEventTime(exp);
  return buildLocalDateTime(ed, et).getTime();
};

const rangeStart = (f) => {
  const now = new Date();
  if (f === "today")
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (f === "yesterday")
    return (
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      86400000
    );
  if (f === "thisWeek") {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getTime();
  }
  if (f === "thisMonth")
    return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  if (f === "lastMonth")
    return new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
  if (f === "last3Months")
    return new Date(now.getFullYear(), now.getMonth() - 2, 1).getTime();
  if (f === "thisYear") return new Date(now.getFullYear(), 0, 1).getTime();
  return 0;
};

const rangeEnd = (f) => {
  const now = new Date();
  if (f === "yesterday") {
    const s = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    return s - 1;
  }
  if (f === "lastMonth") {
    return new Date(now.getFullYear(), now.getMonth(), 1).getTime() - 1;
  }
  return Infinity;
};

const compressImage = (file, maxW = 1000, q = 0.7) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width,
          h = img.height;
        if (w > maxW) {
          h = (h * maxW) / w;
          w = maxW;
        }
        const cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        cv.getContext("2d").drawImage(img, 0, 0, w, h);
        res(cv.toDataURL("image/jpeg", q));
      };
      img.onerror = rej;
      img.src = e.target.result;
    };
    r.onerror = rej;
    r.readAsDataURL(file);
  });

const mapExpenseToCashCategory = (cat) => {
  const c = (cat || "").toLowerCase();
  if (c.includes("rent") || c.includes("කුලිය")) return "rent";
  if (c.includes("salary") || c.includes("වැටුප්")) return "salary";
  if (
    c.includes("bill") ||
    c.includes("electricity") ||
    c.includes("water") ||
    c.includes("බිල්")
  )
    return "utility";
  if (c.includes("transport") || c.includes("ප්‍රවාහන")) return "transport";
  if (c.includes("maintenance") || c.includes("නඩත්තු")) return "maintenance";
  if (c.includes("marketing") || c.includes("දැන්වීම්")) return "marketing";
  return "other_expense";
};

const getItemImageUrl = (item) => {
  if (!item) return "";
  if (typeof item.image === "string" && item.image.trim()) return item.image;
  if (typeof item.imageUrl === "string" && item.imageUrl.trim())
    return item.imageUrl;
  if (Array.isArray(item.images) && item.images.length) {
    const first = item.images[0];
    if (typeof first === "string" && first.trim()) return first;
    if (first && typeof first.url === "string" && first.url.trim())
      return first.url;
  }
  return "";
};

const summarizeExpenseItems = (items, maxCount = 4) => {
  if (!Array.isArray(items) || !items.length) return "";
  const names = items
    .map((x) => (x.itemName || "").trim())
    .filter(Boolean)
    .slice(0, maxCount);
  if (!names.length) return "";
  const extra = items.length - names.length;
  return extra > 0 ? `${names.join(", ")} +${extra}` : names.join(", ");
};

const buildCashTxFromExpense = (expenseData, expenseId, isUpdate = false) => {
  const amount = toNum(expenseData.amount);
  const ed = expenseData.date || todayISO();
  const et = normalizeHHMM(expenseData.time) || nowHHMM();
  const itemSummary = summarizeExpenseItems(expenseData.expenseItems || [], 3);
  const descParts = [
    `[Expense] ${expenseData.category || "General"}`,
    expenseData.description || "",
    itemSummary ? `Items: ${itemSummary}` : "",
    expenseData.expenseBy ? `By: ${expenseData.expenseBy}` : "",
    expenseData.reference ? `Ref: ${expenseData.reference}` : "",
  ].filter(Boolean);

  return {
    type: "cash_out",
    amount,
    category: mapExpenseToCashCategory(expenseData.category),
    description: descParts.join(" | "),
    reference: expenseId,
    referenceType: "expense",
    date: ed,
    time: et,
    txTimestamp: localTimestampFromInputs(ed, et),
    source: "expense_manager",
    notes: expenseData.notes || "",
    expenseCategory: expenseData.category || "",
    paymentMethod: expenseData.paymentMethod || "cash",
    bankAccountId: expenseData.bankAccountId || "",
    expenseItemsCount: Array.isArray(expenseData.expenseItems)
      ? expenseData.expenseItems.length
      : 0,
    ...(isUpdate ? { updatedAt: serverTimestamp() } : {}),
  };
};

// ═══════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════
const defaultCategories = [
  { name: "Rent / කුලිය", icon: "🏠", color: "#8b5cf6" },
  { name: "Utilities / බිල්පත්", icon: "💡", color: "#f59e0b" },
  { name: "Salaries / වැටුප්", icon: "👥", color: "#3b82f6" },
  { name: "Inventory / බඩු මිලදී ගැනීම්", icon: "📦", color: "#10b981" },
  { name: "Transportation / ප්‍රවාහන", icon: "🚗", color: "#06b6d4" },
  { name: "Maintenance / නඩත්තු", icon: "🔧", color: "#64748b" },
  { name: "Marketing / ප්‍රචාරණ", icon: "📢", color: "#ec4899" },
  { name: "Stationery / ලිපිද්‍රව්‍ය", icon: "✏️", color: "#14b8a6" },
  { name: "Tea & Food / තේ සහ ආහාර", icon: "☕", color: "#f97316" },
  { name: "Communication / සන්නිවේදන", icon: "📞", color: "#6366f1" },
  { name: "Fuel / ඉන්ධන", icon: "⛽", color: "#ef4444" },
  { name: "Printing / මුද්‍රණ", icon: "🖨️", color: "#84cc16" },
  { name: "Packaging / ඇසුරුම්", icon: "📦", color: "#d946ef" },
  { name: "Insurance / රක්ෂණ", icon: "🛡️", color: "#0ea5e9" },
  { name: "Taxes / බදු", icon: "🏛️", color: "#eab308" },
  { name: "Bank Charges / බැංකු ගාස්තු", icon: "🏦", color: "#a855f7" },
  { name: "Donations / පරිත්‍යාග", icon: "🎁", color: "#22c55e" },
  { name: "Entertainment / විනෝදාස්වාද", icon: "🎉", color: "#f43f5e" },
  { name: "Cleaning / පිරිසිදු කිරීම්", icon: "🧹", color: "#2dd4bf" },
  { name: "Other / වෙනත්", icon: "📋", color: "#94a3b8" },
];

const paymentMethods = [
  { value: "cash", label: "💵 Cash", icon: "💵", en: "Cash", needsBank: false },
  {
    value: "bank",
    label: "🏦 Bank Transfer",
    icon: "🏦",
    en: "Bank Transfer",
    needsBank: true,
  },
  { value: "card", label: "💳 Card", icon: "💳", en: "Card", needsBank: true },
  {
    value: "cheque",
    label: "📝 Cheque",
    icon: "📝",
    en: "Cheque",
    needsBank: true,
  },
  {
    value: "online",
    label: "🌐 Online / App",
    icon: "🌐",
    en: "Online",
    needsBank: true,
  },
];

const PLACEHOLDER_IMG =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100' fill='%23cbd5e1'><rect width='100' height='100' rx='12'/><text x='50%' y='53%' text-anchor='middle' dominant-baseline='middle' font-size='28' fill='%2394a3b8'>📦</text></svg>";

const createEmptyExpenseItem = () => ({
  itemId: "",
  itemName: "",
  qty: "1",
  unitPrice: "",
  unit: "",
  itemImage: "",
});

const createInitialFormData = () => ({
  category: "",
  amount: "",
  description: "",
  date: todayISO(),
  time: nowHHMM(),
  paymentMethod: "cash",
  receipt: null,
  notes: "",
  reference: "",
  recurring: "none",
  expenseBy: "",
  expenseBySupplierId: "",
  bankAccountId: "",
  expenseItems: [],
});

// ═══════════════════════════════════════════════════════════════
// TRANSLATIONS
// ═══════════════════════════════════════════════════════════════
const T = {
  si: {
    title: "වියදම් කළමනාකරණය",
    totalExpenses: "මුළු වියදම්",
    addExpense: "වියදමක් එක් කරන්න",
    editExpense: "වියදම සංස්කරණය කරන්න",
    category: "ප්‍රවර්ගය",
    amount: "මුදල (රු.)",
    description: "විස්තරය",
    date: "දිනය",
    time: "වේලාව",
    paymentMethod: "ගෙවීම් ක්‍රමය",
    receipt: "රිසිට්පත",
    notes: "සටහන්",
    reference: "යොමු අංකය",
    save: "සුරකින්න",
    update: "යාවත්කාලීන කරන්න",
    cancel: "අවලංගු කරන්න",
    delete: "මකන්න",
    all: "සියල්ල",
    search: "සොයන්න...",
    today: "අද",
    yesterday: "ඊයේ",
    thisWeek: "මෙම සතිය",
    thisMonth: "මෙම මාසය",
    lastMonth: "පසුගිය මාසය",
    last3Months: "පසුගිය මාස 3",
    thisYear: "මෙම වසර",
    allTime: "සෑමවිටම",
    customRange: "දින පරාසය",
    from: "සිට",
    to: "දක්වා",
    list: "ලැයිස්තුව",
    analytics: "විශ්ලේෂණ",
    manageCategories: "ප්‍රවර්ග කළමනාකරණය",
    categoryName: "ප්‍රවර්ගයේ නම",
    exportCSV: "CSV ලෙස බාගන්න",
    print: "මුද්‍රණය කරන්න",
    sortNewest: "අලුත්ම මුලින්",
    sortOldest: "පැරණිතම මුලින්",
    sortHighest: "වැඩිම මුදල",
    sortLowest: "අඩුම මුදල",
    noExpenses: "වියදම් හමු නොවීය",
    entries: "වියදම්",
    avgExpense: "සාමාන්‍ය වියදම",
    highestExpense: "වැඩිම වියදම",
    lowestExpense: "අඩුම වියදම",
    dailyAvg: "දෛනික සාමාන්‍යය",
    categoryBreakdown: "ප්‍රවර්ග අනුව විශ්ලේෂණය",
    paymentBreakdown: "ගෙවීම් ක්‍රම අනුව",
    saved: "වියදම සාර්ථකව සුරකින ලදී!",
    updated: "වියදම සාර්ථකව යාවත්කාලීන කරන ලදී!",
    deleted: "වියදම සාර්ථකව මකා දමන ලදී!",
    deleteConfirm: "මෙම වියදම මකා දැමීමට ඔබට විශ්වාසද?",
    amountRequired: "මුදල ඇතුළත් කරන්න!",
    categoryRequired: "ප්‍රවර්ගයක් තෝරන්න!",
    loading: "දත්ත පූරණය වෙමින් පවතී...",
    saving: "සුරකිමින් පවතී...",
    attachReceipt: "රිසිට්පතක් අමුණන්න",
    viewReceipt: "රිසිට්පත බලන්න",
    duplicateExpense: "පිටපත් කරන්න",
    duplicated: "වියදම පිටපත් කරන ලදී!",
    noCategory: "වර්ගීකරණය නොකළ",
    syncInfo: "Cash Management වෙත ස්වයංක්‍රීයව Cash Out එකක් එක් වේ",
    viewCashManagement: "Cash Management බලන්න",
    cashManagementInfo: "දෛනික මුදල් ගලායාම සහ පෙටිකෑෂ් කළමනාකරණය",
    clearFilters: "ෆිල්ටර් ඉවත් කරන්න",
    fixOldTimes: "පැරණි වේලාවන් හදන්න",
    fixingTimes: "වේලාවන් හදමින් පවතී...",
    timesFixed: "පැරණි වියදම් වල වේලාවන් සාර්ථකව සකස් කරන ලදී!",
    noTimesToFix: "සැකසීමට අවශ්‍ය පැරණි වියදම් නැත",
    selectBank: "බැංකු ගිණුම තෝරන්න",
    bankAccount: "බැංකු ගිණුම",
    bankRequired: "බැංකු / කාඩ් / චෙක්පත් ගෙවීම් සඳහා බැංකු ගිණුමක් තෝරන්න!",
    noBankAccounts:
      "ක්‍රියාකාරී බැංකු ගිණුම් නොමැත. කරුණාකර Bank Accounts පිටුවෙන් ගිණුමක් එක් කරන්න.",
    bankAutoDeduct: "තෝරාගත් බැංකු ගිණුමෙන් මෙම මුදල ස්වයංක්‍රීයව අඩු වේ.",
    expenseBy: "වියදම්කරු / සැපයුම්කරු",
    clickExpenseBy: "සැපයුම්කරු / පුද්ගලයා තෝරන්න",
    supplierPicker: "සැපයුම්කරුවන් / වියදම්කරු තෝරන්න",
    supplierSearch: "සැපයුම්කරු සොයන්න...",
    noSuppliers: "සැපයුම්කරුවන් නොමැත",
    noMatchingSuppliers: "ගැලපෙන සැපයුම්කරුවන් නොමැත",
    createSupplier: "අලුත් සැපයුම්කරුවෙක් එක් කරන්න",
    supplierName: "නම",
    companyName: "ආයතනය",
    phone: "දුරකථන අංකය",
    saveSupplier: "සැපයුම්කරු සුරකින්න",
    supplierSaved: "නව සැපයුම්කරු සාර්ථකව සුරකින ලදී!",
    expenseItems: "භාණ්ඩ ලැයිස්තුව (Expense Items)",
    expenseItemsDesc:
      "මිලදී ගත් භාණ්ඩ itemize කර line items ලෙස සටහන් කළ හැක. මුළු එකතුව ස්වයංක්‍රීයව ගණනය වේ.",
    addItem: "භාණ්ඩයක් එක් කරන්න",
    qty: "ප්‍රමාණය",
    unitPrice: "ඒකක මිල",
    lineTotal: "එකතුව",
    selectItem: "භාණ්ඩයක් තෝරන්න හෝ නම ලියන්න",
    itemsTotal: "භාණ්ඩ වල එකතුව",
    manualAmount: "මුදල කෙලින්ම ඇතුළත් කරන්න",
    amountFromItems: "භාණ්ඩ එකතුවෙන් ස්වයංක්‍රීයව සකස් වේ",
    freeMode: "Free මාදිලිය (0% Cloud Quota - Local DB & Hard Disk Sync)",
    proMode: "Pro Cloud මාදිලිය (Real-time Firebase Cloud Sync)",
  },
  en: {
    title: "Expense Management",
    totalExpenses: "Total Expenses",
    addExpense: "Add Expense",
    editExpense: "Edit Expense",
    category: "Category",
    amount: "Amount (Rs.)",
    description: "Description",
    date: "Date",
    time: "Time",
    paymentMethod: "Payment Method",
    receipt: "Receipt",
    notes: "Notes",
    reference: "Reference #",
    save: "Save",
    update: "Update",
    cancel: "Cancel",
    delete: "Delete",
    all: "All",
    search: "Search...",
    today: "Today",
    yesterday: "Yesterday",
    thisWeek: "This Week",
    thisMonth: "This Month",
    lastMonth: "Last Month",
    last3Months: "Last 3 Months",
    thisYear: "This Year",
    allTime: "All Time",
    customRange: "Custom Range",
    from: "From",
    to: "To",
    list: "List",
    analytics: "Analytics",
    manageCategories: "Manage Categories",
    categoryName: "Category Name",
    exportCSV: "Export CSV",
    print: "Print",
    sortNewest: "Newest First",
    sortOldest: "Oldest First",
    sortHighest: "Highest Amount",
    sortLowest: "Lowest Amount",
    noExpenses: "No expenses found",
    entries: "expenses",
    avgExpense: "Average Expense",
    highestExpense: "Highest Expense",
    lowestExpense: "Lowest Expense",
    dailyAvg: "Daily Average",
    categoryBreakdown: "Category Breakdown",
    paymentBreakdown: "Payment Method Breakdown",
    saved: "Expense saved successfully!",
    updated: "Expense updated successfully!",
    deleted: "Expense deleted successfully!",
    deleteConfirm: "Are you sure you want to delete this expense?",
    amountRequired: "Please enter an amount!",
    categoryRequired: "Please select a category!",
    loading: "Loading data...",
    saving: "Saving...",
    attachReceipt: "Attach Receipt",
    viewReceipt: "View Receipt",
    duplicateExpense: "Duplicate",
    duplicated: "Expense duplicated!",
    noCategory: "Uncategorized",
    syncInfo: "Automatically adds a Cash Out entry to Cash Management",
    viewCashManagement: "View Cash Management",
    cashManagementInfo: "Manage daily cash flow, cash in/out, and petty cash",
    clearFilters: "Clear Filters",
    fixOldTimes: "Fix Old Times",
    fixingTimes: "Fixing times...",
    timesFixed: "Successfully fixed times on older expenses!",
    noTimesToFix: "No older expenses needed time fixing",
    selectBank: "Select Bank Account",
    bankAccount: "Bank Account",
    bankRequired: "Please select a bank account for non-cash payments!",
    noBankAccounts:
      "No active bank accounts found. Please add an account from Bank Accounts page.",
    bankAutoDeduct:
      "This amount will be automatically deducted from the selected bank account.",
    expenseBy: "Expense By / Supplier",
    clickExpenseBy: "Select supplier or person",
    supplierPicker: "Select Supplier / Person",
    supplierSearch: "Search supplier...",
    noSuppliers: "No suppliers found",
    noMatchingSuppliers: "No matching suppliers",
    createSupplier: "Add New Supplier",
    supplierName: "Name",
    companyName: "Company",
    phone: "Phone",
    saveSupplier: "Save Supplier",
    supplierSaved: "New supplier created successfully!",
    expenseItems: "Expense Items",
    expenseItemsDesc:
      "Itemize purchased goods as line items. Total amount calculates automatically.",
    addItem: "Add Item",
    qty: "Qty",
    unitPrice: "Unit Price",
    lineTotal: "Line Total",
    selectItem: "Select inventory item or type name",
    itemsTotal: "Items Total",
    manualAmount: "Enter amount directly",
    amountFromItems: "Calculated automatically from items",
    freeMode: "Free Mode (0% Cloud Quota - Local DB & Hard Disk Sync)",
    proMode: "Pro Cloud Mode (Real-time Firebase Cloud Sync)",
  },
};

// ═══════════════════════════════════════════════════════════════
// ITEM SEARCH DROPDOWN COMPONENT
// ═══════════════════════════════════════════════════════════════
const ItemSearchDropdown = ({
  inventoryItems = [],
  value = "",
  currentName = "",
  onSelect,
  onNameChange,
  t,
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const wrapRef = useRef(null);

  const selectedItem = useMemo(
    () => inventoryItems.find((i) => i.id === value),
    [inventoryItems, value]
  );

  const filteredItems = useMemo(() => {
    if (!search.trim()) return inventoryItems.slice(0, 30);
    const q = search.toLowerCase();
    return inventoryItems
      .filter(
        (i) =>
          (i.name || i.itemName || "").toLowerCase().includes(q) ||
          (i.code || i.itemCode || "").toLowerCase().includes(q) ||
          (i.category || "").toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [inventoryItems, search]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleChoose = (item) => {
    onSelect(item);
    setOpen(false);
    setSearch("");
  };

  const handleClearSelection = () => {
    onSelect(null);
    onNameChange("");
  };

  return (
    <div ref={wrapRef} style={{ position: "relative", width: "100%" }}>
      {selectedItem ? (
        <div style={S.selectedItemCard}>
          <div style={S.selectedItemLeft}>
            <img
              src={getItemImageUrl(selectedItem) || PLACEHOLDER_IMG}
              alt=""
              style={S.selectedItemImg}
              onError={(e) => {
                e.target.onerror = null;
                e.target.src = PLACEHOLDER_IMG;
              }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: 13,
                  color: "#0f172a",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {selectedItem.name || selectedItem.itemName}
              </div>
              <div style={{ fontSize: 11, color: "#64748b" }}>
                {selectedItem.category || "Inventory"}{" "}
                {selectedItem.unit ? `• ${selectedItem.unit}` : ""}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClearSelection}
            style={S.clearItemBtn}
            title="Clear"
          >
            ✕
          </button>
        </div>
      ) : (
        <div style={{ position: "relative" }}>
          <input
            type="text"
            value={currentName}
            onChange={(e) => onNameChange(e.target.value)}
            onFocus={() => setOpen(true)}
            placeholder={t.selectItem}
            style={S.inpSm}
          />
          <button
            type="button"
            onClick={() => setOpen((p) => !p)}
            style={S.dropdownToggle}
          >
            ▼
          </button>
        </div>
      )}

      {open && (
        <div style={S.itemDropdown}>
          <div style={S.itemDropdownSearch}>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="🔍 Search inventory item..."
              autoFocus
              style={S.itemDropdownInput}
            />
          </div>
          <div style={S.itemDropdownList}>
            {!filteredItems.length ? (
              <div style={S.itemDropdownEmpty}>No items found</div>
            ) : (
              filteredItems.map((item) => {
                const img = getItemImageUrl(item);
                const cost =
                  toNum(item.costPrice) ||
                  toNum(item.buyingPrice) ||
                  toNum(item.purchasePrice) ||
                  toNum(item.sellingPrice) ||
                  0;
                return (
                  <div
                    key={item.id}
                    onClick={() => handleChoose(item)}
                    style={S.itemDropdownRow}
                  >
                    <img
                      src={img || PLACEHOLDER_IMG}
                      alt=""
                      style={S.itemDropdownImg}
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.src = PLACEHOLDER_IMG;
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: 13,
                          color: "#0f172a",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.name || item.itemName}
                      </div>
                      <div style={{ fontSize: 11, color: "#64748b" }}>
                        {item.category || "General"}{" "}
                        {item.code ? `• ${item.code}` : ""}
                      </div>
                    </div>
                    {cost > 0 && (
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: 12,
                          color: "#16a34a",
                        }}
                      >
                        Rs.{fmtC(cost)}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════
function ExpenseManager({ lang = "si" }) {
  const router = useRouter();
  const { user, profile } = useUserAuth();
  const isProUser = checkIsProUser(user, profile);
  const t = T[lang] || T.si;

  // States
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState(defaultCategories);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);

  const [bankAccounts, setBankAccounts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);

  const [mainTab, setMainTab] = useState("list");
  const [dateFilter, setDateFilter] = useState("thisMonth");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [page, setPage] = useState(1);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState(createInitialFormData());
  const [viewReceipt, setViewReceipt] = useState(null);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [fixing, setFixing] = useState(false);

  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [supplierSearch, setSupplierSearch] = useState("");
  const [showNewSupplierBox, setShowNewSupplierBox] = useState(false);
  const [creatingSupplier, setCreatingSupplier] = useState(false);
  const [newSupplier, setNewSupplier] = useState({
    name: "",
    companyName: "",
    phone: "",
  });

  const fileRef = useRef();
  const printRef = useRef();
  const perPage = 20;

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }, []);

  // Derived values
  const selectedPaymentMethod = useMemo(
    () =>
      paymentMethods.find((p) => p.value === formData.paymentMethod) ||
      paymentMethods[0],
    [formData.paymentMethod]
  );
  const needsBankAccount = !!selectedPaymentMethod.needsBank;

  const activeBankAccounts = useMemo(
    () =>
      bankAccounts.filter(
        (b) => b.status === "active" || b.status === undefined
      ),
    [bankAccounts]
  );

  const selectedBankAccount = useMemo(
    () => bankAccounts.find((b) => b.id === formData.bankAccountId) || null,
    [bankAccounts, formData.bankAccountId]
  );

  const normalizedExpenseItems = useMemo(() => {
    if (!Array.isArray(formData.expenseItems)) return [];
    return formData.expenseItems
      .filter((row) => (row.itemName || "").trim() !== "")
      .map((row) => {
        const q = Math.max(0.001, toNum(row.qty || 1));
        const p = Math.max(0, toNum(row.unitPrice || 0));
        return {
          itemId: row.itemId || "",
          itemName: (row.itemName || "").trim(),
          qty: q,
          unitPrice: p,
          lineTotal: Math.round(q * p * 100) / 100,
          unit: row.unit || "",
          itemImage: row.itemImage || "",
        };
      });
  }, [formData.expenseItems]);

  const expenseItemsTotal = useMemo(
    () => normalizedExpenseItems.reduce((acc, r) => acc + toNum(r.lineTotal), 0),
    [normalizedExpenseItems]
  );

  const hasItemizedExpense = normalizedExpenseItems.length > 0;

  const supplierListFiltered = useMemo(() => {
    if (!supplierSearch.trim()) return suppliers;
    const q = supplierSearch.toLowerCase();
    return suppliers.filter(
      (s) =>
        (s.name || "").toLowerCase().includes(q) ||
        (s.companyName || "").toLowerCase().includes(q) ||
        (s.phone || "").toLowerCase().includes(q)
    );
  }, [suppliers, supplierSearch]);

  // ═══════════════════════════════════════════════════════════
  // DATA LOADING (DUAL TIER)
  // ═══════════════════════════════════════════════════════════
  useEffect(() => {
    if (!user) {
      setExpenses([]);
      setBankAccounts([]);
      setSuppliers([]);
      setInventoryItems([]);
      setLoading(false);
      return;
    }

    let unsubExpenses = null;
    let unsubBanks = null;
    let unsubSuppliers = null;
    let unsubItems = null;
    let unsubCats = null;

    if (!isProUser) {
      // FREE TIER: Load from Dexie IndexedDB
      const loadFreeData = async () => {
        setLoading(true);
        try {
          const expTable = getDexieTable("expenses");
          if (expTable) {
            const raw = await expTable.toArray();
            setExpenses(filterByUid(raw, user.uid));
          }

          const bankTable = getDexieTable("bankAccounts");
          if (bankTable) {
            const raw = await bankTable.toArray();
            setBankAccounts(filterByUid(raw, user.uid));
          }

          const supTable = getDexieTable("suppliers");
          if (supTable) {
            const raw = await supTable.toArray();
            setSuppliers(filterByUid(raw, user.uid));
          }

          const itemTable = getDexieTable("items");
          if (itemTable) {
            const raw = await itemTable.toArray();
            setInventoryItems(filterByUid(raw, user.uid));
          }

          const catTable = getDexieTable("expenseCategories");
          if (catTable) {
            const localCats = await catTable.toArray();
            if (localCats.length > 0) {
              setCategories(localCats);
            } else {
              const saved = localStorage.getItem(`exp_cats_${user.uid}`);
              if (saved) setCategories(JSON.parse(saved));
              else setCategories(defaultCategories);
            }
          } else {
            const saved = localStorage.getItem(`exp_cats_${user.uid}`);
            if (saved) setCategories(JSON.parse(saved));
            else setCategories(defaultCategories);
          }
        } catch (e) {
          console.error("Free mode Dexie load error:", e);
        } finally {
          setLoading(false);
        }
      };

      loadFreeData();

      const handleDexieMutated = (e) => {
        const table = e.detail?.table;
        if (
          [
            "expenses",
            "bankAccounts",
            "suppliers",
            "items",
            "expenseCategories",
          ].includes(table)
        ) {
          loadFreeData();
        }
      };
      window.addEventListener("dexie-data-mutated", handleDexieMutated);
      return () => {
        window.removeEventListener("dexie-data-mutated", handleDexieMutated);
      };
    } else {
      // PRO TIER: Real-time Firestore Sync + Dexie mirror cache
      setLoading(true);
      const qExp = query(
        collection(db, "expenses"),
        where("userId", "==", user.uid)
      );
      unsubExpenses = onSnapshot(
        qExp,
        async (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setExpenses(list);
          const expTable = getDexieTable("expenses");
          if (expTable) {
            await expTable.bulkPut(list).catch(() => {});
          }
          setLoading(false);
        },
        (err) => {
          console.error("Expenses snapshot error:", err);
          setLoading(false);
        }
      );

      const qBanks = query(
        collection(db, "bankAccounts"),
        where("userId", "==", user.uid)
      );
      unsubBanks = onSnapshot(qBanks, async (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setBankAccounts(list);
        const bankTable = getDexieTable("bankAccounts");
        if (bankTable) {
          await bankTable.bulkPut(list).catch(() => {});
        }
      });

      const qSuppliers = query(
        collection(db, "suppliers"),
        where("userId", "==", user.uid)
      );
      unsubSuppliers = onSnapshot(qSuppliers, async (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setSuppliers(list);
        const supTable = getDexieTable("suppliers");
        if (supTable) {
          await supTable.bulkPut(list).catch(() => {});
        }
      });

      const qItems = query(
        collection(db, "items"),
        where("userId", "==", user.uid)
      );
      unsubItems = onSnapshot(qItems, async (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setInventoryItems(list);
        const itemTable = getDexieTable("items");
        if (itemTable) {
          await itemTable.bulkPut(list).catch(() => {});
        }
      });

      const qCats = query(
        collection(db, "expenseCategories"),
        where("userId", "==", user.uid)
      );
      unsubCats = onSnapshot(qCats, (snap) => {
        if (!snap.empty) {
          const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setCategories(list);
        } else {
          setCategories(defaultCategories);
        }
      });

      return () => {
        if (unsubExpenses) unsubExpenses();
        if (unsubBanks) unsubBanks();
        if (unsubSuppliers) unsubSuppliers();
        if (unsubItems) unsubItems();
        if (unsubCats) unsubCats();
      };
    }
  }, [user, isProUser]);

  // ═══════════════════════════════════════════════════════════
  // BANK & CASH DOUBLE-ENTRY ADJUSTMENTS
  // ═══════════════════════════════════════════════════════════
  const adjustBankBalanceFree = async (bankAccountId, diffAmount) => {
    if (!bankAccountId || !toNum(diffAmount)) return;
    try {
      const bankTable = getDexieTable("bankAccounts");
      if (!bankTable) return;
      const acc = await bankTable.get(bankAccountId);
      if (!acc) return;
      const current = toNum(acc.currentBalance);
      const updated = {
        ...acc,
        currentBalance: current + toNum(diffAmount),
        updatedAt: new Date().toISOString(),
      };
      await bankTable.put(updated);
      notifyDexieMutated("bankAccounts", "update", updated, bankAccountId);
      setBankAccounts((prev) =>
        prev.map((b) => (b.id === bankAccountId ? updated : b))
      );
    } catch (e) {
      console.error("adjustBankBalanceFree error:", e);
    }
  };

  const adjustBankBalancePro = async (bankAccountId, diffAmount) => {
    if (!bankAccountId || !toNum(diffAmount)) return;
    try {
      await updateDoc(doc(db, "bankAccounts", bankAccountId), {
        currentBalance: increment(toNum(diffAmount)),
        updatedAt: serverTimestamp(),
      });
      await adjustBankBalanceFree(bankAccountId, diffAmount);
    } catch (e) {
      console.error("adjustBankBalancePro error:", e);
    }
  };

  const syncExpenseToCashFree = async (
    expenseData,
    expenseId,
    action = "add",
    oldExpense = null
  ) => {
    try {
      const cashTable = getDexieTable("cashTransactions");

      if (action === "add") {
        if (expenseData.paymentMethod === "cash") {
          const cashTx = {
            ...buildCashTxFromExpense(expenseData, expenseId, false),
            id: `ctx_exp_${expenseId}`,
            uid: user.uid,
            userId: user.uid,
            createdAt: new Date().toISOString(),
          };
          if (cashTable) await cashTable.put(cashTx);
          notifyDexieMutated("cashTransactions", "add", cashTx, cashTx.id);
        }
      } else if (action === "update") {
        const wasCash = oldExpense?.paymentMethod === "cash";
        const isCash = expenseData.paymentMethod === "cash";

        if (wasCash && isCash) {
          const cashTx = {
            ...buildCashTxFromExpense(expenseData, expenseId, true),
            id: `ctx_exp_${expenseId}`,
            uid: user.uid,
            userId: user.uid,
            updatedAt: new Date().toISOString(),
          };
          if (cashTable) await cashTable.put(cashTx);
          notifyDexieMutated("cashTransactions", "update", cashTx, cashTx.id);
        } else if (wasCash && !isCash) {
          if (cashTable) await cashTable.delete(`ctx_exp_${expenseId}`);
          notifyDexieMutated(
            "cashTransactions",
            "delete",
            null,
            `ctx_exp_${expenseId}`
          );
        } else if (!wasCash && isCash) {
          const cashTx = {
            ...buildCashTxFromExpense(expenseData, expenseId, false),
            id: `ctx_exp_${expenseId}`,
            uid: user.uid,
            userId: user.uid,
            createdAt: new Date().toISOString(),
          };
          if (cashTable) await cashTable.put(cashTx);
          notifyDexieMutated("cashTransactions", "add", cashTx, cashTx.id);
        }
      } else if (action === "delete") {
        if (oldExpense?.paymentMethod === "cash") {
          if (cashTable) await cashTable.delete(`ctx_exp_${expenseId}`);
          notifyDexieMutated(
            "cashTransactions",
            "delete",
            null,
            `ctx_exp_${expenseId}`
          );
        }
      }

      // Bank account balance adjustment
      if (
        action === "add" &&
        expenseData.bankAccountId &&
        expenseData.paymentMethod !== "cash"
      ) {
        await adjustBankBalanceFree(
          expenseData.bankAccountId,
          -toNum(expenseData.amount)
        );
      } else if (
        action === "delete" &&
        oldExpense?.bankAccountId &&
        oldExpense?.paymentMethod !== "cash"
      ) {
        await adjustBankBalanceFree(
          oldExpense.bankAccountId,
          toNum(oldExpense.amount)
        );
      } else if (action === "update") {
        const oldNeedsBank =
          oldExpense?.paymentMethod !== "cash" && oldExpense?.bankAccountId;
        const newNeedsBank =
          expenseData.paymentMethod !== "cash" && expenseData.bankAccountId;

        if (
          oldNeedsBank &&
          newNeedsBank &&
          oldExpense.bankAccountId === expenseData.bankAccountId
        ) {
          const diff = toNum(oldExpense.amount) - toNum(expenseData.amount);
          if (diff !== 0)
            await adjustBankBalanceFree(expenseData.bankAccountId, diff);
        } else {
          if (oldNeedsBank)
            await adjustBankBalanceFree(
              oldExpense.bankAccountId,
              toNum(oldExpense.amount)
            );
          if (newNeedsBank)
            await adjustBankBalanceFree(
              expenseData.bankAccountId,
              -toNum(expenseData.amount)
            );
        }
      }
    } catch (e) {
      console.error("syncExpenseToCashFree error:", e);
    }
  };

  const syncExpenseToCashPro = async (
    expenseData,
    expenseId,
    action = "add",
    oldExpense = null
  ) => {
    try {
      const qCash = query(
        collection(db, "cashTransactions"),
        where("userId", "==", user.uid),
        where("reference", "==", expenseId)
      );
      const snap = await getDocs(qCash);

      if (action === "add") {
        if (expenseData.paymentMethod === "cash") {
          const cashTx = {
            ...buildCashTxFromExpense(expenseData, expenseId, false),
            userId: user.uid,
            uid: user.uid,
            createdAt: serverTimestamp(),
          };
          await addDoc(collection(db, "cashTransactions"), cashTx);
        }
      } else if (action === "update") {
        const wasCash = oldExpense?.paymentMethod === "cash";
        const isCash = expenseData.paymentMethod === "cash";

        if (wasCash && isCash) {
          if (!snap.empty) {
            const cashDoc = snap.docs[0];
            await updateDoc(
              doc(db, "cashTransactions", cashDoc.id),
              buildCashTxFromExpense(expenseData, expenseId, true)
            );
          } else {
            await addDoc(collection(db, "cashTransactions"), {
              ...buildCashTxFromExpense(expenseData, expenseId, false),
              userId: user.uid,
              uid: user.uid,
              createdAt: serverTimestamp(),
            });
          }
        } else if (wasCash && !isCash) {
          for (const d of snap.docs) {
            await deleteDoc(doc(db, "cashTransactions", d.id));
          }
        } else if (!wasCash && isCash) {
          await addDoc(collection(db, "cashTransactions"), {
            ...buildCashTxFromExpense(expenseData, expenseId, false),
            userId: user.uid,
            uid: user.uid,
            createdAt: serverTimestamp(),
          });
        }
      } else if (action === "delete") {
        for (const d of snap.docs) {
          await deleteDoc(doc(db, "cashTransactions", d.id));
        }
      }

      // Bank account balance adjustment for Pro
      if (
        action === "add" &&
        expenseData.bankAccountId &&
        expenseData.paymentMethod !== "cash"
      ) {
        await adjustBankBalancePro(
          expenseData.bankAccountId,
          -toNum(expenseData.amount)
        );
      } else if (
        action === "delete" &&
        oldExpense?.bankAccountId &&
        oldExpense?.paymentMethod !== "cash"
      ) {
        await adjustBankBalancePro(
          oldExpense.bankAccountId,
          toNum(oldExpense.amount)
        );
      } else if (action === "update") {
        const oldNeedsBank =
          oldExpense?.paymentMethod !== "cash" && oldExpense?.bankAccountId;
        const newNeedsBank =
          expenseData.paymentMethod !== "cash" && expenseData.bankAccountId;

        if (
          oldNeedsBank &&
          newNeedsBank &&
          oldExpense.bankAccountId === expenseData.bankAccountId
        ) {
          const diff = toNum(oldExpense.amount) - toNum(expenseData.amount);
          if (diff !== 0)
            await adjustBankBalancePro(expenseData.bankAccountId, diff);
        } else {
          if (oldNeedsBank)
            await adjustBankBalancePro(
              oldExpense.bankAccountId,
              toNum(oldExpense.amount)
            );
          if (newNeedsBank)
            await adjustBankBalancePro(
              expenseData.bankAccountId,
              -toNum(expenseData.amount)
            );
        }
      }
    } catch (e) {
      console.error("syncExpenseToCashPro error:", e);
    }
  };

  // ═══════════════════════════════════════════════════════════
  // FIX OLD TIMES
  // ═══════════════════════════════════════════════════════════
  const handleFixOldTimes = async () => {
    if (!expenses.length) {
      showToast(`ℹ️ ${t.noTimesToFix}`);
      return;
    }
    setFixing(true);
    let count = 0;
    try {
      for (const exp of expenses) {
        const hasValidTime = normalizeHHMM(exp.time);
        const hasValidDate = exp.date && /^\d{4}-\d{2}-\d{2}$/.test(exp.date);
        const hasTimestamp = !!exp.expenseTimestamp;

        if (!hasValidTime || !hasValidDate || !hasTimestamp) {
          const d = getExpenseEventDate(exp);
          const tm = getExpenseEventTime(exp);
          const ts = localTimestampFromInputs(d, tm);
          const patch = { date: d, time: tm, expenseTimestamp: ts };

          if (!isProUser) {
            const expTable = getDexieTable("expenses");
            if (expTable) {
              await expTable.update(exp.id, patch);
              notifyDexieMutated("expenses", "update", { ...exp, ...patch }, exp.id);
            }
          } else {
            await updateDoc(doc(db, "expenses", exp.id), {
              ...patch,
              updatedAt: serverTimestamp(),
            });
            const expTable = getDexieTable("expenses");
            if (expTable) await expTable.update(exp.id, patch).catch(() => {});
          }
          count++;
        }
      }
      if (count > 0) {
        showToast(`✅ ${t.timesFixed} (${count})`);
      } else {
        showToast(`ℹ️ ${t.noTimesToFix}`);
      }
    } catch (e) {
      showToast(`❌ ${e.message}`);
    } finally {
      setFixing(false);
    }
  };

  const getCatInfo = (catName) => {
    const f = categories.find((c) => c.name === catName);
    if (f) return f;
    return {
      name: catName || t.noCategory,
      icon: "📋",
      color: "#94a3b8",
    };
  };

  const getBankAccountLabel = useCallback(
    (accId) => {
      if (!accId) return "";
      const acc = bankAccounts.find((b) => b.id === accId);
      if (!acc) return "Bank Account";
      const bName = (acc.bankName || "").split("(")[0].trim();
      const aName = acc.accountName ? ` - ${acc.accountName}` : "";
      return `${bName}${aName}`;
    },
    [bankAccounts]
  );

  // Category modal
  const handleAddCategory = async () => {
    if (!newCatName.trim()) return;
    const newId = `cat_${Date.now()}`;
    const newCat = {
      id: newId,
      name: newCatName.trim(),
      icon: "🏷️",
      color: `#${Math.floor(Math.random() * 16777215)
        .toString(16)
        .padStart(6, "0")}`,
      isCustom: true,
      userId: user.uid,
      uid: user.uid,
    };
    const upd = [...categories, newCat];
    setCategories(upd);
    setNewCatName("");

    if (!isProUser) {
      const catTable = getDexieTable("expenseCategories");
      if (catTable) await catTable.put(newCat);
      notifyDexieMutated("expenseCategories", "add", newCat, newId);
      localStorage.setItem(`exp_cats_${user.uid}`, JSON.stringify(upd));
    } else {
      await addDoc(collection(db, "expenseCategories"), {
        ...newCat,
        createdAt: serverTimestamp(),
      });
    }
  };

  const handleDeleteCategory = async (catId) => {
    const upd = categories.filter((c) => c.id !== catId);
    setCategories(upd);
    if (!isProUser) {
      const catTable = getDexieTable("expenseCategories");
      if (catTable) await catTable.delete(catId);
      notifyDexieMutated("expenseCategories", "delete", null, catId);
      localStorage.setItem(`exp_cats_${user.uid}`, JSON.stringify(upd));
    } else {
      await deleteDoc(doc(db, "expenseCategories", catId));
    }
  };

  // Receipt image
  const handleReceipt = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const c = await compressImage(file);
      setFormData((p) => ({ ...p, receipt: c }));
    } catch {
      showToast("❌ Image error");
    }
  };

  // Supplier Picker
  const openSupplierPicker = () => {
    setSupplierSearch("");
    setShowNewSupplierBox(false);
    setShowSupplierModal(true);
  };

  const handleSelectSupplier = (sup) => {
    setFormData((p) => ({
      ...p,
      expenseBy: sup.name || sup.companyName || "",
      expenseBySupplierId: sup.id || "",
    }));
    setShowSupplierModal(false);
  };

  const handleClearSupplier = () => {
    setFormData((p) => ({
      ...p,
      expenseBy: "",
      expenseBySupplierId: "",
    }));
  };

  const handleCreateSupplier = async () => {
    if (!newSupplier.name.trim()) {
      showToast("⚠️ Supplier name required");
      return;
    }
    setCreatingSupplier(true);
    try {
      const supData = {
        name: newSupplier.name.trim(),
        companyName: newSupplier.companyName.trim(),
        phone: newSupplier.phone.trim(),
        userId: user.uid,
        uid: user.uid,
        currentBalance: 0,
      };

      if (!isProUser) {
        const newId = `sup_${Date.now()}`;
        const docWithId = {
          ...supData,
          id: newId,
          createdAt: new Date().toISOString(),
        };
        const supTable = getDexieTable("suppliers");
        if (supTable) await supTable.put(docWithId);
        notifyDexieMutated("suppliers", "add", docWithId, newId);
        setSuppliers((p) => [docWithId, ...p]);
        handleSelectSupplier(docWithId);
      } else {
        const ref = await addDoc(collection(db, "suppliers"), {
          ...supData,
          createdAt: serverTimestamp(),
        });
        const docWithId = { ...supData, id: ref.id };
        const supTable = getDexieTable("suppliers");
        if (supTable) await supTable.put(docWithId).catch(() => {});
        notifyDexieMutated("suppliers", "add", docWithId, ref.id);
        setSuppliers((p) => [docWithId, ...p]);
        handleSelectSupplier(docWithId);
      }

      setNewSupplier({ name: "", companyName: "", phone: "" });
      setShowNewSupplierBox(false);
      showToast(`✅ ${t.supplierSaved}`);
    } catch (e) {
      showToast(`❌ ${e.message}`);
    } finally {
      setCreatingSupplier(false);
    }
  };

  // Expense item rows
  const addExpenseItemRow = () => {
    setFormData((p) => ({
      ...p,
      expenseItems: [...(p.expenseItems || []), createEmptyExpenseItem()],
    }));
  };

  const removeExpenseItemRow = (idx) => {
    setFormData((p) => ({
      ...p,
      expenseItems: (p.expenseItems || []).filter((_, i) => i !== idx),
    }));
  };

  const updateExpenseItemRow = (idx, patch) => {
    setFormData((p) => ({
      ...p,
      expenseItems: (p.expenseItems || []).map((row, i) =>
        i === idx ? { ...row, ...patch } : row
      ),
    }));
  };

  const handleSelectInventoryItem = (idx, item) => {
    if (!item) return;
    const bestPrice =
      toNum(item.costPrice) ||
      toNum(item.buyingPrice) ||
      toNum(item.purchasePrice) ||
      toNum(item.sellingPrice) ||
      "";
    const img = getItemImageUrl(item);
    updateExpenseItemRow(idx, {
      itemId: item.id || "",
      itemName: item.name || item.itemName || "",
      unitPrice: bestPrice ? String(bestPrice) : "",
      unit: item.unit || "",
      itemImage: img || "",
    });
  };

  // ═══════════════════════════════════════════════════════════
  // FORM
  // ═══════════════════════════════════════════════════════════
  const resetForm = () => {
    setFormData(createInitialFormData());
    setEditingId(null);
    setShowForm(false);
  };

  const handleEdit = (exp) => {
    setFormData({
      category: exp.category || "",
      amount: exp.amount !== undefined ? String(exp.amount) : "",
      description: exp.description || "",
      date: exp.date || getExpenseEventDate(exp),
      time: normalizeHHMM(exp.time) || getExpenseEventTime(exp),
      paymentMethod: exp.paymentMethod || "cash",
      receipt: exp.receipt || null,
      notes: exp.notes || "",
      reference: exp.reference || "",
      recurring: exp.recurring || "none",
      expenseBy: exp.expenseBy || "",
      expenseBySupplierId: exp.expenseBySupplierId || "",
      bankAccountId: exp.bankAccountId || "",
      expenseItems: Array.isArray(exp.expenseItems)
        ? exp.expenseItems.map((r) => ({
            itemId: r.itemId || "",
            itemName: r.itemName || "",
            qty: String(r.qty ?? 1),
            unitPrice: String(r.unitPrice ?? ""),
            unit: r.unit || "",
            itemImage: r.itemImage || "",
          }))
        : [],
    });
    setEditingId(exp.id);
    setShowForm(true);
  };

  // ═══════════════════════════════════════════════════════════
  // SAVE
  // ═══════════════════════════════════════════════════════════
  const handleSave = async () => {
    if (!user) {
      showToast("⚠️ User not authenticated");
      return;
    }
    if (!formData.category) {
      showToast(`⚠️ ${t.categoryRequired}`);
      return;
    }
    const finalAmount = hasItemizedExpense
      ? expenseItemsTotal
      : toNum(formData.amount);
    if (!finalAmount || finalAmount <= 0) {
      showToast(`⚠️ ${t.amountRequired}`);
      return;
    }
    if (needsBankAccount && !formData.bankAccountId) {
      showToast(`⚠️ ${t.bankRequired}`);
      return;
    }

    setSaving(true);
    try {
      const cleanItems = normalizedExpenseItems;
      const sd = formData.date || todayISO();
      const st = normalizeHHMM(formData.time) || nowHHMM();
      const autoDesc =
        !formData.description && cleanItems.length
          ? summarizeExpenseItems(cleanItems, 5)
          : formData.description || "";

      const baseData = {
        uid: user.uid,
        userId: user.uid,
        category: formData.category,
        amount: finalAmount,
        description: autoDesc,
        date: sd,
        time: st,
        expenseTimestamp: localTimestampFromInputs(sd, st),
        paymentMethod: formData.paymentMethod,
        receipt: formData.receipt || null,
        notes: formData.notes || "",
        reference: formData.reference || "",
        recurring: formData.recurring || "none",
        expenseBy: formData.expenseBy || "",
        expenseBySupplierId: formData.expenseBySupplierId || "",
        bankAccountId: needsBankAccount ? formData.bankAccountId || "" : "",
        expenseItems: cleanItems,
        expenseItemsCount: cleanItems.length,
        amountSource: cleanItems.length ? "items" : "manual",
      };

      const oldExp = editingId ? expenses.find((e) => e.id === editingId) : null;

      if (!isProUser) {
        // FREE TIER
        const expTable = getDexieTable("expenses");
        if (editingId) {
          const updatedDoc = {
            ...oldExp,
            ...baseData,
            id: editingId,
            updatedAt: new Date().toISOString(),
          };
          if (expTable) await expTable.put(updatedDoc);
          notifyDexieMutated("expenses", "update", updatedDoc, editingId);
          await syncExpenseToCashFree(updatedDoc, editingId, "update", oldExp);
          setExpenses((p) =>
            p.map((x) => (x.id === editingId ? updatedDoc : x))
          );
          showToast(`✅ ${t.updated}`);
        } else {
          const newId = `exp_${Date.now()}_${Math.random()
            .toString(36)
            .slice(2, 7)}`;
          const newDoc = {
            ...baseData,
            id: newId,
            createdAt: new Date().toISOString(),
          };
          if (expTable) await expTable.put(newDoc);
          notifyDexieMutated("expenses", "add", newDoc, newId);
          await syncExpenseToCashFree(newDoc, newId, "add", null);
          setExpenses((p) => [newDoc, ...p]);
          showToast(`✅ ${t.saved}`);
        }
      } else {
        // PRO TIER
        if (editingId) {
          await updateDoc(doc(db, "expenses", editingId), {
            ...baseData,
            updatedAt: serverTimestamp(),
          });
          const updatedDoc = {
            ...oldExp,
            ...baseData,
            id: editingId,
            updatedAt: new Date().toISOString(),
          };
          const expTable = getDexieTable("expenses");
          if (expTable) await expTable.put(updatedDoc).catch(() => {});
          notifyDexieMutated("expenses", "update", updatedDoc, editingId);
          await syncExpenseToCashPro(baseData, editingId, "update", oldExp);
          showToast(`✅ ${t.updated}`);
        } else {
          const ref = await addDoc(collection(db, "expenses"), {
            ...baseData,
            createdAt: serverTimestamp(),
          });
          const newDoc = {
            ...baseData,
            id: ref.id,
            createdAt: new Date().toISOString(),
          };
          const expTable = getDexieTable("expenses");
          if (expTable) await expTable.put(newDoc).catch(() => {});
          notifyDexieMutated("expenses", "add", newDoc, ref.id);
          await syncExpenseToCashPro(baseData, ref.id, "add", null);
          showToast(`✅ ${t.saved}`);
        }
      }
      resetForm();
    } catch (e) {
      showToast(`❌ ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (exp) => {
    if (!user) return;
    try {
      const dd = todayISO();
      const dt = nowHHMM();
      const baseData = {
        uid: user.uid,
        userId: user.uid,
        category: exp.category,
        amount: toNum(exp.amount),
        description: exp.description || "",
        date: dd,
        time: dt,
        expenseTimestamp: localTimestampFromInputs(dd, dt),
        paymentMethod: exp.paymentMethod || "cash",
        receipt: null,
        notes: exp.notes || "",
        reference: "",
        recurring: "none",
        expenseBy: exp.expenseBy || "",
        expenseBySupplierId: exp.expenseBySupplierId || "",
        bankAccountId: exp.bankAccountId || "",
        expenseItems: Array.isArray(exp.expenseItems) ? exp.expenseItems : [],
        expenseItemsCount: Array.isArray(exp.expenseItems)
          ? exp.expenseItems.length
          : 0,
        amountSource:
          Array.isArray(exp.expenseItems) && exp.expenseItems.length
            ? "items"
            : "manual",
      };

      if (!isProUser) {
        const expTable = getDexieTable("expenses");
        const newId = `exp_${Date.now()}_${Math.random()
          .toString(36)
          .slice(2, 7)}`;
        const newDoc = {
          ...baseData,
          id: newId,
          createdAt: new Date().toISOString(),
        };
        if (expTable) await expTable.put(newDoc);
        notifyDexieMutated("expenses", "add", newDoc, newId);
        await syncExpenseToCashFree(newDoc, newId, "add", null);
        setExpenses((p) => [newDoc, ...p]);
        showToast(`✅ ${t.duplicated}`);
      } else {
        const ref = await addDoc(collection(db, "expenses"), {
          ...baseData,
          createdAt: serverTimestamp(),
        });
        const newDoc = {
          ...baseData,
          id: ref.id,
          createdAt: new Date().toISOString(),
        };
        const expTable = getDexieTable("expenses");
        if (expTable) await expTable.put(newDoc).catch(() => {});
        notifyDexieMutated("expenses", "add", newDoc, ref.id);
        await syncExpenseToCashPro(baseData, ref.id, "add", null);
        showToast(`✅ ${t.duplicated}`);
      }
    } catch (e) {
      showToast(`❌ ${e.message}`);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm(t.deleteConfirm)) return;
    try {
      const oldExp = expenses.find((e) => e.id === id);
      if (!isProUser) {
        const expTable = getDexieTable("expenses");
        if (expTable) await expTable.delete(id);
        notifyDexieMutated("expenses", "delete", null, id);
        await syncExpenseToCashFree(null, id, "delete", oldExp);
        setExpenses((p) => p.filter((x) => x.id !== id));
      } else {
        await deleteDoc(doc(db, "expenses", id));
        const expTable = getDexieTable("expenses");
        if (expTable) await expTable.delete(id).catch(() => {});
        notifyDexieMutated("expenses", "delete", null, id);
        await syncExpenseToCashPro(null, id, "delete", oldExp);
      }
      if (expandedId === id) setExpandedId(null);
      showToast(`✅ ${t.deleted}`);
    } catch (e) {
      showToast(`❌ ${e.message}`);
    }
  };

  // ═══════════════════════════════════════════════════════════
  // FILTERS
  // ═══════════════════════════════════════════════════════════
  const filtered = useMemo(() => {
    let res = expenses.filter((exp) => {
      const ed = getExpenseEventDate(exp);
      const em = getExpenseEventMs(exp);

      if (dateFilter === "custom") {
        if (customFrom && ed < customFrom) return false;
        if (customTo && ed > customTo) return false;
      } else if (dateFilter !== "allTime") {
        if (em < rangeStart(dateFilter) || em > rangeEnd(dateFilter))
          return false;
      }

      if (categoryFilter !== "all" && exp.category !== categoryFilter)
        return false;

      if (paymentFilter !== "all" && exp.paymentMethod !== paymentFilter)
        return false;

      if (searchTerm) {
        const s = searchTerm.toLowerCase();
        const ih = (exp.expenseItems || [])
          .map((i) => `${i.itemName || ""} ${i.unit || ""}`)
          .join(" ")
          .toLowerCase();
        const hay = [
          exp.description,
          exp.category,
          exp.notes,
          exp.reference,
          exp.expenseBy,
          String(exp.amount || ""),
          getBankAccountLabel(exp.bankAccountId),
          ih,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(s)) return false;
      }

      return true;
    });

    switch (sortBy) {
      case "oldest":
        res.sort((a, b) => getExpenseEventMs(a) - getExpenseEventMs(b));
        break;
      case "highest":
        res.sort((a, b) => toNum(b.amount) - toNum(a.amount));
        break;
      case "lowest":
        res.sort((a, b) => toNum(a.amount) - toNum(b.amount));
        break;
      default:
        res.sort((a, b) => getExpenseEventMs(b) - getExpenseEventMs(a));
    }

    return res;
  }, [
    expenses,
    dateFilter,
    categoryFilter,
    paymentFilter,
    searchTerm,
    sortBy,
    customFrom,
    customTo,
    getBankAccountLabel,
  ]);

  // ═══════════════════════════════════════════════════════════
  // STATS
  // ═══════════════════════════════════════════════════════════
  const stats = useMemo(() => {
    const total = filtered.reduce((s, e) => s + toNum(e.amount), 0);
    const count = filtered.length;
    const avg = count > 0 ? total / count : 0;
    const highest =
      count > 0 ? Math.max(...filtered.map((e) => toNum(e.amount))) : 0;
    const lowest =
      count > 0 ? Math.min(...filtered.map((e) => toNum(e.amount))) : 0;

    const catMap = {};
    filtered.forEach((e) => {
      const c = e.category || t.noCategory;
      if (!catMap[c]) catMap[c] = { total: 0, count: 0 };
      catMap[c].total += toNum(e.amount);
      catMap[c].count++;
    });
    const catBreak = Object.entries(catMap).sort(
      (a, b) => b[1].total - a[1].total
    );

    const payMap = {};
    filtered.forEach((e) => {
      const p = e.paymentMethod || "cash";
      if (!payMap[p]) payMap[p] = { total: 0, count: 0 };
      payMap[p].total += toNum(e.amount);
      payMap[p].count++;
    });
    const payBreak = Object.entries(payMap).sort(
      (a, b) => b[1].total - a[1].total
    );

    const bankMap = {};
    filtered.forEach((e) => {
      if (e.bankAccountId) {
        const l = getBankAccountLabel(e.bankAccountId) || "Unknown";
        if (!bankMap[l]) bankMap[l] = { total: 0, count: 0 };
        bankMap[l].total += toNum(e.amount);
        bankMap[l].count++;
      }
    });
    const bankBreak = Object.entries(bankMap).sort(
      (a, b) => b[1].total - a[1].total
    );

    const dayMap = {};
    filtered.forEach((e) => {
      const d = getExpenseEventDate(e);
      if (!dayMap[d]) dayMap[d] = 0;
      dayMap[d] += toNum(e.amount);
    });
    const days = Object.keys(dayMap).length;
    const dailyAvg = days > 0 ? total / days : 0;

    return {
      total,
      count,
      avg,
      highest,
      lowest,
      catBreak,
      payBreak,
      bankBreak,
      dailyAvg,
      days,
    };
  }, [filtered, t.noCategory, getBankAccountLabel]);

  const totalPages = Math.ceil(filtered.length / perPage);
  const paged = useMemo(
    () => filtered.slice((page - 1) * perPage, page * perPage),
    [filtered, page]
  );

  useEffect(() => {
    setPage(1);
  }, [
    dateFilter,
    categoryFilter,
    paymentFilter,
    searchTerm,
    sortBy,
    customFrom,
    customTo,
  ]);

  const usedCats = useMemo(
    () => [...new Set(expenses.map((e) => e.category).filter(Boolean))],
    [expenses]
  );

  const clearFilters = () => {
    setSearchTerm("");
    setCategoryFilter("all");
    setPaymentFilter("all");
    setDateFilter("thisMonth");
    setSortBy("newest");
    setCustomFrom("");
    setCustomTo("");
    setPage(1);
  };

  const exportCSV = () => {
    const hdr = [
      "Date",
      "Time",
      "Category",
      "Amount",
      "Description",
      "Payment",
      "Bank",
      "Reference",
      "ExpenseBy",
      "Items",
      "Notes",
    ];
    const rows = filtered.map((e) => [
      getExpenseEventDate(e),
      getExpenseEventTime(e),
      e.category || "",
      e.amount || 0,
      (e.description || "").replace(/,/g, ";"),
      e.paymentMethod || "",
      getBankAccountLabel(e.bankAccountId) || "",
      e.reference || "",
      e.expenseBy || "",
      summarizeExpenseItems(e.expenseItems || [], 10).replace(/,/g, ";"),
      (e.notes || "").replace(/,/g, ";"),
    ]);
    const csv = [hdr, ...rows].map((r) => r.join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `expenses_${todayISO()}.csv`;
    a.click();
  };

  const handlePrint = () => {
    const el = printRef.current;
    if (!el) return;
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(
      `<html><head><title>${t.title}</title><style>body{font-family:Arial;padding:20px;font-size:12px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ddd;padding:6px}th{background:#f0f0f0}h1{font-size:18px}.total{font-size:16px;font-weight:bold;margin:10px 0}</style></head><body><h1>💰 ${t.title}</h1><div class="total">${t.totalExpenses}: Rs.${fmtC(stats.total)} (${stats.count} ${t.entries})</div>${el.innerHTML}</body></html>`
    );
    w.document.close();
    w.onafterprint = () => w.close();
    setTimeout(() => {
      w.focus();
      w.print();
    }, 500);
  };

  // ═══════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════
  if (loading)
    return (
      <div style={S.loadingWrap}>
        <div style={S.spinner} />
        <p style={{ color: "#64748b", marginTop: 12 }}>{t.loading}</p>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    );

  return (
    <div style={S.wrap}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}@media print{.noPrint{display:none!important}}`}</style>
      {toast && <div style={S.toast}>{toast}</div>}

      {/* HEADER */}
      <div style={S.header} className="noPrint">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 30 }}>💰</span>
          <div>
            <h1 style={S.h1}>{t.title}</h1>
            <p style={S.sub}>
              {t.totalExpenses}: Rs.{fmtC(stats.total)} ({stats.count})
            </p>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            gap: 6,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <div style={S.tabGrp}>
            {[
              ["list", "📄", t.list],
              ["analytics", "📊", t.analytics],
            ].map(([k, ico, lb]) => (
              <button
                key={k}
                onClick={() => setMainTab(k)}
                style={{
                  ...S.tabBtn,
                  ...(mainTab === k ? S.tabBtnOn : {}),
                }}
              >
                {ico} {lb}
              </button>
            ))}
          </div>
          <button
            onClick={() => setShowCategoryModal(true)}
            style={S.icoBtn}
          >
            ⚙️
          </button>
          <button
            onClick={() => {
              setFormData(createInitialFormData());
              setEditingId(null);
              setShowForm(true);
            }}
            style={S.addBtn}
          >
            ➕ {t.addExpense}
          </button>
        </div>
      </div>

      {/* Mode Indicator Badge */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 14px",
          marginBottom: 12,
          borderRadius: 10,
          background: isProUser
            ? "linear-gradient(135deg, #f0fdf4, #dcfce7)"
            : "linear-gradient(135deg, #eff6ff, #dbeafe)",
          border: isProUser ? "1px solid #86efac" : "1px solid #93c5fd",
          fontSize: 12,
          fontWeight: 700,
          color: isProUser ? "#15803d" : "#1d4ed8",
          flexWrap: "wrap",
          gap: 8,
        }}
        className="noPrint"
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span>{isProUser ? "🟢" : "🔵"}</span>
          <span>{isProUser ? t.proMode : t.freeMode}</span>
        </div>
        <span
          style={{
            fontSize: 11,
            fontWeight: 500,
            color: isProUser ? "#166534" : "#1e40af",
          }}
        >
          {isProUser
            ? "Cloud Synced (wcpriyankara@gmail.com / Pro)"
            : "0% Firebase Quota (Local Dexie & Hard Disk Auto-Mirror)"}
        </span>
      </div>

      {/* Sync + Fix */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "8px 12px",
          marginBottom: 12,
          borderRadius: 8,
          background: "#f0f9ff",
          border: "1px solid #bae6fd",
          fontSize: 12,
          color: "#0369a1",
          flexWrap: "wrap",
        }}
        className="noPrint"
      >
        <span style={{ flex: 1 }}>🔗 {t.syncInfo}</span>
        <button
          onClick={handleFixOldTimes}
          disabled={fixing}
          style={{
            padding: "6px 14px",
            borderRadius: 8,
            border: "1px solid #f59e0b",
            background: fixing ? "#fef3c7" : "#fffbeb",
            color: "#92400e",
            fontSize: 11,
            fontWeight: 700,
            cursor: fixing ? "wait" : "pointer",
            opacity: fixing ? 0.6 : 1,
          }}
        >
          {fixing ? `⏳ ${t.fixingTimes}` : t.fixOldTimes}
        </button>
      </div>

      {/* Cash Link */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "12px 14px",
          marginBottom: 14,
          borderRadius: 10,
          background: "linear-gradient(135deg,#f5f3ff,#ede9fe)",
          border: "1px solid #d8b4fe",
          cursor: "pointer",
        }}
        className="noPrint"
        onClick={() => router.push("/cash-management")}
      >
        <span style={{ fontSize: 22 }}>💵</span>
        <div style={{ flex: 1 }}>
          <div
            style={{
              fontWeight: 700,
              fontSize: 13,
              color: "#5b21b6",
            }}
          >
            {t.viewCashManagement}
          </div>
          <div style={{ fontSize: 11, color: "#7c3aed" }}>
            {t.cashManagementInfo}
          </div>
        </div>
        <span style={{ fontSize: 18, color: "#7c3aed" }}>→</span>
      </div>

      {/* Stats */}
      <div style={S.statsGrid} className="noPrint">
        <div
          style={{
            ...S.statCard,
            background: "linear-gradient(135deg,#dc2626,#ef4444)",
            color: "white",
          }}
        >
          <div style={{ fontSize: 11, opacity: 0.8 }}>
            💸 {t.totalExpenses}
          </div>
          <div
            style={{
              fontSize: 24,
              fontWeight: 900,
              marginTop: 4,
            }}
          >
            Rs.{fmtC(stats.total)}
          </div>
          <div
            style={{
              fontSize: 11,
              opacity: 0.7,
              marginTop: 2,
            }}
          >
            {stats.count} {t.entries}
          </div>
        </div>
        <div
          style={{
            ...S.statCard,
            background: "linear-gradient(135deg,#7c3aed,#a855f7)",
            color: "white",
          }}
        >
          <div style={{ fontSize: 11, opacity: 0.8 }}>
            📊 {t.avgExpense}
          </div>
          <div
            style={{
              fontSize: 24,
              fontWeight: 900,
              marginTop: 4,
            }}
          >
            Rs.{fmtC(stats.avg)}
          </div>
          <div
            style={{
              fontSize: 11,
              opacity: 0.7,
              marginTop: 2,
            }}
          >
            {t.dailyAvg}: Rs.{fmtC(stats.dailyAvg)}
          </div>
        </div>
        <div
          style={{
            ...S.statCard,
            background: "linear-gradient(135deg,#059669,#10b981)",
            color: "white",
          }}
        >
          <div style={{ fontSize: 11, opacity: 0.8 }}>
            🔝 {t.highestExpense}
          </div>
          <div
            style={{
              fontSize: 24,
              fontWeight: 900,
              marginTop: 4,
            }}
          >
            Rs.{fmtC(stats.highest)}
          </div>
          <div
            style={{
              fontSize: 11,
              opacity: 0.7,
              marginTop: 2,
            }}
          >
            {t.lowestExpense}: Rs.{fmtC(stats.lowest)}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div style={S.filterSection} className="noPrint">
        <div style={S.pillRow}>
          {[
            "today",
            "yesterday",
            "thisWeek",
            "thisMonth",
            "lastMonth",
            "last3Months",
            "thisYear",
            "allTime",
          ].map((f) => (
            <button
              key={f}
              onClick={() => {
                setDateFilter(f);
                setPage(1);
              }}
              style={{
                ...S.pill,
                ...(dateFilter === f ? S.pillOn : {}),
              }}
            >
              {t[f]}
            </button>
          ))}
          <button
            onClick={() => setDateFilter("custom")}
            style={{
              ...S.pill,
              fontSize: 11,
              padding: "4px 10px",
            }}
          >
            📅 {t.customRange}
          </button>
        </div>

        {dateFilter === "custom" && (
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <label style={S.dateLbl}>{t.from}:</label>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              style={S.dateInp}
            />
            <label style={S.dateLbl}>{t.to}:</label>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              style={S.dateInp}
            />
          </div>
        )}

        <div style={S.filterBar}>
          <div style={S.srchWrap}>
            <span style={S.srchIco}>🔍</span>
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t.search}
              style={S.srchInp}
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                style={S.srchClear}
              >
                ✕
              </button>
            )}
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            style={S.sel}
          >
            <option value="all">
              📁 {t.all} {t.category}
            </option>
            {usedCats.map((c) => {
              const info = getCatInfo(c);
              return (
                <option key={c} value={c}>
                  {info.icon} {c.split("/")[0].trim()}
                </option>
              );
            })}
          </select>
          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            style={S.sel}
          >
            <option value="all">💳 {t.all}</option>
            {paymentMethods.map((p) => (
              <option key={p.value} value={p.value}>
                {p.icon} {p.en}
              </option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={S.sel}
          >
            <option value="newest">⬇️ {t.sortNewest}</option>
            <option value="oldest">⬆️ {t.sortOldest}</option>
            <option value="highest">💰 {t.sortHighest}</option>
            <option value="lowest">💲 {t.sortLowest}</option>
          </select>
          <button onClick={clearFilters} style={S.clrBtn}>
            🔄
          </button>
        </div>
        <div style={S.actRow}>
          <span style={S.resCnt}>
            📋 {filtered.length} {t.entries} • Rs.{fmtC(stats.total)}
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button onClick={exportCSV} style={S.expBtn}>
              📥 {t.exportCSV}
            </button>
            <button onClick={handlePrint} style={S.prtBtn}>
              🖨️ {t.print}
            </button>
          </div>
        </div>
      </div>

      {/* Analytics Tab */}
      {mainTab === "analytics" && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {stats.catBreak.length > 0 && (
            <div style={S.card}>
              <h3 style={S.cardH}>
                📊 {t.categoryBreakdown}
              </h3>
              {stats.catBreak.map(([cat, data]) => {
                const info = getCatInfo(cat);
                const pct =
                  stats.total > 0 ? (data.total / stats.total) * 100 : 0;
                return (
                  <div key={cat} style={{ marginBottom: 10 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginBottom: 3,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                        }}
                      >
                        {info.icon} {cat.split("/")[0].trim()}
                      </span>
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: info.color,
                        }}
                      >
                        Rs.{fmtC(data.total)}{" "}
                        <span
                          style={{
                            fontSize: 11,
                            color: "#94a3b8",
                          }}
                        >
                          ({data.count})
                        </span>
                      </span>
                    </div>
                    <div style={S.barBgLg}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          background: info.color,
                          borderRadius: 6,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {stats.payBreak.length > 0 && (
            <div style={S.card}>
              <h3 style={S.cardH}>
                💳 {t.paymentBreakdown}
              </h3>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill,minmax(160px,1fr))",
                  gap: 10,
                }}
              >
                {stats.payBreak.map(([pay, data]) => {
                  const pm =
                    paymentMethods.find((p) => p.value === pay) || {
                      icon: "💵",
                      en: pay,
                    };
                  return (
                    <div
                      key={pay}
                      style={{
                        padding: 14,
                        background: "#f8fafc",
                        borderRadius: 10,
                        border: "1px solid #e2e8f0",
                        textAlign: "center",
                      }}
                    >
                      <div style={{ fontSize: 24 }}>{pm.icon}</div>
                      <div
                        style={{
                          fontSize: 12,
                          color: "#64748b",
                          marginTop: 4,
                        }}
                      >
                        {pm.en}
                      </div>
                      <div
                        style={{
                          fontSize: 18,
                          fontWeight: 700,
                          marginTop: 4,
                        }}
                      >
                        Rs.{fmtC(data.total)}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#94a3b8",
                        }}
                      >
                        {data.count}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {stats.bankBreak.length > 0 && (
            <div style={S.card}>
              <h3 style={S.cardH}>
                🏦 {lang === "si" ? "බැංකු ගිණුම් අනුව" : "By Bank Account"}
              </h3>
              {stats.bankBreak.map(([bank, data]) => {
                const pct =
                  stats.total > 0 ? (data.total / stats.total) * 100 : 0;
                return (
                  <div key={bank} style={{ marginBottom: 10 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginBottom: 3,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                        }}
                      >
                        🏦 {bank}
                      </span>
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: "#2563eb",
                        }}
                      >
                        Rs.{fmtC(data.total)}
                      </span>
                    </div>
                    <div style={S.barBgLg}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          background: "#2563eb",
                          borderRadius: 6,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* List Tab */}
      {mainTab === "list" && (
        <div ref={printRef}>
          {!filtered.length ? (
            <div style={S.empty}>
              <span style={{ fontSize: 56 }}>📭</span>
              <p style={{ color: "#94a3b8", marginTop: 12 }}>{t.noExpenses}</p>
              <button onClick={clearFilters} style={S.clrBtn2}>
                {t.clearFilters}
              </button>
            </div>
          ) : (
            <>
              {paged.map((exp) => {
                const info = getCatInfo(exp.category);
                const isExpanded = expandedId === exp.id;
                const pmInfo = paymentMethods.find(
                  (m) => m.value === exp.paymentMethod
                );
                const itemCount = Array.isArray(exp.expenseItems)
                  ? exp.expenseItems.length
                  : 0;
                const firstItemImg =
                  itemCount > 0
                    ? exp.expenseItems[0].itemImage ||
                      getItemImageUrl(
                        inventoryItems.find(
                          (i) => i.id === exp.expenseItems[0].itemId
                        )
                      ) ||
                      null
                    : null;

                return (
                  <div
                    key={exp.id}
                    style={{
                      ...S.expCard,
                      borderLeftColor: info.color,
                    }}
                  >
                    <div
                      style={S.expTop}
                      onClick={() =>
                        setExpandedId(isExpanded ? null : exp.id)
                      }
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          flex: 1,
                        }}
                      >
                        {firstItemImg ? (
                          <img
                            src={firstItemImg}
                            alt=""
                            style={S.expItemThumb}
                            onError={(e) => {
                              e.target.onerror = null;
                              e.target.src = PLACEHOLDER_IMG;
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              ...S.catIcon,
                              background: `${info.color}18`,
                              color: info.color,
                            }}
                          >
                            {info.icon}
                          </div>
                        )}
                        <div style={{ flex: 1 }}>
                          <div
                            style={{
                              fontWeight: 700,
                              fontSize: 15,
                              color: "#0f172a",
                            }}
                          >
                            {exp.category?.split("/")[0]?.trim() ||
                              t.noCategory}
                          </div>
                          {exp.description && (
                            <div
                              style={{
                                fontSize: 13,
                                color: "#64748b",
                                marginTop: 1,
                              }}
                            >
                              {exp.description}
                            </div>
                          )}
                          <div
                            style={{
                              display: "flex",
                              gap: 6,
                              flexWrap: "wrap",
                              marginTop: 4,
                              alignItems: "center",
                            }}
                          >
                            <span style={S.tag}>
                              📅 {getExpenseEventDate(exp)}
                            </span>
                            <span style={S.tagMuted}>
                              🕒 {getExpenseEventTime(exp)}
                            </span>
                            <span
                              style={{
                                ...S.tag,
                                background: "#f1f5f9",
                              }}
                            >
                              {pmInfo?.icon || "💰"} {pmInfo?.en || "Cash"}
                            </span>
                            {exp.bankAccountId && (
                              <span
                                style={{
                                  ...S.tag,
                                  background: "#eff6ff",
                                  color: "#1e40af",
                                  border: "1px solid #bfdbfe",
                                }}
                              >
                                🏦 {getBankAccountLabel(exp.bankAccountId)}
                              </span>
                            )}
                            {exp.expenseBy && (
                              <span
                                style={{
                                  ...S.tag,
                                  background: "#ecfeff",
                                  color: "#155e75",
                                  border: "1px solid #a5f3fc",
                                }}
                              >
                                👤 {exp.expenseBy}
                              </span>
                            )}
                            {itemCount > 0 && (
                              <span
                                style={{
                                  ...S.tag,
                                  background: "#f5f3ff",
                                  color: "#6d28d9",
                                  border: "1px solid #ddd6fe",
                                }}
                              >
                                📦 {itemCount}
                              </span>
                            )}
                            {exp.receipt && (
                              <span
                                style={{
                                  fontSize: 12,
                                  color: "#16a34a",
                                }}
                              >
                                📷
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div
                          style={{
                            fontWeight: 900,
                            fontSize: 20,
                            color: "#dc2626",
                          }}
                        >
                          Rs.{fmtC(exp.amount)}
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            color: "#94a3b8",
                          }}
                        >
                          {isExpanded ? "🔼" : "🔽"}
                        </div>
                      </div>
                    </div>

                    {isExpanded && (
                      <div style={S.expDetail}>
                        {exp.notes && (
                          <div style={S.detailRow}>
                            <span style={S.detailLabel}>📝 {t.notes}:</span>
                            <span>{exp.notes}</span>
                          </div>
                        )}
                        {exp.reference && (
                          <div style={S.detailRow}>
                            <span style={S.detailLabel}>
                              🔖 {t.reference}:
                            </span>
                            <span>{exp.reference}</span>
                          </div>
                        )}
                        {exp.expenseBy && (
                          <div style={S.detailRow}>
                            <span style={S.detailLabel}>
                              👤 {t.expenseBy}:
                            </span>
                            <span>{exp.expenseBy}</span>
                          </div>
                        )}
                        {exp.bankAccountId && (
                          <div style={S.detailRow}>
                            <span style={S.detailLabel}>
                              🏦 {t.bankAccount}:
                            </span>
                            <span>
                              {getBankAccountLabel(exp.bankAccountId)}
                            </span>
                          </div>
                        )}

                        {itemCount > 0 && (
                          <div style={{ marginTop: 10 }}>
                            <div
                              style={{
                                ...S.detailLabel,
                                marginBottom: 8,
                              }}
                            >
                              📦 {t.expenseItems}
                            </div>
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 6,
                              }}
                            >
                              {exp.expenseItems.map((row, idx) => {
                                const rowImg =
                                  row.itemImage ||
                                  getItemImageUrl(
                                    inventoryItems.find(
                                      (i) => i.id === row.itemId
                                    )
                                  ) ||
                                  null;
                                return (
                                  <div
                                    key={idx}
                                    style={S.expandedItemRow}
                                  >
                                    <img
                                      src={rowImg || PLACEHOLDER_IMG}
                                      alt=""
                                      style={S.expandedItemImg}
                                      onError={(e) => {
                                        e.target.onerror = null;
                                        e.target.src = PLACEHOLDER_IMG;
                                      }}
                                    />
                                    <div
                                      style={{
                                        flex: 1,
                                        minWidth: 0,
                                      }}
                                    >
                                      <div
                                        style={{
                                          fontWeight: 600,
                                          fontSize: 13,
                                          color: "#0f172a",
                                        }}
                                      >
                                        {row.itemName}
                                        {row.unit ? (
                                          <small
                                            style={{
                                              color: "#64748b",
                                              marginLeft: 6,
                                            }}
                                          >
                                            ({row.unit})
                                          </small>
                                        ) : null}
                                      </div>
                                      <div
                                        style={{
                                          fontSize: 12,
                                          color: "#64748b",
                                        }}
                                      >
                                        {toNum(row.qty || 1)} × Rs.
                                        {fmtC(row.unitPrice)}
                                      </div>
                                    </div>
                                    <div
                                      style={{
                                        fontWeight: 800,
                                        fontSize: 14,
                                        color: "#0f172a",
                                      }}
                                    >
                                      Rs.
                                      {fmtC(
                                        row.lineTotal ||
                                          toNum(row.qty || 1) *
                                            toNum(row.unitPrice)
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                              <div style={S.itemsTotalBar}>
                                <span>📦 {t.itemsTotal}</span>
                                <span>
                                  Rs.
                                  {fmtC(
                                    exp.expenseItems.reduce(
                                      (s, r) =>
                                        s +
                                        toNum(
                                          r.lineTotal ||
                                            toNum(r.qty || 1) *
                                              toNum(r.unitPrice)
                                        ),
                                      0
                                    )
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>
                        )}

                        <div
                          style={{
                            display: "flex",
                            gap: 6,
                            marginTop: 10,
                            flexWrap: "wrap",
                          }}
                        >
                          {exp.receipt && (
                            <button
                              onClick={() => setViewReceipt(exp.receipt)}
                              style={S.actBtnBlue}
                            >
                              📷 {t.viewReceipt}
                            </button>
                          )}
                          <button
                            onClick={() => handleEdit(exp)}
                            style={S.actBtnBlue}
                          >
                            ✏️ {lang === "si" ? "සංස්කරණය" : "Edit"}
                          </button>
                          <button
                            onClick={() => handleDuplicate(exp)}
                            style={S.actBtnGreen}
                          >
                            📋 {t.duplicateExpense}
                          </button>
                          <button
                            onClick={() => handleDelete(exp.id)}
                            style={S.actBtnRed}
                          >
                            🗑️ {t.delete}
                          </button>
                        </div>
                      </div>
                    )}

                    {!isExpanded && (
                      <div style={S.expQuickAct} className="noPrint">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEdit(exp);
                          }}
                          style={S.qBtn}
                        >
                          ✏️
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDuplicate(exp);
                          }}
                          style={S.qBtn}
                        >
                          📋
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(exp.id);
                          }}
                          style={{
                            ...S.qBtn,
                            borderColor: "#fca5a5",
                            background: "#fef2f2",
                          }}
                        >
                          🗑️
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {totalPages > 1 && (
                <div style={S.pgBar} className="noPrint">
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                    style={{
                      ...S.pgBtn,
                      opacity: page === 1 ? 0.4 : 1,
                    }}
                  >
                    ◀ {lang === "en" ? "Prev" : "පෙර"}
                  </button>
                  <span
                    style={{
                      fontSize: 13,
                      color: "#475569",
                      fontWeight: 600,
                    }}
                  >
                    {page}/{totalPages}
                  </span>
                  <button
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    style={{
                      ...S.pgBtn,
                      opacity: page === totalPages ? 0.4 : 1,
                    }}
                  >
                    {lang === "en" ? "Next" : "ඊළඟ"} ▶
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ═══════ FORM MODAL ═══════ */}
      {showForm && (
        <div style={S.overlay}>
          <div style={S.modal}>
            <div style={S.modalHead}>
              <h3 style={{ margin: 0, fontSize: 18 }}>
                {editingId ? `✏️ ${t.editExpense}` : `➕ ${t.addExpense}`}
              </h3>
              <button onClick={resetForm} style={S.closeBtn}>
                ✕
              </button>
            </div>
            <div style={S.modalBody}>
              {/* Category */}
              <div style={{ marginBottom: 16 }}>
                <label style={S.formLabel}>📁 {t.category} *</label>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill,minmax(100px,1fr))",
                    gap: 6,
                  }}
                >
                  {categories.map((cat, idx) => (
                    <button
                      key={idx}
                      onClick={() =>
                        setFormData((p) => ({
                          ...p,
                          category: cat.name,
                        }))
                      }
                      style={{
                        padding: "10px 6px",
                        borderRadius: 10,
                        cursor: "pointer",
                        fontWeight: 600,
                        fontSize: 11,
                        textAlign: "center",
                        border:
                          formData.category === cat.name
                            ? `2px solid ${cat.color}`
                            : "1px solid #e2e8f0",
                        background:
                          formData.category === cat.name
                            ? `${cat.color}12`
                            : "white",
                        color:
                          formData.category === cat.name ? cat.color : "#475569",
                      }}
                    >
                      <div
                        style={{
                          fontSize: 22,
                          marginBottom: 2,
                        }}
                      >
                        {cat.icon}
                      </div>
                      <div
                        style={{
                          lineHeight: 1.2,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {cat.name.split("/")[0].trim()}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Amount */}
              <div style={{ marginBottom: 14 }}>
                <label style={S.formLabel}>💰 {t.amount} *</label>
                <input
                  type="number"
                  value={
                    hasItemizedExpense
                      ? (Number(expenseItemsTotal) || 0).toFixed(2)
                      : formData.amount
                  }
                  onChange={(e) =>
                    !hasItemizedExpense &&
                    setFormData((p) => ({
                      ...p,
                      amount: e.target.value,
                    }))
                  }
                  style={{
                    ...S.amountInp,
                    opacity: hasItemizedExpense ? 0.85 : 1,
                    background: hasItemizedExpense ? "#fef7ed" : "#fef2f2",
                    borderColor: hasItemizedExpense ? "#f59e0b" : "#ef4444",
                  }}
                  placeholder="0.00"
                  readOnly={hasItemizedExpense}
                />
                <div style={S.helperLine}>
                  {hasItemizedExpense
                    ? `ℹ️ ${t.amountFromItems}`
                    : `✍️ ${t.manualAmount}`}
                </div>
              </div>

              {/* Date Time */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 10,
                  marginBottom: 14,
                }}
              >
                <div>
                  <label style={S.formLabel}>📅 {t.date}</label>
                  <input
                    type="date"
                    value={formData.date}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        date: e.target.value,
                      }))
                    }
                    style={S.inp}
                  />
                </div>
                <div>
                  <label style={S.formLabel}>🕒 {t.time}</label>
                  <input
                    type="time"
                    value={formData.time || ""}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        time: e.target.value,
                      }))
                    }
                    style={S.inp}
                  />
                </div>
              </div>

              {/* Description */}
              <div style={{ marginBottom: 14 }}>
                <label style={S.formLabel}>📝 {t.description}</label>
                <input
                  value={formData.description}
                  onChange={(e) =>
                    setFormData((p) => ({
                      ...p,
                      description: e.target.value,
                    }))
                  }
                  style={S.inp}
                />
              </div>

              {/* Payment Method */}
              <div style={{ marginBottom: 14 }}>
                <label style={S.formLabel}>💳 {t.paymentMethod}</label>
                <div
                  style={{
                    display: "flex",
                    gap: 6,
                    flexWrap: "wrap",
                  }}
                >
                  {paymentMethods.map((pm) => (
                    <button
                      key={pm.value}
                      onClick={() =>
                        setFormData((p) => ({
                          ...p,
                          paymentMethod: pm.value,
                          bankAccountId: pm.needsBank ? p.bankAccountId : "",
                        }))
                      }
                      style={{
                        flex: 1,
                        padding: "10px 6px",
                        borderRadius: 8,
                        cursor: "pointer",
                        fontWeight: 600,
                        fontSize: 12,
                        minWidth: 70,
                        border:
                          formData.paymentMethod === pm.value
                            ? "2px solid #3b82f6"
                            : "1px solid #e2e8f0",
                        background:
                          formData.paymentMethod === pm.value
                            ? "#eff6ff"
                            : "white",
                        color:
                          formData.paymentMethod === pm.value
                            ? "#3b82f6"
                            : "#64748b",
                      }}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bank Account */}
              {needsBankAccount && (
                <div
                  style={{
                    marginBottom: 14,
                    padding: 16,
                    borderRadius: 12,
                    background: "linear-gradient(135deg,#eff6ff,#dbeafe)",
                    border: "2px solid #93c5fd",
                  }}
                >
                  <label
                    style={{
                      ...S.formLabel,
                      color: "#1e40af",
                    }}
                  >
                    🏦 {t.selectBank} *
                  </label>
                  {!activeBankAccounts.length ? (
                    <div
                      style={{
                        padding: 14,
                        borderRadius: 10,
                        background: "#fef3c7",
                        border: "1px solid #fcd34d",
                        color: "#92400e",
                        fontSize: 13,
                      }}
                    >
                      ⚠️ {t.noBankAccounts}
                    </div>
                  ) : (
                    <>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fill,minmax(200px,1fr))",
                          gap: 8,
                          marginTop: 8,
                        }}
                      >
                        {activeBankAccounts.map((acc) => {
                          const isSel = formData.bankAccountId === acc.id;
                          return (
                            <button
                              key={acc.id}
                              onClick={() =>
                                setFormData((p) => ({
                                  ...p,
                                  bankAccountId: acc.id,
                                }))
                              }
                              style={{
                                padding: "12px 14px",
                                borderRadius: 12,
                                cursor: "pointer",
                                textAlign: "left",
                                border: isSel
                                  ? "2px solid #2563eb"
                                  : "1px solid #cbd5e1",
                                background: isSel
                                  ? "linear-gradient(135deg,#2563eb,#3b82f6)"
                                  : "white",
                                color: isSel ? "white" : "#1e293b",
                              }}
                            >
                              <div
                                style={{
                                  fontWeight: 700,
                                  fontSize: 13,
                                  marginBottom: 4,
                                }}
                              >
                                🏦 {(acc.bankName || "").split("(")[0].trim()}
                              </div>
                              <div
                                style={{
                                  fontSize: 12,
                                  opacity: isSel ? 0.9 : 0.7,
                                  marginBottom: 6,
                                }}
                              >
                                {acc.accountName || "-"}
                              </div>
                              <div
                                style={{
                                  fontSize: 16,
                                  fontWeight: 900,
                                }}
                              >
                                Rs.{fmtC(toNum(acc.currentBalance))}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      {formData.bankAccountId &&
                        selectedBankAccount &&
                        (hasItemizedExpense
                          ? expenseItemsTotal
                          : toNum(formData.amount)) > 0 && (
                          <div
                            style={{
                              marginTop: 10,
                              padding: "10px 14px",
                              borderRadius: 10,
                              background: "white",
                              border: "1px solid #bfdbfe",
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                            }}
                          >
                            <div
                              style={{
                                fontSize: 12,
                                color: "#64748b",
                              }}
                            >
                              💰 Balance after:
                            </div>
                            <div
                              style={{
                                fontSize: 18,
                                fontWeight: 900,
                                color:
                                  toNum(selectedBankAccount.currentBalance) -
                                    (hasItemizedExpense
                                      ? expenseItemsTotal
                                      : toNum(formData.amount)) >=
                                  0
                                    ? "#10b981"
                                    : "#ef4444",
                              }}
                            >
                              Rs.
                              {fmtC(
                                toNum(selectedBankAccount.currentBalance) -
                                  (hasItemizedExpense
                                    ? expenseItemsTotal
                                    : toNum(formData.amount))
                              )}
                            </div>
                          </div>
                        )}
                      <div
                        style={{
                          marginTop: 8,
                          fontSize: 11,
                          color: "#3b82f6",
                        }}
                      >
                        ℹ️ {t.bankAutoDeduct}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Reference + Supplier */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 10,
                  marginBottom: 14,
                }}
              >
                <div>
                  <label style={S.formLabelSm}>🔖 {t.reference}</label>
                  <input
                    value={formData.reference}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        reference: e.target.value,
                      }))
                    }
                    style={S.inpSm}
                  />
                </div>
                <div>
                  <label style={S.formLabelSm}>👤 {t.expenseBy}</label>
                  <button
                    type="button"
                    onClick={openSupplierPicker}
                    style={S.selectorBtn}
                  >
                    <span
                      style={{
                        color: formData.expenseBy ? "#0f172a" : "#94a3b8",
                        fontWeight: formData.expenseBy ? 700 : 500,
                      }}
                    >
                      {formData.expenseBy || t.clickExpenseBy}
                    </span>
                    <span style={{ color: "#64748b" }}>▼</span>
                  </button>
                  {formData.expenseBy && (
                    <div style={S.selectedChipRow}>
                      <span style={S.selectedChip}>
                        👤 {formData.expenseBy}
                      </span>
                      <button
                        onClick={handleClearSupplier}
                        style={S.miniGhostBtn}
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Notes */}
              <div style={{ marginBottom: 14 }}>
                <label style={S.formLabelSm}>📋 {t.notes}</label>
                <textarea
                  value={formData.notes}
                  onChange={(e) =>
                    setFormData((p) => ({
                      ...p,
                      notes: e.target.value,
                    }))
                  }
                  rows={2}
                  style={{
                    ...S.inpSm,
                    resize: "vertical",
                    fontFamily: "inherit",
                  }}
                />
              </div>

              {/* Expense Items */}
              <div style={S.itemsSection}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 8,
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <label style={S.formLabel}>📦 {t.expenseItems}</label>
                  <button
                    onClick={addExpenseItemRow}
                    style={S.smallAddBtn}
                  >
                    ➕ {t.addItem}
                  </button>
                </div>
                <div style={S.helperLine}>{t.expenseItemsDesc}</div>
                {!formData.expenseItems.length ? (
                  <div style={S.emptyItemsBox}>
                    <div style={{ fontSize: 28 }}>📦</div>
                    <div
                      style={{
                        fontSize: 12,
                        color: "#64748b",
                      }}
                    >
                      {t.expenseItemsDesc}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    {formData.expenseItems.map((row, idx) => {
                      const rowImg = row.itemImage || null;
                      return (
                        <div key={idx} style={S.itemLineCard}>
                          {rowImg && (
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "center",
                                marginBottom: 8,
                              }}
                            >
                              <img
                                src={rowImg}
                                alt=""
                                style={S.formItemPreviewImg}
                                onError={(e) => {
                                  e.target.onerror = null;
                                  e.target.style.display = "none";
                                }}
                              />
                            </div>
                          )}
                          <div
                            style={{
                              marginBottom: 8,
                              display: "flex",
                              gap: 8,
                              alignItems: "flex-start",
                            }}
                          >
                            <div style={{ flex: 1 }}>
                              <ItemSearchDropdown
                                inventoryItems={inventoryItems}
                                value={row.itemId || ""}
                                currentName={row.itemName || ""}
                                onSelect={(item) =>
                                  handleSelectInventoryItem(idx, item)
                                }
                                onNameChange={(v) =>
                                  updateExpenseItemRow(idx, {
                                    itemName: v,
                                  })
                                }
                                t={t}
                              />
                            </div>
                            <button
                              onClick={() => removeExpenseItemRow(idx)}
                              style={S.removeLineBtn}
                            >
                              ✕
                            </button>
                          </div>
                          <div style={S.itemRowGrid}>
                            <div>
                              <label style={S.formLabelSm}>{t.qty}</label>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={row.qty || ""}
                                onChange={(e) =>
                                  updateExpenseItemRow(idx, {
                                    qty: e.target.value,
                                  })
                                }
                                style={S.inpSm}
                              />
                            </div>
                            <div>
                              <label style={S.formLabelSm}>
                                {t.unitPrice}
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={row.unitPrice || ""}
                                onChange={(e) =>
                                  updateExpenseItemRow(idx, {
                                    unitPrice: e.target.value,
                                  })
                                }
                                style={S.inpSm}
                              />
                            </div>
                            <div>
                              <label style={S.formLabelSm}>
                                {t.lineTotal}
                              </label>
                              <div style={S.lineTotalBox}>
                                Rs.
                                {fmtC(
                                  toNum(row.qty || 1) * toNum(row.unitPrice)
                                )}
                              </div>
                            </div>
                          </div>
                          {row.unit && (
                            <div
                              style={{
                                marginTop: 6,
                                fontSize: 11,
                                color: "#64748b",
                              }}
                            >
                              📏 {row.unit}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                <div style={S.itemsTotalBar}>
                  <span>📦 {t.itemsTotal}</span>
                  <span>Rs.{fmtC(expenseItemsTotal)}</span>
                </div>
              </div>

              {/* Receipt */}
              <div style={{ marginBottom: 16 }}>
                <label style={S.formLabel}>📷 {t.receipt}</label>
                <input
                  type="file"
                  accept="image/*"
                  ref={fileRef}
                  onChange={handleReceipt}
                  style={{ display: "none" }}
                />
                {formData.receipt ? (
                  <div style={{ position: "relative" }}>
                    <img
                      src={formData.receipt}
                      alt="Receipt"
                      style={{
                        width: "100%",
                        height: 140,
                        objectFit: "cover",
                        borderRadius: 10,
                        border: "2px solid #16a34a",
                      }}
                    />
                    <button
                      onClick={() =>
                        setFormData((p) => ({
                          ...p,
                          receipt: null,
                        }))
                      }
                      style={{
                        position: "absolute",
                        top: 6,
                        right: 6,
                        background: "rgba(239,68,68,.9)",
                        color: "white",
                        border: "none",
                        borderRadius: "50%",
                        width: 28,
                        height: 28,
                        fontSize: 14,
                        cursor: "pointer",
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => fileRef.current?.click()}
                    style={{
                      width: "100%",
                      padding: 14,
                      border: "2px dashed #cbd5e1",
                      borderRadius: 10,
                      background: "#f8fafc",
                      color: "#64748b",
                      cursor: "pointer",
                      fontWeight: 600,
                      fontSize: 14,
                    }}
                  >
                    📷 {t.attachReceipt}
                  </button>
                )}
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 12px",
                  marginBottom: 14,
                  borderRadius: 8,
                  background: "#f0f9ff",
                  border: "1px solid #bae6fd",
                  fontSize: 12,
                  color: "#0369a1",
                }}
              >
                🔗 {t.syncInfo}
              </div>

              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={resetForm} style={S.cancelBtn}>
                  {t.cancel}
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  style={{
                    ...S.saveBtn,
                    opacity: saving ? 0.6 : 1,
                  }}
                >
                  {saving
                    ? `⏳ ${t.saving}`
                    : editingId
                    ? `✅ ${t.update}`
                    : `💾 ${t.save}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Supplier Picker Modal */}
      {showSupplierModal && (
        <div style={S.overlay}>
          <div style={{ ...S.modal, maxWidth: 520 }}>
            <div
              style={{
                ...S.modalHead,
                background: "linear-gradient(135deg,#0f766e,#14b8a6)",
              }}
            >
              <h3 style={{ margin: 0, fontSize: 17 }}>
                👤 {t.supplierPicker}
              </h3>
              <button
                onClick={() => setShowSupplierModal(false)}
                style={S.closeBtn}
              >
                ✕
              </button>
            </div>
            <div style={S.modalBody}>
              <input
                value={supplierSearch}
                onChange={(e) => setSupplierSearch(e.target.value)}
                placeholder={t.supplierSearch}
                style={{ ...S.inpSm, marginBottom: 12 }}
              />
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  marginBottom: 12,
                }}
              >
                <button
                  onClick={() => setShowNewSupplierBox((p) => !p)}
                  style={S.smallAddBtn}
                >
                  ➕ {t.createSupplier}
                </button>
              </div>
              {showNewSupplierBox && (
                <div style={S.newSupplierBox}>
                  <div style={{ display: "grid", gap: 8 }}>
                    <input
                      value={newSupplier.name}
                      onChange={(e) =>
                        setNewSupplier((p) => ({
                          ...p,
                          name: e.target.value,
                        }))
                      }
                      placeholder={t.supplierName}
                      style={S.inpSm}
                    />
                    <input
                      value={newSupplier.companyName}
                      onChange={(e) =>
                        setNewSupplier((p) => ({
                          ...p,
                          companyName: e.target.value,
                        }))
                      }
                      placeholder={t.companyName}
                      style={S.inpSm}
                    />
                    <input
                      value={newSupplier.phone}
                      onChange={(e) =>
                        setNewSupplier((p) => ({
                          ...p,
                          phone: e.target.value,
                        }))
                      }
                      placeholder={t.phone}
                      style={S.inpSm}
                    />
                    <button
                      onClick={handleCreateSupplier}
                      disabled={creatingSupplier}
                      style={{
                        ...S.saveBtn,
                        flex: "unset",
                        opacity: creatingSupplier ? 0.7 : 1,
                      }}
                    >
                      {creatingSupplier
                        ? `⏳ ${t.saving}`
                        : `✅ ${t.saveSupplier}`}
                    </button>
                  </div>
                </div>
              )}
              <div
                style={{
                  maxHeight: "50vh",
                  overflowY: "auto",
                }}
              >
                {!supplierListFiltered.length ? (
                  <div style={S.emptyItemsBox}>
                    <div style={{ fontSize: 28 }}>👤</div>
                    <div
                      style={{
                        fontSize: 13,
                        color: "#64748b",
                      }}
                    >
                      {supplierSearch
                        ? t.noMatchingSuppliers
                        : t.noSuppliers}
                    </div>
                  </div>
                ) : (
                  supplierListFiltered.map((sup) => {
                    const isS = formData.expenseBySupplierId === sup.id;
                    return (
                      <button
                        key={sup.id}
                        onClick={() => handleSelectSupplier(sup)}
                        style={{
                          ...S.supplierRowBtn,
                          borderColor: isS ? "#14b8a6" : "#e2e8f0",
                          background: isS ? "#f0fdfa" : "white",
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontWeight: 700,
                              fontSize: 14,
                              color: "#0f172a",
                            }}
                          >
                            {sup.name}
                          </div>
                          {sup.companyName && (
                            <div
                              style={{
                                fontSize: 12,
                                color: "#64748b",
                              }}
                            >
                              {sup.companyName}
                            </div>
                          )}
                          {sup.phone && (
                            <div
                              style={{
                                fontSize: 11,
                                color: "#94a3b8",
                              }}
                            >
                              {sup.phone}
                            </div>
                          )}
                        </div>
                        {isS && (
                          <div
                            style={{
                              color: "#0f766e",
                              fontWeight: 800,
                            }}
                          >
                            ✓
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Receipt View */}
      {viewReceipt && (
        <div
          onClick={() => setViewReceipt(null)}
          style={S.receiptOverlay}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ position: "relative" }}
          >
            <img
              src={viewReceipt}
              alt="Receipt"
              style={{
                maxWidth: "92vw",
                maxHeight: "85vh",
                objectFit: "contain",
                borderRadius: 12,
              }}
            />
            <button
              onClick={() => setViewReceipt(null)}
              style={S.receiptClose}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {showCategoryModal && (
        <div style={S.overlay}>
          <div style={{ ...S.modal, maxWidth: 420 }}>
            <div
              style={{
                ...S.modalHead,
                background: "#f8fafc",
                color: "#1e293b",
              }}
            >
              <h3 style={{ margin: 0, fontSize: 17 }}>
                ⚙️ {t.manageCategories}
              </h3>
              <button
                onClick={() => setShowCategoryModal(false)}
                style={{
                  ...S.closeBtn,
                  color: "#64748b",
                  background: "#e2e8f0",
                }}
              >
                ✕
              </button>
            </div>
            <div style={S.modalBody}>
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  marginBottom: 16,
                }}
              >
                <input
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder={t.categoryName}
                  onKeyDown={(e) => e.key === "Enter" && handleAddCategory()}
                  style={{
                    flex: 1,
                    padding: 12,
                    borderRadius: 8,
                    border: "1px solid #e2e8f0",
                    fontSize: 14,
                    boxSizing: "border-box",
                  }}
                />
                <button
                  onClick={handleAddCategory}
                  style={{
                    padding: "12px 16px",
                    background: "#3b82f6",
                    color: "white",
                    border: "none",
                    borderRadius: 8,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  ➕
                </button>
              </div>
              <div
                style={{
                  maxHeight: "50vh",
                  overflowY: "auto",
                }}
              >
                {categories.map((cat, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "10px 4px",
                      borderBottom: "1px solid #f1f5f9",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 20 }}>{cat.icon}</span>
                      <span
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          color: "#334155",
                        }}
                      >
                        {cat.name}
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: "50%",
                          background: cat.color,
                        }}
                      />
                      {cat.isCustom && (
                        <button
                          onClick={() => handleDeleteCategory(cat.id)}
                          style={{
                            background: "#fef2f2",
                            color: "#dc2626",
                            border: "1px solid #fecaca",
                            borderRadius: 6,
                            padding: "4px 8px",
                            fontSize: 12,
                            cursor: "pointer",
                            fontWeight: 700,
                          }}
                        >
                          🗑️
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ExpenseManager;

/* ═══════════════════════════════════════════════════════════════
   STYLES
   ═══════════════════════════════════════════════════════════════ */
const S = {
  wrap: {
    maxWidth: 1200,
    margin: "0 auto",
    padding: "0 8px 100px",
    fontFamily:
      '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
    background: "#f8fafc",
    minHeight: "100vh",
  },
  loadingWrap: {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    height: "60vh",
  },
  spinner: {
    width: 44,
    height: 44,
    border: "4px solid #e2e8f0",
    borderTopColor: "#3b82f6",
    borderRadius: "50%",
    animation: "spin .8s linear infinite",
  },
  toast: {
    position: "fixed",
    top: 20,
    left: "50%",
    transform: "translateX(-50%)",
    background: "#1e293b",
    color: "#fff",
    padding: "12px 24px",
    borderRadius: 10,
    zIndex: 9999,
    fontSize: 15,
    fontWeight: 600,
    boxShadow: "0 8px 24px rgba(0,0,0,.2)",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 14,
    paddingBottom: 14,
    borderBottom: "1px solid #e2e8f0",
  },
  h1: { margin: 0, fontSize: 22, fontWeight: 700, color: "#1e293b" },
  sub: { margin: "3px 0 0", fontSize: 12, color: "#64748b" },
  tabGrp: {
    display: "flex",
    background: "#f1f5f9",
    borderRadius: 10,
    padding: 3,
  },
  tabBtn: {
    padding: "8px 16px",
    border: "none",
    borderRadius: 8,
    background: "transparent",
    color: "#64748b",
    fontWeight: 500,
    fontSize: 13,
    cursor: "pointer",
  },
  tabBtnOn: {
    background: "white",
    color: "#1e293b",
    fontWeight: 600,
    boxShadow: "0 1px 3px rgba(0,0,0,.1)",
  },
  icoBtn: {
    width: 38,
    height: 38,
    borderRadius: 8,
    border: "1px solid #e2e8f0",
    background: "white",
    fontSize: 16,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  addBtn: {
    padding: "10px 18px",
    borderRadius: 10,
    border: "none",
    background: "linear-gradient(135deg,#dc2626,#ef4444)",
    color: "white",
    fontWeight: 700,
    fontSize: 14,
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))",
    gap: 10,
    marginBottom: 14,
  },
  statCard: {
    padding: 16,
    borderRadius: 14,
    boxShadow: "0 2px 8px rgba(0,0,0,.08)",
  },
  filterSection: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    marginBottom: 10,
  },
  pillRow: { display: "flex", gap: 4, flexWrap: "wrap" },
  pill: {
    padding: "7px 14px",
    borderRadius: 20,
    border: "1px solid #e2e8f0",
    background: "white",
    color: "#64748b",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  pillOn: {
    borderColor: "#3b82f6",
    background: "#eff6ff",
    color: "#2563eb",
  },
  dateLbl: { fontSize: 11, color: "#64748b", fontWeight: 600 },
  dateInp: {
    padding: "8px 10px",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    fontSize: 13,
    outline: "none",
    width: 130,
  },
  filterBar: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
    alignItems: "center",
    padding: "10px 14px",
    background: "white",
    borderRadius: 10,
    border: "1px solid #e2e8f0",
  },
  srchWrap: { position: "relative", flex: 2, minWidth: 160 },
  srchIco: {
    position: "absolute",
    left: 10,
    top: "50%",
    transform: "translateY(-50%)",
    fontSize: 14,
    pointerEvents: "none",
  },
  srchInp: {
    width: "100%",
    padding: "9px 30px 9px 34px",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    fontSize: 14,
    outline: "none",
    boxSizing: "border-box",
    background: "#f8fafc",
  },
  srchClear: {
    position: "absolute",
    right: 8,
    top: "50%",
    transform: "translateY(-50%)",
    background: "none",
    border: "none",
    cursor: "pointer",
    fontSize: 14,
    color: "#94a3b8",
  },
  sel: {
    padding: "9px 10px",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    fontSize: 12,
    outline: "none",
    background: "#fff",
    cursor: "pointer",
    minWidth: 80,
  },
  clrBtn: {
    padding: "8px 12px",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    background: "#f8fafc",
    color: "#64748b",
    fontSize: 14,
    cursor: "pointer",
  },
  actRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  resCnt: { fontSize: 13, fontWeight: 600, color: "#475569" },
  expBtn: {
    padding: "8px 14px",
    borderRadius: 8,
    border: "1px solid #16a34a",
    background: "#f0fdf4",
    color: "#166534",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
  },
  prtBtn: {
    padding: "8px 14px",
    borderRadius: 8,
    border: "1px solid #6366f1",
    background: "#eef2ff",
    color: "#4338ca",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
  },
  card: {
    background: "white",
    borderRadius: 14,
    padding: 20,
    boxShadow: "0 1px 4px rgba(0,0,0,.06)",
    border: "1px solid #e2e8f0",
  },
  cardH: {
    margin: "0 0 14px 0",
    fontSize: 16,
    fontWeight: 700,
    color: "#1e293b",
  },
  barBgLg: {
    height: 8,
    background: "#f1f5f9",
    borderRadius: 4,
    overflow: "hidden",
  },
  expCard: {
    background: "white",
    borderRadius: 14,
    border: "1px solid #e2e8f0",
    borderLeft: "5px solid #94a3b8",
    overflow: "hidden",
    marginBottom: 8,
  },
  expTop: {
    padding: "14px 16px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
    cursor: "pointer",
  },
  catIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 20,
    flexShrink: 0,
  },
  expItemThumb: {
    width: 40,
    height: 40,
    borderRadius: 10,
    objectFit: "cover",
    border: "1px solid #e2e8f0",
    flexShrink: 0,
  },
  tag: {
    fontSize: 11,
    padding: "2px 8px",
    borderRadius: 6,
    background: "#f0fdf4",
    color: "#166534",
    fontWeight: 500,
  },
  tagMuted: { fontSize: 10, color: "#94a3b8" },
  expDetail: {
    padding: "12px 16px",
    background: "#f8fafc",
    borderTop: "1px solid #f1f5f9",
  },
  detailRow: {
    display: "flex",
    gap: 8,
    fontSize: 13,
    color: "#334155",
    marginBottom: 6,
    flexWrap: "wrap",
  },
  detailLabel: {
    fontWeight: 600,
    color: "#64748b",
    flexShrink: 0,
  },
  expandedItemRow: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    borderRadius: 10,
    background: "white",
    border: "1px solid #e2e8f0",
  },
  expandedItemImg: {
    width: 44,
    height: 44,
    borderRadius: 8,
    objectFit: "cover",
    border: "1px solid #e2e8f0",
    flexShrink: 0,
  },
  expQuickAct: {
    display: "flex",
    gap: 4,
    padding: "6px 16px 10px",
    justifyContent: "flex-end",
  },
  qBtn: {
    padding: "4px 10px",
    borderRadius: 6,
    border: "1px solid #e2e8f0",
    background: "white",
    cursor: "pointer",
    fontSize: 12,
  },
  actBtnBlue: {
    padding: "6px 12px",
    fontSize: 12,
    background: "#eff6ff",
    color: "#1e40af",
    border: "1px solid #bfdbfe",
    borderRadius: 8,
    cursor: "pointer",
    fontWeight: 600,
  },
  actBtnGreen: {
    padding: "6px 12px",
    fontSize: 12,
    background: "#f0fdf4",
    color: "#166534",
    border: "1px solid #bbf7d0",
    borderRadius: 8,
    cursor: "pointer",
    fontWeight: 600,
  },
  actBtnRed: {
    padding: "6px 12px",
    fontSize: 12,
    background: "#fef2f2",
    color: "#dc2626",
    border: "1px solid #fecaca",
    borderRadius: 8,
    cursor: "pointer",
    fontWeight: 600,
  },
  pgBar: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    gap: 16,
    padding: "12px 16px",
    background: "white",
    borderRadius: 10,
    border: "1px solid #e2e8f0",
    marginTop: 8,
  },
  pgBtn: {
    padding: "8px 16px",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    background: "white",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    color: "#475569",
  },
  empty: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: "60px 20px",
    background: "white",
    borderRadius: 14,
    border: "1px solid #e2e8f0",
  },
  clrBtn2: {
    marginTop: 16,
    padding: "10px 20px",
    borderRadius: 8,
    border: "1px solid #3b82f6",
    background: "#eff6ff",
    color: "#2563eb",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  },
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,.55)",
    backdropFilter: "blur(4px)",
    zIndex: 10000,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modal: {
    background: "white",
    borderRadius: 18,
    width: "100%",
    maxWidth: 720,
    maxHeight: "94vh",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    boxShadow: "0 20px 60px rgba(0,0,0,.2)",
  },
  modalHead: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 22px",
    background: "linear-gradient(135deg,#dc2626,#ef4444)",
    color: "white",
  },
  modalBody: { padding: 22, overflowY: "auto", flex: 1 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: "50%",
    background: "rgba(255,255,255,.2)",
    border: "none",
    fontSize: 18,
    cursor: "pointer",
    color: "white",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  formLabel: {
    display: "block",
    fontSize: 14,
    fontWeight: 700,
    color: "#334155",
    marginBottom: 6,
  },
  formLabelSm: {
    display: "block",
    fontSize: 12,
    fontWeight: 600,
    color: "#64748b",
    marginBottom: 3,
  },
  inp: {
    width: "100%",
    padding: 12,
    borderRadius: 10,
    border: "1px solid #e2e8f0",
    fontSize: 15,
    boxSizing: "border-box",
    background: "white",
    outline: "none",
  },
  inpSm: {
    width: "100%",
    padding: 10,
    borderRadius: 8,
    border: "1px solid #e2e8f0",
    fontSize: 14,
    boxSizing: "border-box",
    outline: "none",
  },
  amountInp: {
    width: "100%",
    padding: 16,
    borderRadius: 14,
    border: "2px solid #ef4444",
    fontSize: 28,
    fontWeight: 900,
    textAlign: "center",
    boxSizing: "border-box",
    color: "#dc2626",
    background: "#fef2f2",
    outline: "none",
  },
  cancelBtn: {
    flex: 1,
    padding: 14,
    background: "#f1f5f9",
    color: "#64748b",
    border: "none",
    borderRadius: 10,
    fontWeight: 700,
    fontSize: 15,
    cursor: "pointer",
  },
  saveBtn: {
    flex: 2,
    padding: 14,
    background: "linear-gradient(135deg,#dc2626,#ef4444)",
    color: "white",
    border: "none",
    borderRadius: 10,
    fontWeight: 900,
    fontSize: 16,
    cursor: "pointer",
  },
  receiptOverlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,.92)",
    zIndex: 10001,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  receiptClose: {
    position: "absolute",
    top: -14,
    right: -14,
    background: "#ef4444",
    color: "white",
    border: "3px solid white",
    borderRadius: "50%",
    width: 38,
    height: 38,
    fontSize: 18,
    cursor: "pointer",
    fontWeight: 700,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  helperLine: {
    fontSize: 11,
    color: "#64748b",
    marginTop: 6,
    marginBottom: 8,
    lineHeight: 1.4,
  },
  selectorBtn: {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 8,
    border: "1px solid #e2e8f0",
    background: "white",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    cursor: "pointer",
    fontSize: 14,
  },
  selectedChipRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
    marginTop: 8,
  },
  selectedChip: {
    padding: "6px 10px",
    borderRadius: 999,
    background: "#ecfeff",
    color: "#155e75",
    border: "1px solid #a5f3fc",
    fontSize: 12,
    fontWeight: 700,
  },
  miniGhostBtn: {
    padding: "6px 10px",
    borderRadius: 999,
    border: "1px solid #e2e8f0",
    background: "white",
    color: "#64748b",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
  },
  itemsSection: {
    marginBottom: 16,
    padding: 14,
    borderRadius: 12,
    background: "#fafafc",
    border: "1px solid #e2e8f0",
  },
  smallAddBtn: {
    padding: "8px 12px",
    borderRadius: 8,
    border: "1px solid #22c55e",
    background: "#f0fdf4",
    color: "#166534",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
  },
  emptyItemsBox: {
    padding: 18,
    borderRadius: 12,
    border: "1px dashed #cbd5e1",
    background: "white",
    textAlign: "center",
  },
  itemLineCard: {
    padding: 12,
    borderRadius: 12,
    background: "white",
    border: "1px solid #e2e8f0",
  },
  removeLineBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    border: "1px solid #fecaca",
    background: "#fef2f2",
    color: "#dc2626",
    cursor: "pointer",
    fontWeight: 700,
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 14,
  },
  itemRowGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    gap: 8,
  },
  lineTotalBox: {
    padding: 10,
    borderRadius: 8,
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
    fontWeight: 800,
    color: "#0f172a",
    textAlign: "right",
    fontSize: 13,
  },
  itemsTotalBar: {
    marginTop: 12,
    padding: "10px 12px",
    borderRadius: 10,
    background: "#fff7ed",
    border: "1px solid #fdba74",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    fontWeight: 800,
    color: "#9a3412",
  },
  newSupplierBox: {
    padding: 14,
    borderRadius: 12,
    background: "#f0fdfa",
    border: "1px solid #99f6e4",
    marginBottom: 12,
  },
  supplierRowBtn: {
    width: "100%",
    padding: "12px 14px",
    borderRadius: 12,
    border: "1px solid #e2e8f0",
    background: "white",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    textAlign: "left",
    cursor: "pointer",
    marginBottom: 8,
  },
  formItemPreviewImg: {
    width: 80,
    height: 60,
    borderRadius: 10,
    objectFit: "cover",
    border: "2px solid #e2e8f0",
  },
  selectedItemCard: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "8px 10px",
    borderRadius: 10,
    border: "2px solid #22c55e",
    background: "#f0fdf4",
  },
  selectedItemLeft: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  selectedItemImg: {
    width: 36,
    height: 36,
    borderRadius: 8,
    objectFit: "cover",
    border: "1px solid #e2e8f0",
    flexShrink: 0,
  },
  clearItemBtn: {
    width: 28,
    height: 28,
    borderRadius: "50%",
    border: "1px solid #fecaca",
    background: "#fef2f2",
    color: "#dc2626",
    cursor: "pointer",
    fontWeight: 700,
    fontSize: 12,
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  dropdownToggle: {
    position: "absolute",
    right: 10,
    top: "50%",
    transform: "translateY(-50%)",
    background: "none",
    border: "none",
    color: "#64748b",
    cursor: "pointer",
    fontSize: 12,
  },
  itemDropdown: {
    position: "absolute",
    top: "100%",
    left: 0,
    right: 0,
    zIndex: 100,
    background: "white",
    border: "2px solid #3b82f6",
    borderRadius: 12,
    boxShadow: "0 12px 36px rgba(0,0,0,.15)",
    maxHeight: 340,
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
  },
  itemDropdownSearch: {
    padding: 8,
    borderBottom: "1px solid #e2e8f0",
    background: "#f8fafc",
  },
  itemDropdownInput: {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    fontSize: 14,
    outline: "none",
    boxSizing: "border-box",
  },
  itemDropdownList: { overflowY: "auto", flex: 1, maxHeight: 280 },
  itemDropdownEmpty: {
    padding: 24,
    textAlign: "center",
    color: "#64748b",
    fontSize: 13,
  },
  itemDropdownRow: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    cursor: "pointer",
    borderBottom: "1px solid #f1f5f9",
    transition: "background .1s",
  },
  itemDropdownImg: {
    width: 40,
    height: 40,
    borderRadius: 8,
    objectFit: "cover",
    border: "1px solid #e2e8f0",
    flexShrink: 0,
  },
};
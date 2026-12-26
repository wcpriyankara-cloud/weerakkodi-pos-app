'use client';

// ═══════════════════════════════════════════════════════════════
// src/components/Suppliers.jsx
// v3.1 — Strict Multi-Tenant Data Isolation + Dual-Tier Architecture
// Free: 0% Firebase Quota (Dexie LocalDB + Master JSON via dexie-data-mutated)
// Pro & Super Admin (wcpriyankara@gmail.com): Live Cloud Sync
// ═══════════════════════════════════════════════════════════════

import React, {
  useState, useEffect, useRef, useCallback, useMemo, memo
} from "react";
import { useRouter } from "next/navigation";
import { db, auth } from "@/lib/firebase";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { db as dexieDb } from "@/lib/dexieDb";
import {
  collection, doc, setDoc, updateDoc, deleteDoc,
  getDocs, onSnapshot, query, where,
  serverTimestamp
} from "firebase/firestore";

// Safe reference to Dexie DB
const localDb = dexieDb;
const ensureDbOpen = async () => {
  try {
    if (localDb && typeof localDb.isOpen === "function" && !localDb.isOpen()) {
      await localDb.open();
    }
  } catch (err) {
    console.warn("Dexie open notice:", err);
  }
};

// Dispatch event for PC Hard Disk Master JSON auto-mirroring
const notifyDexieMutation = (table = "suppliers") => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("dexie-data-mutated", { detail: { table } }));
  }
};

// ═══════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════
const MAX_AMT = 10_000_000;
const PURCHASE_COLLECTIONS = ["purchases", "purchaseInvoices"];

const PAY_METHODS = [
  { value: "cash", label: "💵", si: "මුදල්", en: "Cash" },
  { value: "bank", label: "🏦", si: "බැංකු මාරු", en: "Bank Transfer" },
  { value: "cheque", label: "📝", si: "චෙක්පත", en: "Cheque" }
];

// ═══════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════
const getSupBal = (s) => {
  if (!s) return 0;
  if (s.currentBalance !== undefined && s.currentBalance !== null && !isNaN(Number(s.currentBalance))) {
    return Number(s.currentBalance);
  }
  if (s.balance !== undefined && s.balance !== null && !isNaN(Number(s.balance))) {
    return Number(s.balance);
  }
  if (s.openingBalance !== undefined && s.openingBalance !== null && !isNaN(Number(s.openingBalance))) {
    return Number(s.openingBalance);
  }
  return 0;
};

const getTS = (d) => {
  if (!d) return 0;
  if (d.updatedAt?.toDate) return d.updatedAt.toDate().getTime();
  if (d.createdAt?.toDate) return d.createdAt.toDate().getTime();
  if (typeof d.updatedAt === "string") return new Date(d.updatedAt).getTime();
  if (typeof d.createdAt === "string") return new Date(d.createdAt).getTime();
  return 0;
};

const valAmt = (v) => {
  const n = parseFloat(v);
  if (isNaN(n) || v === "") return "Invalid";
  if (n <= 0) return "> 0";
  if (n > MAX_AMT) return `Max Rs.${MAX_AMT.toLocaleString()}`;
  return null;
};

const fmtCur = (v) =>
  `Rs. ${(parseFloat(v) || 0).toLocaleString("en-LK", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  })}`;

// ═══════════════════════════════════════════════════════════
// REPAIR / RECALCULATE SUPPLIER DEBTS (STRICT USER & CLOUD GATED)
// ═══════════════════════════════════════════════════════════
const repairFromPurchaseInvoices = async (activeUid, activeEmail, isCloudEnabled) => {
  if (!activeUid) {
    alert("❌ කරුණාකර පළමුව Log වන්න.");
    return;
  }

  try {
    await ensureDbOpen();
    console.log("🔧 Recalculating supplier balances for user:", activeUid, "Cloud Sync:", isCloudEnabled);

    let allInvoices = [];

    // 1. Fetch strictly local user-scoped invoices
    for (const colName of PURCHASE_COLLECTIONS) {
      if (localDb && localDb[colName]) {
        try {
          const localInvs = await localDb[colName].toArray();
          const userScopedInvs = localInvs.filter((inv) => {
            if (!inv) return false;
            const rUid = String(inv.userId || inv.uid || "").trim();
            const rEmail = String(inv.userEmail || inv.email_owner || "").trim().toLowerCase();
            return rUid === activeUid || (activeEmail && rEmail === activeEmail);
          });
          allInvoices.push(...userScopedInvs);
        } catch (dexErr) {
          console.warn(`Local table read notice for ${colName}:`, dexErr);
        }
      }

      // 2. Only fetch from Firestore IF user is PRO / Super Admin
      if (isCloudEnabled && navigator.onLine && db) {
        try {
          const q = query(collection(db, colName), where("userId", "==", activeUid));
          const invSnap = await getDocs(q);
          invSnap.docs.forEach((d) => allInvoices.push({ id: d.id, ...d.data() }));
        } catch (e) {
          console.warn(`Firestore read warning for ${colName}:`, e);
        }
      }
    }

    const balMap = new Map();
    const seen = new Set();

    allInvoices.forEach((data) => {
      const invId = data.id || data.docId;
      if (seen.has(invId)) return;
      seen.add(invId);

      const sid = data.supplierId || data.supplier_id || "";
      if (!sid) return;

      const bal = parseFloat(data.balanceAmount ?? data.currentBalance ?? data.balance ?? 0);
      balMap.set(sid, (balMap.get(sid) || 0) + bal);
    });

    if (!localDb || !localDb.suppliers) {
      throw new Error("Local suppliers table is not available.");
    }

    const localSuppliers = await localDb.suppliers.toArray();
    const userSuppliers = localSuppliers.filter((s) => {
      if (!s) return false;
      const rUid = String(s.userId || s.uid || "").trim();
      const rEmail = String(s.userEmail || s.email_owner || "").trim().toLowerCase();
      return rUid === activeUid || (activeEmail && rEmail === activeEmail);
    });

    let fixed = 0;

    for (const sup of userSuppliers) {
      const sid = sup.id || sup.docId;
      const openBal = parseFloat(sup.openingBalance || 0);
      const invBal = Math.round((balMap.get(sid) || 0) * 100) / 100;
      const correct = Math.round((openBal + invBal) * 100) / 100;

      // Update Local Dexie DB
      await localDb.suppliers.update(sid, {
        balance: correct,
        currentBalance: correct,
        invoiceBalance: invBal,
        updatedAt: new Date().toISOString()
      });

      // Update Firestore ONLY for Cloud Users
      if (isCloudEnabled && navigator.onLine && db) {
        try {
          await updateDoc(doc(db, "suppliers", String(sid)), {
            balance: correct,
            currentBalance: correct,
            invoiceBalance: invBal,
            lastRepairAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          });
        } catch (e) {
          console.warn("Firestore supplier repair warning:", e);
        }
      }
      fixed++;
    }

    // Trigger local master JSON backup
    notifyDexieMutation("suppliers");

    alert(`✅ ඔබේ සැපයුම්කරුවන් ${fixed} දෙනෙකුගේ ණය මුදල් ගණනය කර සාර්ථකව යාවත්කාලීන කරන ලදී!`);
  } catch (err) {
    console.error("❌ Repair failed:", err);
    alert("❌ ගණනය කිරීමේ දෝෂයක් සිදු විය: " + err.message);
  }
};

// ═══════════════════════════════════════════════════════════
// TRANSLATIONS
// ═══════════════════════════════════════════════════════════
const TT = {
  si: {
    title: "🏭 සැපයුම්කරුවන්", newSup: "+ නව සැපයුම්කරු",
    search: "නම / දුරකථන සොයන්න...", creditOnly: "ණය ඇති අය පමණි",
    image: "පින්තූරය", name: "නම", mobile: "දුරකථන", address: "ලිපිනය",
    balance: "ශේෂය (ණය)", action: "ක්‍රියාව",
    noData: "සැපයුම්කරුවන් නොමැත", loading: "දත්ත ලබා ගනිමින්...",
    addSup: "සැපයුම්කරු එකතු කරන්න", editSup: "සංස්කරණය",
    supName: "නම *", company: "ආයතනයේ නම", phone: "දුරකථන අංකය",
    email: "ඊමේල්", city: "නගරය", addr: "ලිපිනය", openBal: "ආරම්භක ශේෂය (ණය)",
    save: "සුරකින්න", cancel: "අවලංගු", delete: "මකන්න",
    confirmDel: "මකා දැමීමට අවශ්‍යද?", total: "මුළු ණය මුදල",
    makePay: "මුදල් ගෙවීම", recvPay: "මුදල් ලබා ගැනීම",
    amtPay: "ගෙවන මුදල", amtRecv: "ලැබෙන මුදල",
    payMeth: "ගෙවීම් ක්‍රමය", payNow: "💸 ගෙවන්න", recvNow: "📥 ලබා ගන්න",
    payOK: "✅ ගෙවීම සාර්ථකයි!", recvOK: "✅ ලැබීම සාර්ථකයි!",
    errSave: "සුරැකීමේ දෝෂයක්", errDel: "මකාදැමීමේ දෝෂයක්",
    errPay: "ගෙවීමේ දෝෂයක්", errRecv: "ලැබීමේ දෝෂයක්",
    nameReq: "නම ඇතුළත් කිරීම අනිවාර්යයි",
    cloudOn: "🟢 Cloud Sync සක්‍රීයයි (Pro Plan)",
    localOn: "💻 Local Mode (Free Plan - 0% Firebase Quota)",
  },
  en: {
    title: "🏭 Suppliers", newSup: "+ New Supplier",
    search: "Search name / phone...", creditOnly: "Credit Only",
    image: "Image", name: "Name", mobile: "Mobile", address: "Address",
    balance: "Balance", action: "Action",
    noData: "No Suppliers", loading: "Loading...",
    addSup: "Add Supplier", editSup: "Edit Supplier",
    supName: "Name *", company: "Company", phone: "Phone",
    email: "Email", city: "City", addr: "Address", openBal: "Opening Balance",
    save: "Save", cancel: "Cancel", delete: "Delete",
    confirmDel: "Delete?", total: "Total Credit",
    makePay: "Make Payment", recvPay: "Receive Payment",
    amtPay: "Amount to Pay", amtRecv: "Amount to Receive",
    payMeth: "Payment Method", payNow: "💸 Pay Now", recvNow: "📥 Receive",
    payOK: "✅ Payment OK!", recvOK: "✅ Receipt OK!",
    errSave: "Save error", errDel: "Delete error",
    errPay: "Payment error", errRecv: "Receipt error",
    nameReq: "Name required",
    cloudOn: "🟢 Cloud Sync Active (Pro Plan)",
    localOn: "💻 Local Mode (Free Plan - 0% Firebase Quota)",
  }
};

// ═══════════════════════════════════════════════════════════
// HOOKS
// ═══════════════════════════════════════════════════════════
function useLanguage(externalLang) {
  const [lang, setLang] = useState(externalLang || 'si');

  useEffect(() => {
    if (externalLang) { setLang(externalLang); return; }
    try {
      const saved = localStorage.getItem('language');
      if (saved === 'en' || saved === 'si') setLang(saved);
    } catch {}

    const handleLangEvent = (e) => {
      const nl = e.detail || 'si';
      if (nl === 'en' || nl === 'si') setLang(nl);
    };

    window.addEventListener('app-language-change', handleLangEvent);
    return () => window.removeEventListener('app-language-change', handleLangEvent);
  }, [externalLang]);

  const t = useMemo(() => TT[lang] || TT.si, [lang]);
  return { lang, t };
}

function useToast() {
  const [toast, setToast] = useState(null);
  const show = useCallback((msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }, []);
  const hide = useCallback(() => setToast(null), []);
  return { toast, show, hide };
}

// 🛡️ STRICT USER-SCOPED & DUAL-STORAGE SUPPLIERS HOOK
function useSuppliers(activeUid, activeEmail, isCloudEnabled) {
  const [suppliers, setSup] = useState([]);
  const [loading, setL] = useState(true);

  const fetchSuppliers = useCallback(async () => {
    if (!activeUid) {
      setSup([]);
      setL(false);
      return;
    }

    try {
      await ensureDbOpen();

      // 1. Local Dexie DB query (strictly user-isolated)
      let userLocal = [];
      if (localDb && localDb.suppliers) {
        const localData = await localDb.suppliers.toArray();
        userLocal = localData.filter((s) => {
          if (!s) return false;
          const rUid = String(s.userId || s.uid || "").trim();
          const rEmail = String(s.userEmail || s.email_owner || "").trim().toLowerCase();
          return rUid === activeUid || (activeEmail && rEmail === activeEmail);
        });
      }

      setSup(userLocal.sort((a, b) => getTS(b) - getTS(a)));
      setL(false);

      // 2. Free Users Bypass: NEVER connect Firestore snapshot (0% Quota)
      if (!isCloudEnabled) {
        return;
      }

      // 3. Pro / Super Admin Only: Connect Firestore live listener
      if (navigator.onLine && db) {
        const q = query(collection(db, "suppliers"), where("userId", "==", activeUid));
        const unsubscribe = onSnapshot(
          q,
          (snap) => {
            const cloudData = snap.docs.map((d) => ({
              id: d.id,
              docId: d.id,
              ...d.data()
            }));

            // Strictly verify tenant isolation
            const filteredCloud = cloudData.filter(
              (c) => String(c.userId || c.uid).trim() === activeUid
            );

            setSup(filteredCloud.sort((a, b) => getTS(b) - getTS(a)));
            if (localDb && localDb.suppliers) {
              localDb.suppliers.bulkPut(filteredCloud).catch(() => {});
            }
          },
          (err) => {
            console.warn("Firestore suppliers snapshot notice:", err);
          }
        );
        return unsubscribe;
      }
    } catch (e) {
      console.warn("Suppliers load notice:", e);
      setL(false);
    }
  }, [activeUid, activeEmail, isCloudEnabled]);

  useEffect(() => {
    let unsub;
    fetchSuppliers().then((cleanup) => {
      unsub = cleanup;
    });
    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, [fetchSuppliers]);

  return { suppliers, loading, refresh: fetchSuppliers };
}

// ═══════════════════════════════════════════════════════════
// SUB COMPONENTS
// ═══════════════════════════════════════════════════════════
const Toast = memo(({ toast, onClose }) => {
  if (!toast) return null;
  return (
    <div
      style={{
        position: "fixed", top: 20, right: 20, zIndex: 9999,
        padding: "14px 24px", borderRadius: 12, color: "white",
        fontWeight: 700, fontSize: 14, maxWidth: 350,
        boxShadow: "0 8px 24px rgba(0,0,0,.15)",
        background: toast.type === "success"
          ? "linear-gradient(135deg,#10b981,#059669)"
          : "linear-gradient(135deg,#ef4444,#dc2626)",
        cursor: "pointer", display: "flex", alignItems: "center", gap: 10
      }}
      onClick={onClose}
    >
      <span style={{ flex: 1 }}>{toast.msg}</span>
      <span>✕</span>
    </div>
  );
});

const PayModal = memo(({ show, type, supplier, onClose, onConfirm, busy, t }) => {
  const [amt, setAmt] = useState("");
  const [meth, setMeth] = useState("cash");
  const [ref, setRef] = useState("");
  const [aErr, setAErr] = useState("");

  useEffect(() => {
    if (show) { setAmt(""); setMeth("cash"); setRef(""); setAErr(""); }
  }, [show]);

  if (!show || !supplier) return null;
  const curBal = getSupBal(supplier);
  const isPay = type === "pay";
  const hc = isPay ? "#16a34a" : "#3b82f6";

  const confirm = () => {
    const e = valAmt(amt);
    if (e) { setAErr(e); return; }
    onConfirm({
      amount: parseFloat(amt), method: meth, reference: ref
    });
  };

  return (
    <div style={SS.overlay} onClick={busy ? undefined : onClose}>
      <div style={{ ...SS.modal, maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ ...SS.mHead, background: hc }}>
          <h3 style={{ margin: 0 }}>{isPay ? "💸" : "📥"} {isPay ? t.makePay : t.recvPay}</h3>
          <button onClick={onClose} disabled={busy} style={SS.closeBtn}>✕</button>
        </div>
        <div style={{ padding: 20 }}>
          <div style={{ background: "#f8fafc", borderRadius: 10, padding: 14, marginBottom: 18, border: "1px solid #e2e8f0" }}>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{supplier.name}</div>
            <div style={{ marginTop: 8, display: "flex", justifyContent: "space-between" }}>
              <span style={{ fontSize: 13, color: "#64748b" }}>{t.balance}:</span>
              <span style={{ fontWeight: 800, fontSize: 18, color: curBal > 0 ? "#dc2626" : "#16a34a" }}>
                {fmtCur(curBal)}
              </span>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={SS.lbl}>{isPay ? t.amtPay : t.amtRecv} (Rs.) *</label>
            <input
              type="number"
              step="0.01"
              style={{ ...SS.inp, width: "100%", fontSize: 22, fontWeight: 800, color: hc }}
              value={amt}
              onChange={(e) => setAmt(e.target.value)}
              placeholder="0.00"
              autoFocus
              disabled={busy}
            />
            {aErr && <p style={SS.err}>{aErr}</p>}
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={SS.lbl}>{t.payMeth}</label>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
              {PAY_METHODS.map((pm) => (
                <button
                  key={pm.value}
                  type="button"
                  onClick={() => setMeth(pm.value)}
                  style={{
                    padding: 10, borderRadius: 8,
                    border: meth === pm.value ? "2px solid #2563eb" : "1px solid #cbd5e1",
                    background: meth === pm.value ? "#eff6ff" : "white",
                    cursor: "pointer", fontWeight: meth === pm.value ? 700 : 500
                  }}
                >
                  {pm.label} {t[pm.value] || pm.en}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={confirm}
            disabled={busy || !amt}
            style={{
              width: "100%", padding: 14, background: hc, color: "white",
              border: "none", borderRadius: 10, fontWeight: "bold", fontSize: 16,
              cursor: busy || !amt ? "not-allowed" : "pointer", opacity: busy || !amt ? 0.6 : 1
            }}
          >
            {busy ? t.loading : isPay ? t.payNow : t.recvNow}
          </button>
        </div>
      </div>
    </div>
  );
});

const SupRow = memo(({ sup, idx, t, onNav, onRecv, onPay, onEdit, onDel }) => {
  const bal = getSupBal(sup);
  return (
    <tr style={{ backgroundColor: idx % 2 === 0 ? "white" : "#faf5ff" }}>
      <td style={SS.td}>{idx + 1}</td>
      <td style={SS.td}>
        <div style={SS.avatar}>{sup.name?.[0]?.toUpperCase() ?? "?"}</div>
      </td>
      <td style={SS.td}>
        <div onClick={() => onNav(sup.id)} style={{ fontWeight: 600, color: "#7c3aed", cursor: "pointer" }}>
          {sup.name}
        </div>
        {sup.companyName && <div style={{ fontSize: 11, color: "#64748b" }}>{sup.companyName}</div>}
      </td>
      <td style={SS.td}>{sup.phone || "-"}</td>
      <td style={SS.td}>{sup.city || sup.address || "-"}</td>
      <td style={{ ...SS.td, textAlign: "right", fontWeight: "bold", color: bal > 0 ? "#dc2626" : "#16a34a" }}>
        {fmtCur(bal)}
      </td>
      <td style={{ ...SS.td, textAlign: "center" }}>
        <button title={t.recvPay} onClick={() => onRecv(sup)} style={{ ...SS.aBtn, background: "#dbeafe" }}>📥</button>
        <button title={t.makePay} onClick={() => onPay(sup)} style={{ ...SS.aBtn, background: "#dcfce7" }}>💸</button>
        <button title={t.editSup} onClick={() => onEdit(sup)} style={SS.aBtn}>✏️</button>
        <button title={t.delete} onClick={() => onDel(sup.id)} style={{ ...SS.aBtn, background: "#fef2f2", color: "red" }}>🗑️</button>
      </td>
    </tr>
  );
});

// ═══════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════
export default function Suppliers({ lang: externalLang, user: propUser, planStatus: propPlanStatus }) {
  const router = useRouter();
  const { t } = useLanguage(externalLang);
  const { toast, show: showToast, hide: hideToast } = useToast();

  // 🛡️ USER AUTH & CLOUD STATUS (NO NON-EXISTENT CONTEXTS)
  const [firebaseUser, setFirebaseUser] = useState(propUser || null);
  const [authChecking, setAuthChecking] = useState(!propUser);
  const [isCloudEnabled, setIsCloudEnabled] = useState(false);

  useEffect(() => {
    const activeAuth = auth || getAuth();
    const unsub = onAuthStateChanged(activeAuth, (u) => {
      setFirebaseUser(u);
      setAuthChecking(false);

      if (u) {
        const email = (u.email || "").trim().toLowerCase();
        const isSuper = email === "wcpriyankara@gmail.com";

        let hasPro = false;
        if (propPlanStatus?.isCloudEnabled) {
          hasPro = true;
        } else {
          try {
            const savedPlan = localStorage.getItem("user_plan") || localStorage.getItem("pos_plan") || localStorage.getItem("planStatus");
            if (savedPlan) {
              const parsed = typeof savedPlan === "string" && savedPlan.startsWith("{") ? JSON.parse(savedPlan) : savedPlan;
              hasPro = Boolean(parsed?.isCloudEnabled || parsed === "pro" || parsed === "PRO");
            }
          } catch {}
        }
        setIsCloudEnabled(isSuper || hasPro);
      } else {
        setIsCloudEnabled(false);
      }
    });
    return () => unsub();
  }, [propPlanStatus]);

  const currentUser = propUser || firebaseUser;
  const activeUid = currentUser?.uid || "";
  const activeEmail = (currentUser?.email || "").trim().toLowerCase();

  // Load suppliers strictly scoped to activeUid
  const { suppliers, loading, refresh } = useSuppliers(activeUid, activeEmail, isCloudEnabled);

  const [srch, setSrch] = useState("");
  const [credOnly, setCredOnly] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [payMod, setPayMod] = useState({ show: false, type: "pay", sup: null });
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    id: null,
    name: "",
    companyName: "",
    phone: "",
    email: "",
    address: "",
    city: "",
    openingBalance: ""
  });

  const filtered = useMemo(() => {
    const lo = srch.toLowerCase().trim();
    return suppliers.filter((s) => {
      const m = (s.name || "").toLowerCase().includes(lo) || (s.phone || "").includes(srch.trim());
      return m && (!credOnly || getSupBal(s) > 0);
    });
  }, [suppliers, srch, credOnly]);

  const totalBal = useMemo(() => filtered.reduce((s, sup) => s + getSupBal(sup), 0), [filtered]);

  const openForm = useCallback((sup = null) => {
    if (sup) {
      setForm({ ...sup, openingBalance: sup.openingBalance ?? "" });
      setIsEdit(true);
    } else {
      setForm({
        id: null,
        name: "",
        companyName: "",
        phone: "",
        email: "",
        address: "",
        city: "",
        openingBalance: ""
      });
      setIsEdit(false);
    }
    setShowForm(true);
  }, []);

  // 🛡️ SAVE (DEXIE LOCAL + GATED CLOUD SYNC + AUTO MASTER BACKUP)
  const doSave = useCallback(async (e) => {
    e?.preventDefault();
    if (!activeUid) {
      alert("පළමුව Log වන්න!");
      return;
    }
    if (!form.name.trim()) {
      alert(t.nameReq);
      return;
    }

    try {
      await ensureDbOpen();
      const now = new Date().toISOString();
      const supId = form.id || `sup_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      const ob = parseFloat(form.openingBalance) || 0;

      const supPayload = {
        id: supId,
        docId: supId,
        userId: activeUid,
        uid: activeUid,
        userEmail: activeEmail,
        name: form.name.trim(),
        companyName: form.companyName?.trim() || "",
        phone: form.phone?.trim() || "",
        email: form.email?.trim() || "",
        address: form.address?.trim() || "",
        city: form.city?.trim() || "",
        openingBalance: ob,
        balance: isEdit ? (form.balance ?? ob) : ob,
        currentBalance: isEdit ? (form.currentBalance ?? form.balance ?? ob) : ob,
        updatedAt: now,
        createdAt: isEdit ? (form.createdAt || now) : now,
        synced: isCloudEnabled,
        _isPendingSync: !isCloudEnabled
      };

      // 1. Save to Local Dexie DB
      if (localDb && localDb.suppliers) {
        await localDb.suppliers.put(supPayload);
      }

      // 2. Trigger PC Hard Disk Master JSON auto-mirroring
      notifyDexieMutation("suppliers");

      // 3. Save to Firestore ONLY if Cloud Sync is Enabled (Pro / Super Admin)
      if (isCloudEnabled && navigator.onLine && db) {
        try {
          await setDoc(doc(db, "suppliers", supId), supPayload, { merge: true });
        } catch (e) {
          console.warn("Firestore save notice:", e);
        }
      }

      showToast(t.save + " ✅");
      setShowForm(false);
      refresh();
    } catch (err) {
      showToast(t.errSave + ": " + err.message, "error");
    }
  }, [form, isEdit, activeUid, activeEmail, isCloudEnabled, t, showToast, refresh]);

  // 🛡️ HANDLE PAYMENTS / RECEIPTS (DUAL-STORAGE SAFE)
  const handlePay = useCallback(async ({ amount }) => {
    const { type, sup } = payMod;
    if (!sup || busy || !activeUid) return;
    setBusy(true);
    const isPay = type === "pay";

    try {
      await ensureDbOpen();
      const nowIso = new Date().toISOString();
      const cur = getSupBal(sup);
      const newB = isPay ? cur - amount : cur + amount;

      // 1. Update Local Dexie DB
      if (localDb && localDb.suppliers) {
        await localDb.suppliers.update(sup.id, {
          balance: newB,
          currentBalance: newB,
          updatedAt: nowIso,
          synced: isCloudEnabled,
          _isPendingSync: !isCloudEnabled
        });
      }

      // 2. Trigger Hard Disk Master JSON update
      notifyDexieMutation("suppliers");

      // 3. Update Firestore ONLY for Pro / Super Admin
      if (isCloudEnabled && navigator.onLine && db) {
        try {
          await updateDoc(doc(db, "suppliers", String(sup.id)), {
            balance: newB,
            currentBalance: newB,
            updatedAt: serverTimestamp()
          });
        } catch (e) {
          console.warn("Firestore supplier pay update notice:", e);
        }
      }

      showToast(isPay ? t.payOK : t.recvOK);
      setPayMod({ show: false, type: "pay", sup: null });
      refresh();
    } catch (err) {
      showToast((isPay ? t.errPay : t.errRecv) + ": " + err.message, "error");
    } finally {
      setBusy(false);
    }
  }, [payMod, busy, activeUid, isCloudEnabled, t, showToast, refresh]);

  if (authChecking) {
    return <div style={{ padding: 40, textAlign: "center" }}>⏳ Authenticating...</div>;
  }

  if (!activeUid) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: "#ef4444" }}>
        ⚠️ මෙම පිටුව බැලීමට කරුණාකර Log වන්න (Please Login).
      </div>
    );
  }

  return (
    <div style={SS.wrap}>
      <Toast toast={toast} onClose={hideToast} />

      {/* Cloud Status Banner */}
      <div style={{
        marginBottom: 16,
        padding: "8px 16px",
        borderRadius: 8,
        fontSize: 12,
        fontWeight: 700,
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        background: isCloudEnabled ? "#ecfdf5" : "#f1f5f9",
        color: isCloudEnabled ? "#065f46" : "#475569",
        border: isCloudEnabled ? "1px solid #a7f3d0" : "1px solid #cbd5e1"
      }}>
        {isCloudEnabled ? t.cloudOn : t.localOn}
      </div>

      <div style={SS.header}>
        <div>
          <h1 style={SS.title}>{t.title}</h1>
          <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
            එකතුව: {suppliers.length} | ණය ඇති අය: {suppliers.filter((s) => getSupBal(s) > 0).length}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={() => repairFromPurchaseInvoices(activeUid, activeEmail, isCloudEnabled)}
            style={{
              background: "linear-gradient(135deg,#f59e0b,#d97706)",
              color: "white",
              padding: "10px 14px",
              border: "none",
              borderRadius: 10,
              cursor: "pointer",
              fontWeight: "bold",
              fontSize: 13
            }}
          >
            🔄 Recalculate Balances
          </button>
          <button onClick={() => openForm()} style={SS.addBtn}>{t.newSup}</button>
        </div>
      </div>

      <div style={SS.fBar}>
        <input
          type="text"
          placeholder={t.search}
          style={SS.sInp}
          value={srch}
          onChange={(e) => setSrch(e.target.value)}
        />
        <label style={SS.chk}>
          <input
            type="checkbox"
            checked={credOnly}
            onChange={(e) => setCredOnly(e.target.checked)}
          />
          <span>{t.creditOnly}</span>
        </label>
        <div style={SS.totBox}>
          <span style={{ color: "#64748b", fontSize: 12 }}>{t.total}:</span>
          <span style={{ fontWeight: "bold", fontSize: 18, color: totalBal > 0 ? "#dc2626" : "#16a34a" }}>
            {fmtCur(totalBal)}
          </span>
        </div>
      </div>

      <div style={SS.tWrap}>
        <table style={SS.table}>
          <thead>
            <tr>
              <th style={{ ...SS.th, width: 40 }}>#</th>
              <th style={{ ...SS.th, width: 50 }}>{t.image}</th>
              <th style={SS.th}>{t.name}</th>
              <th style={SS.th}>{t.mobile}</th>
              <th style={SS.th}>{t.address}</th>
              <th style={{ ...SS.th, textAlign: "right" }}>{t.balance}</th>
              <th style={{ ...SS.th, textAlign: "center" }}>{t.action}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="7" style={{ ...SS.td, textAlign: "center", padding: 30 }}>⏳ {t.loading}</td></tr>
            ) : !filtered.length ? (
              <tr><td colSpan="7" style={{ ...SS.td, textAlign: "center", padding: 30, color: "#94a3b8" }}>{t.noData}</td></tr>
            ) : filtered.map((sup, i) => (
              <SupRow
                key={sup.id || i}
                sup={sup}
                idx={i}
                t={t}
                onNav={(id) => router.push(`/suppliers/${id}`)}
                onRecv={(s) => setPayMod({ show: true, type: "receive", sup: s })}
                onPay={(s) => setPayMod({ show: true, type: "pay", sup: s })}
                onEdit={openForm}
                onDel={async (id) => {
                  if (confirm(t.confirmDel)) {
                    // Local delete
                    if (localDb && localDb.suppliers) {
                      await localDb.suppliers.delete(id);
                    }
                    notifyDexieMutation("suppliers");

                    // Cloud delete only if enabled
                    if (isCloudEnabled && navigator.onLine && db) {
                      await deleteDoc(doc(db, "suppliers", String(id))).catch(() => {});
                    }
                    refresh();
                  }
                }}
              />
            ))}
          </tbody>
        </table>
      </div>

      <PayModal
        show={payMod.show}
        type={payMod.type}
        supplier={payMod.sup}
        onClose={() => setPayMod({ show: false, type: "pay", sup: null })}
        onConfirm={handlePay}
        busy={busy}
        t={t}
      />

      {showForm && (
        <div style={SS.overlay} onClick={() => setShowForm(false)}>
          <div style={SS.modal} onClick={(e) => e.stopPropagation()}>
            <div style={SS.mHead}><h3 style={{ margin: 0 }}>{isEdit ? t.editSup : t.addSup}</h3></div>
            <div style={{ padding: 20 }}>
              <label style={SS.lbl}>{t.supName}</label>
              <input
                style={{ ...SS.inp, width: "100%", marginBottom: 10 }}
                placeholder={t.supName}
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                autoFocus
              />

              <label style={SS.lbl}>{t.phone}</label>
              <input
                style={{ ...SS.inp, width: "100%", marginBottom: 10 }}
                placeholder={t.phone}
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              />

              <label style={SS.lbl}>{t.company}</label>
              <input
                style={{ ...SS.inp, width: "100%", marginBottom: 10 }}
                placeholder={t.company}
                value={form.companyName}
                onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
              />

              <label style={SS.lbl}>{t.addr}</label>
              <input
                style={{ ...SS.inp, width: "100%", marginBottom: 10 }}
                placeholder={t.addr}
                value={form.address}
                onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
              />

              {!isEdit && (
                <>
                  <label style={SS.lbl}>{t.openBal}</label>
                  <input
                    style={{ ...SS.inp, width: "100%", marginBottom: 10 }}
                    type="number"
                    placeholder={t.openBal}
                    value={form.openingBalance}
                    onChange={(e) => setForm((p) => ({ ...p, openingBalance: e.target.value }))}
                  />
                </>
              )}
            </div>
            <div style={SS.mFoot}>
              <button onClick={() => setShowForm(false)} style={SS.canBtn}>{t.cancel}</button>
              <button onClick={doSave} style={SS.saveBtn}>{t.save}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
// STYLES
// ═══════════════════════════════════════════════════════════
const SS = {
  wrap: { padding: 20, backgroundColor: "#f5f3ff", minHeight: "100vh", fontFamily: "sans-serif" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 },
  title: { fontSize: 24, fontWeight: "bold", color: "#1e293b", margin: 0 },
  addBtn: { background: "#7c3aed", color: "white", padding: "10px 20px", border: "none", borderRadius: 10, cursor: "pointer", fontWeight: "bold" },
  fBar: { background: "white", padding: 15, borderRadius: 12, marginBottom: 20, display: "flex", gap: 15, alignItems: "center", flexWrap: "wrap" },
  sInp: { flex: 1, minWidth: 200, padding: 10, borderRadius: 8, border: "1px solid #e2e8f0", outline: "none" },
  chk: { display: "flex", alignItems: "center", gap: 6, fontSize: 14, cursor: "pointer" },
  totBox: { background: "#faf5ff", padding: "8px 16px", borderRadius: 8, border: "1px solid #e9d5ff" },
  tWrap: { background: "white", borderRadius: 12, overflow: "hidden", boxShadow: "0 2px 10px rgba(0,0,0,.05)" },
  table: { width: "100%", borderCollapse: "collapse" },
  th: { padding: "12px 14px", textAlign: "left", background: "#7c3aed", color: "white", fontSize: 13, fontWeight: 600 },
  td: { padding: "10px 14px", borderBottom: "1px solid #f1f5f9", fontSize: 14, color: "#334155" },
  avatar: { width: 36, height: 36, borderRadius: "50%", background: "#7c3aed", color: "white", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "bold" },
  aBtn: { border: "1px solid #e2e8f0", background: "white", borderRadius: 6, padding: "5px 8px", margin: "0 2px", cursor: "pointer" },
  overlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", display: "flex", justifyContent: "center", alignItems: "center", zIndex: 2000 },
  modal: { background: "white", borderRadius: 16, width: "100%", maxWidth: 450, overflow: "hidden" },
  mHead: { padding: "15px 20px", background: "#7c3aed", color: "white" },
  mFoot: { padding: "15px 20px", background: "#f8fafc", display: "flex", justifyContent: "flex-end", gap: 10 },
  closeBtn: { background: "rgba(255,255,255,.2)", border: "none", color: "white", borderRadius: "50%", width: 28, height: 28, cursor: "pointer" },
  canBtn: { padding: "10px 20px", border: "1px solid #e2e8f0", background: "white", borderRadius: 8, cursor: "pointer" },
  saveBtn: { padding: "10px 20px", border: "none", background: "#7c3aed", color: "white", borderRadius: 8, cursor: "pointer", fontWeight: "bold" },
  inp: { padding: 10, borderRadius: 8, border: "1px solid #e2e8f0", outline: "none", boxSizing: "border-box" },
  lbl: { display: "block", fontSize: 12, fontWeight: 600, marginBottom: 5 },
  err: { margin: "4px 0 0", fontSize: 11, color: "#ef4444" },
};
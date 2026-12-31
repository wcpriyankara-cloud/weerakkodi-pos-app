'use client';

// components/production/BillModal.jsx
// ✅ Dual-Tier Architecture: Free (0% Firebase Quota, Dexie + Hard Disk Master JSON) vs Pro (Firebase Cloud Sync)
// ✅ Routes all bill and voucher printing through InvoiceOutputManager with isolated iframe rendering
// ✅ Eliminates viewport bleed & dark backdrop artifacts during printing
// ✅ Multi-Tenant Isolation by cleanUid (Dexie + Firestore)
// ✅ Local PC Hard Disk Storage & Auto-mirroring trigger via 'dexie-data-mutated' event

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  collection,
  getDocs,
  updateDoc,
  doc,
  query,
  where,
  Timestamp,
  increment,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Printer,
  FileText,
  MessageSquare,
  Share2,
  Copy,
  Check,
  X,
  CreditCard,
  Building2,
  Phone,
  MapPin,
  Calendar,
  Car,
  User,
  ExternalLink,
  Loader2,
  DollarSign,
  Receipt,
  Layers
} from 'lucide-react';
import { db, auth } from '@/firebaseConfig';
import { db as localDb } from '@/lib/dexieDb';
import { T } from './translations';
import { S } from './styles';
import { PAY_OPTIONS } from './constants';
import { nn, fmt, genInvoice, getPortalLink, displayPhone, formatPhoneWA } from './utils';
import { syncIncome } from './cashSync';
import { buildReceiptText } from './receiptBuilders';
import InvoiceOutputManager from '@/components/InvoiceOutputManager';

const SUPER_ADMIN_EMAIL = 'wcpriyankara@gmail.com';

// Helper: Dexie table safe getter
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

// Helper: Trigger Hard Disk master JSON auto-mirroring
const notifyDexieMutated = (tableName, detail = {}) => {
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('dexie-data-mutated', {
          detail: { table: tableName, timestamp: Date.now(), ...detail },
        })
      );
    } catch (err) {
      console.warn('[BillModal] Failed to dispatch dexie-data-mutated:', err);
    }
  }
};

export default function BillModal({
  show,
  onClose,
  billData,
  lang = 'si',
  onPaymentSaved,
  uid,
  invSettings,
  user: propUser,
  userProfile: propUserProfile,
  isPro: propIsPro,
}) {
  const t = T[lang] || T.si;

  // Authentication & Tier Detection
  const activeUser = propUser || auth?.currentUser || null;
  const activeProfile = propUserProfile || null;

  const checkIsProUser = (u, p) => {
    if (propIsPro !== undefined && propIsPro !== null) return Boolean(propIsPro);
    const email = (u?.email || p?.email || '').toLowerCase().trim();
    if (email === SUPER_ADMIN_EMAIL.toLowerCase()) return true;
    if (p?.role === 'super_admin' || u?.role === 'super_admin') return true;
    if (p?.isPro === true || u?.isPro === true) return true;
    const plan = (p?.subscriptionPlan || p?.plan || u?.subscriptionPlan || '').toLowerCase();
    return plan === 'pro' || plan === 'premium' || plan === 'lifetime';
  };

  const isPro = checkIsProUser(activeUser, activeProfile);
  const cleanUid = (uid || activeUser?.uid || 'default_tenant').trim();

  const [payments, setPayments] = useState([{ method: 'cash', amount: '' }]);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [custData, setCustData] = useState(null);
  const [accountLinkCopied, setAccountLinkCopied] = useState(false);
  const [showFullOutputManager, setShowFullOutputManager] = useState(false);
  const [defaultPrintFormat, setDefaultPrintFormat] = useState('thermal80');

  // Load customer information (Dexie for Free tier / Firestore for Pro tier)
  useEffect(() => {
    if (!show || !billData) return;
    setDone(false);
    setSaving(false);
    setAccountLinkCopied(false);
    setShowFullOutputManager(false);

    const initialAmount = billData.balanceDue !== undefined 
      ? String(billData.balanceDue)
      : String(billData.grandTotal || billData.totalAmount || '');
    setPayments([{ method: billData.paymentMethod || 'cash', amount: initialAmount }]);
    setCustData(null);

    if (!cleanUid || !billData.customerName) return;

    let isMounted = true;

    const fetchCustomer = async () => {
      const searchName = String(billData.customerName).trim().toLowerCase();

      // 1. Read from local Dexie IndexedDB (0% Firebase Quota)
      try {
        const custTable = getDexieTable(localDb, 'customers');
        if (custTable) {
          const allCustomers = await custTable.toArray();
          const matched = allCustomers.find((c) => {
            const isUserRecord = !c.uid && !c.userId ? true : c.uid === cleanUid || c.userId === cleanUid;
            return isUserRecord && String(c.name || '').trim().toLowerCase() === searchName;
          });

          if (matched && isMounted) {
            setCustData(matched);
            if (!isPro) return;
          }
        }
      } catch (err) {
        console.warn('[BillModal] Dexie customer lookup error:', err);
      }

      // 2. Cloud lookup for Pro Tier
      if (isPro) {
        try {
          const q = query(
            collection(db, 'customers'),
            where('uid', '==', cleanUid),
            where('name', '==', billData.customerName)
          );
          const snap = await getDocs(q);
          if (!snap.empty && isMounted) {
            const cloudCust = { id: snap.docs[0].id, ...snap.docs[0].data() };
            setCustData(cloudCust);

            try {
              const custTable = getDexieTable(localDb, 'customers');
              if (custTable) {
                await custTable.put(cloudCust);
              }
            } catch {}
          }
        } catch (cloudErr) {
          console.warn('[BillModal] Firestore customer lookup error:', cloudErr);
        }
      }
    };

    fetchCustomer();

    return () => {
      isMounted = false;
    };
  }, [show, billData, cleanUid, isPro]);

  if (!show || !billData) return null;

  const effectiveGrandTotal = nn(billData.grandTotal ?? billData.totalAmount ?? 0);
  const previousDebt = nn(billData.previousCustomerBalance ?? custData?.currentBalance ?? 0);

  const actualPayments = payments
    .map((p) => ({ method: p.method, amount: nn(p.amount) }))
    .filter((p) => p.method !== 'credit' && p.amount > 0);

  const creditSelected = payments.some((p) => p.method === 'credit');
  const totalPaid = actualPayments.reduce((s, p) => s + p.amount, 0);
  const balance = Math.max(0, effectiveGrandTotal - totalPaid);
  const totalDebt = previousDebt + balance;

  const accountUrl = getPortalLink(custData?.portalAccessKey || billData.customerPortalKey || '');
  const customerPhone = custData?.phone || billData.customerPhone || '';

  // Transform Bill Data into Standardized Invoice Model for InvoiceOutputManager
  const normalizedInvoice = useMemo(() => {
    let itemsList = [];

    if (Array.isArray(billData.serviceItems) && billData.serviceItems.length > 0) {
      itemsList = itemsList.concat(
        billData.serviceItems
          .filter((si) => si.name && nn(si.rate) > 0)
          .map((si, idx) => ({
            id: `svc_${idx}`,
            name: `🔧 ${si.name}`,
            qty: nn(si.qty) || 1,
            unit: 'svc',
            unitPrice: nn(si.rate),
            discount: 0,
            lineTotal: (nn(si.qty) || 1) * nn(si.rate),
          }))
      );
    }

    if (Array.isArray(billData.partsUsed) && billData.partsUsed.length > 0) {
      itemsList = itemsList.concat(
        billData.partsUsed
          .filter((p) => p.name)
          .map((p, idx) => {
            const qty = nn(p.qty) || 1;
            const price = nn(p.sellPrice || p.unitPrice || 0);
            const disc = nn(p.discount || 0);
            const total = qty * price * (1 - disc / 100);
            return {
              id: p.itemId || `part_${idx}`,
              name: `🔩 ${p.name}`,
              qty,
              unit: p.unit || 'pcs',
              unitPrice: price,
              discount: disc,
              lineTotal: total,
            };
          })
      );
    }

    if (Array.isArray(billData.outputs) && billData.outputs.length > 0) {
      itemsList = itemsList.concat(
        billData.outputs
          .filter((o) => nn(o.qty) > 0)
          .map((o, idx) => ({
            id: `out_${idx}`,
            name: `🪨 ${o.product || 'Output Item'}`,
            qty: nn(o.qty),
            unit: o.unit || 'cube',
            unitPrice: nn(o.unitPrice),
            discount: 0,
            lineTotal: nn(o.qty) * nn(o.unitPrice),
          }))
      );
    }

    if (Array.isArray(billData.harvests) && billData.harvests.length > 0) {
      itemsList = itemsList.concat(
        billData.harvests
          .filter((h) => nn(h.qty) > 0)
          .map((h, idx) => ({
            id: `harv_${idx}`,
            name: `🌿 ${h.crop || 'Harvest Crop'}`,
            qty: nn(h.qty),
            unit: h.unit || 'kg',
            unitPrice: nn(h.pricePerUnit),
            discount: 0,
            lineTotal: nn(h.qty) * nn(h.pricePerUnit),
          }))
      );
    }

    return {
      ...billData,
      id: billData.id || billData.entryId,
      invoiceNumber: billData.invoiceNo || billData.invoiceNumber || genInvoice(),
      invoiceNo: billData.invoiceNo || billData.invoiceNumber || genInvoice(),
      batchNumber: billData.batchNumber || billData.invoiceNo,
      date: billData.date || new Date().toISOString().split('T')[0],
      customerName: billData.customerName || 'Cash Sale',
      customerPhone: customerPhone,
      customerAddress: custData?.address || '',
      vehicleNumber: billData.vehicleNumber || '',
      items: itemsList,
      subTotal: effectiveGrandTotal,
      grandTotal: effectiveGrandTotal,
      totalAmount: effectiveGrandTotal,
      totalPaid: totalPaid,
      paidAmount: totalPaid,
      balanceDue: balance,
      balance: balance,
      previousCustomerBalance: previousDebt,
      totalDebt: totalDebt,
      paymentMethod: payments[0]?.method || 'cash',
      payments: actualPayments,
      remark: billData.remark || '',
      notes: billData.remark || '',
      businessName: invSettings?.businessName || billData.businessName || 'Weerakkodi Industrial POS',
      businessPhone: invSettings?.phone || '',
      businessAddress: invSettings?.address || '',
      logo: invSettings?.logo || '',
    };
  }, [billData, custData, customerPhone, effectiveGrandTotal, previousDebt, totalPaid, balance, totalDebt, payments, actualPayments, invSettings]);

  // Handle Save Payment Action
  const handleSavePayment = async () => {
    const entryId = billData.entryId || billData.id;
    if (!entryId || done || !cleanUid) return;
    setSaving(true);

    try {
      const cusId = custData?.id || billData.customerId || '';
      const savedPayments =
        actualPayments.length > 0
          ? actualPayments
          : creditSelected
          ? [{ method: 'credit', amount: 0 }]
          : [];

      const paymentStatus = balance <= 0 ? 'paid' : totalPaid > 0 ? 'partial' : 'pending';
      const nowIso = new Date().toISOString();

      const entryUpdateData = {
        invoiceNumber: normalizedInvoice.invoiceNo,
        invoiceNo: normalizedInvoice.invoiceNo,
        payments: savedPayments,
        totalPaid,
        paidAmount: totalPaid,
        balanceDue: balance,
        paymentStatus,
        paymentMethod: payments[0]?.method || 'cash',
        billGeneratedAt: nowIso,
        updatedAt: nowIso,
      };

      // 1. Local Dexie update (0% Firebase Quota)
      const prodTable = getDexieTable(localDb, 'productionEntries');
      if (prodTable) {
        const existingEntry = await prodTable.get(entryId);
        if (existingEntry) {
          await prodTable.put({
            ...existingEntry,
            ...entryUpdateData,
            uid: cleanUid,
            userId: cleanUid,
          });
        } else {
          await prodTable.put({
            id: entryId,
            ...billData,
            ...entryUpdateData,
            uid: cleanUid,
            userId: cleanUid,
          });
        }
        notifyDexieMutated('productionEntries', { action: 'update', id: entryId });
      }

      // Customer Balance update locally
      if (cusId && totalPaid > 0) {
        const custTable = getDexieTable(localDb, 'customers');
        if (custTable) {
          const existingCust = await custTable.get(cusId);
          if (existingCust) {
            const currentBal = Number(existingCust.currentBalance || existingCust.balance || 0);
            await custTable.put({
              ...existingCust,
              currentBalance: currentBal - totalPaid,
              updatedAt: nowIso,
            });
            notifyDexieMutated('customers', { action: 'update', id: cusId });
          }
        }
      }

      // Cash transaction record locally
      if (totalPaid > 0) {
        const cashTable = getDexieTable(localDb, 'cashTransactions');
        if (cashTable) {
          const cashRecord = {
            id: `cash_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            uid: cleanUid,
            userId: cleanUid,
            tenantId: cleanUid,
            type: 'income',
            category: 'Production / Sales',
            amount: totalPaid,
            date: billData.date || nowIso.split('T')[0],
            time: new Date().toLocaleTimeString(),
            description: `Payment for Inv #${normalizedInvoice.invoiceNo} (${billData.businessName || ''})`,
            source: 'production_bill',
            referenceId: entryId,
            invoiceNo: normalizedInvoice.invoiceNo,
            customerName: billData.customerName || 'Cash Sale',
            customerId: cusId,
            payments: actualPayments,
            createdAt: nowIso,
            updatedAt: nowIso,
            synced: isPro ? 1 : 0,
          };
          await cashTable.put(cashRecord);
          notifyDexieMutated('cashTransactions', { action: 'create', id: cashRecord.id });
        }
      }

      // 2. Cloud Sync (Pro Tier & Super Admin)
      if (isPro) {
        try {
          await updateDoc(doc(db, 'productionEntries', entryId), {
            ...entryUpdateData,
            billGeneratedAt: Timestamp.now(),
          });

          if (cusId && totalPaid > 0) {
            try {
              await updateDoc(doc(db, 'customers', cusId), {
                currentBalance: increment(-totalPaid),
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              console.warn('[BillModal] Cloud customer balance update error:', err);
            }
          }

          if (totalPaid > 0) {
            try {
              await syncIncome(cleanUid, {
                entryId: entryId,
                invoiceNo: normalizedInvoice.invoiceNo,
                batchNumber: billData.batchNumber || '',
                customerName: billData.customerName || '',
                customerId: cusId,
                customerPhone,
                vehicleNumber: billData.vehicleNumber || '',
                businessType: billData.businessType,
                businessName: billData.businessName,
                businessIcon: billData.businessIcon,
                payments: actualPayments,
                date: billData.date,
                shift: billData.shift || '',
              });
            } catch (err) {
              console.warn('[BillModal] Cloud syncIncome error:', err);
            }
          }
        } catch (cloudErr) {
          console.warn('[BillModal] Cloud update error:', cloudErr);
        }
      }

      setDone(true);
      onPaymentSaved?.();
    } catch (e) {
      alert(e.message || 'Payment processing error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLink = async () => {
    if (!accountUrl) return;
    try {
      await navigator.clipboard.writeText(accountUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = accountUrl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setAccountLinkCopied(true);
    setTimeout(() => setAccountLinkCopied(false), 3000);
  };

  const handleWhatsAppSend = () => {
    const msg = buildReceiptText(normalizedInvoice, invSettings, lang);
    if (customerPhone) {
      window.open(`https://wa.me/${formatPhoneWA(customerPhone)}?text=${encodeURIComponent(msg)}`, '_blank');
    } else {
      const inp = prompt(lang === 'si' ? 'WhatsApp අංකය ඇතුළත් කරන්න:' : 'Enter WhatsApp number:', '07');
      if (inp) {
        window.open(`https://wa.me/${formatPhoneWA(inp.trim())}?text=${encodeURIComponent(msg)}`, '_blank');
      }
    }
  };

  const handleSmsSend = () => {
    const msg = buildReceiptText(normalizedInvoice, invSettings, lang);
    if (customerPhone) {
      window.open(`sms:${customerPhone}?body=${encodeURIComponent(msg)}`, '_self');
    } else {
      const inp = prompt(lang === 'si' ? 'SMS අංකය ඇතුළත් කරන්න:' : 'Enter SMS number:', '07');
      if (inp) {
        window.open(`sms:${inp.trim()}?body=${encodeURIComponent(msg)}`, '_self');
      }
    }
  };

  const triggerDirectPrint = (format = 'thermal80') => {
    setDefaultPrintFormat(format);
    setShowFullOutputManager(true);
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-150">
        <div
          className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 my-auto flex flex-col max-h-[92vh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-blue-600 rounded-lg text-white">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold leading-tight">
                  {billData.businessIcon} {invSettings?.businessName || billData.businessName || 'Production Voucher'}
                </h2>
                <p className="text-xs text-slate-400 font-mono">
                  Inv #{normalizedInvoice.invoiceNo} &bull; Batch {billData.batchNumber || 'N/A'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Modal Body */}
          <div className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
            {/* Customer & Info Card */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5">
              {billData.customerName && (
                <div className="flex items-center gap-2 text-slate-800 font-semibold text-sm">
                  <User className="w-4 h-4 text-slate-400" />
                  <span>{billData.customerName}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-slate-600 text-[11px] flex-wrap gap-2 pt-1 border-t border-slate-200/60">
                {customerPhone && (
                  <span className="flex items-center gap-1 font-mono">
                    <Phone className="w-3 h-3 text-slate-400" /> {displayPhone(customerPhone)}
                  </span>
                )}
                {billData.vehicleNumber && (
                  <span className="flex items-center gap-1 font-bold text-slate-700 bg-slate-200/60 px-1.5 py-0.5 rounded">
                    <Car className="w-3 h-3 text-slate-500" /> {billData.vehicleNumber}
                  </span>
                )}
                {billData.date && (
                  <span className="flex items-center gap-1 text-slate-500">
                    <Calendar className="w-3 h-3 text-slate-400" /> {billData.date}
                  </span>
                )}
              </div>
            </div>

            {/* Itemized Line Items List */}
            <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 bg-white">
              <div className="px-3.5 py-2 bg-slate-100/70 font-semibold text-slate-700 flex justify-between">
                <span>Description / Line Items</span>
                <span>Amount</span>
              </div>

              {normalizedInvoice.items.length > 0 ? (
                normalizedInvoice.items.map((item, idx) => (
                  <div key={idx} className="px-3.5 py-2.5 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-slate-800">{item.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {item.qty} {item.unit} &times; LKR {fmt(item.unitPrice)}
                        {item.discount > 0 && <span className="text-rose-600 ml-1">(-{item.discount}%)</span>}
                      </div>
                    </div>
                    <span className="font-bold text-slate-800">LKR {fmt(item.lineTotal)}</span>
                  </div>
                ))
              ) : (
                <div className="p-4 text-center text-slate-400">Standard Production / Service Output</div>
              )}
            </div>

            {billData.remark && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-[11px]">
                <strong>Note:</strong> {billData.remark}
              </div>
            )}

            {/* Total Display */}
            <div className="bg-blue-50/80 border-2 border-blue-200 rounded-2xl p-4 text-center">
              <div className="text-xs font-semibold text-blue-700 uppercase tracking-wider">Grand Total Amount</div>
              <div className="text-3xl font-black text-blue-900 mt-0.5">
                Rs. {fmt(effectiveGrandTotal)}
              </div>
            </div>

            {/* Debt & Balance Badges */}
            {totalDebt > 0 && (
              <div className="p-3.5 bg-rose-50 border-2 border-rose-200 rounded-xl text-center space-y-1">
                <div className="text-[11px] font-bold text-rose-800 uppercase tracking-wide">
                  📌 {t.totalDebt || 'Total Outstanding Balance'}
                </div>
                <div className="text-2xl font-black text-rose-700">Rs. {fmt(totalDebt)}</div>
                <div className="text-[11px] text-rose-700 flex justify-center gap-3 pt-1">
                  {previousDebt > 0 && <span>Previous: Rs. {fmt(previousDebt)}</span>}
                  {balance > 0 && <span>This Bill Due: Rs. {fmt(balance)}</span>}
                </div>
              </div>
            )}

            {/* Payment Method Selector & Input */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
              <label className="block font-bold text-slate-700 text-xs">Payment Method & Amount Received</label>
              
              <div className="grid grid-cols-6 gap-1.5">
                {PAY_OPTIONS.map((po) => {
                  const isSelected = payments[0]?.method === po.key;
                  return (
                    <button
                      key={po.key}
                      type="button"
                      onClick={() =>
                        setPayments([
                          {
                            method: po.key,
                            amount: po.key === 'credit' ? '0' : String(effectiveGrandTotal || ''),
                          },
                        ])
                      }
                      className={`p-2 rounded-lg text-center transition flex flex-col items-center gap-0.5 ${
                        isSelected
                          ? 'bg-blue-600 text-white font-bold ring-2 ring-blue-300'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="text-base">{po.icon}</span>
                      <span className="text-[10px] truncate max-w-full">{po.label || po.key}</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <span className="absolute left-3.5 top-2.5 text-slate-400 font-bold text-sm">Rs.</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={payments[0]?.amount || ''}
                  disabled={payments[0]?.method === 'credit'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d{0,2}$/.test(val)) {
                      setPayments([{ ...payments[0], amount: val }]);
                    }
                  }}
                  onBlur={(e) => {
                    const val = e.target.value.trim();
                    if (!val || isNaN(parseFloat(val))) return;
                    const num = parseFloat(val);
                    setPayments([{ ...payments[0], amount: num % 1 === 0 ? String(num) : num.toFixed(2) }]);
                  }}
                  placeholder="0.00"
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-lg text-lg font-black text-right text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                />
              </div>
            </div>

            {/* Quick Share Actions */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleWhatsAppSend}
                className="py-2.5 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg font-bold flex items-center justify-center gap-1.5 transition"
              >
                <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                <span>WhatsApp Receipt</span>
              </button>

              <button
                type="button"
                onClick={handleSmsSend}
                className="py-2.5 px-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg font-bold flex items-center justify-center gap-1.5 transition"
              >
                <Share2 className="w-3.5 h-3.5 text-indigo-600" />
                <span>SMS Receipt</span>
              </button>
            </div>

            {/* Customer Portal Link */}
            {accountUrl && (
              <div className="flex items-center gap-2">
                <a
                  href={accountUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2 px-3 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg font-semibold flex items-center justify-center gap-1.5 hover:bg-blue-100 transition truncate"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Customer Ledger Portal</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold flex items-center gap-1 transition"
                  title="Copy Portal Link"
                >
                  {accountLinkCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{accountLinkCopied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => triggerDirectPrint('thermal80')}
                className="p-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg font-semibold flex items-center gap-1.5 shadow transition"
                title="Print 80mm POS Thermal Receipt"
              >
                <Printer className="w-4 h-4 text-emerald-400" />
                <span className="hidden sm:inline">80mm POS</span>
              </button>

              <button
                type="button"
                onClick={() => triggerDirectPrint('a4')}
                className="p-2.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-lg font-semibold flex items-center gap-1.5 transition"
                title="Print A4 Format Invoice"
              >
                <FileText className="w-4 h-4 text-blue-600" />
                <span className="hidden sm:inline">A4 Invoice</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 border border-slate-300 text-slate-700 rounded-lg font-semibold hover:bg-slate-100 transition"
              >
                Close
              </button>

              <button
                type="button"
                onClick={handleSavePayment}
                disabled={saving || (totalPaid <= 0 && !creditSelected)}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-bold shadow-md transition flex items-center gap-1.5"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : done ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Saved!</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>{t.savePayment || 'Record Payment'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Isolated Print & Voucher Renderer via InvoiceOutputManager */}
      {showFullOutputManager && (
        <InvoiceOutputManager
          isOpen={showFullOutputManager}
          onClose={() => setShowFullOutputManager(false)}
          invoiceData={normalizedInvoice}
          settings={invSettings}
          defaultFormat={defaultPrintFormat}
        />
      )}
    </>
  );
}
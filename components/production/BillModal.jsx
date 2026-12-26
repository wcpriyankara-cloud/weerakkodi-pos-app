"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  X,
  Printer,
  Download,
  Share2,
  CheckCircle,
  FileText,
  Calendar,
  Clock,
  Layers,
  DollarSign,
  Package,
  Cpu,
  User,
  ShieldCheck,
  AlertCircle
} from "lucide-react";
import { db } from "@/lib/dexieDb";
import { auth, firestore } from "@/firebaseConfig";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";

const SUPER_ADMIN_EMAIL = "wcpriyankara@gmail.com";

const notifyDexieMutation = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("dexie-data-mutated"));
  }
};

export default function BillModal({ isOpen, onClose, entry, billData }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [isPro, setIsPro] = useState(false);
  const [businessProfile, setBusinessProfile] = useState({
    businessName: "WEERAKKODI INDUSTRIAL POS",
    address: "No. 123, Main Street, Industrial Zone",
    phone: "+94 77 123 4567",
    email: "info@weerakkodipos.com",
    taxNumber: "TAX-998877",
    currency: "LKR",
  });
  const [printFormat, setPrintFormat] = useState("a4"); // 'a4' | 'thermal'
  const printAreaRef = useRef(null);

  // Active entry data
  const data = billData || entry || {};

  // Auth & Tier Detection
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setCurrentUser(user);
        const email = (user.email || "").toLowerCase().trim();
        const isSuperAdmin = email === SUPER_ADMIN_EMAIL.toLowerCase();

        if (isSuperAdmin) {
          setIsPro(true);
        } else {
          try {
            const userSnap = await getDoc(doc(firestore, "users", user.uid));
            if (userSnap.exists()) {
              const uData = userSnap.data();
              setIsPro(Boolean(uData.isPro || uData.role === "admin" || uData.role === "superadmin"));
            } else {
              setIsPro(false);
            }
          } catch {
            setIsPro(false);
          }
        }

        // Load tenant business settings
        try {
          const tenantSettings = await db.settings
            ?.where("tenantId")
            .equals(user.uid)
            .first()
            .catch(() => null);

          if (tenantSettings) {
            setBusinessProfile((prev) => ({
              ...prev,
              businessName: tenantSettings.businessName || tenantSettings.companyName || prev.businessName,
              address: tenantSettings.address || prev.address,
              phone: tenantSettings.phone || prev.phone,
              email: tenantSettings.email || prev.email,
              taxNumber: tenantSettings.taxNumber || prev.taxNumber,
              currency: tenantSettings.currency || prev.currency,
            }));
          }
        } catch (err) {
          console.warn("Could not load local business settings:", err);
        }
      } else {
        setCurrentUser(null);
        setIsPro(false);
      }
    });

    return () => unsubscribe();
  }, []);

  if (!isOpen) return null;

  const handlePrint = () => {
    window.print();
  };

  const calculateTotalInputCost = () => {
    if (!data.inputs || !Array.isArray(data.inputs)) return 0;
    return data.inputs.reduce((sum, item) => sum + (Number(item.totalCost) || (Number(item.qty) * Number(item.unitCost)) || 0), 0);
  };

  const calculateTotalOutputValue = () => {
    if (!data.outputs || !Array.isArray(data.outputs)) return 0;
    return data.outputs.reduce((sum, item) => sum + (Number(item.totalValue) || (Number(item.qty) * Number(item.unitPrice)) || 0), 0);
  };

  const totalInputCost = calculateTotalInputCost();
  const totalOutputValue = calculateTotalOutputValue();
  const operationalCost = Number(data.operationalCost) || 0;
  const netProductionCost = totalInputCost + operationalCost;
  const grossMargin = totalOutputValue - netProductionCost;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600 rounded-lg">
              <FileText className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight">Production Batch Voucher</h2>
              <p className="text-xs text-slate-400">
                Batch #{data.batchNumber || data.id || "N/A"} &bull; {data.date || new Date().toISOString().split("T")[0]}
              </p>
            </div>
          </div>

          {/* Format Toggle & Action Controls */}
          <div className="flex items-center gap-3">
            <div className="flex bg-slate-800 p-1 rounded-lg border border-slate-700 text-xs">
              <button
                type="button"
                onClick={() => setPrintFormat("a4")}
                className={`px-3 py-1 rounded font-medium transition-colors ${
                  printFormat === "a4" ? "bg-blue-600 text-white" : "text-slate-300 hover:text-white"
                }`}
              >
                A4 Invoice
              </button>
              <button
                type="button"
                onClick={() => setPrintFormat("thermal")}
                className={`px-3 py-1 rounded font-medium transition-colors ${
                  printFormat === "thermal" ? "bg-blue-600 text-white" : "text-slate-300 hover:text-white"
                }`}
              >
                Thermal 80mm
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow transition"
            >
              <Printer className="w-4 h-4" />
              Print
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Area */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-50">
          <div
            ref={printAreaRef}
            className={`mx-auto bg-white shadow-sm border border-slate-200 transition-all ${
              printFormat === "thermal" ? "max-w-[80mm] p-4 text-xs font-mono" : "max-w-3xl p-8 rounded-xl text-sm"
            }`}
          >
            {/* Header / Business Details */}
            <div className={`border-b border-slate-200 pb-5 text-center ${printFormat === "a4" ? "sm:text-left sm:flex sm:justify-between sm:items-start" : ""}`}>
              <div>
                <h1 className="text-xl font-black tracking-tight text-slate-900">{businessProfile.businessName}</h1>
                <p className="text-slate-600 mt-1">{businessProfile.address}</p>
                <p className="text-slate-600">Tel: {businessProfile.phone} | {businessProfile.email}</p>
                {businessProfile.taxNumber && <p className="text-slate-500 text-xs">Tax ID: {businessProfile.taxNumber}</p>}
              </div>
              <div className={`mt-4 sm:mt-0 ${printFormat === "a4" ? "text-right" : "text-center pt-2"}`}>
                <span className="inline-block px-3 py-1 bg-blue-100 text-blue-800 text-xs font-black rounded-full uppercase tracking-wider">
                  PRODUCTION ENTRY
                </span>
                <p className="text-xs text-slate-500 mt-2">
                  <strong>Batch ID:</strong> {data.batchNumber || data.id || "GEN-" + Date.now().toString().slice(-6)}
                </p>
                <p className="text-xs text-slate-500">
                  <strong>Date:</strong> {data.date || new Date().toISOString().split("T")[0]}
                </p>
                {data.shift && (
                  <p className="text-xs text-slate-500">
                    <strong>Shift:</strong> {data.shift}
                  </p>
                )}
              </div>
            </div>

            {/* Shift & Machinery Info */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-4 border-b border-slate-200 text-xs">
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-500 block">Supervisor</span>
                <span className="font-semibold text-slate-800">{data.supervisor || data.operator || "Standard Operator"}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-500 block">Machine / Line</span>
                <span className="font-semibold text-slate-800">{data.machineName || data.lineId || "Main Plant Line #1"}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-500 block">Status</span>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                  <CheckCircle className="w-3.5 h-3.5" /> {data.status || "Completed"}
                </span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-500 block">Tier Storage</span>
                <span className="font-semibold text-slate-800">{isPro ? "Cloud Synchronized" : "Local Database"}</span>
              </div>
            </div>

            {/* Raw Material Inputs Table */}
            <div className="mt-5">
              <div className="flex items-center gap-2 mb-2 font-bold text-slate-800">
                <Package className="w-4 h-4 text-amber-600" />
                <h3>Raw Material Inputs (Consumed)</h3>
              </div>
              <table className="w-full border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-100 text-slate-700 text-xs font-semibold">
                  <tr>
                    <th className="py-2 px-3 text-left">Item / Material</th>
                    <th className="py-2 px-3 text-right">Quantity</th>
                    <th className="py-2 px-3 text-right">Unit Cost ({businessProfile.currency})</th>
                    <th className="py-2 px-3 text-right">Total ({businessProfile.currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {data.inputs && data.inputs.length > 0 ? (
                    data.inputs.map((inp, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-medium text-slate-800">{inp.name || inp.itemName || `Material #${idx + 1}`}</td>
                        <td className="py-2 px-3 text-right">{inp.qty || 0} {inp.unit || "units"}</td>
                        <td className="py-2 px-3 text-right">{(Number(inp.unitCost) || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                        <td className="py-2 px-3 text-right font-medium">
                          {(Number(inp.totalCost) || (Number(inp.qty) * Number(inp.unitCost)) || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="4" className="py-3 px-3 text-center text-slate-400 italic">No input materials specified</td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="bg-slate-50 font-bold border-t border-slate-200 text-xs">
                  <tr>
                    <td colSpan="3" className="py-2 px-3 text-right">Total Input Material Cost:</td>
                    <td className="py-2 px-3 text-right text-slate-900">
                      {businessProfile.currency} {totalInputCost.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Finished Goods / Output Table */}
            <div className="mt-5">
              <div className="flex items-center gap-2 mb-2 font-bold text-slate-800">
                <Layers className="w-4 h-4 text-emerald-600" />
                <h3>Finished Goods Outputs (Produced)</h3>
              </div>
              <table className="w-full border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-100 text-slate-700 text-xs font-semibold">
                  <tr>
                    <th className="py-2 px-3 text-left">Output Product</th>
                    <th className="py-2 px-3 text-right">Quantity</th>
                    <th className="py-2 px-3 text-right">Est. Unit Val ({businessProfile.currency})</th>
                    <th className="py-2 px-3 text-right">Total Val ({businessProfile.currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {data.outputs && data.outputs.length > 0 ? (
                    data.outputs.map((out, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-medium text-slate-800">{out.name || out.itemName || `Product #${idx + 1}`}</td>
                        <td className="py-2 px-3 text-right">{out.qty || 0} {out.unit || "units"}</td>
                        <td className="py-2 px-3 text-right">{(Number(out.unitPrice) || Number(out.unitCost) || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                        <td className="py-2 px-3 text-right font-medium">
                          {(Number(out.totalValue) || (Number(out.qty) * (Number(out.unitPrice) || Number(out.unitCost))) || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="4" className="py-3 px-3 text-center text-slate-400 italic">No output items recorded</td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="bg-slate-50 font-bold border-t border-slate-200 text-xs">
                  <tr>
                    <td colSpan="3" className="py-2 px-3 text-right">Total Output Production Value:</td>
                    <td className="py-2 px-3 text-right text-emerald-700">
                      {businessProfile.currency} {totalOutputValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Wastage / Remarks Summary */}
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                <span className="text-xs font-bold text-slate-700 block mb-1">Batch Notes & Remarks:</span>
                <p className="text-xs text-slate-600 italic">
                  {data.notes || data.remarks || "Standard operating procedure followed. No anomalies reported."}
                </p>
                {data.wastageQty ? (
                  <p className="text-xs text-rose-600 mt-2 font-semibold">
                    Reported Scrap / Wastage: {data.wastageQty} {data.wastageUnit || "kg"}
                  </p>
                ) : null}
              </div>

              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Material Cost:</span>
                  <span className="font-semibold text-slate-800">{businessProfile.currency} {totalInputCost.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Operational / Labor Cost:</span>
                  <span className="font-semibold text-slate-800">{businessProfile.currency} {operationalCost.toFixed(2)}</span>
                </div>
                <div className="border-t border-slate-200 pt-1.5 flex justify-between font-bold text-slate-900">
                  <span>Net Cost of Batch:</span>
                  <span>{businessProfile.currency} {netProductionCost.toFixed(2)}</span>
                </div>
              </div>
            </div>

            {/* Signature Area */}
            <div className="mt-10 pt-6 border-t border-dashed border-slate-300 grid grid-cols-2 gap-8 text-center text-xs text-slate-600">
              <div>
                <div className="h-10 border-b border-slate-400 mb-1 w-3/4 mx-auto"></div>
                <p className="font-semibold">Plant Supervisor / Operator</p>
              </div>
              <div>
                <div className="h-10 border-b border-slate-400 mb-1 w-3/4 mx-auto"></div>
                <p className="font-semibold">Inventory / Authorizing Officer</p>
              </div>
            </div>

            <div className="mt-6 text-center text-[10px] text-slate-400">
              System generated batch record &bull; Weerakkodi POS Dual-Tier Engine &bull; {new Date().toLocaleString()}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 bg-slate-100 border-t border-slate-200 flex items-center justify-between">
          <span className="text-xs text-slate-500">
            Press <strong>Ctrl + P</strong> to print directly or choose your printer.
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg shadow-sm transition"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow transition"
            >
              <Printer className="w-4 h-4" />
              Print Bill
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
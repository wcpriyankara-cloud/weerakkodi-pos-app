"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Plus,
  Save,
  Package,
  Layers,
  DollarSign,
  Tag,
  AlertCircle,
  CheckCircle2,
  TrendingUp,
  Boxes,
  Loader2,
  Barcode
} from "lucide-react";
import { db } from "@/lib/dexieDb";
import { auth, firestore } from "@/firebaseConfig";
import { onAuthStateChanged } from "firebase/auth";
import { collection, addDoc, serverTimestamp, doc, getDoc } from "firebase/firestore";

const SUPER_ADMIN_EMAIL = "wcpriyankara@gmail.com";

const checkIsProUser = (user, profile) => {
  if (!user && !profile) return false;
  const email = (user?.email || profile?.email || "").trim().toLowerCase();
  if (email === SUPER_ADMIN_EMAIL.toLowerCase()) return true;
  if (profile?.role === "super_admin" || user?.role === "super_admin") return true;
  if (profile?.isPro === true || user?.isPro === true) return true;
  const plan = (
    profile?.subscriptionPlan ||
    profile?.plan ||
    user?.subscriptionPlan ||
    ""
  ).toLowerCase();
  return plan === "pro" || plan === "premium" || plan === "lifetime";
};

const notifyDexieMutation = (table, action, id, data) => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("dexie-data-mutated", {
        detail: {
          table: table || "items",
          action: action || "create",
          id: id,
          data: data,
          timestamp: Date.now()
        }
      })
    );
  }
};

export default function OutputTypeAddForm({
  isOpen,
  onClose,
  onCreated,
  activeUid = null
}) {
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [isPro, setIsPro] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [formData, setFormData] = useState({
    name: "",
    code: "",
    category: "Finished Goods",
    unit: "kg",
    unitCost: "",
    unitPrice: "",
    minStock: "10",
    initialStock: "0",
    description: ""
  });

  // Authentication & Pro Tier Detection
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setCurrentUser(user);
        const email = (user.email || "").toLowerCase().trim();
        let proStatus = email === SUPER_ADMIN_EMAIL.toLowerCase();

        try {
          // Check local Dexie first (0% Firebase quota)
          const localProf = await db.userProfiles?.get(user.uid).catch(() => null);
          if (localProf) {
            setUserProfile(localProf);
            proStatus = checkIsProUser(user, localProf);
          } else if (proStatus) {
            const snap = await getDoc(doc(firestore, "users", user.uid)).catch(() => null);
            if (snap && snap.exists()) {
              const pData = snap.data();
              setUserProfile(pData);
              proStatus = checkIsProUser(user, pData);
            }
          }
        } catch (err) {
          console.warn("User profile check error in OutputTypeAddForm:", err);
        }

        setIsPro(proStatus);
      } else {
        setCurrentUser(null);
        setUserProfile(null);
        setIsPro(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // Keyboard Escape listener
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Auto-generate code if empty on open
  useEffect(() => {
    if (isOpen && !formData.code) {
      setFormData((prev) => ({
        ...prev,
        code: `FG-${Date.now().toString().slice(-6)}`
      }));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const tenantId = activeUid || currentUser?.uid || "default_tenant";

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errorMsg) setErrorMsg("");
  };

  // Financial margin calculations
  const costVal = parseFloat(formData.unitCost) || 0;
  const priceVal = parseFloat(formData.unitPrice) || 0;
  const profitMargin = priceVal > 0 ? ((priceVal - costVal) / priceVal) * 100 : 0;
  const unitProfit = priceVal - costVal;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setErrorMsg("Product / Output Name is required.");
      return;
    }

    setSubmitting(true);
    setErrorMsg("");

    try {
      const generatedId = `item_fg_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
      const cleanCost = Number(formData.unitCost) || 0;
      const cleanPrice = Number(formData.unitPrice) || 0;
      const cleanInitialStock = Number(formData.initialStock) || 0;
      const cleanMinStock = Number(formData.minStock) || 0;

      const newItem = {
        id: generatedId,
        name: formData.name.trim(),
        itemName: formData.name.trim(),
        code: formData.code.trim() || `FG-${Date.now().toString().slice(-6)}`,
        sku: formData.code.trim() || `FG-${Date.now().toString().slice(-6)}`,
        category: formData.category || "Finished Goods",
        unit: formData.unit || "kg",
        unitCost: cleanCost,
        costPrice: cleanCost,
        unitPrice: cleanPrice,
        salePrice: cleanPrice,
        price: cleanPrice,
        minStock: cleanMinStock,
        reorderLevel: cleanMinStock,
        stockQty: cleanInitialStock,
        quantity: cleanInitialStock,
        currentStock: cleanInitialStock,
        isFinishedGood: true,
        isRawMaterial: false,
        type: "finished_good",
        description: formData.description.trim(),
        tenantId: tenantId,
        userId: tenantId,
        isDeleted: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      // 1. Dual-Tier: Free tier saves to local Dexie IndexedDB (0% Firebase quota drain)
      if (db.items) {
        await db.items.put(newItem);
      }
      // Keep products table in sync if it exists in local schema
      if (db.products) {
        await db.products.put(newItem).catch(() => {});
      }

      // 2. Pro tier & Super Admin: Sync to Firestore cloud
      if (isPro && tenantId && tenantId !== "default_tenant") {
        try {
          const docRef = await addDoc(collection(firestore, "items"), {
            ...newItem,
            cloudCreatedAt: serverTimestamp()
          });
          if (docRef?.id && db.items) {
            await db.items.update(generatedId, { firestoreId: docRef.id }).catch(() => {});
          }
        } catch (cloudErr) {
          console.warn("Pro cloud sync skipped or deferred:", cloudErr);
        }
      }

      // 3. Notify auto-mirroring & cross-tab UI components
      notifyDexieMutation("items", "create", generatedId, newItem);
      notifyDexieMutation("products", "create", generatedId, newItem);

      if (onCreated) {
        onCreated(newItem);
      }

      // Reset form & close
      setFormData({
        name: "",
        code: "",
        category: "Finished Goods",
        unit: "kg",
        unitCost: "",
        unitPrice: "",
        minStock: "10",
        initialStock: "0",
        description: ""
      });
      onClose();
    } catch (err) {
      console.error("Failed to add output type item:", err);
      setErrorMsg("Failed to save output item. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-150">
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-600 rounded-lg text-white">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">New Output Product Type</h2>
              <p className="text-xs text-slate-400">Add finished goods to plant catalog</p>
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

        {/* Modal Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2 text-rose-700 font-medium animate-in shake duration-150">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Product Name & SKU */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Product Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="e.g. 500g Packaged Flour"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800 transition"
                required
                autoFocus
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Product Code / SKU</label>
              <div className="relative">
                <input
                  type="text"
                  name="code"
                  value={formData.code}
                  onChange={handleChange}
                  placeholder="e.g. FG-1002"
                  className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 font-mono transition"
                />
                <Barcode className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
              </div>
            </div>
          </div>

          {/* Category & Unit of Measurement */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Category</label>
              <select
                name="category"
                value={formData.category}
                onChange={handleChange}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 transition"
              >
                <option value="Finished Goods">Finished Goods</option>
                <option value="By-Products">By-Products</option>
                <option value="Bulk Bags">Bulk Bags</option>
                <option value="Intermediate Goods">Intermediate Goods</option>
                <option value="Packaging Output">Packaging Output</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Unit of Measurement</label>
              <select
                name="unit"
                value={formData.unit}
                onChange={handleChange}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 transition"
              >
                <option value="kg">kg (Kilograms)</option>
                <option value="g">g (Grams)</option>
                <option value="units">units (Pieces)</option>
                <option value="bags">bags (Sacks)</option>
                <option value="packs">packs (Packets)</option>
                <option value="liters">liters (L)</option>
                <option value="meters">meters (m)</option>
                <option value="boxes">boxes</option>
              </select>
            </div>
          </div>

          {/* Production Standard Cost & Target Sale Price */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Standard Unit Cost (LKR)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  name="unitCost"
                  value={formData.unitCost}
                  onChange={handleChange}
                  placeholder="0.00"
                  className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 transition"
                />
                <DollarSign className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Target Selling Price (LKR)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  name="unitPrice"
                  value={formData.unitPrice}
                  onChange={handleChange}
                  placeholder="0.00"
                  className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 transition"
                />
                <TrendingUp className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
              </div>
            </div>
          </div>

          {/* Real-time Profit Preview */}
          {(costVal > 0 || priceVal > 0) && (
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between">
              <span className="text-slate-500 font-medium">Est. Unit Profit:</span>
              <div className="flex items-center gap-2">
                <span
                  className={`font-bold ${
                    unitProfit >= 0 ? "text-emerald-600" : "text-rose-600"
                  }`}
                >
                  LKR {unitProfit.toFixed(2)}
                </span>
                {priceVal > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      profitMargin >= 0
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {profitMargin.toFixed(1)}% margin
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Initial Stock & Low Stock Threshold */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Initial Stock On Hand</label>
              <input
                type="number"
                step="any"
                name="initialStock"
                value={formData.initialStock}
                onChange={handleChange}
                placeholder="0"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 transition"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Low Stock Alert Level</label>
              <input
                type="number"
                step="any"
                name="minStock"
                value={formData.minStock}
                onChange={handleChange}
                placeholder="10"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 transition"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Description / Spec Notes</label>
            <textarea
              name="description"
              rows="2"
              value={formData.description}
              onChange={handleChange}
              placeholder="Optional notes regarding packaging or grade..."
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 transition"
            ></textarea>
          </div>

          {/* Submit Actions */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !formData.name.trim()}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg shadow-md transition disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Save & Register Product</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
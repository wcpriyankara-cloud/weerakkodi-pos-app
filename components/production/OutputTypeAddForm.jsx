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
  CheckCircle2
} from "lucide-react";
import { db } from "@/lib/dexieDb";
import { auth, firestore } from "@/firebaseConfig";
import { onAuthStateChanged } from "firebase/auth";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";

const SUPER_ADMIN_EMAIL = "wcpriyankara@gmail.com";

const notifyDexieMutation = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("dexie-data-mutated"));
  }
};

export default function OutputTypeAddForm({ isOpen, onClose, onCreated, activeUid = null }) {
  const [currentUser, setCurrentUser] = useState(null);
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
    description: "",
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setCurrentUser(user);
        const email = (user.email || "").toLowerCase().trim();
        setIsPro(email === SUPER_ADMIN_EMAIL.toLowerCase());
      } else {
        setCurrentUser(null);
        setIsPro(false);
      }
    });

    return () => unsubscribe();
  }, []);

  if (!isOpen) return null;

  const tenantId = activeUid || currentUser?.uid;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errorMsg) setErrorMsg("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setErrorMsg("Product / Output Name is required.");
      return;
    }
    if (!tenantId) {
      setErrorMsg("Please log in to register an item.");
      return;
    }

    setSubmitting(true);
    setErrorMsg("");

    try {
      const newItem = {
        name: formData.name.trim(),
        itemName: formData.name.trim(),
        code: formData.code.trim() || `FG-${Date.now().toString().slice(-6)}`,
        category: formData.category || "Finished Goods",
        unit: formData.unit || "kg",
        unitCost: Number(formData.unitCost) || 0,
        costPrice: Number(formData.unitCost) || 0,
        unitPrice: Number(formData.unitPrice) || 0,
        salePrice: Number(formData.unitPrice) || 0,
        minStock: Number(formData.minStock) || 0,
        stockQty: Number(formData.initialStock) || 0,
        quantity: Number(formData.initialStock) || 0,
        isFinishedGood: true,
        isRawMaterial: false,
        type: "finished_good",
        description: formData.description.trim(),
        tenantId: tenantId,
        userId: tenantId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // 1. Dual-Tier: Free tier saves to local Dexie IndexedDB (0% Firebase quota drain)
      const localId = await db.items.add(newItem);
      const createdItem = { ...newItem, id: localId };

      // 2. Pro tier & Super Admin: Sync to Firestore cloud
      if (isPro) {
        try {
          const docRef = await addDoc(collection(firestore, "items"), {
            ...newItem,
            cloudCreatedAt: serverTimestamp(),
          });
          // Update local record with cloud reference if desired
          await db.items.update(localId, { firestoreId: docRef.id });
        } catch (cloudErr) {
          console.warn("Pro cloud sync skipped or deferred:", cloudErr);
        }
      }

      // Notify auto-mirroring & UI components
      notifyDexieMutation();

      if (onCreated) {
        onCreated(createdItem);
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
        description: "",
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-600 rounded-lg">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold">New Output Product Type</h2>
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
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2 text-rose-700 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Product Name & SKU */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Product Name *</label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="e.g. 500g Packaged Flour"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Product Code / SKU</label>
              <input
                type="text"
                name="code"
                value={formData.code}
                onChange={handleChange}
                placeholder="e.g. FG-1002"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800"
              />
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
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800"
              >
                <option value="Finished Goods">Finished Goods</option>
                <option value="By-Products">By-Products</option>
                <option value="Bulk Bags">Bulk Bags</option>
                <option value="Intermediate Goods">Intermediate Goods</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Unit of Measurement</label>
              <select
                name="unit"
                value={formData.unit}
                onChange={handleChange}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800"
              >
                <option value="kg">kg (Kilograms)</option>
                <option value="units">units (Pieces)</option>
                <option value="bags">bags (Sacks)</option>
                <option value="liters">liters (L)</option>
                <option value="packs">packs (Packets)</option>
                <option value="meters">meters (m)</option>
              </select>
            </div>
          </div>

          {/* Production Standard Cost & Target Sale Price */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Standard Unit Cost (LKR)</label>
              <input
                type="number"
                step="any"
                name="unitCost"
                value={formData.unitCost}
                onChange={handleChange}
                placeholder="0.00"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Target Selling Price (LKR)</label>
              <input
                type="number"
                step="any"
                name="unitPrice"
                value={formData.unitPrice}
                onChange={handleChange}
                placeholder="0.00"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800"
              />
            </div>
          </div>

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
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800"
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
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800"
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
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800"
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
              disabled={submitting}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg shadow transition disabled:opacity-50"
            >
              {submitting ? (
                <>Saving Output Type...</>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  Save & Register Product
                </>
              )}
            </button>
          </div>
        </form>

      </div>
    </div>
  );
}
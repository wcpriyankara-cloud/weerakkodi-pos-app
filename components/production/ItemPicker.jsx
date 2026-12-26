"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Search,
  Package,
  Plus,
  AlertTriangle,
  Check,
  Tag,
  ChevronDown,
  Layers,
  X
} from "lucide-react";
import { db } from "@/lib/dexieDb";
import { auth, firestore } from "@/firebaseConfig";
import { onAuthStateChanged } from "firebase/auth";
import { collection, query, where, getDocs } from "firebase/firestore";

const SUPER_ADMIN_EMAIL = "wcpriyankara@gmail.com";

export default function ItemPicker({
  value,
  onSelect,
  placeholder = "Search and select raw material or item...",
  itemType = "all", // 'all' | 'raw_material' | 'finished_good' | 'packing'
  disabled = false,
  onAddNew = null,
  activeUid = null,
}) {
  const [items, setItems] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [isPro, setIsPro] = useState(false);
  const dropdownRef = useRef(null);

  // Authentication & Tier Detection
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

  const tenantId = activeUid || currentUser?.uid;

  // Load items scoped to active tenant
  const loadTenantItems = async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      // 1. Always load from local Dexie IndexedDB (0% Firebase quota drain)
      let localItems = await db.items
        ?.where("tenantId")
        .equals(tenantId)
        .toArray()
        .catch(() => []);

      if (!localItems || localItems.length === 0) {
        // Fallback check by userId column
        localItems = await db.items
          ?.where("userId")
          .equals(tenantId)
          .toArray()
          .catch(() => []);
      }

      // Filter by itemType if specified
      let filtered = localItems || [];
      if (itemType && itemType !== "all") {
        filtered = filtered.filter(
          (it) =>
            it.type === itemType ||
            it.category?.toLowerCase() === itemType.toLowerCase() ||
            (itemType === "raw_material" && (it.isRawMaterial || it.category === "Raw Material")) ||
            (itemType === "finished_good" && (it.isFinishedGood || it.category === "Finished Goods"))
        );
      }

      setItems(filtered);

      // 2. If Pro / Super Admin and local items empty, fetch from Firestore cloud
      if (filtered.length === 0 && isPro) {
        try {
          const q = query(
            collection(firestore, "items"),
            where("userId", "==", tenantId)
          );
          const snap = await getDocs(q);
          const cloudItems = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

          let filteredCloud = cloudItems;
          if (itemType && itemType !== "all") {
            filteredCloud = filteredCloud.filter(
              (it) =>
                it.type === itemType ||
                it.category?.toLowerCase() === itemType.toLowerCase() ||
                (itemType === "raw_material" && (it.isRawMaterial || it.category === "Raw Material")) ||
                (itemType === "finished_good" && (it.isFinishedGood || it.category === "Finished Goods"))
            );
          }

          setItems(filteredCloud);

          // Cache cloud items to local Dexie
          for (const item of cloudItems) {
            await db.items?.put({ ...item, tenantId }).catch(() => {});
          }
        } catch (err) {
          console.warn("Pro cloud items sync skipped or failed:", err);
        }
      }
    } catch (err) {
      console.error("Error loading items in ItemPicker:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTenantItems();

    // Listen for Dexie mutation events
    const handleMutation = () => loadTenantItems();
    window.addEventListener("dexie-data-mutated", handleMutation);
    return () => window.removeEventListener("dexie-data-mutated", handleMutation);
  }, [tenantId, itemType, isPro]);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredItems = items.filter((item) => {
    const term = searchTerm.toLowerCase();
    const name = (item.name || item.itemName || "").toLowerCase();
    const code = (item.code || item.sku || "").toLowerCase();
    const category = (item.category || "").toLowerCase();
    return name.includes(term) || code.includes(term) || category.includes(term);
  });

  const selectedItem = items.find((i) => i.id === value || i.name === value);

  return (
    <div className="relative w-full" ref={dropdownRef}>
      {/* Selector Trigger Input */}
      <div
        onClick={() => !disabled && setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between px-3 py-2 bg-white border rounded-lg cursor-pointer transition text-xs ${
          disabled
            ? "bg-slate-100 border-slate-200 cursor-not-allowed opacity-75"
            : isOpen
            ? "border-blue-500 ring-2 ring-blue-100 shadow-sm"
            : "border-slate-300 hover:border-slate-400"
        }`}
      >
        <div className="flex items-center gap-2 overflow-hidden">
          <Package className="w-4 h-4 text-slate-400 shrink-0" />
          {selectedItem ? (
            <div className="truncate">
              <span className="font-semibold text-slate-800">{selectedItem.name || selectedItem.itemName}</span>
              <span className="text-[11px] text-slate-500 ml-1.5 font-normal">
                ({selectedItem.unit || "units"} &bull; Cost: LKR {Number(selectedItem.unitCost || selectedItem.costPrice || 0).toFixed(2)})
              </span>
            </div>
          ) : (
            <span className="text-slate-400 truncate">{placeholder}</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {selectedItem && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(null);
              }}
              className="p-1 text-slate-400 hover:text-slate-600 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </div>
      </div>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden text-xs">
          {/* Search box inside dropdown */}
          <div className="p-2 border-b border-slate-100 bg-slate-50">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Type name, barcode or SKU..."
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                autoFocus
              />
            </div>
          </div>

          {/* List items */}
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <div className="p-4 text-center text-slate-400">Loading catalog items...</div>
            ) : filteredItems.length > 0 ? (
              filteredItems.map((item) => {
                const stockQty = Number(item.stockQty ?? item.quantity ?? item.currentStock ?? 0);
                const isLow = stockQty <= (Number(item.minStock) || 5);
                const isSelected = selectedItem?.id === item.id;

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      onSelect(item);
                      setIsOpen(false);
                      setSearchTerm("");
                    }}
                    className={`flex items-center justify-between p-2.5 cursor-pointer transition ${
                      isSelected ? "bg-blue-50 font-medium" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-800">{item.name || item.itemName}</span>
                        {item.code && (
                          <span className="px-1.5 py-0.2 bg-slate-100 text-slate-600 rounded text-[10px]">
                            {item.code}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-2">
                        <span>Cost: LKR {Number(item.unitCost || item.costPrice || 0).toFixed(2)}</span>
                        <span>&bull;</span>
                        <span>Price: LKR {Number(item.unitPrice || item.salePrice || 0).toFixed(2)}</span>
                        {item.unit && <span>({item.unit})</span>}
                      </div>
                    </div>

                    <div className="text-right">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold ${
                          stockQty <= 0
                            ? "bg-rose-100 text-rose-700"
                            : isLow
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {stockQty} {item.unit || "units"}
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 inline ml-1.5" />}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="p-4 text-center text-slate-400">
                <p>No matching items found.</p>
              </div>
            )}
          </div>

          {/* Quick Add Footer button if callback provided */}
          {onAddNew && (
            <div className="p-2 border-t border-slate-100 bg-slate-50">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onAddNew();
                }}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition"
              >
                <Plus className="w-3.5 h-3.5" />
                Create New Output Type / Item
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
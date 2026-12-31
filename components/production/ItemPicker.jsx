"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Search,
  Package,
  Plus,
  AlertTriangle,
  Check,
  Tag,
  ChevronDown,
  Layers,
  X,
  Sparkles,
  Boxes,
  DollarSign,
  AlertCircle,
  Loader2,
  SlidersHorizontal,
  PlusCircle
} from "lucide-react";
import { db } from "@/lib/dexieDb";
import { auth, firestore } from "@/firebaseConfig";
import { onAuthStateChanged } from "firebase/auth";
import { collection, query, where, getDocs, doc, getDoc } from "firebase/firestore";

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

export default function ItemPicker({
  value,
  onSelect,
  placeholder = "Search and select raw material or item...",
  itemType = "all", // 'all' | 'raw_material' | 'finished_good' | 'packing' | 'service'
  disabled = false,
  onAddNew = null,
  activeUid = null,
  showStock = true,
  showPrices = true,
  className = "",
  autoFocus = false,
  required = false
}) {
  const [items, setItems] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [isPro, setIsPro] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  
  // Quick Create Modal State
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [newItemData, setNewItemData] = useState({
    name: "",
    code: "",
    category: itemType === "raw_material" ? "Raw Material" : itemType === "finished_good" ? "Finished Goods" : "General",
    type: itemType === "all" ? "raw_material" : itemType,
    unit: "pcs",
    unitCost: "",
    unitPrice: "",
    stockQty: "0",
    minStock: "5"
  });

  const dropdownRef = useRef(null);
  const inputRef = useRef(null);
  const listContainerRef = useRef(null);

  // Authentication & Pro Tier Detection
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setCurrentUser(user);
        const email = (user.email || "").toLowerCase().trim();
        let proStatus = email === SUPER_ADMIN_EMAIL.toLowerCase();

        try {
          // Check locally cached profile first (0% Firebase quota)
          const localProf = await db.userProfiles?.get(user.uid).catch(() => null);
          if (localProf) {
            setUserProfile(localProf);
            proStatus = checkIsProUser(user, localProf);
          } else if (proStatus) {
            // Pro bypass: optionally fetch Firestore profile
            const snap = await getDoc(doc(firestore, "users", user.uid)).catch(() => null);
            if (snap && snap.exists()) {
              const pData = snap.data();
              setUserProfile(pData);
              proStatus = checkIsProUser(user, pData);
            }
          }
        } catch (err) {
          console.warn("User profile check error in ItemPicker:", err);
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

  const tenantId = activeUid || currentUser?.uid || "default_tenant";

  // Load items scoped to active tenant from local Dexie IndexedDB
  const loadTenantItems = async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      let localItems = [];

      // 1. Fetch from db.items
      if (db.items) {
        localItems = await db.items
          .where("tenantId")
          .equals(tenantId)
          .toArray()
          .catch(() => []);

        if (!localItems || localItems.length === 0) {
          localItems = await db.items
            .where("userId")
            .equals(tenantId)
            .toArray()
            .catch(() => []);
        }

        if (!localItems || localItems.length === 0) {
          localItems = await db.items.toArray().catch(() => []);
        }
      }

      // 2. Fallback to db.products if items is empty
      if ((!localItems || localItems.length === 0) && db.products) {
        const localProducts = await db.products
          .where("tenantId")
          .equals(tenantId)
          .toArray()
          .catch(() => []);
        
        if (localProducts && localProducts.length > 0) {
          localItems = localProducts;
        } else {
          localItems = await db.products.toArray().catch(() => []);
        }
      }

      // Filter by itemType if specified
      let filtered = (localItems || []).map((it) => ({
        ...it,
        id: it.id || it._id || it.itemId || `item_${Math.random()}`,
        name: it.name || it.itemName || it.title || "Unnamed Item",
        code: it.code || it.sku || it.barcode || "",
        unitCost: Number(it.unitCost || it.costPrice || it.purchasePrice || 0),
        unitPrice: Number(it.unitPrice || it.salePrice || it.sellingPrice || it.price || 0),
        stockQty: Number(it.stockQty ?? it.quantity ?? it.currentStock ?? it.stock ?? 0),
        minStock: Number(it.minStock ?? it.reorderLevel ?? 5),
        unit: it.unit || it.unitType || it.measurementUnit || "units",
        category: it.category || it.categoryName || "General",
        type: it.type || (it.isRawMaterial ? "raw_material" : it.isFinishedGood ? "finished_good" : "general")
      }));

      if (itemType && itemType !== "all") {
        filtered = filtered.filter((it) => {
          const t = (it.type || "").toLowerCase();
          const cat = (it.category || "").toLowerCase();

          if (itemType === "raw_material") {
            return (
              t === "raw_material" ||
              t === "raw" ||
              cat.includes("raw") ||
              it.isRawMaterial === true
            );
          }
          if (itemType === "finished_good") {
            return (
              t === "finished_good" ||
              t === "finished" ||
              t === "product" ||
              cat.includes("finish") ||
              it.isFinishedGood === true
            );
          }
          if (itemType === "packing") {
            return (
              t === "packing" ||
              t === "package" ||
              t === "packaging" ||
              cat.includes("pack") ||
              cat.includes("box")
            );
          }
          if (itemType === "service") {
            return t === "service" || cat.includes("service");
          }

          return t === itemType || cat === itemType.toLowerCase();
        });
      }

      setItems(filtered);

      // 3. Pro / Super Admin fallback to Firestore if local storage is completely empty
      if (filtered.length === 0 && isPro && tenantId && tenantId !== "default_tenant") {
        try {
          const q = query(collection(firestore, "items"), where("userId", "==", tenantId));
          const snap = await getDocs(q);
          const cloudItems = snap.docs.map((d) => ({
            id: d.id,
            ...d.data()
          }));

          if (cloudItems.length > 0) {
            let normalizedCloud = cloudItems.map((it) => ({
              ...it,
              id: it.id || d.id,
              name: it.name || it.itemName || "Unnamed Item",
              unitCost: Number(it.unitCost || it.costPrice || 0),
              unitPrice: Number(it.unitPrice || it.salePrice || 0),
              stockQty: Number(it.stockQty ?? it.quantity ?? 0),
              unit: it.unit || "units",
              tenantId
            }));

            setItems(normalizedCloud);

            // Cache to local Dexie IndexedDB
            for (const item of normalizedCloud) {
              await db.items?.put(item).catch(() => {});
            }
          }
        } catch (err) {
          console.warn("Pro Cloud items sync skipped:", err);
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

    // Listen for cross-component and sync mutation events
    const handleMutation = (e) => {
      const table = e?.detail?.table;
      if (!table || table === "items" || table === "products" || table === "inventory") {
        loadTenantItems();
      }
    };

    window.addEventListener("dexie-data-mutated", handleMutation);
    window.addEventListener("storage", handleMutation);

    return () => {
      window.removeEventListener("dexie-data-mutated", handleMutation);
      window.removeEventListener("storage", handleMutation);
    };
  }, [tenantId, itemType, isPro]);

  // Click outside to close
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Filter items by search term
  const filteredItems = useMemo(() => {
    if (!searchTerm.trim()) return items;
    const term = searchTerm.toLowerCase().trim();
    return items.filter((item) => {
      const name = (item.name || "").toLowerCase();
      const code = (item.code || "").toLowerCase();
      const category = (item.category || "").toLowerCase();
      const unit = (item.unit || "").toLowerCase();
      return (
        name.includes(term) ||
        code.includes(term) ||
        category.includes(term) ||
        unit.includes(term)
      );
    });
  }, [items, searchTerm]);

  // Determine currently selected item
  const selectedItem = useMemo(() => {
    if (!value) return null;
    if (typeof value === "object" && value !== null) {
      return items.find((i) => i.id === value.id || i.name === value.name) || value;
    }
    return items.find((i) => i.id === value || i.name === value) || null;
  }, [items, value]);

  // Reset highlight index when filter changes
  useEffect(() => {
    setHighlightedIndex(0);
  }, [filteredItems.length]);

  // Keyboard navigation
  const handleKeyDown = (e) => {
    if (!isOpen) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev < filteredItems.length - 1 ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : Math.max(filteredItems.length - 1, 0)));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filteredItems[highlightedIndex]) {
        handleSelectItem(filteredItems[highlightedIndex]);
      } else if (searchTerm.trim()) {
        openQuickCreateModal(searchTerm.trim());
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      setIsOpen(false);
    }
  };

  const handleSelectItem = (item) => {
    onSelect(item);
    setIsOpen(false);
    setSearchTerm("");
  };

  const handleClearSelection = (e) => {
    e.stopPropagation();
    onSelect(null);
  };

  const openQuickCreateModal = (suggestedName = "") => {
    setNewItemData({
      name: suggestedName || searchTerm || "",
      code: `SKU-${Date.now().toString().slice(-5)}`,
      category: itemType === "raw_material" ? "Raw Material" : itemType === "finished_good" ? "Finished Goods" : "General",
      type: itemType === "all" ? "raw_material" : itemType,
      unit: "pcs",
      unitCost: "",
      unitPrice: "",
      stockQty: "0",
      minStock: "5"
    });
    setShowQuickCreate(true);
  };

  const handleSaveQuickItem = async (e) => {
    e.preventDefault();
    if (!newItemData.name.trim()) return;

    setIsCreating(true);
    try {
      const generatedId = `item_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
      const costVal = parseFloat(newItemData.unitCost) || 0;
      const priceVal = parseFloat(newItemData.unitPrice) || 0;
      const stockVal = parseFloat(newItemData.stockQty) || 0;
      const minStockVal = parseFloat(newItemData.minStock) || 5;

      const itemToSave = {
        id: generatedId,
        name: newItemData.name.trim(),
        code: newItemData.code.trim(),
        category: newItemData.category.trim() || "General",
        type: newItemData.type,
        isRawMaterial: newItemData.type === "raw_material",
        isFinishedGood: newItemData.type === "finished_good",
        unit: newItemData.unit.trim() || "units",
        unitCost: costVal,
        costPrice: costVal,
        unitPrice: priceVal,
        salePrice: priceVal,
        stockQty: stockVal,
        quantity: stockVal,
        currentStock: stockVal,
        minStock: minStockVal,
        tenantId: tenantId,
        userId: tenantId,
        updatedAt: new Date().toISOString(),
        createdAt: new Date().toISOString()
      };

      // 1. Save locally to Dexie (0% Firebase quota)
      if (db.items) {
        await db.items.put(itemToSave);
      } else if (db.products) {
        await db.products.put(itemToSave);
      }

      // 2. Dispatch global mutation event
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("dexie-data-mutated", {
            detail: {
              table: "items",
              action: "create",
              id: generatedId,
              data: itemToSave,
              timestamp: Date.now()
            }
          })
        );
      }

      // 3. Update local state and select newly created item
      setItems((prev) => [itemToSave, ...prev]);
      handleSelectItem(itemToSave);
      setShowQuickCreate(false);

      if (onAddNew) {
        onAddNew(itemToSave);
      }
    } catch (err) {
      console.error("Failed to quickly create item:", err);
      alert("Failed to save item locally: " + err.message);
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className={`relative w-full ${className}`} ref={dropdownRef}>
      {/* Selector Trigger Input */}
      <div
        tabIndex={disabled ? -1 : 0}
        onKeyDown={handleKeyDown}
        onClick={() => {
          if (!disabled) {
            setIsOpen(!isOpen);
            setTimeout(() => inputRef.current?.focus(), 50);
          }
        }}
        className={`w-full flex items-center justify-between px-3 py-2 bg-white border rounded-xl cursor-pointer transition-all duration-150 text-xs select-none shadow-sm ${
          disabled
            ? "bg-slate-100 border-slate-200 cursor-not-allowed opacity-75 text-slate-400"
            : isOpen
            ? "border-blue-500 ring-2 ring-blue-100 shadow-md"
            : "border-slate-300 hover:border-slate-400 hover:shadow"
        }`}
      >
        <div className="flex items-center gap-2 overflow-hidden flex-1 mr-2">
          <div
            className={`p-1 rounded-md shrink-0 ${
              selectedItem
                ? selectedItem.type === "raw_material"
                  ? "bg-amber-100 text-amber-700"
                  : selectedItem.type === "finished_good"
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-blue-100 text-blue-700"
                : "bg-slate-100 text-slate-400"
            }`}
          >
            <Package className="w-3.5 h-3.5" />
          </div>

          {selectedItem ? (
            <div className="flex flex-col text-left truncate leading-tight">
              <div className="flex items-center gap-1.5 truncate">
                <span className="font-semibold text-slate-800 truncate">
                  {selectedItem.name}
                </span>
                {selectedItem.code && (
                  <span className="px-1 py-0.2 bg-slate-100 text-slate-600 rounded text-[10px] shrink-0 font-mono">
                    {selectedItem.code}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 truncate flex items-center gap-1.5 mt-0.5">
                <span>{selectedItem.unit || "units"}</span>
                {showPrices && (
                  <>
                    <span>&bull;</span>
                    <span className="text-slate-700 font-medium">
                      Cost: LKR {Number(selectedItem.unitCost || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </>
                )}
                {showStock && (
                  <>
                    <span>&bull;</span>
                    <span
                      className={`font-semibold ${
                        selectedItem.stockQty <= 0
                          ? "text-rose-600"
                          : selectedItem.stockQty <= selectedItem.minStock
                          ? "text-amber-600"
                          : "text-emerald-600"
                      }`}
                    >
                      Stock: {selectedItem.stockQty}
                    </span>
                  </>
                )}
              </div>
            </div>
          ) : (
            <span className="text-slate-400 truncate">{placeholder}</span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {selectedItem && !disabled && (
            <button
              type="button"
              onClick={handleClearSelection}
              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition"
              title="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <div className="p-1 text-slate-400">
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                isOpen ? "rotate-180 text-blue-600" : ""
              }`}
            />
          </div>
        </div>
      </div>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute z-50 mt-1.5 w-full min-w-[320px] bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden text-xs animate-in fade-in-50 zoom-in-95 duration-100">
          {/* Search box inside dropdown */}
          <div className="p-2 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input
                ref={inputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Search name, code, category..."
                className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
                autoFocus={autoFocus || isOpen}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2 top-2 p-0.5 text-slate-400 hover:text-slate-600 rounded"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => openQuickCreateModal(searchTerm)}
              className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-600 border border-blue-200 rounded-lg font-medium flex items-center gap-1 transition shrink-0"
              title="Add New Item"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>

          {/* List items */}
          <div
            ref={listContainerRef}
            className="max-h-64 overflow-y-auto divide-y divide-slate-100 overscroll-contain"
          >
            {loading ? (
              <div className="p-6 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                <span className="text-xs">Loading catalog items...</span>
              </div>
            ) : filteredItems.length > 0 ? (
              filteredItems.map((item, index) => {
                const stockQty = Number(item.stockQty ?? 0);
                const minStock = Number(item.minStock ?? 5);
                const isLow = stockQty <= minStock && stockQty > 0;
                const isOut = stockQty <= 0;
                const isSelected = selectedItem?.id === item.id;
                const isHighlighted = highlightedIndex === index;

                return (
                  <div
                    key={item.id}
                    onClick={() => handleSelectItem(item)}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    className={`flex items-center justify-between p-2.5 cursor-pointer transition select-none ${
                      isSelected
                        ? "bg-blue-50/80 font-medium border-l-4 border-blue-600"
                        : isHighlighted
                        ? "bg-slate-50 border-l-4 border-slate-300"
                        : "hover:bg-slate-50/70 border-l-4 border-transparent"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      <div
                        className={`p-1.5 rounded-lg shrink-0 ${
                          item.type === "raw_material"
                            ? "bg-amber-100/70 text-amber-700"
                            : item.type === "finished_good"
                            ? "bg-emerald-100/70 text-emerald-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        <Package className="w-4 h-4" />
                      </div>

                      <div className="flex flex-col gap-0.5 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-slate-800 truncate">
                            {item.name}
                          </span>
                          {item.code && (
                            <span className="px-1.5 py-0.2 bg-slate-100 text-slate-600 rounded text-[10px] font-mono shrink-0">
                              {item.code}
                            </span>
                          )}
                          {item.category && item.category !== "General" && (
                            <span className="px-1.5 py-0.2 bg-slate-100 text-slate-500 rounded text-[10px] shrink-0">
                              {item.category}
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
                          <span>
                            Cost:{" "}
                            <strong className="text-slate-700 font-medium">
                              LKR {Number(item.unitCost || 0).toFixed(2)}
                            </strong>
                          </span>
                          {showPrices && item.unitPrice > 0 && (
                            <>
                              <span>&bull;</span>
                              <span>
                                Sale:{" "}
                                <strong className="text-slate-700 font-medium">
                                  LKR {Number(item.unitPrice || 0).toFixed(2)}
                                </strong>
                              </span>
                            </>
                          )}
                          <span>&bull;</span>
                          <span className="text-slate-500">
                            Unit: {item.unit || "unit"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      {showStock && (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            isOut
                              ? "bg-rose-100 text-rose-700"
                              : isLow
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {stockQty} {item.unit || "units"}
                        </span>
                      )}
                      {isSelected && (
                        <div className="flex items-center gap-0.5 text-blue-600 text-[10px] font-medium">
                          <Check className="w-3 h-3" /> Selected
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="p-6 text-center text-slate-400">
                <Boxes className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-xs font-medium text-slate-600">No matching items found</p>
                {searchTerm && (
                  <p className="text-[11px] text-slate-400 mt-1">
                    No item matches "{searchTerm}"
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => openQuickCreateModal(searchTerm)}
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add "{searchTerm || "New Item"}" Now
                </button>
              </div>
            )}
          </div>

          {/* Quick Create Footer Button */}
          <div className="p-2 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
            <span className="text-[11px] text-slate-400 font-medium">
              {filteredItems.length} {filteredItems.length === 1 ? "item" : "items"} available
            </span>
            <button
              type="button"
              onClick={() => openQuickCreateModal(searchTerm)}
              className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-700 font-semibold hover:underline"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Quick Add Item
            </button>
          </div>
        </div>
      )}

      {/* Quick Add New Item Modal */}
      {showQuickCreate && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-blue-100 text-blue-600 rounded-lg">
                  <Package className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    Create New {newItemData.type === "raw_material" ? "Raw Material" : newItemData.type === "finished_good" ? "Finished Good" : "Item"}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Saved directly to local database (0% Firebase quota)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickCreate(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickItem} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">
                  Item Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newItemData.name}
                  onChange={(e) =>
                    setNewItemData((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="e.g. Flour Grade A, Cardboard Box 12x12, Sugar"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Item Type</label>
                  <select
                    value={newItemData.type}
                    onChange={(e) =>
                      setNewItemData((prev) => ({
                        ...prev,
                        type: e.target.value,
                        category:
                          e.target.value === "raw_material"
                            ? "Raw Material"
                            : e.target.value === "finished_good"
                            ? "Finished Goods"
                            : "General"
                      }))
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="raw_material">Raw Material</option>
                    <option value="finished_good">Finished Good</option>
                    <option value="packing">Packaging Material</option>
                    <option value="general">General Stock</option>
                    <option value="service">Service / Expense</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    Unit of Measurement
                  </label>
                  <select
                    value={newItemData.unit}
                    onChange={(e) =>
                      setNewItemData((prev) => ({ ...prev, unit: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="pcs">Pieces (pcs)</option>
                    <option value="kg">Kilograms (kg)</option>
                    <option value="g">Grams (g)</option>
                    <option value="liters">Liters (l)</option>
                    <option value="ml">Milliliters (ml)</option>
                    <option value="meters">Meters (m)</option>
                    <option value="boxes">Boxes (box)</option>
                    <option value="packets">Packets (pkt)</option>
                    <option value="rolls">Rolls</option>
                    <option value="bottles">Bottles</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    Unit Cost (LKR)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newItemData.unitCost}
                    onChange={(e) =>
                      setNewItemData((prev) => ({ ...prev, unitCost: e.target.value }))
                    }
                    placeholder="0.00"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    Selling Price (LKR)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newItemData.unitPrice}
                    onChange={(e) =>
                      setNewItemData((prev) => ({ ...prev, unitPrice: e.target.value }))
                    }
                    placeholder="0.00"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    Opening Stock Qty
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={newItemData.stockQty}
                    onChange={(e) =>
                      setNewItemData((prev) => ({ ...prev, stockQty: e.target.value }))
                    }
                    placeholder="0"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    Code / SKU (Optional)
                  </label>
                  <input
                    type="text"
                    value={newItemData.code}
                    onChange={(e) =>
                      setNewItemData((prev) => ({ ...prev, code: e.target.value }))
                    }
                    placeholder="SKU-1001"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickCreate(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating || !newItemData.name.trim()}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-md transition flex items-center gap-1.5"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Creating...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Save & Select</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
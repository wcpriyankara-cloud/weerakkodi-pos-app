"use client";

import React, { useState, useEffect, useMemo } from "react";
import InvoiceOutputManager from "@/components/InvoiceOutputManager";
import { db } from "@/lib/dexieDb";
import { auth, firestore } from "@/firebaseConfig";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";

const SUPER_ADMIN_EMAIL = "wcpriyankara@gmail.com";

/**
 * BillModal Component for Production Module
 * Delegates rendering and high-reliability isolated iframe printing
 * to InvoiceOutputManager for both A4 and Thermal 80mm formats.
 */
export default function BillModal({
  isOpen,
  onClose,
  entry,
  billData,
  initialFormat = "a4",
  onPrintSuccess,
}) {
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

  // Extract raw entry data
  const rawData = billData || entry || {};

  // Auth & Tenant Business Profile Detection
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

        // Load tenant business profile from Dexie Local DB (0% Firebase Quota)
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
          console.warn("Could not load local business settings for bill:", err);
        }
      } else {
        setCurrentUser(null);
        setIsPro(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // Format and structure production voucher data for InvoiceOutputManager
  const normalizedInvoice = useMemo(() => {
    if (!rawData || Object.keys(rawData).length === 0) {
      return null;
    }

    const inputs = Array.isArray(rawData.inputs) ? rawData.inputs : [];
    const outputs = Array.isArray(rawData.outputs) ? rawData.outputs : [];

    const totalInputCost = inputs.reduce((sum, item) => {
      const lineCost =
        Number(item.totalCost) ||
        (Number(item.qty) || 0) * (Number(item.unitCost) || 0);
      return sum + lineCost;
    }, 0);

    const totalOutputValue = outputs.reduce((sum, item) => {
      const lineVal =
        Number(item.totalValue) ||
        (Number(item.qty) || 0) *
          (Number(item.unitPrice) || Number(item.unitCost) || 0);
      return sum + lineVal;
    }, 0);

    const operationalCost = Number(rawData.operationalCost) || 0;
    const netProductionCost = totalInputCost + operationalCost;
    const grossMargin = totalOutputValue - netProductionCost;

    const batchId =
      rawData.batchNumber ||
      rawData.id ||
      `GEN-${Date.now().toString().slice(-6)}`;

    return {
      ...rawData,
      // Production flags
      isProduction: true,
      type: "production",

      // Identifiers
      id: batchId,
      batchNumber: batchId,
      invoiceNumber: batchId,

      // Timestamps & Context
      date:
        rawData.date ||
        (rawData.createdAt
          ? new Date(rawData.createdAt).toISOString().split("T")[0]
          : new Date().toISOString().split("T")[0]),
      createdAt: rawData.createdAt || rawData.date || new Date().toISOString(),
      shift: rawData.shift || "Standard Shift",

      // Staff & Machinery
      supervisor: rawData.supervisor || rawData.operator || "Standard Operator",
      operator: rawData.operator || rawData.supervisor || "Standard Operator",
      machineName:
        rawData.machineName || rawData.lineId || "Main Plant Line #1",
      lineId: rawData.lineId || rawData.machineName || "Main Plant Line #1",
      status: rawData.status || "Completed",

      // Consumed Raw Materials
      inputs: inputs.map((inp, idx) => ({
        ...inp,
        name: inp.name || inp.itemName || `Material #${idx + 1}`,
        itemName: inp.itemName || inp.name || `Material #${idx + 1}`,
        qty: Number(inp.qty) || 0,
        unit: inp.unit || "units",
        unitCost: Number(inp.unitCost) || 0,
        totalCost:
          Number(inp.totalCost) ||
          (Number(inp.qty) || 0) * (Number(inp.unitCost) || 0),
      })),

      // Produced Finished Goods
      outputs: outputs.map((out, idx) => ({
        ...out,
        name: out.name || out.itemName || `Product #${idx + 1}`,
        itemName: out.itemName || out.name || `Product #${idx + 1}`,
        qty: Number(out.qty) || 0,
        unit: out.unit || "units",
        unitPrice: Number(out.unitPrice) || Number(out.unitCost) || 0,
        unitCost: Number(out.unitCost) || Number(out.unitPrice) || 0,
        totalValue:
          Number(out.totalValue) ||
          (Number(out.qty) || 0) *
            (Number(out.unitPrice) || Number(out.unitCost) || 0),
      })),

      // Financials
      totalInputCost,
      totalOutputValue,
      operationalCost,
      netProductionCost,
      grossMargin,
      totalCost: netProductionCost,
      totalAmount: totalOutputValue,

      // Wastage & Notes
      wastageQty: rawData.wastageQty || "",
      wastageUnit: rawData.wastageUnit || "kg",
      notes:
        rawData.notes ||
        rawData.remarks ||
        "Standard operating procedure followed. No anomalies reported.",
      remarks:
        rawData.remarks ||
        rawData.notes ||
        "Standard operating procedure followed. No anomalies reported.",

      // Tier Context
      isPro,
    };
  }, [rawData, isPro]);

  if (!isOpen || !normalizedInvoice) {
    return null;
  }

  return (
    <InvoiceOutputManager
      isOpen={isOpen}
      onClose={onClose}
      invoiceData={normalizedInvoice}
      initialPrintFormat={initialFormat}
      onPrintSuccess={onPrintSuccess}
      businessProfile={businessProfile}
    />
  );
}
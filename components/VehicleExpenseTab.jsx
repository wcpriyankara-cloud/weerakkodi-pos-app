// components/VehicleExpenseTab.jsx
'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { 
  getDexieTableSafe, 
  saveRecordLocal, 
  deleteRecordLocal, 
  getRecordsLocal 
} from '@/lib/localDb';
import { 
  collection, 
  doc, 
  setDoc, 
  deleteDoc, 
  query, 
  where, 
  onSnapshot 
} from 'firebase/firestore';
import { db as firestoreDb } from '@/lib/firebase';
import {
  Plus,
  Trash2,
  Edit2,
  Search,
  Download,
  Printer,
  RefreshCw,
  X,
  Check,
  AlertCircle,
  FileText,
  DollarSign,
  Tag,
  Car,
  Fuel,
  Wrench,
  Disc,
  ShieldCheck,
  FileCheck2,
  AlertTriangle,
  UserCheck,
  MoreHorizontal,
  Package,
  CheckCircle2
} from 'lucide-react';

const EXPENSE_TYPES = [
  { id: 'Fuel', label: 'Fuel / Diesel / Petrol', icon: Fuel, color: '#EAB308' },
  { id: 'Maintenance', label: 'Maintenance / Service', icon: Wrench, color: '#F97316' },
  { id: 'Spare Parts', label: 'Spare Parts / Replacements', icon: Package, color: '#3B82F6' },
  { id: 'Tyres', label: 'Tyres & Tubes', icon: Disc, color: '#6366F1' },
  { id: 'Insurance', label: 'Insurance Renewal', icon: ShieldCheck, color: '#10B981' },
  { id: 'Revenue License', label: 'Revenue License & Emission', icon: FileCheck2, color: '#14B8A6' },
  { id: 'Fine / Penalty', label: 'Traffic Fine / Police Penalty', icon: AlertTriangle, color: '#EF4444' },
  { id: 'Driver Allowance', label: 'Driver / Helper Allowance', icon: UserCheck, color: '#8B5CF6' },
  { id: 'Other', label: 'Other Operating Cost', icon: MoreHorizontal, color: '#64748B' },
];

const PAYMENT_MODES = [
  { id: 'Cash', label: 'Cash Register' },
  { id: 'Bank Transfer', label: 'Bank Transfer / Online' },
  { id: 'Cheque', label: 'Cheque' },
  { id: 'Card', label: 'Debit / Credit Card' },
  { id: 'Credit', label: 'Payable / Credit' }
];

const isMatchingTenant = (record, targetUid) => {
  if (!record) return false;
  const rUid = String(record.uid || record.userId || record.tenantId || '').trim();
  if (!rUid || rUid === 'default_tenant' || !targetUid || targetUid === 'default_tenant') return true;
  return rUid === targetUid;
};

const formatLKR = (amount) => {
  const num = Number(amount) || 0;
  return 'LKR ' + num.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export default function VehicleExpenseTab() {
  const { user, userProfile, isPro } = useAuth();
  
  const isSuperAdmin = user?.email?.toLowerCase() === 'wcpriyankara@gmail.com' || userProfile?.role === 'super_admin';
  const hasCloudAccess = isPro || isSuperAdmin;
  const effectiveUid = user?.uid || userProfile?.uid || 'default_tenant';

  const [vehicleExpenses, setVehicleExpenses] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [dateRange, setDateRange] = useState('this_month');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [selectedVehicle, setSelectedVehicle] = useState('ALL');
  const [selectedType, setSelectedType] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);

  const [formData, setFormData] = useState({
    vehicleId: '',
    type: 'Fuel',
    amount: '',
    paymentMethod: 'Cash',
    bankAccountId: '',
    date: new Date().toISOString().split('T')[0],
    supplierName: '',
    meterReading: '',
    liters: '',
    inventoryItemId: '',
    inventoryQuantity: '1',
    description: '',
    referenceNo: ''
  });

  const printIframeRef = useRef(null);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);

      const expTable = getDexieTableSafe('vehicleExpenses');
      let rawExpenses = expTable ? await expTable.toArray() : [];
      if (!rawExpenses || rawExpenses.length === 0) {
        rawExpenses = getRecordsLocal('vehicleExpenses') || [];
      }
      setVehicleExpenses(rawExpenses.filter(e => isMatchingTenant(e, effectiveUid)).sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt)));

      const vTable = getDexieTableSafe('vehicles');
      let rawVehicles = vTable ? await vTable.toArray() : [];
      if (!rawVehicles || rawVehicles.length === 0) {
        rawVehicles = getRecordsLocal('vehicles') || [];
      }
      setVehicles(rawVehicles.filter(v => isMatchingTenant(v, effectiveUid)));

      const bankTable = getDexieTableSafe('bankAccounts');
      let rawBanks = bankTable ? await bankTable.toArray() : [];
      if (!rawBanks || rawBanks.length === 0) {
        rawBanks = getRecordsLocal('bankAccounts') || [];
      }
      setBankAccounts(rawBanks.filter(b => isMatchingTenant(b, effectiveUid)));

      const invTable = getDexieTableSafe('products');
      let rawInv = invTable ? await invTable.toArray() : [];
      if (!rawInv || rawInv.length === 0) {
        rawInv = getRecordsLocal('products') || [];
      }
      setInventoryItems(rawInv.filter(i => isMatchingTenant(i, effectiveUid)));

    } catch (err) {
      console.error('[VehicleExpenseTab] Load Error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [effectiveUid]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!hasCloudAccess || !firestoreDb || effectiveUid === 'default_tenant') return;

    try {
      const q = query(collection(firestoreDb, 'vehicleExpenses'), where('uid', '==', effectiveUid));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const cloudDocs = [];
        snapshot.forEach((d) => {
          cloudDocs.push({ id: d.id, ...d.data() });
        });
        if (cloudDocs.length > 0) {
          setVehicleExpenses(cloudDocs.sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt)));
          cloudDocs.forEach(item => saveRecordLocal('vehicleExpenses', item));
        }
      }, (err) => {
        console.warn('[VehicleExpenseTab] Firestore Listener Warn:', err);
      });

      return () => unsubscribe();
    } catch (err) {
      console.warn('[VehicleExpenseTab] Firestore Setup Warn:', err);
    }
  }, [hasCloudAccess, effectiveUid]);

  useEffect(() => {
    if (successMsg || errorMsg) {
      const timer = setTimeout(() => {
        setSuccessMsg('');
        setErrorMsg('');
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [successMsg, errorMsg]);

  const applyInventoryAndLedger = async (record) => {
    const amount = Number(record.amount) || 0;

    // 1. Inventory stock reduction if spare part linked
    if (record.inventoryItemId && Number(record.inventoryQuantity) > 0) {
      const item = inventoryItems.find(i => String(i.id) === String(record.inventoryItemId));
      if (item) {
        const qtyToDeduct = Number(record.inventoryQuantity) || 1;
        const updatedItem = {
          ...item,
          stock: Math.max(0, (Number(item.stock) || 0) - qtyToDeduct),
          updatedAt: new Date().toISOString()
        };
        await saveRecordLocal('products', updatedItem);
        setInventoryItems(prev => prev.map(p => String(p.id) === String(updatedItem.id) ? updatedItem : p));
        if (hasCloudAccess && firestoreDb) {
          try {
            await setDoc(doc(firestoreDb, 'products', String(updatedItem.id)), updatedItem, { merge: true });
          } catch (e) {
            console.warn('[Inventory Sync] Deduct error:', e);
          }
        }
      }
    }

    // 2. Double-entry ledger outflow
    if (amount > 0) {
      if (record.paymentMethod === 'Cash') {
        const ledgerEntry = {
          id: 'vld_' + record.id,
          uid: effectiveUid,
          type: 'OUTFLOW',
          amount: amount,
          source: 'VEHICLE_EXPENSE',
          referenceId: String(record.id),
          description: `Vehicle Expense (${record.type}): ${record.vehicleNo || ''} - ${record.description || ''}`,
          date: record.date || new Date().toISOString().split('T')[0],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        await saveRecordLocal('cashLedger', ledgerEntry);
        if (hasCloudAccess && firestoreDb) {
          try {
            await setDoc(doc(firestoreDb, 'cashLedger', ledgerEntry.id), ledgerEntry, { merge: true });
          } catch (e) {
            console.warn('[Ledger Sync] Cash write error:', e);
          }
        }
      } else if (record.paymentMethod === 'Bank Transfer' || record.paymentMethod === 'Card' || record.paymentMethod === 'Cheque') {
        if (record.bankAccountId) {
          const bank = bankAccounts.find(b => String(b.id) === String(record.bankAccountId));
          if (bank) {
            const updatedBank = {
              ...bank,
              balance: Math.max(0, (Number(bank.balance) || 0) - amount),
              updatedAt: new Date().toISOString()
            };
            await saveRecordLocal('bankAccounts', updatedBank);
            setBankAccounts(prev => prev.map(b => String(b.id) === String(updatedBank.id) ? updatedBank : b));
            if (hasCloudAccess && firestoreDb) {
              try {
                await setDoc(doc(firestoreDb, 'bankAccounts', String(updatedBank.id)), updatedBank, { merge: true });
              } catch (e) {
                console.warn('[Ledger Sync] Bank write error:', e);
              }
            }
          }
        }
      }
    }
  };

  const reverseInventoryAndLedger = async (record) => {
    const amount = Number(record.amount) || 0;

    // 1. Inventory stock rollback
    if (record.inventoryItemId && Number(record.inventoryQuantity) > 0) {
      const item = inventoryItems.find(i => String(i.id) === String(record.inventoryItemId));
      if (item) {
        const qtyToRestore = Number(record.inventoryQuantity) || 1;
        const updatedItem = {
          ...item,
          stock: (Number(item.stock) || 0) + qtyToRestore,
          updatedAt: new Date().toISOString()
        };
        await saveRecordLocal('products', updatedItem);
        setInventoryItems(prev => prev.map(p => String(p.id) === String(updatedItem.id) ? updatedItem : p));
        if (hasCloudAccess && firestoreDb) {
          try {
            await setDoc(doc(firestoreDb, 'products', String(updatedItem.id)), updatedItem, { merge: true });
          } catch (e) {
            console.warn('[Inventory Sync] Rollback error:', e);
          }
        }
      }
    }

    // 2. Ledger reversal
    if (amount > 0) {
      if (record.paymentMethod === 'Cash') {
        const ledgerId = 'vld_' + record.id;
        await deleteRecordLocal('cashLedger', ledgerId);
        if (hasCloudAccess && firestoreDb) {
          try {
            await deleteDoc(doc(firestoreDb, 'cashLedger', ledgerId));
          } catch (e) {
            console.warn('[Ledger Reversal] Cash delete error:', e);
          }
        }
      } else if (record.paymentMethod === 'Bank Transfer' || record.paymentMethod === 'Card' || record.paymentMethod === 'Cheque') {
        if (record.bankAccountId) {
          const bank = bankAccounts.find(b => String(b.id) === String(record.bankAccountId));
          if (bank) {
            const updatedBank = {
              ...bank,
              balance: (Number(bank.balance) || 0) + amount,
              updatedAt: new Date().toISOString()
            };
            await saveRecordLocal('bankAccounts', updatedBank);
            setBankAccounts(prev => prev.map(b => String(b.id) === String(updatedBank.id) ? updatedBank : b));
            if (hasCloudAccess && firestoreDb) {
              try {
                await setDoc(doc(firestoreDb, 'bankAccounts', String(updatedBank.id)), updatedBank, { merge: true });
              } catch (e) {
                console.warn('[Ledger Reversal] Bank refund error:', e);
              }
            }
          }
        }
      }
    }
  };

  const handleOpenModal = (expenseToEdit = null) => {
    if (expenseToEdit) {
      setEditingExpense(expenseToEdit);
      setFormData({
        vehicleId: expenseToEdit.vehicleId || '',
        type: expenseToEdit.type || 'Fuel',
        amount: String(expenseToEdit.amount || ''),
        paymentMethod: expenseToEdit.paymentMethod || 'Cash',
        bankAccountId: expenseToEdit.bankAccountId || '',
        date: expenseToEdit.date || new Date().toISOString().split('T')[0],
        supplierName: expenseToEdit.supplierName || '',
        meterReading: String(expenseToEdit.meterReading || ''),
        liters: String(expenseToEdit.liters || ''),
        inventoryItemId: expenseToEdit.inventoryItemId || '',
        inventoryQuantity: String(expenseToEdit.inventoryQuantity || '1'),
        description: expenseToEdit.description || '',
        referenceNo: expenseToEdit.referenceNo || ''
      });
    } else {
      setEditingExpense(null);
      setFormData({
        vehicleId: vehicles[0]?.id ? String(vehicles[0].id) : '',
        type: 'Fuel',
        amount: '',
        paymentMethod: 'Cash',
        bankAccountId: bankAccounts[0]?.id ? String(bankAccounts[0].id) : '',
        date: new Date().toISOString().split('T')[0],
        supplierName: '',
        meterReading: '',
        liters: '',
        inventoryItemId: '',
        inventoryQuantity: '1',
        description: '',
        referenceNo: 'VEXP-' + Math.floor(100000 + Math.random() * 900000)
      });
    }
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const numAmount = parseFloat(formData.amount);
    if (!formData.vehicleId || isNaN(numAmount) || numAmount <= 0) {
      setErrorMsg('Please select a vehicle and enter a valid amount.');
      return;
    }

    try {
      setIsSaving(true);
      const now = new Date().toISOString();
      const expId = editingExpense ? String(editingExpense.id) : 'vexp_' + Date.now();
      const vehicleObj = vehicles.find(v => String(v.id) === String(formData.vehicleId));

      if (editingExpense) {
        await reverseInventoryAndLedger(editingExpense);
      }

      const expenseRecord = {
        id: expId,
        uid: effectiveUid,
        vehicleId: formData.vehicleId,
        vehicleNo: vehicleObj?.vehicleNo || '',
        type: formData.type,
        amount: numAmount,
        paymentMethod: formData.paymentMethod,
        bankAccountId: formData.bankAccountId || null,
        date: formData.date || now.split('T')[0],
        supplierName: formData.supplierName.trim(),
        meterReading: parseFloat(formData.meterReading) || null,
        liters: parseFloat(formData.liters) || null,
        inventoryItemId: formData.inventoryItemId || null,
        inventoryQuantity: parseFloat(formData.inventoryQuantity) || 0,
        description: formData.description.trim(),
        referenceNo: formData.referenceNo.trim() || ('VEXP-' + Date.now().toString().slice(-6)),
        updatedAt: now,
        createdAt: editingExpense?.createdAt || now
      };

      await saveRecordLocal('vehicleExpenses', expenseRecord);
      await applyInventoryAndLedger(expenseRecord);

      if (hasCloudAccess && firestoreDb) {
        try {
          await setDoc(doc(firestoreDb, 'vehicleExpenses', expId), expenseRecord, { merge: true });
        } catch (fErr) {
          console.warn('[VehicleExpenseTab] Firestore write error:', fErr);
        }
      }

      setVehicleExpenses(prev => {
        const filtered = prev.filter(item => String(item.id) !== expId);
        return [expenseRecord, ...filtered].sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt));
      });

      setSuccessMsg(editingExpense ? 'Vehicle expense updated!' : 'Vehicle expense recorded successfully!');
      setIsModalOpen(false);
      setEditingExpense(null);
    } catch (err) {
      console.error('[VehicleExpenseTab] Save Error:', err);
      setErrorMsg('Failed to save vehicle expense.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (expItem) => {
    if (!window.confirm(`Delete expense of ${formatLKR(expItem.amount)} (${expItem.type} - ${expItem.vehicleNo})?`)) {
      return;
    }

    try {
      setIsSaving(true);
      const expId = String(expItem.id);

      await reverseInventoryAndLedger(expItem);
      await deleteRecordLocal('vehicleExpenses', expId);

      if (hasCloudAccess && firestoreDb) {
        try {
          await deleteDoc(doc(firestoreDb, 'vehicleExpenses', expId));
        } catch (fErr) {
          console.warn('[VehicleExpenseTab] Firestore delete error:', fErr);
        }
      }

      setVehicleExpenses(prev => prev.filter(item => String(item.id) !== expId));
      setSuccessMsg('Expense deleted and ledger/inventory restored.');
    } catch (err) {
      console.error('[VehicleExpenseTab] Delete Error:', err);
      setErrorMsg('Failed to delete vehicle expense.');
    } finally {
      setIsSaving(false);
    }
  };

  const filteredExpenses = useMemo(() => {
    const now = new Date();
    let startDate = null;
    let endDate = null;

    if (dateRange === 'today') {
      const todayStr = now.toISOString().split('T')[0];
      startDate = new Date(todayStr + 'T00:00:00');
      endDate = new Date(todayStr + 'T23:59:59');
    } else if (dateRange === 'this_week') {
      const day = now.getDay() || 7;
      const monday = new Date(now);
      monday.setDate(now.getDate() - day + 1);
      startDate = new Date(monday.toISOString().split('T')[0] + 'T00:00:00');
      endDate = new Date(now.toISOString().split('T')[0] + 'T23:59:59');
    } else if (dateRange === 'this_month') {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
      endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    } else if (dateRange === 'this_year') {
      startDate = new Date(now.getFullYear(), 0, 1, 0, 0, 0);
      endDate = new Date(now.getFullYear(), 11, 31, 23, 59, 59);
    } else if (dateRange === 'custom') {
      if (customStartDate) startDate = new Date(customStartDate + 'T00:00:00');
      if (customEndDate) endDate = new Date(customEndDate + 'T23:59:59');
    }

    return vehicleExpenses.filter(exp => {
      if (startDate || endDate) {
        const expDate = new Date(exp.date || exp.createdAt);
        if (startDate && expDate < startDate) return false;
        if (endDate && expDate > endDate) return false;
      }

      if (selectedVehicle !== 'ALL' && String(exp.vehicleId) !== String(selectedVehicle)) {
        return false;
      }

      if (selectedType !== 'ALL' && exp.type !== selectedType) {
        return false;
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const refMatch = exp.referenceNo?.toLowerCase().includes(q);
        const vMatch = exp.vehicleNo?.toLowerCase().includes(q);
        const suppMatch = exp.supplierName?.toLowerCase().includes(q);
        const descMatch = exp.description?.toLowerCase().includes(q);
        if (!refMatch && !vMatch && !suppMatch && !descMatch) return false;
      }

      return true;
    });
  }, [vehicleExpenses, dateRange, customStartDate, customEndDate, selectedVehicle, selectedType, searchTerm]);

  const stats = useMemo(() => {
    let total = 0;
    let fuelTotal = 0;
    let maintenanceTotal = 0;
    let otherTotal = 0;

    filteredExpenses.forEach(exp => {
      const amt = Number(exp.amount) || 0;
      total += amt;
      if (exp.type === 'Fuel') fuelTotal += amt;
      else if (exp.type === 'Maintenance' || exp.type === 'Spare Parts' || exp.type === 'Tyres') maintenanceTotal += amt;
      else otherTotal += amt;
    });

    return { total, fuelTotal, maintenanceTotal, otherTotal };
  }, [filteredExpenses]);

  const handlePrintVoucher = (voucher) => {
    if (!printIframeRef.current) return;
    const iframe = printIframeRef.current;
    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (!doc) return;

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Vehicle Expense Voucher - ${voucher.referenceNo}</title>
        <style>
          @page { size: A4 portrait; margin: 15mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; padding: 20px; }
          .box { border: 2px solid #0f172a; border-radius: 8px; padding: 24px; max-width: 800px; margin: 0 auto; }
          .header { display: flex; justify-content: space-between; border-bottom: 2px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 20px; }
          .title { font-size: 22px; font-weight: 800; color: #0f172a; text-transform: uppercase; margin: 0; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 20px; background: #f8fafc; padding: 16px; border-radius: 6px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
          th { background: #0f172a; color: white; text-align: left; padding: 10px; font-size: 13px; }
          td { padding: 12px 10px; border-bottom: 1px solid #e2e8f0; font-size: 14px; }
          .amount { background: #f1f5f9; font-weight: 800; font-size: 16px; }
          .signatures { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-top: 50px; }
          .sig-box { text-align: center; border-top: 1px dashed #64748b; padding-top: 8px; font-size: 12px; font-weight: 600; }
        </style>
      </head>
      <body>
        <div class="box">
          <div class="header">
            <div>
              <h1 class="title">Vehicle Expense Voucher</h1>
              <div style="font-size:13px;color:#64748b;margin-top:4px;">Weerakkodi Fleet Operations</div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 16px; font-weight: 800; color: #dc2626;">${voucher.referenceNo}</div>
              <div style="font-size: 13px; color: #64748b;">Date: ${voucher.date}</div>
            </div>
          </div>
          <div class="grid">
            <div><strong>Vehicle:</strong> ${voucher.vehicleNo}</div>
            <div><strong>Expense Type:</strong> ${voucher.type}</div>
            <div><strong>Supplier / Vendor:</strong> ${voucher.supplierName || 'N/A'}</div>
            <div><strong>Payment Mode:</strong> ${voucher.paymentMethod}</div>
            ${voucher.meterReading ? `<div><strong>Odometer:</strong> ${voucher.meterReading} KM</div>` : ''}
            ${voucher.liters ? `<div><strong>Fuel Quantity:</strong> ${voucher.liters} Liters</div>` : ''}
          </div>
          <table>
            <thead>
              <tr><th>Description</th><th style="text-align: right;">Amount</th></tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>${voucher.type}</strong><div style="color:#64748b;font-size:13px;">${voucher.description || 'Vehicle Operational Expense'}</div></td>
                <td style="text-align: right; font-weight: 700;">${formatLKR(voucher.amount)}</td>
              </tr>
              <tr class="amount">
                <td>Total Net Outflow</td>
                <td style="text-align: right; color: #dc2626;">${formatLKR(voucher.amount)}</td>
              </tr>
            </tbody>
          </table>
          <div class="signatures">
            <div class="sig-box">Fleet Officer</div>
            <div class="sig-box">Accountant</div>
            <div class="sig-box">Driver / Payee</div>
          </div>
        </div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `;

    doc.open();
    doc.write(htmlContent);
    doc.close();
  };

  const handleExportCSV = () => {
    if (filteredExpenses.length === 0) return alert('No records to export.');
    const headers = ['Date', 'Reference No', 'Vehicle No', 'Type', 'Supplier', 'Payment Mode', 'Amount', 'Odometer (KM)', 'Fuel (L)', 'Notes'];
    const rows = filteredExpenses.map(e => [
      e.date || '',
      `"${e.referenceNo || ''}"`,
      `"${e.vehicleNo || ''}"`,
      `"${e.type || ''}"`,
      `"${e.supplierName || ''}"`,
      `"${e.paymentMethod || ''}"`,
      Number(e.amount || 0).toFixed(2),
      e.meterReading || '',
      e.liters || '',
      `"${(e.description || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `Vehicle_Expenses_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      <iframe ref={printIframeRef} className="hidden w-0 h-0 border-0" title="Print Engine" />

      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-center gap-3 text-red-700">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <p className="text-sm font-semibold">{errorMsg}</p>
        </div>
      )}
      {successMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-3 text-emerald-700">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
          <p className="text-sm font-semibold">{successMsg}</p>
        </div>
      )}

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Fleet Outflow</span>
            <div className="p-2 bg-red-50 text-red-600 rounded-lg"><Car className="w-4 h-4" /></div>
          </div>
          <div className="text-2xl font-black text-slate-900">{formatLKR(stats.total)}</div>
          <p className="text-xs text-slate-500 mt-1 font-medium">{filteredExpenses.length} transactions</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Fuel & Energy</span>
            <div className="p-2 bg-amber-50 text-amber-600 rounded-lg"><Fuel className="w-4 h-4" /></div>
          </div>
          <div className="text-2xl font-black text-amber-600">{formatLKR(stats.fuelTotal)}</div>
          <p className="text-xs text-slate-500 mt-1 font-medium">Diesel / Petrol costs</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Maintenance & Parts</span>
            <div className="p-2 bg-blue-50 text-blue-600 rounded-lg"><Wrench className="w-4 h-4" /></div>
          </div>
          <div className="text-2xl font-black text-blue-600">{formatLKR(stats.maintenanceTotal)}</div>
          <p className="text-xs text-slate-500 mt-1 font-medium">Repairs & replacement stock</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Permits, Fines & Others</span>
            <div className="p-2 bg-purple-50 text-purple-600 rounded-lg"><ShieldCheck className="w-4 h-4" /></div>
          </div>
          <div className="text-2xl font-black text-purple-600">{formatLKR(stats.otherTotal)}</div>
          <p className="text-xs text-slate-500 mt-1 font-medium">Licenses, insurance & allowances</p>
        </div>
      </div>

      {/* Action and Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 w-full">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Search ref, vehicle, supplier..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white"
              />
            </div>

            <select
              value={selectedVehicle}
              onChange={(e) => setSelectedVehicle(e.target.value)}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl font-medium"
            >
              <option value="ALL">All Vehicles</option>
              {vehicles.map(v => (
                <option key={v.id} value={v.id}>{v.vehicleNo} ({v.make})</option>
              ))}
            </select>

            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl font-medium"
            >
              <option value="ALL">All Expense Types</option>
              {EXPENSE_TYPES.map(t => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>

            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value)}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl font-medium"
            >
              <option value="today">Today</option>
              <option value="this_week">This Week</option>
              <option value="this_month">This Month</option>
              <option value="this_year">This Year</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button onClick={handleExportCSV} className="px-3.5 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-xl hover:bg-slate-50 flex items-center gap-1.5 shadow-sm">
              <Download className="w-4 h-4 text-slate-500" /> CSV
            </button>
            <button onClick={() => handleOpenModal()} className="px-4 py-2 text-sm font-bold text-white bg-red-600 rounded-xl hover:bg-red-700 flex items-center gap-2 shadow-md">
              <Plus className="w-4 h-4" /> Add Expense
            </button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-slate-400">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-2" />
            <p className="text-sm font-medium">Loading vehicle expenses...</p>
          </div>
        ) : filteredExpenses.length === 0 ? (
          <div className="py-16 text-center text-slate-400">
            <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-base font-bold text-slate-600">No vehicle expenses recorded</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-xs uppercase tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Voucher No</th>
                  <th className="py-3.5 px-4">Vehicle</th>
                  <th className="py-3.5 px-4">Type</th>
                  <th className="py-3.5 px-4">Supplier / Notes</th>
                  <th className="py-3.5 px-4">Payment Mode</th>
                  <th className="py-3.5 px-4 text-right">Amount</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredExpenses.map((exp) => {
                  const typeObj = EXPENSE_TYPES.find(t => t.id === exp.type);
                  return (
                    <tr key={exp.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">{exp.date}</td>
                      <td className="py-3.5 px-4 font-mono text-xs font-bold text-slate-700 whitespace-nowrap">{exp.referenceNo || '—'}</td>
                      <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Car className="w-4 h-4 text-slate-400" />
                          {exp.vehicleNo}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold text-white"
                          style={{ backgroundColor: typeObj?.color || '#475569' }}
                        >
                          {exp.type}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs truncate">
                        <div className="font-bold text-slate-900 truncate">{exp.supplierName || 'Direct'}</div>
                        {exp.description && <div className="text-xs text-slate-400 truncate">{exp.description}</div>}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="text-xs font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                          {exp.paymentMethod}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-black text-slate-900 whitespace-nowrap text-base">
                        {formatLKR(exp.amount)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button onClick={() => handlePrintVoucher(exp)} className="p-1.5 text-slate-500 hover:text-slate-800 rounded">
                            <Printer className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleOpenModal(exp)} className="p-1.5 text-blue-600 hover:text-blue-800 rounded">
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleDelete(exp)} className="p-1.5 text-red-600 hover:text-red-800 rounded">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h2 className="text-lg font-black tracking-tight flex items-center gap-2">
                <Car className="w-5 h-5 text-red-400" />
                {editingExpense ? 'Edit Vehicle Expense' : 'Record Vehicle Expense'}
              </h2>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Target Vehicle *</label>
                  <select
                    value={formData.vehicleId}
                    onChange={(e) => setFormData({ ...formData, vehicleId: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    <option value="">-- Select Vehicle --</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>{v.vehicleNo} ({v.make} {v.model})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Expense Type *</label>
                  <select
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    {EXPENSE_TYPES.map((t) => (
                      <option key={t.id} value={t.id}>{t.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Amount (LKR) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="0.00"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Date *</label>
                  <input
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Payment Mode *</label>
                  <select
                    value={formData.paymentMethod}
                    onChange={(e) => setFormData({ ...formData, paymentMethod: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    {PAYMENT_MODES.map((pm) => (
                      <option key={pm.id} value={pm.id}>{pm.label}</option>
                    ))}
                  </select>
                </div>

                {formData.paymentMethod !== 'Cash' && formData.paymentMethod !== 'Credit' && (
                  <div className="sm:col-span-2 bg-blue-50/60 p-3 rounded-xl border border-blue-200">
                    <label className="block text-xs font-bold text-blue-900 uppercase mb-1">Source Bank Account *</label>
                    <select
                      value={formData.bankAccountId}
                      onChange={(e) => setFormData({ ...formData, bankAccountId: e.target.value })}
                      required
                      className="w-full px-3 py-2 text-sm bg-white border border-blue-300 rounded-xl"
                    >
                      <option value="">-- Select Bank Account --</option>
                      {bankAccounts.map((b) => (
                        <option key={b.id} value={b.id}>{b.accountName} - {b.bankName} (Bal: {formatLKR(b.balance)})</option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Supplier / Station Name</label>
                  <input
                    type="text"
                    placeholder="e.g. CEYPETCO, Metro Auto Care"
                    value={formData.supplierName}
                    onChange={(e) => setFormData({ ...formData, supplierName: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Odometer (KM)</label>
                  <input
                    type="number"
                    placeholder="e.g. 145200"
                    value={formData.meterReading}
                    onChange={(e) => setFormData({ ...formData, meterReading: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                {formData.type === 'Fuel' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Fuel Quantity (Liters)</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="e.g. 45.5"
                      value={formData.liters}
                      onChange={(e) => setFormData({ ...formData, liters: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                    />
                  </div>
                )}

                {formData.type === 'Spare Parts' && (
                  <div className="sm:col-span-2 bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
                    <label className="block text-xs font-bold text-slate-700 uppercase">Deduct From Inventory Parts (Optional)</label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={formData.inventoryItemId}
                        onChange={(e) => setFormData({ ...formData, inventoryItemId: e.target.value })}
                        className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="">-- No Inventory Deduction --</option>
                        {inventoryItems.map((item) => (
                          <option key={item.id} value={item.id}>{item.name} (Stock: {item.stock || 0})</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        placeholder="Quantity"
                        value={formData.inventoryQuantity}
                        onChange={(e) => setFormData({ ...formData, inventoryQuantity: e.target.value })}
                        className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Notes / Description</label>
                  <textarea
                    rows={2}
                    placeholder="Work details, part numbers, warranty notes..."
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-2.5">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={isSaving} className="px-5 py-2 text-sm font-bold text-white bg-red-600 rounded-xl hover:bg-red-700 flex items-center gap-1.5">
                  {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  Save Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
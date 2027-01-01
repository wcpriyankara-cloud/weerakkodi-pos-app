// components/ExpenseManager.jsx
'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { 
  db, 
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
  DollarSign,
  Download,
  Printer,
  RefreshCw,
  X,
  Check,
  AlertCircle,
  FileText,
  ArrowDownLeft,
  Tag,
  Building2,
  Upload,
  PieChart,
  ShieldAlert,
  CheckCircle2,
  Car,
  Image as ImageIcon
} from 'lucide-react';

const DEFAULT_CATEGORIES = [
  { name: 'Rent & Lease', color: '#EF4444', isDefault: true },
  { name: 'Electricity & Utilities', color: '#F59E0B', isDefault: true },
  { name: 'Water & Municipal', color: '#3B82F6', isDefault: true },
  { name: 'Telephone & Internet', color: '#8B5CF6', isDefault: true },
  { name: 'Salaries & Wages', color: '#10B981', isDefault: true },
  { name: 'Staff Meals & Welfare', color: '#EC4899', isDefault: true },
  { name: 'Office Supplies & Stationery', color: '#6366F1', isDefault: true },
  { name: 'Marketing & Advertising', color: '#14B8A6', isDefault: true },
  { name: 'Repairs & Maintenance', color: '#F97316', isDefault: true },
  { name: 'Fuel & Transport', color: '#EAB308', isDefault: true },
  { name: 'Insurance & Legal', color: '#64748B', isDefault: true },
  { name: 'Bank Charges & Interest', color: '#94A3B8', isDefault: true },
  { name: 'Taxes & Licenses', color: '#DC2626', isDefault: true },
  { name: 'Miscellaneous Expenses', color: '#475569', isDefault: true },
];

const PAYMENT_METHODS = [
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

export default function ExpenseManager() {
  const { user, userProfile, isPro } = useAuth();
  
  const isSuperAdmin = user?.email?.toLowerCase() === 'wcpriyankara@gmail.com' || userProfile?.role === 'super_admin';
  const hasCloudAccess = isPro || isSuperAdmin;
  const effectiveUid = user?.uid || userProfile?.uid || 'default_tenant';

  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [dateRange, setDateRange] = useState('this_month');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);

  const [formData, setFormData] = useState({
    category: 'Electricity & Utilities',
    amount: '',
    paymentMethod: 'Cash',
    bankAccountId: '',
    date: new Date().toISOString().split('T')[0],
    payee: '',
    referenceNo: '',
    description: '',
    vehicleId: '',
    taxDeductible: false,
    receiptImage: null
  });

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState('#3B82F6');

  const printIframeRef = useRef(null);

  const loadLocalData = useCallback(async () => {
    try {
      setIsLoading(true);

      const expTable = getDexieTableSafe('expenses');
      let rawExpenses = expTable ? await expTable.toArray() : [];
      if (!rawExpenses || rawExpenses.length === 0) {
        const fallback = getRecordsLocal('expenses');
        rawExpenses = Array.isArray(fallback) ? fallback : [];
      }
      setExpenses(rawExpenses.filter(e => isMatchingTenant(e, effectiveUid)).sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt)));

      const catTable = getDexieTableSafe('expenseCategories');
      let rawCats = catTable ? await catTable.toArray() : [];
      if (!rawCats || rawCats.length === 0) {
        const fallback = getRecordsLocal('expenseCategories');
        rawCats = Array.isArray(fallback) ? fallback : [];
      }
      
      let tenantCats = rawCats.filter(c => isMatchingTenant(c, effectiveUid));
      if (tenantCats.length === 0) {
        tenantCats = DEFAULT_CATEGORIES.map(c => ({
          ...c,
          id: 'cat_' + Math.random().toString(36).substr(2, 9),
          uid: effectiveUid,
          createdAt: new Date().toISOString()
        }));
        for (const cat of tenantCats) {
          await saveRecordLocal('expenseCategories', cat);
        }
      }
      setCategories(tenantCats);

      const bankTable = getDexieTableSafe('bankAccounts');
      let rawBanks = bankTable ? await bankTable.toArray() : [];
      if (!rawBanks || rawBanks.length === 0) {
        rawBanks = getRecordsLocal('bankAccounts') || [];
      }
      setBankAccounts(rawBanks.filter(b => isMatchingTenant(b, effectiveUid)));

      const vTable = getDexieTableSafe('vehicles');
      let rawVehicles = vTable ? await vTable.toArray() : [];
      if (!rawVehicles || rawVehicles.length === 0) {
        rawVehicles = getRecordsLocal('vehicles') || [];
      }
      setVehicles(rawVehicles.filter(v => isMatchingTenant(v, effectiveUid)));

    } catch (err) {
      console.error('[ExpenseManager] Local Load Error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [effectiveUid]);

  useEffect(() => {
    loadLocalData();
  }, [loadLocalData]);

  useEffect(() => {
    if (!hasCloudAccess || !firestoreDb || effectiveUid === 'default_tenant') return;

    try {
      const q = query(collection(firestoreDb, 'expenses'), where('uid', '==', effectiveUid));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const cloudDocs = [];
        snapshot.forEach((d) => {
          cloudDocs.push({ id: d.id, ...d.data() });
        });
        if (cloudDocs.length > 0) {
          setExpenses(cloudDocs.sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt)));
          cloudDocs.forEach(item => saveRecordLocal('expenses', item));
        }
      }, (err) => {
        console.warn('[ExpenseManager] Firestore Listener Warn:', err);
      });

      return () => unsubscribe();
    } catch (err) {
      console.warn('[ExpenseManager] Firestore Setup Warn:', err);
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

  const applyLedgerOutflow = async (expenseRecord) => {
    const amount = Number(expenseRecord.amount) || 0;
    if (amount <= 0) return;

    if (expenseRecord.paymentMethod === 'Cash') {
      const ledgerEntry = {
        id: 'cld_' + expenseRecord.id,
        uid: effectiveUid,
        type: 'OUTFLOW',
        amount: amount,
        source: 'EXPENSE',
        referenceId: String(expenseRecord.id),
        description: `Expense: ${expenseRecord.category} - ${expenseRecord.payee || 'Direct'} (${expenseRecord.description || ''})`,
        date: expenseRecord.date || new Date().toISOString().split('T')[0],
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
    } else if (expenseRecord.paymentMethod === 'Bank Transfer' || expenseRecord.paymentMethod === 'Card' || expenseRecord.paymentMethod === 'Cheque') {
      if (expenseRecord.bankAccountId) {
        const bank = bankAccounts.find(b => String(b.id) === String(expenseRecord.bankAccountId));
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
  };

  const reverseLedgerOutflow = async (expenseRecord) => {
    const amount = Number(expenseRecord.amount) || 0;
    if (amount <= 0) return;

    if (expenseRecord.paymentMethod === 'Cash') {
      const ledgerId = 'cld_' + expenseRecord.id;
      await deleteRecordLocal('cashLedger', ledgerId);
      if (hasCloudAccess && firestoreDb) {
        try {
          await deleteDoc(doc(firestoreDb, 'cashLedger', ledgerId));
        } catch (e) {
          console.warn('[Ledger Reversal] Cash delete error:', e);
        }
      }
    } else if (expenseRecord.paymentMethod === 'Bank Transfer' || expenseRecord.paymentMethod === 'Card' || expenseRecord.paymentMethod === 'Cheque') {
      if (expenseRecord.bankAccountId) {
        const bank = bankAccounts.find(b => String(b.id) === String(expenseRecord.bankAccountId));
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
  };

  const handleReceiptUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (JPG, PNG).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 1000;
        const MAX_HEIGHT = 1000;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.7);
        setFormData(prev => ({ ...prev, receiptImage: compressedBase64 }));
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handleOpenAddModal = (expenseToEdit = null) => {
    if (expenseToEdit) {
      setEditingExpense(expenseToEdit);
      setFormData({
        category: expenseToEdit.category || 'Electricity & Utilities',
        amount: String(expenseToEdit.amount || ''),
        paymentMethod: expenseToEdit.paymentMethod || 'Cash',
        bankAccountId: expenseToEdit.bankAccountId || '',
        date: expenseToEdit.date || new Date().toISOString().split('T')[0],
        payee: expenseToEdit.payee || '',
        referenceNo: expenseToEdit.referenceNo || '',
        description: expenseToEdit.description || '',
        vehicleId: expenseToEdit.vehicleId || '',
        taxDeductible: Boolean(expenseToEdit.taxDeductible),
        receiptImage: expenseToEdit.receiptImage || null
      });
    } else {
      setEditingExpense(null);
      const randomRef = 'EXP-' + Math.floor(100000 + Math.random() * 900000);
      setFormData({
        category: categories[0]?.name || 'Electricity & Utilities',
        amount: '',
        paymentMethod: 'Cash',
        bankAccountId: bankAccounts[0]?.id ? String(bankAccounts[0].id) : '',
        date: new Date().toISOString().split('T')[0],
        payee: '',
        referenceNo: randomRef,
        description: '',
        vehicleId: '',
        taxDeductible: false,
        receiptImage: null
      });
    }
    setIsAddModalOpen(true);
  };

  const handleSaveExpense = async (e) => {
    e.preventDefault();
    const numAmount = parseFloat(formData.amount);
    if (!formData.category || isNaN(numAmount) || numAmount <= 0) {
      setErrorMsg('Please enter a valid expense category and amount.');
      return;
    }

    if ((formData.paymentMethod === 'Bank Transfer' || formData.paymentMethod === 'Cheque') && !formData.bankAccountId && bankAccounts.length > 0) {
      setErrorMsg('Please select a valid Bank Account for this payment method.');
      return;
    }

    try {
      setIsSaving(true);
      const now = new Date().toISOString();
      const expenseId = editingExpense ? String(editingExpense.id) : 'exp_' + Date.now();

      if (editingExpense) {
        await reverseLedgerOutflow(editingExpense);
      }

      const expenseRecord = {
        id: expenseId,
        uid: effectiveUid,
        category: formData.category,
        amount: numAmount,
        paymentMethod: formData.paymentMethod,
        bankAccountId: formData.bankAccountId || null,
        date: formData.date || now.split('T')[0],
        payee: formData.payee.trim(),
        referenceNo: formData.referenceNo.trim() || ('EXP-' + Date.now().toString().slice(-6)),
        description: formData.description.trim(),
        vehicleId: formData.vehicleId || null,
        taxDeductible: Boolean(formData.taxDeductible),
        receiptImage: formData.receiptImage || null,
        updatedAt: now,
        createdAt: editingExpense?.createdAt || now
      };

      await saveRecordLocal('expenses', expenseRecord);
      await applyLedgerOutflow(expenseRecord);

      if (hasCloudAccess && firestoreDb) {
        try {
          await setDoc(doc(firestoreDb, 'expenses', expenseId), expenseRecord, { merge: true });
        } catch (fErr) {
          console.warn('[ExpenseManager] Firestore write error:', fErr);
        }
      }

      setExpenses(prev => {
        const filtered = prev.filter(item => String(item.id) !== String(expenseId));
        return [expenseRecord, ...filtered].sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt));
      });

      setSuccessMsg(editingExpense ? 'Expense updated successfully!' : 'Expense recorded successfully!');
      setIsAddModalOpen(false);
      setEditingExpense(null);
    } catch (err) {
      console.error('[ExpenseManager] Save Error:', err);
      setErrorMsg('Failed to save expense. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteExpense = async (expenseItem) => {
    if (!window.confirm(`Delete expense of ${formatLKR(expenseItem.amount)} (${expenseItem.category})? This will reverse any cash/bank deductions.`)) {
      return;
    }

    try {
      setIsSaving(true);
      const expId = String(expenseItem.id);

      await reverseLedgerOutflow(expenseItem);
      await deleteRecordLocal('expenses', expId);

      if (hasCloudAccess && firestoreDb) {
        try {
          await deleteDoc(doc(firestoreDb, 'expenses', expId));
        } catch (fErr) {
          console.warn('[ExpenseManager] Firestore delete error:', fErr);
        }
      }

      setExpenses(prev => prev.filter(item => String(item.id) !== expId));
      setSuccessMsg('Expense deleted and ledger reversed successfully.');
    } catch (err) {
      console.error('[ExpenseManager] Delete Error:', err);
      setErrorMsg('Failed to delete expense.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddCategory = async (e) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;

    try {
      const newCat = {
        id: 'cat_' + Date.now(),
        uid: effectiveUid,
        name: newCategoryName.trim(),
        color: newCategoryColor || '#3B82F6',
        isDefault: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      await saveRecordLocal('expenseCategories', newCat);
      if (hasCloudAccess && firestoreDb) {
        try {
          await setDoc(doc(firestoreDb, 'expenseCategories', newCat.id), newCat, { merge: true });
        } catch (fErr) {
          console.warn('[Category] Cloud sync warn:', fErr);
        }
      }

      setCategories(prev => [...prev, newCat]);
      setNewCategoryName('');
      setSuccessMsg('Category added successfully.');
    } catch (err) {
      setErrorMsg('Failed to create category.');
    }
  };

  const handleDeleteCategory = async (catId) => {
    const cat = categories.find(c => c.id === catId);
    if (!cat) return;
    if (cat.isDefault) {
      alert('System default categories cannot be deleted.');
      return;
    }

    if (!window.confirm(`Delete category "${cat.name}"?`)) return;

    try {
      await deleteRecordLocal('expenseCategories', catId);
      if (hasCloudAccess && firestoreDb) {
        try {
          await deleteDoc(doc(firestoreDb, 'expenseCategories', catId));
        } catch (e) {
          console.warn('[Category] Delete cloud warn:', e);
        }
      }
      setCategories(prev => prev.filter(c => c.id !== catId));
      setSuccessMsg('Category removed.');
    } catch (err) {
      setErrorMsg('Failed to delete category.');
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
    } else if (dateRange === 'last_month') {
      startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0);
      endDate = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
    } else if (dateRange === 'this_year') {
      startDate = new Date(now.getFullYear(), 0, 1, 0, 0, 0);
      endDate = new Date(now.getFullYear(), 11, 31, 23, 59, 59);
    } else if (dateRange === 'custom') {
      if (customStartDate) startDate = new Date(customStartDate + 'T00:00:00');
      if (customEndDate) endDate = new Date(customEndDate + 'T23:59:59');
    }

    return expenses.filter(exp => {
      if (startDate || endDate) {
        const expDate = new Date(exp.date || exp.createdAt);
        if (startDate && expDate < startDate) return false;
        if (endDate && expDate > endDate) return false;
      }

      if (selectedCategory !== 'ALL' && exp.category !== selectedCategory) {
        return false;
      }

      if (selectedPaymentMethod !== 'ALL' && exp.paymentMethod !== selectedPaymentMethod) {
        return false;
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const refMatch = exp.referenceNo?.toLowerCase().includes(q);
        const payeeMatch = exp.payee?.toLowerCase().includes(q);
        const descMatch = exp.description?.toLowerCase().includes(q);
        const catMatch = exp.category?.toLowerCase().includes(q);
        if (!refMatch && !payeeMatch && !descMatch && !catMatch) return false;
      }

      return true;
    });
  }, [expenses, dateRange, customStartDate, customEndDate, selectedCategory, selectedPaymentMethod, searchTerm]);

  const stats = useMemo(() => {
    let total = 0;
    let cash = 0;
    let bank = 0;
    let todayTotal = 0;
    const todayStr = new Date().toISOString().split('T')[0];
    const categoryTotals = {};

    filteredExpenses.forEach(exp => {
      const amt = Number(exp.amount) || 0;
      total += amt;

      if (exp.paymentMethod === 'Cash') {
        cash += amt;
      } else {
        bank += amt;
      }

      if (exp.date === todayStr) {
        todayTotal += amt;
      }

      categoryTotals[exp.category] = (categoryTotals[exp.category] || 0) + amt;
    });

    let topCategory = 'None';
    let topCategoryAmount = 0;
    Object.entries(categoryTotals).forEach(([cat, amt]) => {
      if (amt > topCategoryAmount) {
        topCategory = cat;
        topCategoryAmount = amt;
      }
    });

    return { total, cash, bank, todayTotal, topCategory, topCategoryAmount };
  }, [filteredExpenses]);

  const handleExportCSV = () => {
    if (filteredExpenses.length === 0) {
      alert('No expense records to export.');
      return;
    }

    const headers = ['Date', 'Reference No', 'Category', 'Payee', 'Payment Mode', 'Amount (LKR)', 'Vehicle', 'Description'];
    const rows = filteredExpenses.map(exp => {
      const v = vehicles.find(item => String(item.id) === String(exp.vehicleId));
      return [
        exp.date || '',
        `"${exp.referenceNo || ''}"`,
        `"${exp.category || ''}"`,
        `"${exp.payee || ''}"`,
        `"${exp.paymentMethod || ''}"`,
        Number(exp.amount || 0).toFixed(2),
        `"${v?.vehicleNo || exp.vehicleId || ''}"`,
        `"${(exp.description || '').replace(/"/g, '""')}"`
      ];
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `Expense_Report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintVoucher = (voucherItem) => {
    if (!printIframeRef.current) return;

    const iframe = printIframeRef.current;
    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (!doc) return;

    const bank = bankAccounts.find(b => String(b.id) === String(voucherItem.bankAccountId));
    const vehicle = vehicles.find(v => String(v.id) === String(voucherItem.vehicleId));

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Payment Voucher - ${voucherItem.referenceNo}</title>
        <style>
          @page { size: A4 portrait; margin: 15mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; margin: 0; padding: 20px; }
          .voucher-box { border: 2px solid #0f172a; border-radius: 8px; padding: 24px; max-width: 800px; margin: 0 auto; }
          .header { display: flex; justify-content: space-between; border-bottom: 2px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 20px; }
          .title { font-size: 24px; font-weight: 800; color: #0f172a; text-transform: uppercase; margin: 0; }
          .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; background: #f8fafc; padding: 16px; border-radius: 6px; border: 1px solid #e2e8f0; font-size: 14px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
          th { background: #0f172a; color: white; text-align: left; padding: 10px 14px; font-size: 13px; text-transform: uppercase; }
          td { padding: 12px 14px; border-bottom: 1px solid #e2e8f0; font-size: 14px; }
          .amount-row { background: #f1f5f9; font-weight: 800; font-size: 16px; }
          .signatures { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-top: 50px; }
          .sig-box { text-align: center; border-top: 1px dashed #64748b; padding-top: 8px; font-size: 12px; font-weight: 600; color: #475569; }
        </style>
      </head>
      <body>
        <div class="voucher-box">
          <div class="header">
            <div>
              <h1 class="title">Payment Voucher</h1>
              <div style="font-size:13px;color:#64748b;margin-top:4px;">Weerakkodi Enterprise POS System</div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 16px; font-weight: 800; color: #dc2626;">${voucherItem.referenceNo}</div>
              <div style="font-size: 13px; color: #64748b; margin-top: 4px;">Date: ${voucherItem.date}</div>
            </div>
          </div>
          <div class="meta-grid">
            <div><strong>Paid To:</strong> ${voucherItem.payee || 'N/A'}</div>
            <div><strong>Mode:</strong> ${voucherItem.paymentMethod} ${bank ? `(${bank.accountName})` : ''}</div>
            <div><strong>Category:</strong> ${voucherItem.category}</div>
            <div><strong>Vehicle:</strong> ${vehicle ? vehicle.vehicleNo : 'None'}</div>
          </div>
          <table>
            <thead>
              <tr><th>Description / Purpose</th><th style="text-align: right;">Amount</th></tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>${voucherItem.category}</strong><div style="color:#64748b;font-size:13px;">${voucherItem.description || 'General Business Expense'}</div></td>
                <td style="text-align: right; font-weight: 700;">${formatLKR(voucherItem.amount)}</td>
              </tr>
              <tr class="amount-row">
                <td>Total Net Paid</td>
                <td style="text-align: right; color: #dc2626;">${formatLKR(voucherItem.amount)}</td>
              </tr>
            </tbody>
          </table>
          <div class="signatures">
            <div class="sig-box">Prepared By</div>
            <div class="sig-box">Approved By</div>
            <div class="sig-box">Receiver Signature</div>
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      <iframe ref={printIframeRef} className="hidden w-0 h-0 border-0" title="Print Engine" />

      {/* Header Bar */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-20 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-red-100 text-red-600 rounded-lg">
                <DollarSign className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
                  Expense Manager
                  {hasCloudAccess ? (
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold border border-emerald-200">
                      Pro Cloud
                    </span>
                  ) : (
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold border border-amber-200">
                      Free Offline (0% Quota)
                    </span>
                  )}
                </h1>
                <p className="text-sm text-slate-500 font-medium">
                  Record operational costs with double-entry cash and bank ledger deduction.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                onClick={() => setIsCategoryModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition shadow-sm"
              >
                <Tag className="w-4 h-4 text-slate-500" />
                Categories
              </button>
              <button
                onClick={handleExportCSV}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition shadow-sm"
              >
                <Download className="w-4 h-4 text-slate-500" />
                CSV
              </button>
              <button
                onClick={() => handleOpenAddModal()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-red-600 rounded-xl hover:bg-red-700 transition shadow-md"
              >
                <Plus className="w-4 h-4" />
                Add Expense
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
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
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Outflow</span>
              <div className="p-2 bg-red-50 text-red-600 rounded-lg"><ArrowDownLeft className="w-4 h-4" /></div>
            </div>
            <div className="text-2xl font-black text-slate-900">{formatLKR(stats.total)}</div>
            <p className="text-xs text-slate-500 mt-1 font-medium">{filteredExpenses.length} transactions</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Cash Register Outflow</span>
              <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><DollarSign className="w-4 h-4" /></div>
            </div>
            <div className="text-2xl font-black text-emerald-600">{formatLKR(stats.cash)}</div>
            <p className="text-xs text-slate-500 mt-1 font-medium">Direct cash ledger deductions</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Bank / Online Outflow</span>
              <div className="p-2 bg-blue-50 text-blue-600 rounded-lg"><Building2 className="w-4 h-4" /></div>
            </div>
            <div className="text-2xl font-black text-blue-600">{formatLKR(stats.bank)}</div>
            <p className="text-xs text-slate-500 mt-1 font-medium">Bank transfer / Card / Cheque</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Top Cost Center</span>
              <div className="p-2 bg-amber-50 text-amber-600 rounded-lg"><PieChart className="w-4 h-4" /></div>
            </div>
            <div className="text-lg font-black text-slate-900 truncate">{stats.topCategory}</div>
            <p className="text-xs text-amber-600 font-bold mt-1">{formatLKR(stats.topCategoryAmount)}</p>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Search ref, payee, notes..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-red-500"
              />
            </div>

            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-red-500 font-medium"
            >
              <option value="today">Today</option>
              <option value="this_week">This Week</option>
              <option value="this_month">This Month</option>
              <option value="last_month">Last Month</option>
              <option value="this_year">This Year</option>
              <option value="custom">Custom Date Range</option>
            </select>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-red-500 font-medium"
            >
              <option value="ALL">All Categories</option>
              {categories.map(cat => (
                <option key={cat.id} value={cat.name}>{cat.name}</option>
              ))}
            </select>

            <select
              value={selectedPaymentMethod}
              onChange={(e) => setSelectedPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-red-500 font-medium"
            >
              <option value="ALL">All Payment Modes</option>
              {PAYMENT_METHODS.map(p => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>

            <button
              onClick={() => {
                setDateRange('this_month');
                setSelectedCategory('ALL');
                setSelectedPaymentMethod('ALL');
                setSearchTerm('');
              }}
              className="w-full py-2 px-3 text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>

          {dateRange === 'custom' && (
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
              <span className="text-xs font-bold text-slate-500 uppercase">From:</span>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
              <span className="text-xs font-bold text-slate-500 uppercase">To:</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          )}
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="py-16 text-center text-slate-400">
              <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-2" />
              <p className="text-sm font-medium">Loading records...</p>
            </div>
          ) : filteredExpenses.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="text-base font-bold text-slate-600">No expenses found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-xs uppercase tracking-wider">
                  <tr>
                    <th className="py-3.5 px-4">Date</th>
                    <th className="py-3.5 px-4">Voucher / Ref</th>
                    <th className="py-3.5 px-4">Category</th>
                    <th className="py-3.5 px-4">Payee</th>
                    <th className="py-3.5 px-4">Payment Mode</th>
                    <th className="py-3.5 px-4 text-right">Amount</th>
                    <th className="py-3.5 px-4 text-center">Receipt</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredExpenses.map((exp) => {
                    const catObj = categories.find(c => c.name === exp.category);
                    const bankObj = bankAccounts.find(b => String(b.id) === String(exp.bankAccountId));
                    const vehicleObj = vehicles.find(v => String(v.id) === String(exp.vehicleId));

                    return (
                      <tr key={exp.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">{exp.date}</td>
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-slate-700 whitespace-nowrap">{exp.referenceNo || '—'}</td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold text-white"
                            style={{ backgroundColor: catObj?.color || '#475569' }}
                          >
                            {exp.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 max-w-xs truncate">
                          <div className="font-bold text-slate-900 truncate">{exp.payee || 'Direct'}</div>
                          {vehicleObj && (
                            <div className="inline-flex items-center gap-1 text-xs text-blue-600 font-semibold mt-0.5">
                              <Car className="w-3 h-3" />
                              {vehicleObj.vehicleNo}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="text-xs font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                            {exp.paymentMethod}
                          </span>
                          {bankObj && <div className="text-xs text-slate-400 mt-0.5">{bankObj.accountName}</div>}
                        </td>
                        <td className="py-3.5 px-4 text-right font-black text-slate-900 whitespace-nowrap text-base">
                          {formatLKR(exp.amount)}
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          {exp.receiptImage ? (
                            <button
                              onClick={() => {
                                const w = window.open('');
                                w.document.write(`<img src="${exp.receiptImage}" style="max-width:100%;height:auto;margin:20px auto;display:block;" />`);
                              }}
                              className="text-blue-600 hover:text-blue-800 p-1"
                              title="View Attached Receipt"
                            >
                              <ImageIcon className="w-4 h-4" />
                            </button>
                          ) : (
                            <span className="text-slate-300 text-xs">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button onClick={() => handlePrintVoucher(exp)} className="p-1.5 text-slate-500 hover:text-slate-800 rounded">
                              <Printer className="w-4 h-4" />
                            </button>
                            <button onClick={() => handleOpenAddModal(exp)} className="p-1.5 text-blue-600 hover:text-blue-800 rounded">
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button onClick={() => handleDeleteExpense(exp)} className="p-1.5 text-red-600 hover:text-red-800 rounded">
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
      </div>

      {/* Add / Edit Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h2 className="text-lg font-black tracking-tight flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-red-400" />
                {editingExpense ? 'Edit Expense' : 'Record Expense'}
              </h2>
              <button onClick={() => setIsAddModalOpen(false)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Category *</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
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
                    {PAYMENT_METHODS.map((pm) => (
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
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Payee</label>
                  <input
                    type="text"
                    placeholder="e.g. CEB, Landlord"
                    value={formData.payee}
                    onChange={(e) => setFormData({ ...formData, payee: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Reference No</label>
                  <input
                    type="text"
                    placeholder="EXP-XXXXXX"
                    value={formData.referenceNo}
                    onChange={(e) => setFormData({ ...formData, referenceNo: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Link Vehicle (Optional)</label>
                  <select
                    value={formData.vehicleId}
                    onChange={(e) => setFormData({ ...formData, vehicleId: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    <option value="">-- None --</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>{v.vehicleNo} ({v.make} {v.model})</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Notes / Description</label>
                  <textarea
                    rows={2}
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Attach Receipt</label>
                  <div className="flex items-center gap-3">
                    <label className="cursor-pointer inline-flex items-center gap-2 px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 border border-slate-300 rounded-xl hover:bg-slate-200">
                      <Upload className="w-4 h-4" /> Upload
                      <input type="file" accept="image/*" onChange={handleReceiptUpload} className="hidden" />
                    </label>
                    {formData.receiptImage && (
                      <div className="flex items-center gap-2">
                        <img src={formData.receiptImage} alt="Receipt" className="w-10 h-10 object-cover rounded-lg border" />
                        <button type="button" onClick={() => setFormData({ ...formData, receiptImage: null })} className="text-xs text-red-600 font-bold">Remove</button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-3 bg-slate-100 rounded-xl text-xs text-slate-600 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-slate-500 flex-shrink-0" />
                <span>Auto-deducts <strong>{formatLKR(formData.amount || 0)}</strong> from {formData.paymentMethod === 'Cash' ? 'Cash Ledger' : 'Selected Bank Account'}.</span>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-2.5">
                <button type="button" onClick={() => setIsAddModalOpen(false)} className="px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={isSaving} className="px-5 py-2 text-sm font-bold text-white bg-red-600 rounded-xl hover:bg-red-700 flex items-center gap-1.5">
                  {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h2 className="text-lg font-black tracking-tight flex items-center gap-2">
                <Tag className="w-5 h-5 text-red-400" /> Categories
              </h2>
              <button onClick={() => setIsCategoryModalOpen(false)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <form onSubmit={handleAddCategory} className="flex gap-2">
                <input
                  type="text"
                  placeholder="New Category Name"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  required
                  className="flex-1 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                />
                <input
                  type="color"
                  value={newCategoryColor}
                  onChange={(e) => setNewCategoryColor(e.target.value)}
                  className="w-10 h-10 p-1 bg-white border border-slate-300 rounded-xl cursor-pointer"
                />
                <button type="submit" className="px-4 py-2 text-sm font-bold text-white bg-slate-900 rounded-xl hover:bg-slate-800">Add</button>
              </form>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {categories.map((cat) => (
                  <div key={cat.id} className="p-3 flex items-center justify-between bg-white">
                    <div className="flex items-center gap-2.5">
                      <span className="w-4 h-4 rounded-full" style={{ backgroundColor: cat.color || '#475569' }} />
                      <span className="text-sm font-bold text-slate-800">{cat.name}</span>
                    </div>
                    {!cat.isDefault && (
                      <button onClick={() => handleDeleteCategory(cat.id)} className="p-1 text-red-500 hover:bg-red-50 rounded">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 text-right">
              <button onClick={() => setIsCategoryModalOpen(false)} className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
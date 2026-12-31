// ============================================================================
// File: components/production/styles.js
// Description: Unified Design Tokens, Style Objects, & Responsive CSS for Weerakkodi POS Production Module.
// Features:
//   - Clean, modern UI tokens (cards, inputs, dropdowns, buttons, modals, grids)
//   - Backwards-compatible with all existing production components
//   - Built-in multi-breakpoint responsive styling (Desktop, Tablet, Mobile)
//   - Print media layout safeguards for thermal (80mm) and A4 output
// ============================================================================

export const S = {
  // Page Container
  wrap: {
    maxWidth: 1100,
    margin: '0 auto',
    padding: '20px 16px',
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
    color: '#0f172a',
    backgroundColor: '#f8fafc',
    minHeight: '100vh',
    boxSizing: 'border-box',
  },

  // Main Header
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    flexWrap: 'wrap',
    gap: 12,
  },

  // Navigation Tabs
  tabs: {
    display: 'flex',
    gap: 6,
    background: '#e2e8f0',
    padding: 4,
    borderRadius: 12,
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  tab: {
    padding: '8px 16px',
    border: 'none',
    borderRadius: 8,
    background: 'transparent',
    color: '#64748b',
    fontWeight: 700,
    cursor: 'pointer',
    fontSize: 13,
    transition: 'all 0.15s ease',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    userSelect: 'none',
  },
  tabOn: {
    background: '#ffffff',
    color: '#0f172a',
    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.1), 0 1px 2px rgba(0, 0, 0, 0.06)',
  },

  // Cards & Panels
  card: {
    background: '#ffffff',
    padding: 20,
    borderRadius: 14,
    boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05), 0 1px 2px 0 rgba(0, 0, 0, 0.03)',
    border: '1px solid #e2e8f0',
    marginBottom: 16,
    boxSizing: 'border-box',
  },
  cardH: {
    margin: '0 0 14px 0',
    fontSize: 15,
    color: '#1e293b',
    fontWeight: 800,
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    letterSpacing: '-0.01em',
  },
  cardSub: {
    margin: '-8px 0 14px 0',
    fontSize: 12,
    color: '#64748b',
    lineHeight: 1.4,
  },

  // Grid Layouts
  row2: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: 12,
  },
  row3: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: 12,
  },
  row4: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: 12,
  },

  // Form Controls
  inp: {
    width: '100%',
    padding: '10px 12px',
    borderRadius: 8,
    border: '1px solid #cbd5e1',
    boxSizing: 'border-box',
    fontSize: 14,
    color: '#0f172a',
    backgroundColor: '#ffffff',
    outline: 'none',
    transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
  },
  inpFocus: {
    borderColor: '#3b82f6',
    boxShadow: '0 0 0 3px rgba(59, 130, 246, 0.15)',
  },
  inpError: {
    borderColor: '#ef4444',
    boxShadow: '0 0 0 3px rgba(239, 68, 68, 0.15)',
  },
  select: {
    width: '100%',
    padding: '10px 12px',
    borderRadius: 8,
    border: '1px solid #cbd5e1',
    boxSizing: 'border-box',
    fontSize: 14,
    color: '#0f172a',
    backgroundColor: '#ffffff',
    outline: 'none',
    cursor: 'pointer',
  },
  label: {
    display: 'block',
    fontSize: 12,
    fontWeight: 700,
    color: '#475569',
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: '0.02em',
  },

  // Action Buttons
  addBtn: {
    padding: '10px 14px',
    borderRadius: 8,
    border: '1px dashed #3b82f6',
    background: '#eff6ff',
    color: '#2563eb',
    cursor: 'pointer',
    fontWeight: 700,
    width: '100%',
    fontSize: 13,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    transition: 'all 0.15s ease',
  },
  saveBtn: {
    flex: 1,
    padding: '12px 20px',
    borderRadius: 10,
    border: 'none',
    background: '#16a34a',
    color: '#ffffff',
    fontSize: 15,
    fontWeight: 800,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    boxShadow: '0 2px 4px rgba(22, 163, 74, 0.2)',
    transition: 'background-color 0.15s ease, transform 0.05s active',
  },
  delBtn: {
    background: '#fef2f2',
    border: '1px solid #fecaca',
    color: '#dc2626',
    padding: '8px 10px',
    borderRadius: 8,
    cursor: 'pointer',
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.15s ease',
  },
  btnSecondary: {
    padding: '10px 16px',
    borderRadius: 8,
    border: '1px solid #cbd5e1',
    background: '#ffffff',
    color: '#334155',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    transition: 'all 0.15s ease',
  },

  // Loading States & Spinners
  center: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    height: '50vh',
    flexDirection: 'column',
    gap: 14,
  },
  spinner: {
    width: 36,
    height: 36,
    border: '3px solid #e2e8f0',
    borderTop: '3px solid #3b82f6',
    borderRadius: '50%',
    animation: 'prod-spin 0.8s linear infinite',
  },

  // Dropdown & Auto-Suggest
  dropdown: {
    position: 'absolute',
    top: 'calc(100% + 4px)',
    left: 0,
    right: 0,
    background: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: 8,
    boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
    zIndex: 250,
    maxHeight: 220,
    overflowY: 'auto',
  },
  dropItem: {
    padding: '9px 12px',
    borderBottom: '1px solid #f1f5f9',
    cursor: 'pointer',
    fontSize: 13,
    color: '#1e293b',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    transition: 'background-color 0.1s ease',
  },

  // Modal Overlays
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(15, 23, 42, 0.65)',
    backdropFilter: 'blur(3px)',
    zIndex: 5000,
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    boxSizing: 'border-box',
  },
  modal: {
    background: '#ffffff',
    borderRadius: 16,
    width: '100%',
    maxWidth: 600,
    maxHeight: '90vh',
    overflowY: 'auto',
    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 10px 10px -5px rgba(0, 0, 0, 0.1)',
    border: '1px solid #e2e8f0',
    display: 'flex',
    flexDirection: 'column',
    boxSizing: 'border-box',
  },
  modalHeader: {
    padding: '16px 20px',
    borderBottom: '1px solid #e2e8f0',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalBody: {
    padding: '20px',
    flex: 1,
    overflowY: 'auto',
  },
  modalFooter: {
    padding: '14px 20px',
    borderTop: '1px solid #e2e8f0',
    background: '#f8fafc',
    display: 'flex',
    justifyContent: 'flex-end',
    gap: 10,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },

  // Analytics & Summary Cards
  statCard: {
    background: '#ffffff',
    padding: 14,
    borderRadius: 10,
    border: '1px solid #e2e8f0',
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  statVal: {
    fontSize: 18,
    fontWeight: 800,
    color: '#0f172a',
    letterSpacing: '-0.02em',
  },
  statLbl: {
    fontSize: 11,
    fontWeight: 700,
    color: '#64748b',
    textTransform: 'uppercase',
  },
};

export const responsiveStyles = `
  @keyframes prod-spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }

  @keyframes prod-fade-in {
    from { opacity: 0; transform: translateY(4px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .prod-animate-fade {
    animation: prod-fade-in 0.2s ease-out forwards;
  }

  /* Custom scrollbar for dropdowns and history tables */
  .prod-custom-scroll::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }
  .prod-custom-scroll::-webkit-scrollbar-track {
    background: #f1f5f9;
    border-radius: 4px;
  }
  .prod-custom-scroll::-webkit-scrollbar-thumb {
    background: #cbd5e1;
    border-radius: 4px;
  }
  .prod-custom-scroll::-webkit-scrollbar-thumb:hover {
    background: #94a3b8;
  }

  @media (max-width: 768px) {
    .prod-wrap { padding: 12px !important; }
    .prod-date-grid { grid-template-columns: 1fr !important; }
    .prod-summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
    .prod-service-row { grid-template-columns: 1fr !important; }
    .prod-part-grid { grid-template-columns: 1fr !important; }
    .prod-output-row { flex-direction: column !important; }
    .prod-harvest-row { flex-direction: column !important; }
    .prod-top-actions { flex-wrap: wrap !important; }
    .prod-top-actions > button { flex: 1 1 calc(50% - 6px) !important; }
    .prod-header { flex-direction: column !important; align-items: stretch !important; gap: 10px !important; }
    .prod-tabs { width: 100% !important; justify-content: center !important; }
    .prod-quarry-grid { grid-template-columns: 1fr 1fr !important; }
    .prod-grid-2 { grid-template-columns: 1fr !important; }
    .prod-grid-3 { grid-template-columns: 1fr !important; }
    .prod-grid-4 { grid-template-columns: 1fr 1fr !important; }
  }

  @media (max-width: 480px) {
    .prod-wrap { padding: 8px !important; }
    .prod-summary-grid { grid-template-columns: 1fr !important; }
    .prod-top-actions > button { flex: 1 1 100% !important; }
    .prod-expense-grid { grid-template-columns: 1fr !important; }
    .prod-quarry-grid { grid-template-columns: 1fr !important; }
    .prod-grid-4 { grid-template-columns: 1fr !important; }
  }

  @media print {
    body * { visibility: hidden !important; }
    #prod-print-area, #prod-print-area * { visibility: visible !important; color: #000 !important; }
    #prod-print-area {
      position: absolute !important;
      left: 0 !important;
      top: 0 !important;
      width: 80mm !important;
      font-family: 'Courier New', Courier, monospace !important;
      background: #ffffff !important;
      padding: 4mm !important;
      font-size: 11px !important;
      line-height: 1.4 !important;
      box-shadow: none !important;
      border: none !important;
    }
    .no-print { display: none !important; }
    @page { size: 80mm auto; margin: 2mm; }
  }
`;
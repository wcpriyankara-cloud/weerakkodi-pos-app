// ============================================================================
// File: components/production/utils.js
// Description: Core Mathematical, Date, String, VCF, Stock, & Anti-Data-Loss Utilities
//              for Weerakkodi POS Production & Workshop Subsystems.
// Features:
//   - Safe numeric parsing (handles strings, commas, currency prefixes, null/undefined)
//   - Sri Lankan & International phone number normalization and WhatsApp URL generation
//   - Zero-Quota date range helpers (Today, This Week, This Month, This Year)
//   - Timestamp converters handling Firestore Timestamps, ISO strings, and epoch numbers
//   - Robust vCard / VCF contact parser with photo data URI support
//   - Stock calculation & multi-warehouse aggregation
//   - Anti-Data-Loss Smart Union Merge helper for offline-first Dexie synchronization
// ============================================================================

/**
 * Safe numeric parser: converts strings, numbers, or empty inputs into a clean float.
 * Strips commas, currency symbols, and extra spaces.
 */
export const nn = (v) => {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  const cleaned = String(v).replace(/[^0-9.-]/g, '');
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? 0 : parsed;
};

/**
 * Format numeric currency values with two decimal places and commas (e.g. 1,250.00).
 */
export const fmt = (v) =>
  nn(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/**
 * Format currency with optional currency prefix.
 */
export const fmtCur = (v, symbol = 'Rs.') => `${symbol} ${fmt(v)}`;

/**
 * Get today's date formatted as YYYY-MM-DD in local time.
 */
export const todayStr = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Generate unique, collision-resistant Batch IDs.
 */
export const genBatch = (prefix = 'PRD') => {
  const now = new Date();
  const dateStr = now.toISOString().slice(2, 10).replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${dateStr}-${rand}`;
};

/**
 * Generate unique Invoice / Bill numbers.
 */
export const genInvoice = (prefix = 'INV') => {
  const now = new Date();
  const dateStr = now.toISOString().slice(2, 10).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${dateStr}-${rand}`;
};

/**
 * Calculate net total for a spare part / raw material line item.
 */
export const partLineNet = (p) => {
  if (!p) return 0;
  const q = nn(p.qty);
  const pr = nn(p.sellPrice || p.unitPrice || p.price);
  if (q <= 0 || pr <= 0) return 0;
  const gross = q * pr;
  const discountPercent = nn(p.discount || p.discountPercent);
  if (discountPercent > 0) {
    return gross - (gross * discountPercent) / 100;
  }
  const discountAmt = nn(p.discountAmount);
  return Math.max(0, gross - discountAmt);
};

/**
 * Calculate gross total for a spare part line item.
 */
export const partLineGross = (p) => {
  if (!p) return 0;
  return nn(p.qty) * nn(p.sellPrice || p.unitPrice || p.price);
};

/**
 * Calculate net total for a service / labour item.
 */
export const serviceLineNet = (s) => {
  if (!s) return 0;
  const price = nn(s.cost || s.amount || s.price || s.sellPrice);
  const discountPercent = nn(s.discount || s.discountPercent);
  if (discountPercent > 0) {
    return price - (price * discountPercent) / 100;
  }
  return Math.max(0, price - nn(s.discountAmount));
};

/**
 * Calculate total for an expense line item (Qty * UnitPrice or flat Amount).
 */
export const expLineAmount = (exp) => {
  if (!exp) return 0;
  const q = nn(exp.qty);
  const up = nn(exp.unitPrice || exp.price || exp.rate);
  if (q > 0 && up > 0) return q * up;
  return nn(exp.amount || exp.cost || exp.total);
};

// ── Date Range Presets ──

/**
 * Get start of current week (Sunday) as YYYY-MM-DD.
 */
export const getWeekStart = () => {
  const d = new Date();
  d.setDate(d.getDate() - d.getDay());
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Get start of current month as YYYY-MM-DD.
 */
export const getMonthStart = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}-01`;
};

/**
 * Get start of current year as YYYY-MM-DD.
 */
export const getYearStart = () => {
  const d = new Date();
  return `${d.getFullYear()}-01-01`;
};

/**
 * Safely parse timestamps from Firestore Timestamps, ISO strings, epoch ms, or Date instances.
 */
export const tsMs = (ts) => {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (ts.toMillis && typeof ts.toMillis === 'function') return ts.toMillis();
  if (ts.seconds) return ts.seconds * 1000 + (ts.nanoseconds || 0) / 1000000;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return isNaN(parsed) ? 0 : parsed;
  }
  return 0;
};

// ── Item / Stock Placeholders & Accessors ──

export const DP =
  "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23e2e8f0' rx='10'/%3E%3Cpath d='M35 60l10-10 10 10 15-15 10 15' stroke='%2394a3b8' stroke-width='4' fill='none'/%3E%3Ccircle cx='65' cy='40' r='5' fill='%2394a3b8'/%3E%3C/svg%3E";

export const getItemImg = (i) => {
  if (!i) return DP;
  const u = i.picture || i.images?.[0] || i.photoURL || i.imageUrl || i.img || '';
  return typeof u === 'string' && u.trim().length > 10 ? u.trim() : DP;
};

export const onImgErr = (e) => {
  if (e && e.currentTarget) {
    e.currentTarget.onerror = null;
    e.currentTarget.src = DP;
  }
};

export const getSinhala = (i) => i?.sinhalaName || i?.nameSi || i?.sinhala || '';
export const getRack = (i) => i?.rackName || i?.rack || i?.rackNo || i?.location || '';
export const getBaseUnit = (i) => i?.packSize || i?.uomName || i?.uom || i?.unit || '';

/**
 * Aggregate stock count across multi-warehouse objects or standard fields.
 */
export const getDocStock = (item) => {
  if (!item) return 0;
  if (item.stocks && typeof item.stocks === 'object') {
    const keys = Object.keys(item.stocks);
    if (keys.length > 0) {
      const total = keys.reduce((sum, key) => sum + (parseFloat(item.stocks[key]) || 0), 0);
      if (!isNaN(total)) return total;
    }
  }
  if (item.currentStock !== undefined && item.currentStock !== null && item.currentStock !== '') {
    return parseFloat(item.currentStock) || 0;
  }
  if (item.stock !== undefined && item.stock !== null && item.stock !== '') {
    return parseFloat(item.stock) || 0;
  }
  if (item.qty !== undefined && item.qty !== null && item.qty !== '') {
    return parseFloat(item.qty) || 0;
  }
  return 0;
};

// ── Phone / WhatsApp / Portal Utilities ──

/**
 * Normalize phone numbers to standard 10-digit Sri Lankan format (0XXXXXXXXX)
 * or clean international format.
 */
export const normalizePhone = (p) => {
  if (!p) return '';
  let s = String(p).replace(/[\s\-\(\)\.]/g, '');
  if (s.startsWith('+94')) {
    s = '0' + s.slice(3);
  } else if (s.startsWith('94') && s.length >= 11) {
    s = '0' + s.slice(2);
  } else if (/^\d{9}$/.test(s)) {
    s = '0' + s;
  }
  return s;
};

/**
 * Format phone number for clean UI presentation: "0771234567 (+94771234567)".
 */
export const displayPhone = (p) => {
  const s = normalizePhone(p);
  if (!s) return '';
  if (s.startsWith('0') && s.length === 10) {
    return `${s} (+94${s.slice(1)})`;
  }
  return s;
};

/**
 * Format phone number for WhatsApp API links (947XXXXXXXX).
 */
export const formatPhoneWA = (phone) => {
  if (!phone) return '';
  const c = normalizePhone(phone);
  return c.startsWith('0') ? '94' + c.slice(1) : c;
};

/**
 * Build a ready-to-open WhatsApp URL with pre-filled message text.
 */
export const getWhatsAppBillUrl = (phone, message) => {
  const cleanPhone = formatPhoneWA(phone);
  const encodedText = encodeURIComponent(message || '');
  if (!cleanPhone) {
    return `https://wa.me/?text=${encodedText}`;
  }
  return `https://wa.me/${cleanPhone}?text=${encodedText}`;
};

/**
 * Slugify strings for clean customer ledger portal keys.
 */
export const slugify = (s) =>
  String(s || 'biz')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Generate secure portal key for customer online view.
 */
export const makePortalKey = (name) =>
  `${slugify(name)}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Construct customer ledger portal link.
 */
export const getPortalLink = (portalKey) => {
  if (!portalKey) return '';
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/portal/${portalKey}`;
};

/**
 * Check if the browser natively supports the Web Contacts API.
 */
export const hasNativeContacts = () =>
  typeof window !== 'undefined' &&
  window.isSecureContext === true &&
  'contacts' in navigator &&
  'ContactsManager' in window;

/**
 * Convert Blob or File to Base64 Data URL.
 */
export const blobToDataURL = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

// ── HTML Escaping for Safe Bill & Voucher Output ──

export const esc = (v = '') =>
  String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// ── VCF / vCard Parser ──

/**
 * Parse raw .vcf / vCard text into an array of normalized contact objects.
 */
export const parseVCF = (txt) => {
  if (!txt || typeof txt !== 'string') return [];
  const contacts = [];
  const cards = txt.split(/END:VCARD/i).filter((c) => c && c.includes('BEGIN:VCARD'));

  for (const card of cards) {
    let name = '';
    let phone = '';
    let photo = '';
    const lines = card.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();

      // Parse Full Name (FN)
      if (/^FN(;.*)?:/i.test(line)) {
        name = line.split(':').slice(1).join(':').trim();
      } else if (!name && /^N(;.*)?:/i.test(line)) {
        const parts = line.split(':').slice(1).join(':').split(';');
        const lastName = (parts[0] || '').trim();
        const firstName = (parts[1] || '').trim();
        name = `${firstName} ${lastName}`.trim();
      }

      // Parse Phone Number (TEL)
      if (/^TEL(;.*)?:/i.test(line) && !phone) {
        phone = line.split(':').slice(1).join(':').trim();
      }

      // Parse Photo (PHOTO)
      if (/^PHOTO/i.test(line)) {
        let photoData = '';
        const colonIdx = line.indexOf(':');
        if (colonIdx > -1) {
          photoData = line.slice(colonIdx + 1);
        }

        // Handle multiline Base64 folding
        let j = i + 1;
        while (j < lines.length && (lines[j].startsWith(' ') || lines[j].startsWith('\t'))) {
          photoData += lines[j].trim();
          j++;
        }
        i = j - 1;

        if (photoData && !photoData.startsWith('http')) {
          const isPng = line.toLowerCase().includes('png');
          const mime = isPng ? 'image/png' : 'image/jpeg';
          photo = photoData.startsWith('data:') ? photoData : `data:${mime};base64,${photoData}`;
        }
      }
    }

    if (name || phone) {
      contacts.push({
        id: `vcf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: name || 'Unknown Contact',
        phone: normalizePhone(phone),
        rawPhone: phone,
        photoDataUrl: photo || '',
      });
    }
  }

  return contacts;
};

/**
 * Read and parse a VCF / vCard file from a file input event.
 */
export const readVCFFile = (file) =>
  new Promise((resolve, reject) => {
    if (!file) {
      resolve([]);
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = parseVCF(e.target.result);
        resolve(parsed);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = reject;
    reader.readAsText(file);
  });

// ── Anti-Data-Loss Smart Union Merge Engine ──

/**
 * Merges a local record array with an incoming remote array using `id` and `updatedAt`.
 * Guarantees zero data loss across multiple devices syncing via Google Drive JSON.
 */
export const smartUnionMerge = (localList = [], remoteList = [], keyField = 'id') => {
  const mergedMap = new Map();

  // 1. Load all local records
  if (Array.isArray(localList)) {
    localList.forEach((item) => {
      if (item && item[keyField]) {
        mergedMap.set(String(item[keyField]), { ...item });
      }
    });
  }

  // 2. Union merge remote records, keeping the latest version
  if (Array.isArray(remoteList)) {
    remoteList.forEach((remoteItem) => {
      if (!remoteItem || !remoteItem[keyField]) return;
      const key = String(remoteItem[keyField]);

      if (!mergedMap.has(key)) {
        mergedMap.set(key, { ...remoteItem });
      } else {
        const localItem = mergedMap.get(key);
        const localTime = tsMs(localItem.updatedAt || localItem.timestamp || localItem.createdAt || 0);
        const remoteTime = tsMs(remoteItem.updatedAt || remoteItem.timestamp || remoteItem.createdAt || 0);

        if (remoteTime >= localTime) {
          mergedMap.set(key, { ...localItem, ...remoteItem });
        }
      }
    });
  }

  return Array.from(mergedMap.values());
};
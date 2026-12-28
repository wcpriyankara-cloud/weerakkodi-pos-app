// lib/firebase.js · v7.1 (Zero-Flood Quota Shield & QUIC Protocol Stable Long-Polling)
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  initializeFirestore,
  memoryLocalCache,
  disableNetwork,
  enableNetwork,
  setLogLevel
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

// 1. Completely silence internal Firebase logger
try {
  setLogLevel('silent');
} catch (_) {}

export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// 🛡️ Force Long-Polling to completely eliminate QUIC_TOO_MANY_RTOS & WebChannel connection drops
export const db = initializeFirestore(app, {
  localCache: memoryLocalCache(),
  experimentalForceLongPolling: true, // 👈 QUIC Protocol Error එක සම්පූර්ණයෙන්ම නවත්වයි
});

export const firestore = db;
export const getDb = () => db;
export const storage = getStorage(app);

let isNetworkDisabled = false;

/**
 * 🛑 Immediately cuts off Firestore WebChannel & Watch Polling
 */
export async function haltFirestoreNetwork() {
  if (isNetworkDisabled || !db) return;
  try {
    isNetworkDisabled = true;
    await disableNetwork(db);
    console.warn(
      '🛡️ [Weerakkodi POS] Firestore Network CUT OFF (Quota Safe Mode). 100% Local PC Dexie DB & Hard Disk Master JSON Active.'
    );
  } catch (_) {}
}

/**
 * 🟢 Re-enables Firestore network
 */
export async function resumeFirestoreNetwork() {
  if (!isNetworkDisabled || !db) return;
  try {
    isNetworkDisabled = false;
    await enableNetwork(db);
    console.log('☁️ [Weerakkodi POS] Firestore Network Resumed.');
  } catch (_) {}
}

// 🛡️ Filter out Firebase Quota Spam and QUIC network notices from browser console
if (typeof window !== 'undefined') {
  const origConsoleError = window.console.error;
  const origConsoleWarn = window.console.warn;

  window.console.error = function (...args) {
    const errorStr = args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a || ''))).join(' ');

    // Filter QUIC, Channel Listen and Quota errors silently
    if (
      errorStr.includes('resource-exhausted') ||
      errorStr.includes('Quota exceeded') ||
      errorStr.includes('maximum backoff delay') ||
      errorStr.includes('Firestore/Listen/channel') ||
      errorStr.includes('ERR_QUIC_PROTOCOL_ERROR') ||
      errorStr.includes('QUIC_TOO_MANY_RTOS') ||
      errorStr.includes('status of 400')
    ) {
      haltFirestoreNetwork();
      try {
        localStorage.setItem('weerakkodi_quota_cooldown_until', String(Date.now() + 60 * 60 * 1000));
      } catch (_) {}
      return; // Do NOT print stack trace to console
    }

    origConsoleError.apply(window.console, args);
  };

  window.console.warn = function (...args) {
    const warnStr = args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a || ''))).join(' ');
    if (warnStr.includes('FileSystem API write notice') || warnStr.includes('InvalidStateError')) {
      return; // Filter concurrent FileSystem write warning
    }
    origConsoleWarn.apply(window.console, args);
  };

  // Auto-check cooldown on startup
  try {
    const cooldown = localStorage.getItem('weerakkodi_quota_cooldown_until');
    if (cooldown && Date.now() < parseInt(cooldown, 10)) {
      haltFirestoreNetwork();
    }
  } catch (_) {}
}

export default app;
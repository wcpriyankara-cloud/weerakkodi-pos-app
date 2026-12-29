// lib/firebase.js · v7.6 (Automatic Quota Circuit Breaker & Safe Singleton Instance)
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,          // 👈 Added getFirestore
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

// 🛡️ Safe Singleton Firestore initialization
let firestoreDb;
try {
  firestoreDb = initializeFirestore(app, {
    localCache: memoryLocalCache(),
    experimentalForceLongPolling: true,
  });
} catch (error) {
  // If initializeFirestore() was already called (e.g., during Fast Refresh or chunk navigation),
  // fallback to the existing initialized instance.
  firestoreDb = getFirestore(app);
}

export const db = firestoreDb;
export const firestore = db;
export const getDb = () => db;
export const storage = getStorage(app);

let isNetworkCutOff = false;

/**
 * 🛑 Immediately cuts off Firestore Network to stop quota spam & retry loops
 */
export async function haltFirestoreNetwork() {
  if (isNetworkCutOff || !db) return;
  try {
    isNetworkCutOff = true;
    await disableNetwork(db);
    console.warn(
      '🛡️ [Weerakkodi POS] Firebase Quota Protection Activated: Network paused. System safely running on PC Dexie DB + Hard Disk JSON.'
    );
  } catch (_) {}
}

/**
 * 🟢 Re-enables Firestore network
 */
export async function resumeFirestoreNetwork() {
  if (!isNetworkCutOff || !db) return;
  try {
    isNetworkCutOff = false;
    await enableNetwork(db);
    console.log('☁️ [Weerakkodi POS] Firestore Network Resumed.');
  } catch (_) {}
}

// 🛡️ CIRCUIT BREAKER: Filter out Firebase Quota Spam completely from browser console
if (typeof window !== 'undefined') {
  const origConsoleError = window.console.error;
  const origConsoleWarn = window.console.warn;

  window.console.error = function (...args) {
    const errorStr = args
      .map((a) => (a instanceof Error ? a.message + ' ' + a.stack : typeof a === 'object' ? JSON.stringify(a) : String(a || '')))
      .join(' ');

    // Check for Quota exhaustion & WebChannel backoff spam
    if (
      errorStr.includes('resource-exhausted') ||
      errorStr.includes('Quota exceeded') ||
      errorStr.includes('maximum backoff delay') ||
      errorStr.includes('Firestore/Listen/channel') ||
      errorStr.includes('ERR_QUIC_PROTOCOL_ERROR') ||
      errorStr.includes('QUIC_TOO_MANY_RTOS') ||
      errorStr.includes('overloading the backend')
    ) {
      // Immediately disconnect network to stop infinite retry loop
      haltFirestoreNetwork();
      try {
        localStorage.setItem('weerakkodi_quota_cooldown', String(Date.now() + 4 * 60 * 60 * 1000)); // 4 hours cooldown
      } catch (_) {}
      return; // 🛑 SILENCED: Do NOT print stack trace to console
    }

    origConsoleError.apply(window.console, args);
  };

  window.console.warn = function (...args) {
    const warnStr = args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a || ''))).join(' ');
    if (
      warnStr.includes('maximum backoff delay') ||
      warnStr.includes('FileSystem API write notice') ||
      warnStr.includes('InvalidStateError')
    ) {
      return; // 🛑 SILENCED
    }
    origConsoleWarn.apply(window.console, args);
  };

  // Check cooldown on initial app load
  try {
    const cooldown = localStorage.getItem('weerakkodi_quota_cooldown');
    if (cooldown && Date.now() < parseInt(cooldown, 10)) {
      setTimeout(() => haltFirestoreNetwork(), 500);
    }
  } catch (_) {}
}

export default app;
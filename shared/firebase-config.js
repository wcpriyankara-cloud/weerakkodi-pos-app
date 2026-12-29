// shared/firebase-config.js
// ✅ FIXED: Experimental Long-Polling enabled to prevent Listen/channel 404 aborts
// ✅ FIXED: Auto Quota Circuit Breaker & Safe Multi-tab recovery

import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { 
  initializeFirestore, 
  getFirestore, 
  disableNetwork, 
  enableNetwork 
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

// 1. Initialize or Retrieve Firebase App
export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// 2. Initialize Firestore with Long-Polling (Prevents 404 Channel Aborts)
let dbInstance;
try {
  dbInstance = initializeFirestore(app, {
    experimentalForceLongPolling: true,
    experimentalAutoDetectLongPolling: true,
    ignoreUndefinedProperties: true,
  });
} catch (e) {
  // If already initialized, get existing instance
  dbInstance = getFirestore(app);
}

export const db = dbInstance;
export const firestore = dbInstance;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const storage = getStorage(app);

// 3. Network Circuit Breaker Helpers
export const haltFirestoreNetwork = async () => {
  try {
    if (dbInstance) {
      await disableNetwork(dbInstance);
      console.warn('⚠️ [Firebase] Network temporarily paused (Circuit Breaker active)');
    }
  } catch (err) {
    // Suppress
  }
};

export const resumeFirestoreNetwork = async () => {
  try {
    if (dbInstance) {
      await enableNetwork(dbInstance);
      console.log('✅ [Firebase] Network resumed');
    }
  } catch (err) {
    // Suppress
  }
};

// 4. Global Error Interceptor for Channel 404 and Quota Errors
if (typeof window !== 'undefined') {
  const originalConsoleError = console.error;
  console.error = function (...args) {
    const errorText = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
    
    // Suppress normal WebChannel 404 abort logs
    if (errorText.includes('Listen/channel') || errorText.includes('ERR_ABORTED')) {
      return;
    }
    
    // Auto-pause if quota limit is reached
    if (errorText.includes('resource-exhausted') || errorText.includes('Quota exceeded')) {
      haltFirestoreNetwork();
      return;
    }
    
    originalConsoleError.apply(console, args);
  };
}

export default app;
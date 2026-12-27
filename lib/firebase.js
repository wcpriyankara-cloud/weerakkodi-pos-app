// lib/firebase.js
import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  initializeFirestore, 
  memoryLocalCache, 
  getFirestore,
  disableNetwork,
  enableNetwork 
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { PlanManager } from './planManager';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

let db;
try {
  db = initializeFirestore(app, {
    localCache: memoryLocalCache(),
    experimentalForceLongPolling: true,
  });
} catch (e) {
  db = getFirestore(app);
}

const auth = getAuth(app);

if (typeof window !== 'undefined') {
  const plan = PlanManager.getPlanStatus();
  
  if (!plan.isCloudEnabled) {
    try {
      disableNetwork(db).catch(() => {});
      console.log('🔒 [PlanManager] Free Tier Active — Firebase Cloud Sync is OFF.');
    } catch (e) {}
  }

  window.addEventListener('offline', () => {
    try {
      disableNetwork(db).catch(() => {});
    } catch (e) {}
  });

  window.addEventListener('online', () => {
    const currentPlan = PlanManager.getPlanStatus();
    if (currentPlan.isCloudEnabled) {
      try {
        enableNetwork(db).catch(() => {});
      } catch (e) {}
    }
  });

  window.addEventListener('weerakkodi-plan-changed', () => {
    const updatedPlan = PlanManager.getPlanStatus();
    if (updatedPlan.isCloudEnabled && navigator.onLine) {
      enableNetwork(db).catch(() => {});
    } else {
      disableNetwork(db).catch(() => {});
    }
  });

  // 🚨 Circuit breaker: Quota ඉවර වූ විට ක්ෂණිකව Cloud Network එක නවතා Local Storage එකට මාරු කිරීම
  window.addEventListener('unhandledrejection', (event) => {
    const msg = event?.reason?.message || String(event?.reason || '');
    if (
      msg.includes('resource-exhausted') || 
      msg.includes('Quota exceeded')
    ) {
      event.preventDefault();
      console.warn('🚨 [Dual-Storage Circuit Breaker] Firebase Quota Exceeded! Auto-switching to Local Hard Disk JSON mode.');
      try {
        disableNetwork(db).catch(() => {}); // Cloud sync නවත්වා Local Mode එකට මාරු කරයි
      } catch (e) {}
    } else if (
      msg.includes('Write stream exhausted') ||
      msg.includes('INTERNAL ASSERTION FAILED') ||
      msg.includes('The transaction was aborted') ||
      msg.includes('transport errored') ||
      msg.includes('ERR_CONNECTION_TIMED_OUT') ||
      msg.includes('WebChannelConnection')
    ) {
      event.preventDefault();
    }
  });
}

export { app, db, auth };
export default app;
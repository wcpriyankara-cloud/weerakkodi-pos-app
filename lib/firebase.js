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
  
  // 1. Free plan එකේදී Cloud Sync අක්‍රිය කිරීම
  if (!plan.isCloudEnabled) {
    try {
      disableNetwork(db).catch(() => {});
      console.log('🔒 [PlanManager] Free Tier Active — Firebase Cloud Sync is OFF.');
    } catch (e) {}
  }

  // 2. අන්තර්ජාලය විසන්ධි වූ විට අනවශ්‍ය Timeouts logs වැළැක්වීම (Network Auto-Detector)
  window.addEventListener('offline', () => {
    console.warn('⚠️ [Network] Internet disconnected. Pausing Firebase stream...');
    try {
      disableNetwork(db).catch(() => {});
    } catch (e) {}
  });

  // 3. අන්තර්ජාලය නැවත ලැබුණු විට auto-reconnect වීම
  window.addEventListener('online', () => {
    const currentPlan = PlanManager.getPlanStatus();
    if (currentPlan.isCloudEnabled) {
      console.log('🌐 [Network] Internet restored. Resuming Firebase sync...');
      try {
        enableNetwork(db).catch(() => {});
      } catch (e) {}
    }
  });

  // 4. Plan Upgrade/Downgrade event
  window.addEventListener('weerakkodi-plan-changed', () => {
    const updatedPlan = PlanManager.getPlanStatus();
    if (updatedPlan.isCloudEnabled && navigator.onLine) {
      enableNetwork(db).catch(() => {});
      console.log('☁️ [PlanManager] Pro Tier Active — Firebase Cloud Sync Enabled!');
    } else {
      disableNetwork(db).catch(() => {});
      console.log('🔒 [PlanManager] Firebase Cloud Sync Disabled.');
    }
  });

  // 5. Connection Timeout errors console එක flood වීම වැළැක්වීම
  window.addEventListener('unhandledrejection', (event) => {
    const msg = event?.reason?.message || String(event?.reason || '');
    if (
      msg.includes('resource-exhausted') || 
      msg.includes('Quota exceeded') ||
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
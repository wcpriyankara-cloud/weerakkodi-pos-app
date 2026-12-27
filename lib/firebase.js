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
    experimentalForceLongPolling: true, // 👈 මෙම පේළිය මඟින් WebChannel 400/404 Stream disconnects ගැටලුව විසඳයි
  });
} catch (e) {
  db = getFirestore(app);
}

const auth = getAuth(app);

// Free Plan එකේදී Firebase Network එක සම්පූර්ණයෙන්ම අක්‍රිය කිරීම (0% Quota Usage)
if (typeof window !== 'undefined') {
  const plan = PlanManager.getPlanStatus();
  if (!plan.isCloudEnabled) {
    try {
      disableNetwork(db).catch(() => {});
      console.log('🔒 [PlanManager] Free Tier Active — Firebase Cloud Sync is OFF. All data is saved to Local IndexedDB & Hard Disk JSON.');
    } catch (e) {}
  }

  // Plan එක වෙනස් වූ විට (Upgrade/Downgrade) Network එක Toggle කිරීම
  window.addEventListener('weerakkodi-plan-changed', () => {
    const updatedPlan = PlanManager.getPlanStatus();
    if (updatedPlan.isCloudEnabled) {
      enableNetwork(db).catch(() => {});
      console.log('☁️ [PlanManager] Pro Tier Active — Firebase Cloud Sync Enabled!');
    } else {
      disableNetwork(db).catch(() => {});
      console.log('🔒 [PlanManager] Free Tier Active — Firebase Cloud Sync Disabled.');
    }
  });

  // Circuit breaker for quota & connection errors
  window.addEventListener('unhandledrejection', (event) => {
    const msg = event?.reason?.message || String(event?.reason || '');
    if (
      msg.includes('resource-exhausted') || 
      msg.includes('Quota exceeded') ||
      msg.includes('Write stream exhausted') ||
      msg.includes('INTERNAL ASSERTION FAILED') ||
      msg.includes('The transaction was aborted') ||
      msg.includes('transport errored') || // 👈 WebChannel තාවකාලික network බිඳවැටීම් handle කරයි
      msg.includes('WebChannelConnection')
    ) {
      event.preventDefault();
    }
  });
}

export { app, db, auth };
export default app;
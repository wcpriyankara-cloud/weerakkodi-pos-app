// lib/firebaseFirewall.js - Safe Quota Guarded Firewall

import { isQuotaBlocked, tripQuotaCircuitBreaker } from '@/lib/syncService';

/**
 * Safe wrapper for onSnapshot that cancels polling when Quota is exceeded
 */
export function safeOnSnapshot(queryRef, onNext, onError) {
  // 1. If quota is already blocked, return silent dummy unsubscribe (No network calls)
  if (isQuotaBlocked()) {
    return () => {};
  }

  try {
    const { onSnapshot } = require('firebase/firestore');
    return onSnapshot(
      queryRef,
      (snapshot) => {
        if (typeof onNext === 'function') onNext(snapshot);
      },
      (error) => {
        const errStr = String(error?.message || error?.code || '');
        if (errStr.includes('resource-exhausted') || errStr.includes('Quota exceeded')) {
          tripQuotaCircuitBreaker();
          console.warn('[FIREWALL] Quota exceeded detected! Halting all snapshot listeners.');
        } else if (typeof onError === 'function') {
          onError(error);
        }
      }
    );
  } catch (e) {
    return () => {};
  }
}
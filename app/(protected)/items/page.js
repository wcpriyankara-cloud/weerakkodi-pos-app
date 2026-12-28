'use client';

import React, { useEffect, Suspense } from 'react';
import ItemsPage from '@/components/items/ItemsPage';
import { purgeOtherUsers, startAutoSync, stopAutoSync } from '@/lib/syncService';
import { auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';

export default function ProtectedItemsPage() {
  useEffect(() => {
    let unsub = () => {};
    try {
      unsub = onAuthStateChanged(auth, async (user) => {
        if (user) {
          try {
            if (typeof purgeOtherUsers === 'function') {
              await purgeOtherUsers(user.uid);
            }
          } catch (err) {
            console.warn('දත්ත සූදානම් කිරීමේ සටහන (Bypassed):', err?.message);
          }

          try {
            if (typeof startAutoSync === 'function') {
              startAutoSync(user);
            }
          } catch (err) {
            console.warn('Auto-sync ආරම්භ කිරීමේ සටහන (Bypassed):', err?.message);
          }
        }
      });
    } catch (_) {}

    return () => {
      unsub();
      if (typeof stopAutoSync === 'function') {
        stopAutoSync();
      }
    };
  }, []);

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center p-6">
          <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mr-3" />
          <span>භාණ්ඩ පද්ධතිය පූරණය වෙමින් පවතී...</span>
        </div>
      }
    >
      <ItemsPage />
    </Suspense>
  );
}
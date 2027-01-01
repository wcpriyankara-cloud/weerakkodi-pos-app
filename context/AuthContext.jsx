// context/AuthContext.jsx
'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut as fbSignOut } from 'firebase/auth';
import { auth, db as firestoreDb } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { getDexieTableSafe, saveRecordLocal } from '@/lib/localDb';

export const AuthContext = createContext({
  user: null,
  userProfile: null,
  isPro: false,
  isSuperAdmin: false,
  loading: true,
  logout: async () => {},
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  // Synchronous initial read from localStorage for zero-latency F5 rendering
  useEffect(() => {
    try {
      const cachedUser = localStorage.getItem('weerakkodi_cached_user');
      const cachedProfile = localStorage.getItem('weerakkodi_cached_profile');
      if (cachedUser) setUser(JSON.parse(cachedUser));
      if (cachedProfile) setUserProfile(JSON.parse(cachedProfile));
    } catch (e) {
      console.warn('[AuthContext] Cache read warn:', e);
    }
  }, []);

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          localStorage.setItem('weerakkodi_cached_user', JSON.stringify({
            uid: currentUser.uid,
            email: currentUser.email,
            displayName: currentUser.displayName
          }));

          // 1. Check local Dexie first for profile
          let profile = null;
          const profileTable = getDexieTableSafe('userProfiles');
          if (profileTable) {
            profile = await profileTable.get(currentUser.uid);
          }

          // 2. Fallback to Firestore if online
          if (!profile && firestoreDb) {
            try {
              const docSnap = await getDoc(doc(firestoreDb, 'users', currentUser.uid));
              if (docSnap.exists()) {
                profile = { id: docSnap.id, ...docSnap.data() };
                if (profileTable) {
                  await saveRecordLocal('userProfiles', profile);
                }
              }
            } catch (err) {
              console.warn('[AuthContext] Firestore profile fetch warn:', err);
            }
          }

          // Super Admin override rule
          const isSuper = currentUser.email?.toLowerCase() === 'wcpriyankara@gmail.com';
          const resolvedProfile = profile || {
            uid: currentUser.uid,
            email: currentUser.email,
            role: isSuper ? 'super_admin' : 'owner',
            isPro: isSuper
          };

          if (isSuper) {
            resolvedProfile.role = 'super_admin';
            resolvedProfile.isPro = true;
          }

          setUserProfile(resolvedProfile);
          localStorage.setItem('weerakkodi_cached_profile', JSON.stringify(resolvedProfile));
        } catch (err) {
          console.warn('[AuthContext] Profile load error:', err);
        }
      } else {
        setUserProfile(null);
        localStorage.removeItem('weerakkodi_cached_user');
        localStorage.removeItem('weerakkodi_cached_profile');
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const logout = async () => {
    try {
      if (auth) await fbSignOut(auth);
      setUser(null);
      setUserProfile(null);
      localStorage.removeItem('weerakkodi_cached_user');
      localStorage.removeItem('weerakkodi_cached_profile');
    } catch (e) {
      console.error('[AuthContext] Signout error:', e);
    }
  };

  const isSuperAdmin = user?.email?.toLowerCase() === 'wcpriyankara@gmail.com' || userProfile?.role === 'super_admin';
  const isPro = isSuperAdmin || Boolean(userProfile?.isPro || userProfile?.tier === 'pro');

  return (
    <AuthContext.Provider value={{ user, userProfile, isPro, isSuperAdmin, loading, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
export default AuthContext;
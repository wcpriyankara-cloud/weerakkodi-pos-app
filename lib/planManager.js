// lib/planManager.js - Weerakkodi POS Safe Plan & Super Admin Manager

export const SUPER_ADMIN_EMAIL = 'wcpriyankara@gmail.com';

export const PLAN_TIERS = {
  FREE: 'free',
  PRO: 'pro',
  SUPER_ADMIN: 'super_admin',
};

/**
 * Super Admin check: wcpriyankara@gmail.com
 * Supports String email or User object { email: '...' }
 */
export function isSuperAdmin(userOrEmail) {
  if (!userOrEmail) return false;
  const emailStr = typeof userOrEmail === 'object' ? (userOrEmail?.email || '') : String(userOrEmail || '');
  return emailStr.trim().toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
}

/**
 * Check if cloud sync is enabled for user
 */
export function isCloudSyncEnabled(userOrEmail, planStatus) {
  if (isSuperAdmin(userOrEmail)) return true;
  if (planStatus && typeof planStatus === 'object') {
    return Boolean(planStatus.isCloudEnabled || planStatus.plan === 'pro' || planStatus.isPro || planStatus.isPaid);
  }
  return false;
}

export function isCloudEnabled(userOrEmail) {
  const status = getPlanStatus(userOrEmail);
  return Boolean(status.isCloudEnabled);
}

/**
 * Synchronous getPlanStatus for UI components like SyncButton
 */
export function getPlanStatus(userOrEmail) {
  let email = '';
  if (userOrEmail) {
    email = typeof userOrEmail === 'object' ? (userOrEmail?.email || '') : String(userOrEmail || '');
  } else if (typeof window !== 'undefined') {
    try {
      const cachedUser = localStorage.getItem('weerakkodi_pos_user');
      if (cachedUser) {
        const u = JSON.parse(cachedUser);
        email = u?.email || '';
      }
    } catch (_) {}
  }

  const isSuper = isSuperAdmin(email);
  if (isSuper) {
    return {
      plan: 'super_admin',
      isPaid: true,
      isPro: true,
      isCloudEnabled: true,
      canSync: true,
      label: 'Super Admin (Unlimited Cloud)',
    };
  }

  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem('weerakkodi_pos_plan');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.isCloudEnabled || parsed?.plan === 'pro' || parsed?.isPro || parsed?.isPaid) {
          return {
            plan: 'pro',
            isPaid: true,
            isPro: true,
            isCloudEnabled: true,
            canSync: true,
            label: parsed.label || 'Pro Tier (Cloud Enabled)',
            ...parsed,
          };
        }
      }
    } catch (_) {}
  }

  return {
    plan: 'free',
    isPaid: false,
    isPro: false,
    isCloudEnabled: false,
    canSync: false,
    label: 'Free Tier (100% Local Offline PC Master JSON)',
  };
}

/**
 * Async subscription verification (Matches SyncButton calls)
 */
export async function verifyUserSubscription(userOrEmail) {
  return getPlanStatus(userOrEmail);
}

export async function checkUserPlan(userOrEmail) {
  return getPlanStatus(userOrEmail);
}

// Full PlanManager Object Export (Handles named & default imports seamlessly)
export const PlanManager = {
  SUPER_ADMIN_EMAIL,
  PLAN_TIERS,
  isSuperAdmin,
  isCloudSyncEnabled,
  isCloudEnabled,
  getPlanStatus,
  verifyUserSubscription,
  checkUserPlan,
};

export const planManager = PlanManager;

export default PlanManager;
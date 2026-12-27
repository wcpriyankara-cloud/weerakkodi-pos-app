// lib/planManager.js - Weerakkodi POS Safe Plan & Super Admin Manager

export const SUPER_ADMIN_EMAIL = 'wcpriyankara@gmail.com';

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
    return Boolean(planStatus.isCloudEnabled || planStatus.plan === 'pro' || planStatus.isPro);
  }
  return false;
}

/**
 * Get user plan details
 */
export async function checkUserPlan(userOrEmail) {
  const isSuper = isSuperAdmin(userOrEmail);
  if (isSuper) {
    return {
      plan: 'super_admin',
      isPro: true,
      isCloudEnabled: true,
      label: 'Super Admin (Unlimited Cloud)',
    };
  }

  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem('weerakkodi_pos_plan');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.isCloudEnabled || parsed?.plan === 'pro') {
          return { ...parsed, isCloudEnabled: true, isPro: true };
        }
      }
    } catch (_) {}
  }

  return {
    plan: 'free',
    isPro: false,
    isCloudEnabled: false,
    label: 'Free Tier (100% Local Offline PC Master JSON)',
  };
}

const planManager = {
  SUPER_ADMIN_EMAIL,
  isSuperAdmin,
  isCloudSyncEnabled,
  checkUserPlan,
};

export default planManager;
import type { AuthStatus } from '../features/auth/AuthContext';
import type { MainTabKey } from '../components/BottomTabBar';
import { MAIN_TAB_ITEMS } from '../components/BottomTabBar';
import type { AppStackParamList, AuthStackParamList } from './types';

export type RootNavigatorBranch = 'splash' | 'auth' | 'app';

export const PROTECTED_ROUTES: readonly (keyof AppStackParamList)[] = [
  'MainTabs',
  'LiveTracking',
  'GymSetup',
  'GymWorkout',
  'SwimmingSetup',
  'SwimmingSession',
  'Settings',
  'Goals',
  'Notifications',
  'Privacy',
  'EditProfile',
  'ActivityHistory',
  'ActivityDetail',
  'ConflictReview',
] as const;

export const PUBLIC_ROUTES: readonly (keyof AuthStackParamList)[] = [
  'Login',
  'Register',
  'ForgotPassword',
] as const;

/**
 * Pure navigation guard mapping AuthStatus to the active root navigator branch.
 * Prevents unauthenticated access to protected app screens.
 */
export function resolveRootBranch(authStatus: AuthStatus): RootNavigatorBranch {
  if (authStatus === 'loading') {
    return 'splash';
  }
  if (authStatus === 'authenticated') {
    return 'app';
  }
  return 'auth';
}

export function canAccessProtectedRoute(authStatus: AuthStatus): boolean {
  return authStatus === 'authenticated';
}

/**
 * Handles Android hardware Back behavior inside MainTabs:
 * non-Home tabs return to Home before exiting the app.
 */
export function resolveBackTab(currentTab: MainTabKey): MainTabKey | null {
  if (currentTab !== 'Home') {
    return 'Home';
  }
  return null;
}

export function getMainTabOrder(): readonly MainTabKey[] {
  return MAIN_TAB_ITEMS.map((item) => item.key);
}

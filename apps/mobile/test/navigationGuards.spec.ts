jest.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    select: (map: Record<string, unknown>) => map.android ?? map.default,
  },
  StyleSheet: {
    create: <T,>(styles: T): T => styles,
  },
  Pressable: 'Pressable',
  Text: 'Text',
  View: 'View',
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => 'MaterialCommunityIcons');

import {
  PROTECTED_ROUTES,
  PUBLIC_ROUTES,
  canAccessProtectedRoute,
  getMainTabOrder,
  resolveBackTab,
  resolveRootBranch,
} from '../src/navigation/navigationGuards';

describe('Mobile navigation guards & auth-aware routing', () => {
  it('routes loading, unauthenticated, and authenticated states to the correct root branch', () => {
    expect(resolveRootBranch('loading')).toBe('splash');
    expect(resolveRootBranch('unauthenticated')).toBe('auth');
    expect(resolveRootBranch('authenticated')).toBe('app');
  });

  it('blocks protected routes unless authenticated (covering logout and revoked sessions)', () => {
    expect(canAccessProtectedRoute('loading')).toBe(false);
    expect(canAccessProtectedRoute('unauthenticated')).toBe(false);
    expect(canAccessProtectedRoute('authenticated')).toBe(true);
  });

  it('exposes the exact 3 unauthenticated auth routes and 14 protected stack routes', () => {
    expect(PUBLIC_ROUTES).toEqual(['Login', 'Register', 'ForgotPassword']);
    expect(PROTECTED_ROUTES).toEqual([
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
    ]);
  });

  it('defines the exact 5 Milestone 04 main tabs with Activity centered', () => {
    const tabs = getMainTabOrder();
    expect(tabs).toHaveLength(5);
    expect(tabs).toEqual(['Home', 'Explore', 'Activity', 'Challenges', 'Profile']);
  });

  it('returns non-Home tabs back to Home on Android hardware back press', () => {
    expect(resolveBackTab('Activity')).toBe('Home');
    expect(resolveBackTab('Explore')).toBe('Home');
    expect(resolveBackTab('Challenges')).toBe('Home');
    expect(resolveBackTab('Profile')).toBe('Home');
    expect(resolveBackTab('Home')).toBeNull();
  });
});

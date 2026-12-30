import type { OutdoorGpsActivity } from '@lft-strava/shared';
import type { MainTabKey } from '../components/BottomTabBar';

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
};

export type AppStackParamList = {
  MainTabs: { initialTab?: MainTabKey } | undefined;
  LiveTracking: { sportType: OutdoorGpsActivity };
  GymSetup: undefined;
  GymWorkout: undefined;
  SwimmingSetup: undefined;
  SwimmingSession: undefined;
  Settings: undefined;
  ChangePassword: undefined;
  DeleteAccount: undefined;
  Goals: undefined;
  Notifications: undefined;
  Privacy: undefined;
  LegalInfo: { document: 'terms' | 'privacy' };
  EditProfile: undefined;
  ActivityHistory: { initialFilter?: 'all' | 'conflicts' } | undefined;
  ActivityDetail: { activityId: string };
  ConflictReview: { activityId: string };
};

export type ProtectedRouteName = keyof AppStackParamList;
export type PublicRouteName = keyof AuthStackParamList;

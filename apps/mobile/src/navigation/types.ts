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
  Goals: undefined;
  Notifications: undefined;
  Privacy: undefined;
  EditProfile: undefined;
  ActivityHistory: undefined;
  ActivityDetail: { activityId: string };
};

export type ProtectedRouteName = keyof AppStackParamList;
export type PublicRouteName = keyof AuthStackParamList;

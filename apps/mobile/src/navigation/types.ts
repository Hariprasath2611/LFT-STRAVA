import type { MainTabKey } from '../components/BottomTabBar';

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
};

export type AppStackParamList = {
  MainTabs: { initialTab?: MainTabKey } | undefined;
  Settings: undefined;
  Goals: undefined;
  Notifications: undefined;
  Privacy: undefined;
  EditProfile: undefined;
  ActivityHistory: undefined;
};

export type ProtectedRouteName = keyof AppStackParamList;
export type PublicRouteName = keyof AuthStackParamList;

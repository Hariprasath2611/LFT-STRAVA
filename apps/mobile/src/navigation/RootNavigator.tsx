import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from '@react-navigation/native-stack';
import { ActivityIndicator, BackHandler, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomTabBar, type MainTabKey } from '../components/BottomTabBar';
import { ActivityDetailScreen } from '../features/activity/screens/ActivityDetailScreen';
import { ActivityHistoryScreen } from '../features/activity/screens/ActivityHistoryScreen';
import { ActivityOverviewScreen } from '../features/activity/screens/ActivityOverviewScreen';
import { ConflictReviewScreen } from '../features/activity/screens/ConflictReviewScreen';
import { useAuth } from '../features/auth/AuthContext';
import { ForgotPasswordScreen } from '../features/auth/screens/ForgotPasswordScreen';
import { LoginScreen } from '../features/auth/screens/LoginScreen';
import { RegisterScreen } from '../features/auth/screens/RegisterScreen';
import { ChallengesScreen } from '../features/challenges/screens/ChallengesScreen';
import { ExploreScreen } from '../features/explore/screens/ExploreScreen';
import { GoalsScreen } from '../features/goals/screens/GoalsScreen';
import { LiveTrackingScreen } from '../features/gps/screens/LiveTrackingScreen';
import { GymSetupScreen } from '../features/indoor/screens/GymSetupScreen';
import { GymWorkoutScreen } from '../features/indoor/screens/GymWorkoutScreen';
import { SwimmingSessionScreen } from '../features/indoor/screens/SwimmingSessionScreen';
import { SwimmingSetupScreen } from '../features/indoor/screens/SwimmingSetupScreen';
import { HomeScreen } from '../features/home/screens/HomeScreen';
import { NotificationsScreen } from '../features/notifications/screens/NotificationsScreen';
import { EditProfileScreen } from '../features/profile/screens/EditProfileScreen';
import { ProfileScreen } from '../features/profile/screens/ProfileScreen';
import { ChangePasswordScreen } from '../features/settings/screens/ChangePasswordScreen';
import { DeleteAccountScreen } from '../features/settings/screens/DeleteAccountScreen';
import { LegalInfoScreen } from '../features/settings/screens/LegalInfoScreen';
import { PrivacyScreen } from '../features/settings/screens/PrivacyScreen';
import { SettingsScreen } from '../features/settings/screens/SettingsScreen';
import { colors, radii, spacing, typography } from '../theme/tokens';
import { resolveBackTab, resolveRootBranch } from './navigationGuards';
import type { AppStackParamList, AuthStackParamList } from './types';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();

function SplashLoadingScreen(): React.JSX.Element {
  return (
    <SafeAreaView style={styles.splash} testID="screen-splash">
      <View style={styles.splashTrack} />
      <View style={styles.splashContent}>
        <Text style={styles.splashWordmark}>LFT-STRAVA</Text>
        <Text style={styles.splashTagline}>Move. Track. Compete. Evolve.</Text>
        <ActivityIndicator color={colors.brandPrimary} size="large" style={styles.spinner} />
        <Text style={styles.splashStatus}>Restoring session...</Text>
      </View>
    </SafeAreaView>
  );
}

interface MainTabsScreenProps {
  navigation: NativeStackNavigationProp<AppStackParamList, 'MainTabs'>;
  initialTab?: MainTabKey;
  profileRevision?: number;
}

function MainTabsShell({
  navigation,
  initialTab = 'Home',
  profileRevision = 0,
}: MainTabsScreenProps): React.JSX.Element {
  const [activeTab, setActiveTab] = useState<MainTabKey>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navigation.canGoBack()) {
        return false;
      }
      const fallback = resolveBackTab(activeTab);
      if (fallback) {
        setActiveTab(fallback);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeTab, navigation]);

  function renderActiveTab(): React.JSX.Element {
    switch (activeTab) {
      case 'Explore':
        return <ExploreScreen onOpenActivity={() => setActiveTab('Activity')} />;
      case 'Activity':
        return (
          <ActivityOverviewScreen
            onOpenGymSetup={() => navigation.navigate('GymSetup')}
            onOpenGymWorkout={() => navigation.navigate('GymWorkout')}
            onOpenHistory={() => navigation.navigate('ActivityHistory')}
            onOpenLiveTracking={(sportType) =>
              navigation.navigate('LiveTracking', { sportType })
            }
            onOpenSwimSession={() => navigation.navigate('SwimmingSession')}
            onOpenSwimSetup={() => navigation.navigate('SwimmingSetup')}
          />
        );
      case 'Challenges':
        return <ChallengesScreen onOpenGoals={() => navigation.navigate('Goals')} />;
      case 'Profile':
        return (
          <ProfileScreen
            onOpenActivityHistory={() => navigation.navigate('ActivityHistory')}
            onOpenEditProfile={() => navigation.navigate('EditProfile')}
            onOpenGoals={() => navigation.navigate('Goals')}
            onOpenSettings={() => navigation.navigate('Settings')}
            profileRevision={profileRevision}
          />
        );
      case 'Home':
      default:
        return (
          <HomeScreen
            onOpenActivity={() => setActiveTab('Activity')}
            onOpenActivityDetail={(activityId) =>
              navigation.navigate('ActivityDetail', { activityId })
            }
            onOpenActivityHistory={() => navigation.navigate('ActivityHistory')}
            onOpenChallenges={() => setActiveTab('Challenges')}
            onOpenConflicts={() =>
              navigation.navigate('ActivityHistory', { initialFilter: 'conflicts' })
            }
            onOpenGoals={() => navigation.navigate('Goals')}
            onOpenNotifications={() => navigation.navigate('Notifications')}
            onOpenProfile={() => setActiveTab('Profile')}
            onOpenSettings={() => navigation.navigate('Settings')}
          />
        );
    }
  }

  return (
    <View style={styles.tabShell}>
      <View style={styles.tabBody}>{renderActiveTab()}</View>
      <BottomTabBar activeTab={activeTab} onSelectTab={setActiveTab} />
    </View>
  );
}

export function RootNavigator(): React.JSX.Element {
  const { status } = useAuth();
  const [profileRevision, setProfileRevision] = useState(0);
  const branch = resolveRootBranch(status);

  if (branch === 'splash') {
    return <SplashLoadingScreen />;
  }

  return (
    <NavigationContainer>
      {branch === 'app' ? (
        <AppStack.Navigator
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bgCanvas },
          }}
        >
          <AppStack.Screen name="MainTabs">
            {({ navigation, route }) => (
              <MainTabsShell
                initialTab={route.params?.initialTab}
                navigation={navigation}
                profileRevision={profileRevision}
              />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="LiveTracking">
            {({ navigation, route }) => (
              <LiveTrackingScreen
                onExit={() => navigation.goBack()}
                sportType={route.params.sportType}
              />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="GymSetup">
            {({ navigation }) => (
              <GymSetupScreen
                onBack={() => navigation.goBack()}
                onStarted={() => navigation.replace('GymWorkout')}
              />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="GymWorkout">
            {({ navigation }) => <GymWorkoutScreen onExit={() => navigation.goBack()} />}
          </AppStack.Screen>
          <AppStack.Screen name="SwimmingSetup">
            {({ navigation }) => (
              <SwimmingSetupScreen
                onBack={() => navigation.goBack()}
                onStarted={() => navigation.replace('SwimmingSession')}
              />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="SwimmingSession">
            {({ navigation }) => <SwimmingSessionScreen onExit={() => navigation.goBack()} />}
          </AppStack.Screen>
          <AppStack.Screen name="Settings">
            {({ navigation }) => (
              <SettingsScreen
                onBack={() => navigation.goBack()}
                onOpenChangePassword={() => navigation.navigate('ChangePassword')}
                onOpenDeleteAccount={() => navigation.navigate('DeleteAccount')}
                onOpenEditProfile={() => navigation.navigate('EditProfile')}
                onOpenNotifications={() => navigation.navigate('Notifications')}
                onOpenPrivacy={() => navigation.navigate('Privacy')}
                onOpenPrivacyPolicy={() =>
                  navigation.navigate('LegalInfo', { document: 'privacy' })
                }
                onOpenTerms={() => navigation.navigate('LegalInfo', { document: 'terms' })}
              />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="LegalInfo">
            {({ navigation, route }) => (
              <LegalInfoScreen
                document={route.params.document}
                onBack={() => navigation.goBack()}
              />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="ChangePassword">
            {({ navigation }) => (
              <ChangePasswordScreen onBack={() => navigation.goBack()} />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="DeleteAccount">
            {({ navigation }) => (
              <DeleteAccountScreen onBack={() => navigation.goBack()} />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="Goals">
            {({ navigation }) => <GoalsScreen onBack={() => navigation.goBack()} />}
          </AppStack.Screen>
          <AppStack.Screen name="Notifications">
            {({ navigation }) => (
              <NotificationsScreen
                onBack={() => navigation.goBack()}
                onOpenConflictReview={(activityId) =>
                  navigation.navigate('ConflictReview', { activityId })
                }
              />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="Privacy">
            {({ navigation }) => <PrivacyScreen onBack={() => navigation.goBack()} />}
          </AppStack.Screen>
          <AppStack.Screen name="EditProfile">
            {({ navigation }) => (
              <EditProfileScreen
                onBack={() => navigation.goBack()}
                onSaved={() => {
                  setProfileRevision((prev) => prev + 1);
                  navigation.goBack();
                }}
              />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="ActivityHistory">
            {({ navigation, route }) => (
              <ActivityHistoryScreen
                initialFilter={route.params?.initialFilter}
                onBack={() => navigation.goBack()}
                onOpenActivity={() =>
                  navigation.navigate('MainTabs', { initialTab: 'Activity' })
                }
                onOpenConflictReview={(activityId) =>
                  navigation.navigate('ConflictReview', { activityId })
                }
                onOpenDetail={(activityId) =>
                  navigation.navigate('ActivityDetail', { activityId })
                }
              />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="ActivityDetail">
            {({ navigation, route }) => (
              <ActivityDetailScreen
                activityId={route.params.activityId}
                onBack={() => navigation.goBack()}
                onOpenConflictReview={(activityId) =>
                  navigation.navigate('ConflictReview', { activityId })
                }
              />
            )}
          </AppStack.Screen>
          <AppStack.Screen name="ConflictReview">
            {({ navigation, route }) => (
              <ConflictReviewScreen
                activityId={route.params.activityId}
                onBack={() => navigation.goBack()}
                onResolvedNavigate={(nextActivityId) => {
                  if (nextActivityId) {
                    navigation.replace('ActivityDetail', { activityId: nextActivityId });
                  } else {
                    navigation.navigate('ActivityHistory');
                  }
                }}
              />
            )}
          </AppStack.Screen>
        </AppStack.Navigator>
      ) : (
        <AuthStack.Navigator
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bgCanvas },
          }}
        >
          <AuthStack.Screen component={LoginScreen} name="Login" />
          <AuthStack.Screen component={RegisterScreen} name="Register" />
          <AuthStack.Screen component={ForgotPasswordScreen} name="ForgotPassword" />
        </AuthStack.Navigator>
      )}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
  },
  // Accent lane placed safely ABOVE the text so tagline never crosses #39E66B (fixes C-04 contrast defect)
  splashTrack: {
    position: 'absolute',
    top: '20%',
    left: -60,
    right: -60,
    height: 18,
    backgroundColor: colors.brandPrimary,
    borderRadius: radii.pill,
    transform: [{ rotate: '-10deg' }],
    opacity: 0.9,
  },
  splashContent: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  splashWordmark: {
    ...typography.heroTagline,
    color: colors.textPrimary,
    letterSpacing: 1,
  },
  splashTagline: {
    ...typography.body,
    color: colors.textSecondary,
  },
  spinner: {
    marginTop: spacing.lg,
  },
  splashStatus: {
    ...typography.label,
    color: colors.textSecondary,
  },
  tabShell: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  tabBody: {
    flex: 1,
  },
});

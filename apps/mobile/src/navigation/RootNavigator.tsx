import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ALL_ACTIVITIES } from '@lft-strava/shared';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getMobileEnv } from '../config/env';
import { useAuth } from '../features/auth/AuthContext';
import { ForgotPasswordScreen } from '../features/auth/screens/ForgotPasswordScreen';
import { LoginScreen } from '../features/auth/screens/LoginScreen';
import { RegisterScreen } from '../features/auth/screens/RegisterScreen';
import { checkSecureStoreReadiness } from '../services/storage/secureStore';
import { checkSqliteReadiness } from '../services/storage/sqlite';
import { colors, radii, spacing } from '../theme/tokens';

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
};

export type AppStackParamList = {
  FoundationStatus: undefined;
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();

function FoundationStatusScreen(): React.JSX.Element {
  const env = getMobileEnv();
  const { user, logout, logoutAll, isBusy } = useAuth();
  const [sqliteState, setSqliteState] = useState('checking...');
  const [secureState, setSecureState] = useState('checking...');

  useEffect(() => {
    let mounted = true;
    void checkSqliteReadiness().then((res) => {
      if (mounted) {
        setSqliteState(res.ready ? `ready (${res.mode ?? 'ok'})` : 'unavailable');
      }
    });
    void checkSecureStoreReadiness().then((ok) => {
      if (mounted) {
        setSecureState(ok ? 'available' : 'unavailable');
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <Text style={styles.eyebrow}>LFT-STRAVA</Text>
        <Text style={styles.title}>Authenticated Session</Text>
        <Text style={styles.subtitle}>MOVE. TRACK. COMPETE. EVOLVE.</Text>

        {user ? (
          <View style={styles.card}>
            <Text style={styles.label}>Signed in as ({user.role})</Text>
            <Text style={styles.value}>
              {user.displayName} · @{user.username}
            </Text>
            <Text style={styles.label}>
              {user.email} · {user.emailVerified ? 'Verified' : 'Unverified (soft verification)'}
            </Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.label}>Environment · API Base URL</Text>
          <Text style={styles.value}>
            {env.appEnv} · {env.apiBaseUrl}
          </Text>
        </View>

        <View style={styles.row}>
          <View style={[styles.card, styles.halfCard]}>
            <Text style={styles.label}>SQLite (WAL)</Text>
            <Text style={styles.value}>{sqliteState}</Text>
          </View>
          <View style={[styles.card, styles.halfCard]}>
            <Text style={styles.label}>SecureStore</Text>
            <Text style={styles.value}>{secureState}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Shared Package Check (Hybrid MVP Sports)</Text>
          <Text style={styles.value}>{ALL_ACTIVITIES.join(' · ')}</Text>
        </View>

        <View style={styles.row}>
          <Pressable
            disabled={isBusy}
            onPress={() => void logout()}
            style={[styles.actionButton, styles.halfCard]}
          >
            <Text style={styles.actionText}>Sign Out</Text>
          </Pressable>
          <Pressable
            disabled={isBusy}
            onPress={() => void logoutAll()}
            style={[styles.actionButton, styles.halfCard]}
          >
            <Text style={styles.actionTextDanger}>Sign Out All</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

export function RootNavigator(): React.JSX.Element {
  const { status } = useAuth();

  if (status === 'loading') {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator color={colors.brandPrimary} size="large" />
        <Text style={styles.loadingText}>Restoring session...</Text>
      </SafeAreaView>
    );
  }

  return (
    <NavigationContainer>
      {status === 'authenticated' ? (
        <AppStack.Navigator
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bgCanvas },
          }}
        >
          <AppStack.Screen name="FoundationStatus" component={FoundationStatusScreen} />
        </AppStack.Navigator>
      ) : (
        <AuthStack.Navigator
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bgCanvas },
          }}
        >
          <AuthStack.Screen name="Login" component={LoginScreen} />
          <AuthStack.Screen name="Register" component={RegisterScreen} />
          <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
        </AuthStack.Navigator>
      )}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.md,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 14,
  },
  container: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    gap: spacing.md,
  },
  eyebrow: {
    color: colors.brandPrimary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 30,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 14,
    marginBottom: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  card: {
    backgroundColor: colors.surfaceCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  halfCard: {
    flex: 1,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  value: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  actionButton: {
    backgroundColor: colors.surfaceCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radii.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  actionText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  actionTextDanger: {
    color: colors.statusError,
    fontSize: 14,
    fontWeight: '600',
  },
});

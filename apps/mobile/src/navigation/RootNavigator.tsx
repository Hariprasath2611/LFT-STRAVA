import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ALL_ACTIVITIES } from '@lft-strava/shared';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getMobileEnv } from '../config/env';
import { checkSecureStoreReadiness } from '../services/storage/secureStore';
import { checkSqliteReadiness } from '../services/storage/sqlite';
import { colors, radii, spacing } from '../theme/tokens';

export type RootStackParamList = {
  FoundationStatus: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

function FoundationStatusScreen(): React.JSX.Element {
  const env = getMobileEnv();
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
        <Text style={styles.title}>Foundation Ready</Text>
        <Text style={styles.subtitle}>MOVE. TRACK. COMPETE. EVOLVE.</Text>

        <View style={styles.card}>
          <Text style={styles.label}>Environment</Text>
          <Text style={styles.value}>{env.appEnv}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>API Base URL</Text>
          <Text style={styles.value}>{env.apiBaseUrl}</Text>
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
      </View>
    </SafeAreaView>
  );
}

export function RootNavigator(): React.JSX.Element {
  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bgCanvas },
        }}
      >
        <Stack.Screen name="FoundationStatus" component={FoundationStatusScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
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
});

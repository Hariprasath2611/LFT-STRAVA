import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ActivityDataProvider } from '../features/activity/ActivityDataContext';
import { AuthProvider } from '../features/auth/AuthContext';
import { GpsTrackingProvider } from '../features/gps/GpsTrackingContext';
import { PreferencesProvider } from '../features/preferences/PreferencesContext';
import { RootNavigator } from '../navigation/RootNavigator';

export default function App(): React.JSX.Element {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <PreferencesProvider>
          <AuthProvider>
            <ActivityDataProvider>
              <GpsTrackingProvider>
                <StatusBar style="light" />
                <RootNavigator />
              </GpsTrackingProvider>
            </ActivityDataProvider>
          </AuthProvider>
        </PreferencesProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

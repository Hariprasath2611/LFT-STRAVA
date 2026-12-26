import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ActivityDataProvider } from '../features/activity/ActivityDataContext';
import { AuthProvider } from '../features/auth/AuthContext';
import { PreferencesProvider } from '../features/preferences/PreferencesContext';
import { RootNavigator } from '../navigation/RootNavigator';

export default function App(): React.JSX.Element {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <PreferencesProvider>
          <AuthProvider>
            <ActivityDataProvider>
              <StatusBar style="light" />
              <RootNavigator />
            </ActivityDataProvider>
          </AuthProvider>
        </PreferencesProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

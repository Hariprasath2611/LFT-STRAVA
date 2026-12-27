import React from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { IBMPlexSans_400Regular } from '@expo-google-fonts/ibm-plex-sans/400Regular';
import { IBMPlexSans_500Medium } from '@expo-google-fonts/ibm-plex-sans/500Medium';
import { IBMPlexSans_600SemiBold } from '@expo-google-fonts/ibm-plex-sans/600SemiBold';
import { IBMPlexSans_700Bold } from '@expo-google-fonts/ibm-plex-sans/700Bold';
import { RobotoCondensed_400Regular_Italic } from '@expo-google-fonts/roboto-condensed/400Regular_Italic';
import { RobotoCondensed_700Bold } from '@expo-google-fonts/roboto-condensed/700Bold';
import { RobotoCondensed_700Bold_Italic } from '@expo-google-fonts/roboto-condensed/700Bold_Italic';
import { RobotoCondensed_800ExtraBold_Italic } from '@expo-google-fonts/roboto-condensed/800ExtraBold_Italic';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ActivityDataProvider } from '../features/activity/ActivityDataContext';
import { AuthProvider } from '../features/auth/AuthContext';
import { GpsTrackingProvider } from '../features/gps/GpsTrackingContext';
import { IndoorActivityProvider } from '../features/indoor/IndoorActivityContext';
import { PreferencesProvider } from '../features/preferences/PreferencesContext';
import { RootNavigator } from '../navigation/RootNavigator';
import { colors } from '../theme/tokens';

export default function App(): React.JSX.Element {
  const [fontsLoaded, fontError] = useFonts({
    RobotoCondensed_400Regular_Italic,
    RobotoCondensed_700Bold,
    RobotoCondensed_700Bold_Italic,
    RobotoCondensed_800ExtraBold_Italic,
    IBMPlexSans_400Regular,
    IBMPlexSans_500Medium,
    IBMPlexSans_600SemiBold,
    IBMPlexSans_700Bold,
  });

  if (!fontsLoaded && !fontError) {
    return (
      <View style={styles.fontGate}>
        <StatusBar style="light" />
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <PreferencesProvider>
          <AuthProvider>
            <ActivityDataProvider>
              <GpsTrackingProvider>
                <IndoorActivityProvider>
                  <StatusBar style="light" />
                  <RootNavigator />
                </IndoorActivityProvider>
              </GpsTrackingProvider>
            </ActivityDataProvider>
          </AuthProvider>
        </PreferencesProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  fontGate: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
});

import React, { createContext, useContext, useMemo, useState } from 'react';
import type { DistanceUnit, RouteMaskingRadiusMeters } from '@lft-strava/shared';
import { DEFAULT_ROUTE_MASKING_RADIUS_METERS } from '@lft-strava/shared';

export interface AppPreferencesValue {
  distanceUnit: DistanceUnit;
  notificationsEnabled: boolean;
  reduceMotion: boolean;
  hideRouteStartEnd: boolean;
  maskRadiusM: RouteMaskingRadiusMeters;
  setDistanceUnit: (unit: DistanceUnit) => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  setReduceMotion: (enabled: boolean) => void;
  setHideRouteStartEnd: (enabled: boolean) => void;
  setMaskRadiusM: (radius: RouteMaskingRadiusMeters) => void;
}

const PreferencesContext = createContext<AppPreferencesValue | null>(null);

/**
 * Local UI preferences context for the Milestone 04 application shell.
 * Persisting preferences to SQLite / Privacy API is deferred to future feature milestones.
 */
export function PreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const [distanceUnit, setDistanceUnit] = useState<DistanceUnit>('km');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [hideRouteStartEnd, setHideRouteStartEnd] = useState(true);
  const [maskRadiusM, setMaskRadiusM] = useState<RouteMaskingRadiusMeters>(
    DEFAULT_ROUTE_MASKING_RADIUS_METERS,
  );

  const value = useMemo<AppPreferencesValue>(
    () => ({
      distanceUnit,
      notificationsEnabled,
      reduceMotion,
      hideRouteStartEnd,
      maskRadiusM,
      setDistanceUnit,
      setNotificationsEnabled,
      setReduceMotion,
      setHideRouteStartEnd,
      setMaskRadiusM,
    }),
    [distanceUnit, hideRouteStartEnd, maskRadiusM, notificationsEnabled, reduceMotion],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function useAppPreferences(): AppPreferencesValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('useAppPreferences must be used inside a PreferencesProvider.');
  }
  return ctx;
}

import React from 'react';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { colors, iconSizes } from '../theme/tokens';

type MciGlyph = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export type IconName =
  | 'home'
  | 'activity'
  | 'explore'
  | 'challenges'
  | 'profile'
  | 'bell'
  | 'settings'
  | 'chevronLeft'
  | 'chevronRight'
  | 'plus'
  | 'target'
  | 'lock'
  | 'lockOpen'
  | 'wifiOff'
  | 'alert'
  | 'check'
  | 'search'
  | 'running'
  | 'walking'
  | 'cycling'
  | 'swimming'
  | 'gym'
  | 'hiking'
  | 'clock'
  | 'timer'
  | 'gps'
  | 'gpsOff'
  | 'route'
  | 'routes'
  | 'elevation'
  | 'speed'
  | 'play'
  | 'pause'
  | 'stop'
  | 'trash'
  | 'edit'
  | 'sync'
  | 'arrowUp'
  | 'arrowDown'
  | 'close'
  | 'undo'
  | 'shield'
  | 'eye'
  | 'eyeOff'
  | 'logout'
  | 'calendar'
  | 'flag'
  | 'watch'
  | 'history';

interface IconMapping {
  inactive: MciGlyph;
  active?: MciGlyph;
}

/**
 * Single consistent MaterialCommunityIcons mapping across LFT-STRAVA (Android & iOS).
 * Uniform 24x24 grid, distinct silhouettes for all 6 sports, and filled active states for tabs.
 */
const ICON_MAP: Record<IconName, IconMapping> = {
  home: { inactive: 'home-outline', active: 'home' },
  activity: { inactive: 'pulse', active: 'pulse' },
  explore: { inactive: 'compass-outline', active: 'compass' },
  challenges: { inactive: 'trophy-outline', active: 'trophy' },
  profile: { inactive: 'account-outline', active: 'account' },
  bell: { inactive: 'bell-outline', active: 'bell' },
  settings: { inactive: 'cog-outline', active: 'cog' },
  chevronLeft: { inactive: 'chevron-left' },
  chevronRight: { inactive: 'chevron-right' },
  plus: { inactive: 'plus' },
  search: { inactive: 'magnify' },
  target: { inactive: 'target' },
  lock: { inactive: 'lock-outline', active: 'lock' },
  lockOpen: { inactive: 'lock-open-outline', active: 'lock-open' },
  wifiOff: { inactive: 'wifi-off' },
  alert: { inactive: 'alert-circle-outline', active: 'alert-circle' },
  check: { inactive: 'check' },
  // Distinct sports silhouettes
  running: { inactive: 'run-fast' },
  walking: { inactive: 'walk' },
  cycling: { inactive: 'bike' },
  hiking: { inactive: 'hiking' },
  gym: { inactive: 'dumbbell' },
  swimming: { inactive: 'swim' },
  // Utility & action glyphs
  clock: { inactive: 'clock-outline' },
  timer: { inactive: 'timer-outline' },
  gps: { inactive: 'crosshairs-gps' },
  gpsOff: { inactive: 'crosshairs-off' },
  route: { inactive: 'map-marker-path' },
  routes: { inactive: 'routes' },
  elevation: { inactive: 'elevation-rise' },
  speed: { inactive: 'speedometer' },
  play: { inactive: 'play' },
  pause: { inactive: 'pause' },
  stop: { inactive: 'stop' },
  trash: { inactive: 'trash-can-outline' },
  edit: { inactive: 'pencil-outline' },
  sync: { inactive: 'sync' },
  arrowUp: { inactive: 'arrow-up' },
  arrowDown: { inactive: 'arrow-down' },
  close: { inactive: 'close' },
  undo: { inactive: 'undo' },
  shield: { inactive: 'shield-check-outline', active: 'shield-check' },
  eye: { inactive: 'eye-outline' },
  eyeOff: { inactive: 'eye-off-outline' },
  logout: { inactive: 'logout' },
  calendar: { inactive: 'calendar-outline' },
  flag: { inactive: 'flag-outline', active: 'flag' },
  watch: { inactive: 'watch' },
  history: { inactive: 'history' },
};

export interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  active?: boolean;
}

export function Icon({
  name,
  size = iconSizes.md,
  color = colors.textPrimary,
  active = false,
}: IconProps): React.JSX.Element {
  const entry = ICON_MAP[name];
  const glyph = active && entry.active ? entry.active : entry.inactive;
  return <MaterialCommunityIcons color={color} name={glyph} size={size} />;
}

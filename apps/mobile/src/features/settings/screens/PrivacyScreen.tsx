import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  ROUTE_MASKING_RADII_METERS,
  type RouteMaskingRadiusMeters,
} from '@lft-strava/shared';
import {
  Badge,
  Button,
  Card,
  ScreenContainer,
  ScreenHeader,
  ToggleRow,
} from '../../../components';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface PrivacyScreenProps {
  onBack: () => void;
}

function formatRadius(meters: RouteMaskingRadiusMeters): string {
  return meters === 1000 ? '1 km' : `${meters} m`;
}

/**
 * Approved Privacy layout (UI-desing/Privacy.png) with ratified CONF-13 route masking radii:
 * default 500 m, selectable 200 m / 500 m / 1 km. Local preview pending Privacy API.
 */
export function PrivacyScreen({ onBack }: PrivacyScreenProps): React.JSX.Element {
  const {
    reduceMotion,
    hideRouteStartEnd,
    maskRadiusM,
    setHideRouteStartEnd,
    setMaskRadiusM,
  } = useAppPreferences();
  const [showOnLeaderboards, setShowOnLeaderboards] = useState(true);
  const [publicProfile, setPublicProfile] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <ScreenContainer edges={['top', 'bottom', 'left', 'right']} motif="none" reduceMotion={reduceMotion} scroll>
      <ScreenHeader
        onBack={onBack}
        subtitle="Manage who sees your workouts and routes."
        title="Privacy"
      />

      <Card style={styles.infoCard}>
        <Text style={styles.infoLabel}>Default visibility</Text>
        <Text style={styles.infoValue}>Followers only</Text>
        <Badge label="Default" tone="brand" />
      </Card>

      <ToggleRow
        description="Hides where your outdoor routes begin and end."
        icon="lock"
        label="Hide start and end"
        onValueChange={setHideRouteStartEnd}
        value={hideRouteStartEnd}
      />

      <Card style={styles.radiusCard}>
        <Text style={styles.infoLabel}>Masking radius</Text>
        <View style={styles.radiusRow}>
          {ROUTE_MASKING_RADII_METERS.map((radius) => (
            <Button
              compact
              disabled={!hideRouteStartEnd}
              key={radius}
              label={formatRadius(radius)}
              onPress={() => setMaskRadiusM(radius)}
              style={styles.radiusBtn}
              variant={maskRadiusM === radius ? 'primary' : 'secondaryDark'}
            />
          ))}
        </View>
      </Card>

      <ToggleRow
        icon="challenges"
        label="Show on leaderboards"
        onValueChange={setShowOnLeaderboards}
        value={showOnLeaderboards}
      />

      <ToggleRow
        icon="profile"
        label="Public profile"
        onValueChange={setPublicProfile}
        value={publicProfile}
      />

      {notice ? (
        <Card style={styles.noticeCard}>
          <Text style={styles.noticeText}>{notice}</Text>
        </Card>
      ) : null}

      <Button
        label="Save privacy settings"
        onPress={() =>
          setNotice(
            `Saved on this device (${formatRadius(maskRadiusM)} radius). Cloud sync is coming soon.`,
          )
        }
        variant="primary"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  infoCard: {
    gap: spacing.xs,
  },
  infoLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  infoValue: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  radiusCard: {
    gap: spacing.sm,
  },
  radiusRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  radiusBtn: {
    flex: 1,
  },
  noticeCard: {
    borderColor: colors.statusInfo,
    backgroundColor: colors.statusInfoTint,
  },
  noticeText: {
    ...typography.body,
    color: colors.statusInfo,
  },
});

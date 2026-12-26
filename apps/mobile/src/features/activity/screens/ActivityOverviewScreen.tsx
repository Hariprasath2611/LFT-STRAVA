import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  ALL_ACTIVITIES,
  getTrackingEngineForActivity,
  type ActivityType,
} from '@lft-strava/shared';
import {
  Badge,
  Button,
  Card,
  Icon,
  PermissionRequiredCard,
  ScreenContainer,
  ScreenHeader,
  type IconName,
} from '../../../components';
import { colors, componentDimensions, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { useActivityData } from '../ActivityDataContext';

export interface ActivityOverviewScreenProps {
  onOpenHistory: () => void;
}

const SPORT_LABELS: Record<ActivityType, string> = {
  running: 'Running',
  walking: 'Walking',
  cycling: 'Cycling',
  hiking: 'Hiking',
  gym: 'Gym',
  swimming: 'Swimming',
};

const SPORT_ICONS: Record<ActivityType, IconName> = {
  running: 'running',
  walking: 'walking',
  cycling: 'cycling',
  hiking: 'hiking',
  gym: 'gym',
  swimming: 'swimming',
};

/**
 * Approved Choose Activity layout (UI-desing/Choose activity.png) — shell only.
 * Outdoor GPS and Indoor Manual recording engines are intentionally NOT wired in Milestone 04.
 */
export function ActivityOverviewScreen({
  onOpenHistory,
}: ActivityOverviewScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const { activities, syncSummary, interruptedSession } = useActivityData();
  const [selected, setSelected] = useState<ActivityType>('running');
  const [notice, setNotice] = useState<string | null>(null);

  const engine = getTrackingEngineForActivity(selected);
  const isOutdoor = engine === 'outdoor_gps';

  return (
    <ScreenContainer motif="stripes" reduceMotion={reduceMotion} scroll testID="screen-activity">
      <ScreenHeader
        eyebrow="LFT-STRAVA"
        rightSlot={
          <Button
            compact
            label="History"
            onPress={onOpenHistory}
            variant="secondaryDark"
          />
        }
        subtitle={`Hybrid MVP sports · ${activities.length} saved locally · ${syncSummary.totalUnsynced} pending sync`}
        title="What are we doing?"
      />

      {interruptedSession ? (
        <Card style={styles.noticeCard}>
          <Badge label="Recovery detected" tone="warning" />
          <Text style={styles.noticeText}>
            Interrupted {interruptedSession.sportType} session ({interruptedSession.status}) found in local SQLite. Recovery UI connects with the tracking engine milestone.
          </Text>
        </Card>
      ) : null}

      <View style={styles.grid}>
        {ALL_ACTIVITIES.map((sport) => {
          const isSelected = sport === selected;
          const sportEngine = getTrackingEngineForActivity(sport);
          const engineLabel = sportEngine === 'outdoor_gps' ? 'Outdoor GPS' : 'Indoor Manual';
          return (
            <Card
              accessibilityLabel={`${SPORT_LABELS[sport]}, ${engineLabel}`}
              key={sport}
              onPress={() => {
                setSelected(sport);
                setNotice(null);
              }}
              style={styles.tile}
              variant={isSelected ? 'selected' : 'standard'}
            >
              <Icon
                color={isSelected ? colors.textInverse : colors.brandPrimary}
                name={SPORT_ICONS[sport]}
                size={24}
              />
              <Text style={[styles.tileTitle, isSelected && styles.tileTitleSelected]}>
                {SPORT_LABELS[sport]}
              </Text>
              <Text style={[styles.tileMeta, isSelected && styles.tileMetaSelected]}>
                {engineLabel}
              </Text>
            </Card>
          );
        })}
      </View>

      {isOutdoor ? (
        <PermissionRequiredCard
          description="Outdoor GPS activities will request precise & background location permission when the tracking engine is enabled in a future milestone."
          title="Location permission (not requested yet)"
        />
      ) : (
        <Card style={styles.indoorNote}>
          <Badge label="Zero GPS required" tone="brand" />
          <Text style={styles.indoorText}>
            {SPORT_LABELS[selected]} uses the indoor manual logging engine — completely offline with no location prompt.
          </Text>
        </Card>
      )}

      {notice ? (
        <Card style={styles.noticeCard}>
          <Text style={styles.noticeText}>{notice}</Text>
        </Card>
      ) : null}

      <Button
        label={`Start ${SPORT_LABELS[selected].toLowerCase()}`}
        onPress={() =>
          setNotice(
            `${SPORT_LABELS[selected]} recording is not enabled in Milestone 04 (application shell only).`,
          )
        }
        variant="primary"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: componentDimensions.gridGutter,
  },
  tile: {
    width: '48.5%',
    minHeight: 112,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  tileTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  tileTitleSelected: {
    color: colors.textInverse,
  },
  tileMeta: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  tileMetaSelected: {
    color: colors.textInverse,
  },
  indoorNote: {
    gap: spacing.sm,
  },
  indoorText: {
    ...typography.body,
    color: colors.textSecondary,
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

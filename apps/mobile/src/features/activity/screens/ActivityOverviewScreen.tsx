import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  ALL_ACTIVITIES,
  getTrackingEngineForActivity,
  type ActivityType,
  type OutdoorGpsActivity,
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
import { useGpsTracking } from '../../gps/GpsTrackingContext';
import { useIndoorActivity } from '../../indoor/IndoorActivityContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { useActivityData } from '../ActivityDataContext';

export interface ActivityOverviewScreenProps {
  onOpenHistory: () => void;
  onOpenLiveTracking: (sportType: OutdoorGpsActivity) => void;
  onOpenGymSetup: () => void;
  onOpenGymWorkout: () => void;
  onOpenSwimSetup: () => void;
  onOpenSwimSession: () => void;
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
 * Approved Choose Activity layout (UI-desing/Choose activity.png):
 * - Outdoor GPS sports (running, walking, cycling, hiking) launch the reusable OutdoorGpsEngine.
 * - Indoor manual sports (gym, swimming) remain deferred to Milestone 07+.
 */
export function ActivityOverviewScreen({
  onOpenHistory,
  onOpenLiveTracking,
  onOpenGymSetup,
  onOpenGymWorkout,
  onOpenSwimSetup,
  onOpenSwimSession,
}: ActivityOverviewScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const { activities, syncSummary, interruptedSession, refresh } = useActivityData();
  const { startOutdoorRecording, restoreSession, discardRecording, isBusy } = useGpsTracking();
  const indoor = useIndoorActivity();

  const [selected, setSelected] = useState<ActivityType>('running');
  const [notice, setNotice] = useState<string | null>(null);

  const engine = getTrackingEngineForActivity(selected);
  const isOutdoor = engine === 'outdoor_gps';

  async function handleStart(): Promise<void> {
    setNotice(null);
    if (selected === 'gym') {
      onOpenGymSetup();
      return;
    }
    if (selected === 'swimming') {
      onOpenSwimSetup();
      return;
    }

    try {
      const outdoorSport = selected as OutdoorGpsActivity;
      await startOutdoorRecording(outdoorSport);
      onOpenLiveTracking(outdoorSport);
    } catch (err) {
      setNotice(
        err instanceof Error
          ? err.message
          : 'Unable to start GPS tracking. Verify location permissions and GPS status.',
      );
    }
  }

  async function handleRecover(action: 'resume' | 'discard'): Promise<void> {
    if (!interruptedSession) {
      return;
    }
    if (interruptedSession.engineType === 'indoor_manual') {
      const restored = await indoor.restoreSession(interruptedSession.sessionUuid);
      if (!restored) {
        setNotice('Unable to recover interrupted indoor session.');
        return;
      }
      if (action === 'discard') {
        await indoor.discardRecording();
        await refresh();
        setNotice('Interrupted indoor session discarded.');
        return;
      }
      if (interruptedSession.sportType === 'gym') {
        onOpenGymWorkout();
      } else {
        onOpenSwimSession();
      }
      return;
    }

    const restored = await restoreSession(interruptedSession.sessionUuid);
    if (!restored) {
      setNotice('Unable to recover interrupted session.');
      return;
    }
    if (action === 'discard') {
      await discardRecording();
      await refresh();
      setNotice('Interrupted session discarded.');
      return;
    }
    onOpenLiveTracking(interruptedSession.sportType as OutdoorGpsActivity);
  }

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
        <Card style={styles.recoveryCard}>
          <Badge label="Interrupted recording found" tone="warning" />
          <Text style={styles.recoveryText}>
            An unfinished {SPORT_LABELS[interruptedSession.sportType]} session ({interruptedSession.status}) was recovered from SQLite.
          </Text>
          <View style={styles.recoveryActions}>
            <Button
              compact
              disabled={isBusy || indoor.isBusy}
              label="Resume / Review"
              onPress={() => void handleRecover('resume')}
              style={styles.recoveryBtn}
              variant="primary"
            />
            <Button
              compact
              disabled={isBusy || indoor.isBusy}
              label="Discard"
              onPress={() => void handleRecover('discard')}
              style={styles.recoveryBtn}
              variant="destructive"
            />
          </View>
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
          description="Starts local offline GPS recording using foreground location, plus background updates when granted in a custom Expo dev build."
          title="Outdoor GPS ready"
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
        loading={isBusy}
        onPress={() => void handleStart()}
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
  recoveryCard: {
    borderColor: colors.statusWarning,
    backgroundColor: colors.statusWarningTint,
    gap: spacing.sm,
  },
  recoveryText: {
    ...typography.body,
    color: colors.textPrimary,
  },
  recoveryActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  recoveryBtn: {
    flex: 1,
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

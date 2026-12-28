import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
  ScreenContainer,
  type IconName,
} from '../../../components';
import {
  colors,
  componentDimensions,
  fontFamilies,
  iconSizes,
  radii,
  spacing,
  typography,
} from '../../../theme/tokens';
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
 * Activity Selection screen aligned to the compact Home visual system.
 * Preserves all six sports, recovery, selection, and recording launch behavior.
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
          : 'Unable to start GPS tracking. Check location permissions and try again.',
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
        setNotice('Could not restore the previous session.');
        return;
      }
      if (action === 'discard') {
        await indoor.discardRecording();
        await refresh();
        setNotice('Session discarded.');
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
      setNotice('Could not restore the previous session.');
      return;
    }
    if (action === 'discard') {
      await discardRecording();
      await refresh();
      setNotice('Session discarded.');
      return;
    }
    onOpenLiveTracking(interruptedSession.sportType as OutdoorGpsActivity);
  }

  const historySubtitle =
    activities.length > 0
      ? `${activities.length} saved${syncSummary.totalUnsynced > 0 ? ` · ${syncSummary.totalUnsynced} pending` : ''}`
      : 'Choose a sport';

  return (
    <ScreenContainer
      contentStyle={styles.scrollContent}
      motif="none"
      reduceMotion={reduceMotion}
      scroll
      testID="screen-activity"
    >
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text style={styles.title}>ACTIVITY</Text>
          <Text style={styles.subtitle}>{historySubtitle}</Text>
        </View>
        <Pressable
          accessibilityLabel="Activity history"
          accessibilityRole="button"
          hitSlop={6}
          onPress={onOpenHistory}
          style={({ pressed }) => [styles.historyPill, pressed && styles.tilePressed]}
        >
          <Icon color={colors.textPrimary} name="history" size={iconSizes.sm} />
          <Text style={styles.historyText}>History</Text>
        </Pressable>
      </View>

      {interruptedSession ? (
        <Card style={styles.recoveryCard}>
          <Badge label="Unfinished workout" tone="warning" />
          <Text style={styles.recoveryText}>
            You have an unfinished {SPORT_LABELS[interruptedSession.sportType]} session.
          </Text>
          <View style={styles.recoveryActions}>
            <Button
              compact
              disabled={isBusy || indoor.isBusy}
              label="Resume"
              leadingIcon="play"
              onPress={() => void handleRecover('resume')}
              style={styles.recoveryBtn}
              variant="primary"
            />
            <Button
              compact
              disabled={isBusy || indoor.isBusy}
              label="Discard"
              leadingIcon="trash"
              onPress={() => void handleRecover('discard')}
              style={styles.recoveryBtn}
              variant="destructive"
            />
          </View>
        </Card>
      ) : null}

      <View style={styles.grid}>
        {[0, 2, 4].map((rowStart) => (
          <View key={rowStart} style={styles.gridRow}>
            {ALL_ACTIVITIES.slice(rowStart, rowStart + 2).map((sport) => {
              const isSelected = sport === selected;
              const sportEngine = getTrackingEngineForActivity(sport);
              const engineTag = sportEngine === 'outdoor_gps' ? 'GPS' : 'Indoor';
              return (
                <Pressable
                  accessibilityLabel={`${SPORT_LABELS[sport]}, ${sportEngine === 'outdoor_gps' ? 'Outdoor GPS' : 'Indoor Manual'}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  key={sport}
                  onPress={() => {
                    setSelected(sport);
                    setNotice(null);
                  }}
                  style={({ pressed }) => [
                    styles.tile,
                    isSelected ? styles.tileSelected : styles.tileUnselected,
                    pressed && styles.tilePressed,
                  ]}
                >
                  <View
                    style={[
                      styles.iconCircle,
                      isSelected ? styles.iconCircleSelected : styles.iconCircleUnselected,
                    ]}
                  >
                    <Icon
                      color={colors.brandPrimary}
                      name={SPORT_ICONS[sport]}
                      size={iconSizes.lg}
                    />
                  </View>
                  <Text style={[styles.tileTitle, isSelected && styles.tileTitleSelected]}>
                    {SPORT_LABELS[sport]}
                  </Text>
                  <View
                    style={[
                      styles.modeChip,
                      isSelected ? styles.modeChipSelected : styles.modeChipUnselected,
                    ]}
                  >
                    <Icon
                      color={isSelected ? colors.textInverse : colors.textSecondary}
                      name={sportEngine === 'outdoor_gps' ? 'gps' : 'timer'}
                      size={11}
                    />
                    <Text style={[styles.tileMeta, isSelected && styles.tileMetaSelected]}>
                      {engineTag}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <View style={styles.modeBanner}>
        <Icon
          color={isOutdoor ? colors.brandPrimary : colors.textSecondary}
          name={isOutdoor ? 'gps' : 'timer'}
          size={iconSizes.sm}
        />
        <Text style={styles.modeBannerText}>
          {isOutdoor ? 'Outdoor GPS · Records offline' : 'Indoor manual · No GPS needed'}
        </Text>
      </View>

      {notice ? (
        <Card style={styles.noticeCard}>
          <Text style={styles.noticeText}>{notice}</Text>
        </Card>
      ) : null}

      <Button
        label={`Start ${SPORT_LABELS[selected]}`}
        leadingIcon={SPORT_ICONS[selected]}
        loading={isBusy}
        onPress={() => void handleStart()}
        style={styles.startButton}
        variant="primary"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.lg,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: 2,
  },
  headerText: {
    flex: 1,
    gap: 1,
  },
  title: {
    fontFamily: fontFamilies.displayBoldItalic,
    fontSize: 26,
    lineHeight: 30,
    letterSpacing: 0.2,
    color: colors.textPrimary,
  },
  subtitle: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  historyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  historyText: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 13,
    color: colors.textPrimary,
  },
  grid: {
    gap: componentDimensions.gridGutter,
    marginTop: 2,
  },
  gridRow: {
    flexDirection: 'row',
    gap: componentDimensions.gridGutter,
  },
  tile: {
    flex: 1,
    minHeight: 114,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
  },
  tileUnselected: {
    backgroundColor: colors.surfaceCard,
    borderColor: colors.borderSubtle,
  },
  tileSelected: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  tilePressed: {
    opacity: 0.86,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleUnselected: {
    backgroundColor: colors.brandTint,
  },
  iconCircleSelected: {
    backgroundColor: colors.textInverse,
  },
  tileTitle: {
    fontFamily: fontFamilies.displayBold,
    fontSize: 17,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  tileTitleSelected: {
    fontFamily: fontFamilies.displayBoldItalic,
    color: colors.textInverse,
  },
  modeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  modeChipUnselected: {
    backgroundColor: colors.bgCanvas,
  },
  modeChipSelected: {
    backgroundColor: 'rgba(8, 11, 9, 0.16)',
  },
  tileMeta: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
  },
  tileMetaSelected: {
    color: colors.textInverse,
  },
  modeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginTop: 2,
  },
  modeBannerText: {
    fontFamily: fontFamilies.bodyMedium,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  startButton: {
    minHeight: 46,
    borderRadius: 13,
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
  noticeCard: {
    borderColor: colors.statusError,
    backgroundColor: colors.statusErrorTint,
  },
  noticeText: {
    ...typography.body,
    color: colors.statusError,
  },
});

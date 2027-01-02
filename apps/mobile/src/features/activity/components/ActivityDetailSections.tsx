import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { DistanceUnit, MassUnit } from '@lft-strava/shared';
import { Badge, Card, EmptyState } from '../../../components';
import { colors, componentDimensions, spacing, typography } from '../../../theme/tokens';
import { formatWeightValue } from '../../indoor/gymDomain';
import { METERS_PER_YARD, formatSwimPace } from '../../indoor/swimmingDomain';
import type {
  GymActivityDetailData,
  OutdoorActivityDetailData,
  SwimActivityDetailData,
} from '../activityDetailsDomain';
import {
  formatActivityDuration,
  formatDistanceValue,
  formatElevationValue,
  formatOutdoorPace,
  formatSpeedValue,
} from '../activityFormatters';

function MetricTile({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <Card style={styles.metricCard}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text numberOfLines={1} style={styles.metricValue}>
        {value}
      </Text>
    </Card>
  );
}

export function OutdoorDetailSection({
  detail,
  distanceUnit,
}: {
  detail: OutdoorActivityDetailData;
  distanceUnit: DistanceUnit;
}): React.JSX.Element {
  const elevUnit = distanceUnit === 'mi' ? 'ft' : 'm';
  const gpsQualityLabel =
    detail.gpsQuality === 'high'
      ? 'High accuracy'
      : detail.gpsQuality === 'moderate'
        ? 'Moderate accuracy'
        : detail.gpsQuality === 'limited'
          ? 'Limited accuracy'
          : 'No GPS track stored';
  const gpsTone =
    detail.gpsQuality === 'high'
      ? 'brand'
      : detail.gpsQuality === 'moderate'
        ? 'info'
        : detail.gpsQuality === 'limited'
          ? 'warning'
          : 'neutral';

  return (
    <View style={styles.section}>
      <View style={styles.metricsGrid}>
        <MetricTile
          label="Distance"
          value={formatDistanceValue(detail.distanceMeters, distanceUnit)}
        />
        <MetricTile
          label="Total time"
          value={formatActivityDuration(detail.totalDurationSeconds)}
        />
        <MetricTile
          label="Moving time"
          value={formatActivityDuration(detail.movingDurationSeconds)}
        />
        <MetricTile
          label="Avg speed"
          value={formatSpeedValue(detail.avgSpeedMps, distanceUnit)}
        />
        {detail.showPace ? (
          <MetricTile
            label="Avg pace"
            value={formatOutdoorPace(detail.avgPaceSecPerKm, distanceUnit)}
          />
        ) : null}
        <MetricTile
          label="Elevation gain"
          value={formatElevationValue(detail.elevationGainMeters, elevUnit)}
        />
        <MetricTile
          label="Elevation loss"
          value={formatElevationValue(detail.elevationLossMeters, elevUnit)}
        />
      </View>

      <Card style={styles.infoCard}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>GPS recording quality</Text>
          <Badge label={gpsQualityLabel} tone={gpsTone} />
        </View>
        <Text style={styles.metaText}>
          Accepted points: {detail.acceptedPointCount} · Rejected diagnostics:{' '}
          {detail.rejectedPointCount}
        </Text>
        <Text style={styles.metaText}>
          Avg horizontal accuracy:{' '}
          {detail.avgHorizontalAccuracyMeters !== null
            ? `±${detail.avgHorizontalAccuracyMeters.toFixed(1)} m`
            : 'Unavailable'}
        </Text>
      </Card>

      <Card style={styles.infoCard}>
        <Badge
          label={detail.hasRouteData ? 'Route map coming soon' : 'No route data'}
          tone="neutral"
        />
        <Text style={styles.cardTitle}>
          {detail.hasRouteData ? 'Route saved offline' : 'No route saved'}
        </Text>
        <Text style={styles.metaText}>
          {detail.hasRouteData
            ? `${detail.acceptedPointCount} GPS points saved on this device.`
            : 'Not enough GPS points were recorded for a route.'}
        </Text>
      </Card>
    </View>
  );
}

export function GymDetailSection({
  detail,
  gymMassUnit = 'kg',
}: {
  detail: GymActivityDetailData;
  gymMassUnit?: MassUnit;
}): React.JSX.Element {
  return (
    <View style={styles.section}>
      <View style={styles.metricsGrid}>
        <MetricTile
          label="Duration"
          value={formatActivityDuration(detail.totalDurationSeconds)}
        />
        <MetricTile label="Exercises" value={String(detail.summary.exerciseCount)} />
        <MetricTile label="Completed sets" value={String(detail.summary.completedSetCount)} />
        <MetricTile label="Completed reps" value={String(detail.summary.totalCompletedReps)} />
        <MetricTile
          label="Total volume"
          value={
            detail.summary.completedSetCount > 0
              ? formatWeightValue(detail.summary.totalVolumeKg, gymMassUnit)
              : '—'
          }
        />
      </View>

      {detail.exercises.length === 0 ? (
        <EmptyState
          description="No exercises logged for this workout."
          icon="gym"
          title="No exercises"
        />
      ) : (
        detail.exercises.map((ex) => (
          <Card key={ex.id} style={styles.infoCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>
                {ex.exerciseOrder}. {ex.exerciseName}
              </Text>
              <Badge label={ex.category} tone="neutral" />
            </View>
            {ex.notes ? <Text style={styles.metaText}>{ex.notes}</Text> : null}
            {ex.sets.length === 0 ? (
              <Text style={styles.metaText}>No sets logged.</Text>
            ) : (
              ex.sets.map((s) => (
                <View key={s.id} style={styles.listRow}>
                  <Text style={styles.rowLabel}>Set {s.setOrder}</Text>
                  <Text style={styles.rowValue}>
                    {s.reps} reps ·{' '}
                    {s.isBodyweight ? 'Bodyweight' : formatWeightValue(s.weightKg, gymMassUnit)}
                  </Text>
                  <Badge
                    label={s.completed ? 'Done' : 'Incomplete'}
                    tone={s.completed ? 'brand' : 'neutral'}
                  />
                </View>
              ))
            )}
          </Card>
        ))
      )}
    </View>
  );
}

export function SwimmingDetailSection({
  detail,
}: {
  detail: SwimActivityDetailData;
}): React.JSX.Element {
  const unit = detail.poolLengthUnit ?? 'm';
  const distanceStr = detail.summary
    ? unit === 'yd'
      ? `${Math.round(detail.summary.totalDistanceMeters / METERS_PER_YARD)} yd`
      : `${Math.round(detail.summary.totalDistanceMeters)} m`
    : detail.activity.distanceMeters > 0
      ? `${Math.round(detail.activity.distanceMeters)} m`
      : '—';
  const paceStr = detail.summary
    ? unit === 'yd'
      ? formatSwimPace(detail.summary.averagePaceSecPer100yd, 'yd')
      : formatSwimPace(detail.summary.averagePaceSecPer100m, 'm')
    : '—';

  return (
    <View style={styles.section}>
      {detail.entryMode ? (
        <View style={styles.modeRow}>
          <Badge
            label={detail.entryMode === 'manual' ? 'Manual entry' : 'Live timer'}
            tone={detail.entryMode === 'manual' ? 'info' : 'brand'}
          />
        </View>
      ) : null}

      <View style={styles.metricsGrid}>
        <MetricTile
          label="Pool length"
          value={
            detail.poolLengthValue !== null && detail.poolLengthUnit !== null
              ? `${detail.poolLengthValue} ${detail.poolLengthUnit}`
              : '—'
          }
        />
        <MetricTile
          label={detail.entryMode === 'manual' ? 'Reported laps' : 'Completed laps'}
          value={
            detail.recordedLapCount > 0 || detail.laps.length > 0
              ? String(detail.recordedLapCount)
              : '—'
          }
        />
        <MetricTile label="Total distance" value={distanceStr} />
        <MetricTile
          label="Duration"
          value={formatActivityDuration(detail.totalDurationSeconds)}
        />
        <MetricTile
          label="Avg lap"
          value={
            detail.summary?.averageLapDurationSeconds !== null &&
            detail.summary?.averageLapDurationSeconds !== undefined
              ? `${detail.summary.averageLapDurationSeconds.toFixed(1)} s`
              : '—'
          }
        />
        <MetricTile label="Avg pace" value={paceStr} />
      </View>

      {detail.laps.length === 0 ? (
        <EmptyState
          description={
            detail.entryMode === 'manual'
              ? 'Entered manually without individual lap splits.'
              : 'No laps logged for this swim.'
          }
          icon="swimming"
          title={detail.entryMode === 'manual' ? 'Manual swim session' : 'No laps'}
        />
      ) : (
        <Card style={styles.infoCard}>
          <Text style={styles.cardTitle}>Lap breakdown</Text>
          {detail.laps.map((lap) => (
            <View key={lap.id} style={styles.listRow}>
              <Text style={styles.rowLabel}>Lap {lap.lapNumber}</Text>
              <Text style={styles.rowValue}>
                {formatActivityDuration(lap.lapDurationSeconds)}
              </Text>
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  modeRow: { flexDirection: 'row', alignItems: 'center' },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: componentDimensions.gridGutter,
  },
  metricCard: {
    width: '48.5%',
    gap: spacing.xs,
  },
  metricLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  metricValue: {
    ...typography.statValue,
    color: colors.textPrimary,
  },
  infoCard: {
    gap: spacing.xs,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  cardTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    flex: 1,
  },
  metaText: {
    ...typography.label,
    color: colors.textSecondary,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  rowLabel: {
    ...typography.label,
    color: colors.textSecondary,
    width: 60,
  },
  rowValue: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
  },
});

import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  ScreenContainer,
  ScreenHeader,
  TextField,
} from '../../../components';
import { colors, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';

type ExploreSegment = 'routes' | 'people';

/**
 * Approved Explore layout (UI-desing/Explore.png) — shell only (CONF-14: curated routes & people).
 * Zero fabricated routes, map tiles, or athlete profiles.
 */
export function ExploreScreen(): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const [query, setQuery] = useState('');
  const [segment, setSegment] = useState<ExploreSegment>('routes');

  return (
    <ScreenContainer motif="topo" reduceMotion={reduceMotion} scroll testID="screen-explore">
      <ScreenHeader
        subtitle="Discover curated routes and athletes."
        title="Explore"
      />

      <TextField
        leading={<Icon color={colors.textSecondary} name="search" size={18} />}
        onChangeText={setQuery}
        placeholder="Search routes and people"
        value={query}
      />

      <View style={styles.segmentRow}>
        <Button
          compact
          label="Curated routes"
          onPress={() => setSegment('routes')}
          style={styles.segmentBtn}
          variant={segment === 'routes' ? 'primary' : 'secondaryDark'}
        />
        <Button
          compact
          label="People"
          onPress={() => setSegment('people')}
          style={styles.segmentBtn}
          variant={segment === 'people' ? 'primary' : 'secondaryDark'}
        />
      </View>

      {segment === 'routes' ? (
        <>
          <Card style={styles.mapPlaceholder}>
            <Badge label="Map SDK pending evaluation" tone="info" />
            <Text style={styles.mapTitle}>Map preview</Text>
            <Text style={styles.mapSubtitle}>
              Dark-styled vector route maps connect after the Map SDK evaluation (ADR-009).
            </Text>
          </Card>

          <EmptyState
            description={
              query.trim()
                ? `No curated routes match "${query.trim()}". Search API connects in a later milestone.`
                : 'Curated local routes will appear here once the Explore API is implemented.'
            }
            icon="explore"
            title="No routes loaded yet"
          />
        </>
      ) : (
        <EmptyState
          description={
            query.trim()
              ? `No athletes match "${query.trim()}". People discovery API connects in a later milestone.`
              : 'Athlete search and following will connect once the Social API is implemented.'
          }
          icon="profile"
          title="People discovery shell"
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  segmentRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  segmentBtn: {
    flex: 1,
  },
  mapPlaceholder: {
    minHeight: 168,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  mapTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  mapSubtitle: {
    ...typography.label,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});

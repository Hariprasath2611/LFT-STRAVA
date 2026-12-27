import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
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
        subtitle="Routes and athletes near you."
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
            <Icon color={colors.textSecondary} name="routes" size={28} />
            <Text style={styles.mapTitle}>Route maps coming soon</Text>
            <Text style={styles.mapSubtitle}>
              Interactive maps will appear here once ready.
            </Text>
          </Card>

          <EmptyState
            description={
              query.trim()
                ? `No routes match "${query.trim()}".`
                : 'Curated routes will show up here soon.'
            }
            icon="explore"
            title="No routes yet"
          />
        </>
      ) : (
        <EmptyState
          description={
            query.trim()
              ? `No athletes match "${query.trim()}".`
              : 'Find and follow athletes once discovery goes live.'
          }
          icon="profile"
          title="No athletes yet"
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

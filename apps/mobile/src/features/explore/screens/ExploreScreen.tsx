import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Button,
  EmptyState,
  Icon,
  ScreenContainer,
  ScreenHeader,
  TextField,
} from '../../../components';
import { colors, iconSizes, spacing } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';

type ExploreSegment = 'routes' | 'people';

/**
 * Explore screen: single coherent empty state per segment (no redundant map placeholder card).
 * Zero fabricated routes, map tiles, or athlete profiles.
 */
export function ExploreScreen(): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const [query, setQuery] = useState('');
  const [segment, setSegment] = useState<ExploreSegment>('routes');
  const trimmedQuery = query.trim();

  return (
    <ScreenContainer motif="none" reduceMotion={reduceMotion} scroll testID="screen-explore">
      <ScreenHeader
        subtitle="Search routes and athletes."
        title="Explore"
      />

      <TextField
        leading={<Icon color={colors.textSecondary} name="search" size={iconSizes.md} />}
        onChangeText={setQuery}
        placeholder={segment === 'routes' ? 'Search routes' : 'Search athletes'}
        value={query}
      />

      <View style={styles.segmentRow}>
        <Button
          compact
          label="Routes"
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

      <View style={styles.emptyWrap}>
        {segment === 'routes' ? (
          <EmptyState
            actionLabel={trimmedQuery ? 'Clear search' : undefined}
            description={
              trimmedQuery
                ? `No routes match "${trimmedQuery}".`
                : "Curated routes and interactive maps aren't live yet."
            }
            icon="routes"
            onAction={trimmedQuery ? () => setQuery('') : undefined}
            title={trimmedQuery ? 'No matching routes' : 'No routes available yet'}
          />
        ) : (
          <EmptyState
            actionLabel={trimmedQuery ? 'Clear search' : undefined}
            description={
              trimmedQuery
                ? `No athletes match "${trimmedQuery}".`
                : "Athlete search isn't live yet."
            }
            icon="profile"
            onAction={trimmedQuery ? () => setQuery('') : undefined}
            title={trimmedQuery ? 'No matching athletes' : 'No athletes available yet'}
          />
        )}
      </View>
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
  emptyWrap: {
    paddingTop: spacing.sm,
  },
});

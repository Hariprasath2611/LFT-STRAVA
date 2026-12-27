import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Button,
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '../../../components';
import { spacing } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';

type ChallengeSegment = 'active' | 'discover';

/**
 * Approved Challenges layout (UI-desing/Challenges.png) — shell only (CONF-12).
 * Zero fabricated standings, participants, or challenge progress.
 */
export function ChallengesScreen(): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const [segment, setSegment] = useState<ChallengeSegment>('active');

  return (
    <ScreenContainer motif="radar" reduceMotion={reduceMotion} scroll testID="screen-challenges">
      <ScreenHeader
        subtitle="Stay consistent with weekly and monthly targets."
        title="Challenges"
      />

      <View style={styles.segmentRow}>
        <Button
          compact
          label="Active"
          onPress={() => setSegment('active')}
          style={styles.segmentBtn}
          variant={segment === 'active' ? 'primary' : 'secondaryDark'}
        />
        <Button
          compact
          label="Discover"
          onPress={() => setSegment('discover')}
          style={styles.segmentBtn}
          variant={segment === 'discover' ? 'primary' : 'secondaryDark'}
        />
      </View>

      <EmptyState
        description={
          segment === 'active'
            ? "You haven't joined any challenges yet."
            : 'Community challenges will be listed here soon.'
        }
        icon="challenges"
        title={segment === 'active' ? 'No active challenges' : 'Coming soon'}
      />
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
});

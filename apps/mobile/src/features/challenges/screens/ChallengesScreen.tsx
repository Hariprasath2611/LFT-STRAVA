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
        subtitle="Basic challenges launch in v1.0; advanced leaderboards follow in v1.1."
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
            ? 'You have not joined any challenges yet. The challenges engine connects in a later milestone.'
            : 'Open community challenges will appear here once the Challenges API is enabled.'
        }
        icon="challenges"
        title={segment === 'active' ? 'No active challenges' : 'Challenge catalog coming soon'}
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

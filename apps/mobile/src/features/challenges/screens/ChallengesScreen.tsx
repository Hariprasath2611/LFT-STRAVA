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

export interface ChallengesScreenProps {
  onOpenGoals?: () => void;
}

/**
 * Challenges screen with honest empty states and real next actions.
 * Zero fabricated standings, participants, or challenge progress.
 */
export function ChallengesScreen({ onOpenGoals }: ChallengesScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const [segment, setSegment] = useState<ChallengeSegment>('active');

  return (
    <ScreenContainer motif="radar" reduceMotion={reduceMotion} scroll testID="screen-challenges">
      <ScreenHeader
        subtitle="Weekly and monthly community targets."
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

      <View style={styles.emptyWrap}>
        {segment === 'active' ? (
          <EmptyState
            actionLabel="Browse Discover"
            description="You haven't joined any challenges yet."
            icon="challenges"
            onAction={() => setSegment('discover')}
            title="No active challenges"
          />
        ) : (
          <EmptyState
            actionLabel={onOpenGoals ? 'View goals' : undefined}
            description="No community challenges are available right now."
            icon="challenges"
            onAction={onOpenGoals}
            title="No challenges yet"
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

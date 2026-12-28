import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  Button,
  Card,
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '../../../components';
import { colors, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface GoalsScreenProps {
  onBack: () => void;
}

/**
 * Approved Goals layout (UI-desing/Fitness goals.png) — shell only.
 * NO daily step goal card until v1.1 Health sync (CONF-11).
 */
export function GoalsScreen({ onBack }: GoalsScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <ScreenContainer
      edges={['top', 'bottom', 'left', 'right']}
      motif="none"
      reduceMotion={reduceMotion}
      scroll
    >
      <ScreenHeader
        onBack={onBack}
        subtitle="Weekly distance, time, and consistency."
        title="Goals"
      />

      <EmptyState
        description="Add a weekly target to keep your training on track."
        icon="target"
        title="No goals yet"
      />

      {notice ? (
        <Card style={styles.noticeCard}>
          <Text style={styles.noticeText}>{notice}</Text>
        </Card>
      ) : null}

      <Button
        label="Add goal"
        leadingIcon="plus"
        onPress={() => setNotice('Goal creation is coming soon.')}
        variant="primary"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  noticeCard: {
    borderColor: colors.statusInfo,
    backgroundColor: '#101A24',
    elevation: 0,
    shadowOpacity: 0,
  },
  noticeText: {
    ...typography.body,
    color: colors.statusInfo,
  },
});

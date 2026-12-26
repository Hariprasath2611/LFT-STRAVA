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
    <ScreenContainer motif="topo" reduceMotion={reduceMotion} scroll>
      <ScreenHeader
        onBack={onBack}
        subtitle="Track weekly distance, duration, or activity consistency goals."
        title="Goals"
      />

      <EmptyState
        description="No goals configured yet. Daily step goals are deferred until Health integration launches in v1.1."
        icon="target"
        title="Set your first goal"
      />

      {notice ? (
        <Card style={styles.noticeCard}>
          <Text style={styles.noticeText}>{notice}</Text>
        </Card>
      ) : null}

      <Button
        label="Add a goal"
        onPress={() =>
          setNotice('Goal creation API connects in a later milestone (application shell only).')
        }
        variant="primary"
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  noticeCard: {
    borderColor: colors.statusInfo,
    backgroundColor: colors.statusInfoTint,
  },
  noticeText: {
    ...typography.body,
    color: colors.statusInfo,
  },
});

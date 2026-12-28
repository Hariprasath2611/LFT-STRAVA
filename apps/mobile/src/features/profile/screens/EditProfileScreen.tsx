import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ScreenContainer,
  ScreenHeader,
  TextField,
} from '../../../components';
import { colors, typography } from '../../../theme/tokens';
import { useAuth } from '../../auth/AuthContext';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export interface EditProfileScreenProps {
  onBack: () => void;
}

/**
 * Approved Edit Profile layout (UI-desing/Edit profile.png) — shell preview.
 * Pre-filled from AuthContext; saving requires the Profile update API in a future milestone.
 */
export function EditProfileScreen({ onBack }: EditProfileScreenProps): React.JSX.Element {
  const { user } = useAuth();
  const { reduceMotion } = useAppPreferences();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [username, setUsername] = useState(user?.username ?? '');
  const [bio, setBio] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <ScreenContainer edges={['top', 'bottom', 'left', 'right']} motif="none" reduceMotion={reduceMotion} scroll>
      <ScreenHeader
        onBack={onBack}
        subtitle="Update how others see you."
        title="Edit profile"
      />

      <Avatar name={displayName || user?.displayName || 'Athlete'} size="lg" />

      <TextField
        label="Full name"
        onChangeText={(val) => {
          setDisplayName(val);
          setNotice(null);
        }}
        placeholder="Your name"
        value={displayName}
      />

      <TextField
        autoCapitalize="none"
        label="Username"
        onChangeText={(val) => {
          setUsername(val);
          setNotice(null);
        }}
        placeholder="username"
        value={username}
      />

      <TextField
        helperText="Optional, up to 500 characters."
        label="Bio"
        multiline
        onChangeText={setBio}
        placeholder="A line about how you train"
        value={bio}
      />

      <TextField
        editable={false}
        helperText="Email changes aren't available yet."
        label="Email"
        value={user?.email ?? ''}
      />

      {notice ? (
        <Card style={styles.noticeCard}>
          <Badge label="Not saved" tone="info" />
          <Text style={styles.noticeText}>{notice}</Text>
        </Card>
      ) : null}

      <Button
        label="Save changes"
        onPress={() =>
          setNotice('Profile saving is coming soon. Changes were not saved.')
        }
        variant="primary"
      />
      <Button label="Cancel" onPress={onBack} variant="secondaryOutline" />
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

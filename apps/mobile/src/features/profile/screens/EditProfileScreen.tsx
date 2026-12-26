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
    <ScreenContainer motif="topo" reduceMotion={reduceMotion} scroll>
      <ScreenHeader
        onBack={onBack}
        subtitle="Profile editing connects to the Users/Profiles API in a later milestone."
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
        helperText="Optional short athlete bio (max 500 chars)."
        label="Bio"
        multiline
        onChangeText={setBio}
        placeholder="Tell your training community about you"
        value={bio}
      />

      <TextField
        editable={false}
        helperText="Email changes require re-verification and are not enabled in this shell."
        label="Email"
        value={user?.email ?? ''}
      />

      {notice ? (
        <Card style={styles.noticeCard}>
          <Badge label="Shell preview" tone="info" />
          <Text style={styles.noticeText}>{notice}</Text>
        </Card>
      ) : null}

      <Button
        label="Save changes"
        onPress={() =>
          setNotice('Profile persistence API is not wired yet in Milestone 04 (no data saved).')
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

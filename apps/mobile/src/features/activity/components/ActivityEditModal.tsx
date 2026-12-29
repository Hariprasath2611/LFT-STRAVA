import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ACTIVITY_VISIBILITIES,
  type ActivityVisibility,
} from '@lft-strava/shared';
import { Button, Icon, TextField } from '../../../components';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { formatVisibilityLabel } from '../activityFormatters';

export interface ActivityEditModalProps {
  visible: boolean;
  initialTitle: string;
  initialNotes: string | null;
  initialVisibility: ActivityVisibility;
  isOffline?: boolean;
  saving?: boolean;
  onCancel: () => void;
  onSave: (patch: {
    title: string;
    notes: string | null;
    visibility: ActivityVisibility;
  }) => Promise<void>;
}

/**
 * Compact modal for editing metadata (`title`, `notes`, `visibility`) only.
 * Preserves explicit `notes: null` when cleared so server clears notes properly.
 * Does not expose GPS/Gym/Swimming child editing.
 */
export function ActivityEditModal({
  visible,
  initialTitle,
  initialNotes,
  initialVisibility,
  isOffline = false,
  saving = false,
  onCancel,
  onSave,
}: ActivityEditModalProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState(initialTitle);
  const [notes, setNotes] = useState(initialNotes ?? '');
  const [notesClearedExplicitly, setNotesClearedExplicitly] = useState(initialNotes === null);
  const [visibility, setVisibility] = useState<ActivityVisibility>(initialVisibility);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setTitle(initialTitle);
      setNotes(initialNotes ?? '');
      setNotesClearedExplicitly(initialNotes === null);
      setVisibility(initialVisibility);
      setValidationError(null);
    }
  }, [initialNotes, initialTitle, initialVisibility, visible]);

  async function handleSubmit(): Promise<void> {
    if (saving) {
      return;
    }
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError('Enter a workout title.');
      return;
    }
    if (trimmedTitle.length > 160) {
      setValidationError('Title must be 160 characters or fewer.');
      return;
    }
    if (notes.length > 2000) {
      setValidationError('Notes must be 2000 characters or fewer.');
      return;
    }
    setValidationError(null);

    const nextNotes =
      notesClearedExplicitly || notes.trim().length === 0 ? null : notes;
    try {
      await onSave({
        title: trimmedTitle,
        notes: nextNotes,
        visibility,
      });
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Unable to save workout edits.');
    }
  }

  return (
    <Modal animationType="slide" onRequestClose={onCancel} transparent visible={visible}>
      <KeyboardAvoidingView
        behavior="padding"
        style={styles.backdrop}
      >
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.md) }]}
        >
          <View style={styles.header}>
            <Text style={styles.title}>Edit workout</Text>
            <Pressable
              accessibilityLabel="Close edit dialog"
              accessibilityRole="button"
              disabled={saving}
              hitSlop={8}
              onPress={onCancel}
            >
              <Icon color={colors.textSecondary} name="close" size={22} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            <TextField
              editable={!saving}
              label="Title"
              maxLength={160}
              onChangeText={(value) => {
                setTitle(value);
                if (validationError) setValidationError(null);
              }}
              placeholder="Workout title"
              value={title}
            />

            <View style={styles.notesBlock}>
              <TextField
                editable={!saving}
                helperText={
                  notesClearedExplicitly
                    ? 'Notes will be cleared on the server.'
                    : 'Optional workout notes.'
                }
                label="Notes"
                maxLength={2000}
                multiline
                onChangeText={(value) => {
                  setNotes(value);
                  setNotesClearedExplicitly(value.length === 0);
                }}
                placeholder="Add notes about how it felt..."
                value={notes}
              />
              {notes.length > 0 ? (
                <Pressable
                  accessibilityLabel="Clear notes"
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => {
                    setNotes('');
                    setNotesClearedExplicitly(true);
                  }}
                  style={styles.clearNotesBtn}
                >
                  <Icon color={colors.textSecondary} name="trash" size={14} />
                  <Text style={styles.clearNotesText}>Clear notes</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.visibilityBlock}>
              <Text style={styles.label}>Visibility</Text>
              <View style={styles.visibilityRow}>
                {ACTIVITY_VISIBILITIES.map((option) => {
                  const selected = visibility === option;
                  return (
                    <Pressable
                      accessibilityLabel={`Set visibility to ${formatVisibilityLabel(option)}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      disabled={saving}
                      key={option}
                      onPress={() => setVisibility(option)}
                      style={[
                        styles.visChip,
                        selected ? styles.visChipActive : styles.visChipInactive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.visChipText,
                          selected && styles.visChipTextActive,
                        ]}
                      >
                        {formatVisibilityLabel(option)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Text style={styles.syncHint}>
              {isOffline
                ? 'Saved offline on this device. Changes will sync when connected.'
                : 'Recorded GPS, Gym, and Swimming data are preserved.'}
            </Text>

            {validationError ? <Text style={styles.errorText}>{validationError}</Text> : null}

            <View style={styles.actions}>
              <Button
                compact
                disabled={saving}
                label="Cancel"
                onPress={onCancel}
                style={styles.actionBtn}
                variant="secondaryDark"
              />
              <Button
                compact
                label={saving ? 'Saving' : 'Save changes'}
                loading={saving}
                onPress={() => void handleSubmit()}
                style={styles.actionBtn}
                variant="primary"
              />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.surfaceOverlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '86%',
    backgroundColor: colors.surfaceCard,
    borderTopLeftRadius: radii.heroCard,
    borderTopRightRadius: radii.heroCard,
    borderTopWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  title: {
    ...typography.sectionTitle,
    color: colors.textPrimary,
  },
  form: {
    gap: spacing.md,
  },
  notesBlock: {
    gap: spacing.xs,
  },
  clearNotesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  clearNotesText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  visibilityBlock: {
    gap: spacing.xs,
  },
  label: {
    ...typography.label,
    color: colors.textSecondary,
  },
  visibilityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  visChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  visChipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  visChipInactive: {
    backgroundColor: colors.bgCanvas,
    borderColor: colors.borderSubtle,
  },
  visChipText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  visChipTextActive: {
    color: colors.textInverse,
    fontFamily: 'IBMPlexSans_600SemiBold',
  },
  syncHint: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  errorText: {
    ...typography.label,
    color: colors.statusError,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  actionBtn: {
    flex: 1,
  },
});

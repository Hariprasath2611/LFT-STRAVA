import React, { useMemo, useState } from 'react';
import {
  BackHandler,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDurationSeconds, type MassUnit } from '@lft-strava/shared';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Icon,
  ScreenContainer,
  ScreenHeader,
  TextField,
} from '../../../components';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';
import { useIndoorActivity } from '../IndoorActivityContext';
import {
  EXERCISE_CATEGORIES,
  EXERCISE_EQUIPMENT_TYPES,
  filterStarterExercises,
  mergeExerciseCatalog,
  type ExerciseCategory,
  type ExerciseEquipmentType,
} from '../exerciseCatalog';
import {
  REST_TIMER_PRESETS_SECONDS,
  formatWeightInputValue,
  formatWeightValue,
  type GymExerciseEntry,
  type GymSetEntry,
} from '../gymDomain';

export interface GymWorkoutScreenProps {
  onExit: () => void;
}

export function GymWorkoutScreen({ onExit }: GymWorkoutScreenProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const { gymMassUnit, reduceMotion } = useAppPreferences();
  const {
    snapshot,
    lastCompletedSummary,
    customExercises,
    isBusy,
    error,
    clearError,
    clearSummary,
    loadCustomExercises,
    createCustomExercise,
    addExercise,
    removeExercise,
    reorderExercise,
    addSet,
    updateSet,
    deleteSet,
    setRestTimerDuration,
    startRest,
    pauseRest,
    resumeRest,
    resetRest,
    pauseRecording,
    resumeRecording,
    finishRecording,
    discardRecording,
  } = useIndoorActivity();

  const [libraryOpen, setLibraryOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<ExerciseCategory | 'All'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState<ExerciseCategory>('Chest');
  const [customEquipment, setCustomEquipment] = useState<ExerciseEquipmentType>('dumbbell');
  const [customBodyweight, setCustomBodyweight] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);
  const [creatingCustom, setCreatingCustom] = useState(false);
  const [confirmMode, setConfirmMode] = useState<'none' | 'finish' | 'discard'>('none');
  const [setEditor, setSetEditor] = useState<{
    exerciseRowId: string;
    exerciseName: string;
    editingSet: GymSetEntry | null;
  } | null>(null);
  const [repsInput, setRepsInput] = useState('10');
  const [weightInput, setWeightInput] = useState('0');
  const [weightUnit, setWeightUnit] = useState<MassUnit>(gymMassUnit);
  const [isBodyweight, setIsBodyweight] = useState(false);
  const [setCompleted, setSetCompleted] = useState(true);
  const [setFormError, setSetFormError] = useState<string | null>(null);

  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (snapshot?.kind === 'gym' && (snapshot.status === 'in_progress' || snapshot.status === 'paused')) {
        setConfirmMode('finish');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [snapshot]);

  const fullCatalog = useMemo(
    () => mergeExerciseCatalog(customExercises),
    [customExercises],
  );

  const catalogMatches = useMemo(
    () => filterStarterExercises(selectedCategory, searchQuery, fullCatalog),
    [fullCatalog, selectedCategory, searchQuery],
  );

  // Completed summary view
  if (!snapshot && lastCompletedSummary?.kind === 'gym') {
    const sum = lastCompletedSummary.summary;
    return (
      <ScreenContainer motif="topo" reduceMotion={reduceMotion} scroll>
        <ScreenHeader
          eyebrow="Saved"
          subtitle="Added to your activity history."
          title="Workout complete"
        />
        <View style={styles.summaryGrid}>
          <Card style={styles.summaryCard}>
            <Text style={styles.metaLabel}>Duration</Text>
            <Text style={styles.statValue}>
              {formatDurationSeconds(lastCompletedSummary.elapsedSeconds)}
            </Text>
          </Card>
          <Card style={styles.summaryCard}>
            <Text style={styles.metaLabel}>Exercises</Text>
            <Text style={styles.statValue}>{sum.exerciseCount}</Text>
          </Card>
          <Card style={styles.summaryCard}>
            <Text style={styles.metaLabel}>Completed sets</Text>
            <Text style={styles.statValue}>{sum.completedSetCount}</Text>
          </Card>
          <Card style={styles.summaryCard}>
            <Text style={styles.metaLabel}>Total volume</Text>
            <Text style={styles.statValue}>{formatWeightValue(sum.totalVolumeKg, gymMassUnit)}</Text>
          </Card>
        </View>
        <Button
          label="Done"
          onPress={() => {
            clearSummary();
            onExit();
          }}
          variant="primary"
        />
      </ScreenContainer>
    );
  }

  if (!snapshot || snapshot.kind !== 'gym') {
    return (
      <ScreenContainer motif="topo" reduceMotion={reduceMotion}>
        <ScreenHeader onBack={onExit} title="Gym workout" />
        <EmptyState
          actionLabel="Back"
          description="No active gym workout found."
          icon="gym"
          onAction={onExit}
          title="No active workout"
        />
      </ScreenContainer>
    );
  }

  const isPaused = snapshot.status === 'paused';
  const timer = snapshot.restTimer;

  function openNewSet(ex: GymExerciseEntry): void {
    setSetFormError(null);
    setRepsInput('10');
    setWeightInput('0');
    setWeightUnit(gymMassUnit);
    setIsBodyweight(ex.category === 'Core');
    setSetCompleted(true);
    setSetEditor({ exerciseRowId: ex.id, exerciseName: ex.exerciseName, editingSet: null });
  }

  function openEditSet(ex: GymExerciseEntry, set: GymSetEntry): void {
    setSetFormError(null);
    setRepsInput(String(set.reps));
    // Display converted value matching the preferred editor unit to prevent kg-in-lb drift.
    setWeightInput(formatWeightInputValue(set.weightKg, gymMassUnit));
    setWeightUnit(gymMassUnit);
    setIsBodyweight(set.isBodyweight);
    setSetCompleted(set.completed);
    setSetEditor({ exerciseRowId: ex.id, exerciseName: ex.exerciseName, editingSet: set });
  }

  async function saveSetForm(): Promise<void> {
    if (!setEditor) return;
    setSetFormError(null);
    const parsedReps = Number(repsInput);
    const parsedWeight = Number(weightInput);
    const payload = {
      reps: parsedReps,
      weight: isBodyweight ? 0 : parsedWeight,
      weightUnit,
      isBodyweight,
      completed: setCompleted,
    };
    try {
      if (setEditor.editingSet) {
        await updateSet(setEditor.exerciseRowId, setEditor.editingSet.id, payload);
      } else {
        await addSet(setEditor.exerciseRowId, payload);
      }
      setSetEditor(null);
    } catch (err) {
      setSetFormError(err instanceof Error ? err.message : 'Invalid set values.');
    }
  }

  async function handleCreateCustomExercise(): Promise<void> {
    if (creatingCustom) return;
    setCustomError(null);
    setCreatingCustom(true);
    try {
      const created = await createCustomExercise({
        name: customName,
        category: customCategory,
        equipmentType: customBodyweight ? 'bodyweight' : customEquipment,
        defaultBodyweight: customBodyweight,
      });
      await addExercise({
        id: created.id,
        name: created.name,
        category: created.category,
        equipmentType: created.equipmentType,
        defaultBodyweight: created.defaultBodyweight,
        isCustom: true,
        syncStatus: created.syncStatus,
      });
      setCustomName('');
      setCustomBodyweight(false);
      setCustomError(null);
      setCreateOpen(false);
      setLibraryOpen(false);
    } catch (err) {
      setCustomError(err instanceof Error ? err.message : 'Unable to create custom exercise.');
    } finally {
      setCreatingCustom(false);
    }
  }

  async function handleConfirm(): Promise<void> {
    const mode = confirmMode;
    setConfirmMode('none');
    if (mode === 'finish') {
      await finishRecording();
    } else if (mode === 'discard') {
      await discardRecording();
      onExit();
    }
  }

  return (
    <ScreenContainer
      edges={['top', 'bottom', 'left', 'right']}
      motif="topo"
      reduceMotion={reduceMotion}
      scroll
      testID="screen-gym-workout"
    >
      <ScreenHeader
        rightSlot={
          <Badge label={isPaused ? 'Paused' : 'Active'} tone={isPaused ? 'warning' : 'brand'} />
        }
        subtitle={`${snapshot.summary.exerciseCount} exercises · ${snapshot.summary.completedSetCount} completed sets`}
        title={snapshot.title}
      />

      {error ? (
        <Card style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
          <Button compact label="Dismiss" onPress={clearError} variant="ghost" />
        </Card>
      ) : null}

      {/* Workout Elapsed Timer */}
      <View style={styles.timerBlock}>
        <Text style={styles.timerValue}>{formatDurationSeconds(snapshot.elapsedSeconds)}</Text>
        <Text style={styles.metaLabel}>
          {isPaused
            ? `Paused · ${formatDurationSeconds(snapshot.pausedSeconds)}`
            : 'Recording · Offline'}
        </Text>
      </View>

      {/* Timestamp-based Rest Timer */}
      <Card style={styles.restCard}>
        <View style={styles.restHeader}>
          <Text style={styles.cardTitle}>Rest timer</Text>
          <Badge
            label={
              timer.status === 'completed'
                ? 'Rest done!'
                : formatDurationSeconds(timer.remainingSeconds)
            }
            tone={
              timer.status === 'completed'
                ? 'brand'
                : timer.status === 'running'
                  ? 'warning'
                  : 'neutral'
            }
          />
        </View>
        <View style={styles.rowGap}>
          {REST_TIMER_PRESETS_SECONDS.map((sec) => (
            <Button
              compact
              key={sec}
              label={`${sec}s`}
              onPress={() => void setRestTimerDuration(sec)}
              style={styles.flexOne}
              variant={timer.durationSeconds === sec ? 'primary' : 'secondaryDark'}
            />
          ))}
        </View>
        <View style={styles.rowGap}>
          {timer.status === 'running' ? (
            <Button
              compact
              label="Pause"
              onPress={() => void pauseRest()}
              style={styles.flexOne}
              variant="secondaryOutline"
            />
          ) : timer.status === 'paused' ? (
            <Button
              compact
              label="Resume"
              onPress={() => void resumeRest()}
              style={styles.flexOne}
              variant="primary"
            />
          ) : (
            <Button
              compact
              label="Start rest"
              onPress={() => void startRest()}
              style={styles.flexOne}
              variant="primary"
            />
          )}
          <Button
            compact
            label="Reset"
            onPress={() => void resetRest()}
            style={styles.flexOne}
            variant="secondaryDark"
          />
        </View>
      </Card>

      {/* Exercises */}
      <Button
        label="Add exercise"
        leadingIcon="plus"
        onPress={() => setLibraryOpen(true)}
        testID="gym-add-exercise-btn"
        variant="secondaryOutline"
      />

      {snapshot.exercises.length === 0 ? (
        <EmptyState
          description="Pick an exercise to start logging sets."
          icon="gym"
          title="No exercises yet"
        />
      ) : (
        snapshot.exercises.map((ex, idx) => (
          <Card key={ex.id} style={styles.exerciseCard}>
            <View style={styles.exerciseHeader}>
              <View style={styles.flexOne}>
                <Text style={styles.cardTitle}>{ex.exerciseName}</Text>
                <Text style={styles.metaLabel}>{ex.category}</Text>
              </View>
              <View style={styles.headerMiniActions}>
                {idx > 0 ? (
                  <Pressable
                    accessibilityLabel={`Move ${ex.exerciseName} up`}
                    onPress={() => void reorderExercise(ex.id, 'up')}
                    style={styles.miniBtn}
                  >
                    <Icon color={colors.textPrimary} name="arrowUp" size={16} />
                  </Pressable>
                ) : null}
                {idx < snapshot.exercises.length - 1 ? (
                  <Pressable
                    accessibilityLabel={`Move ${ex.exerciseName} down`}
                    onPress={() => void reorderExercise(ex.id, 'down')}
                    style={styles.miniBtn}
                  >
                    <Icon color={colors.textPrimary} name="arrowDown" size={16} />
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityLabel={`Remove ${ex.exerciseName}`}
                  onPress={() => void removeExercise(ex.id)}
                  style={styles.miniBtn}
                >
                  <Icon color={colors.statusError} name="close" size={16} />
                </Pressable>
              </View>
            </View>

            {ex.sets.map((s) => (
              <Pressable key={s.id} onPress={() => openEditSet(ex, s)} style={styles.setRow}>
                <Text style={styles.setOrder}>#{s.setOrder}</Text>
                <Text style={styles.setDetails}>
                  {s.reps} reps · {s.isBodyweight ? 'BW' : formatWeightValue(s.weightKg, gymMassUnit)}
                </Text>
                <Badge label={s.completed ? 'Done' : 'Pending'} tone={s.completed ? 'brand' : 'neutral'} />
                <Pressable
                  accessibilityLabel={`Delete set ${s.setOrder}`}
                  onPress={() => void deleteSet(ex.id, s.id)}
                  style={styles.delSet}
                >
                  <Icon color={colors.statusError} name="trash" size={16} />
                </Pressable>
              </Pressable>
            ))}

            <Button
              compact
              label="Add set"
              leadingIcon="plus"
              onPress={() => openNewSet(ex)}
              variant="secondaryDark"
            />
          </Card>
        ))
      )}

      {/* Session Controls */}
      <View style={styles.actions}>
        <Button
          label={isPaused ? 'Resume workout' : 'Pause workout'}
          leadingIcon={isPaused ? 'play' : 'pause'}
          loading={isBusy}
          onPress={() => void (isPaused ? resumeRecording() : pauseRecording())}
          variant="primary"
        />
        <Button
          disabled={isBusy}
          label="Finish workout"
          leadingIcon="stop"
          onPress={() => setConfirmMode('finish')}
          variant="secondaryOutline"
        />
        <Button
          compact
          disabled={isBusy}
          label="Discard"
          leadingIcon="trash"
          onPress={() => setConfirmMode('discard')}
          variant="destructive"
        />
      </View>

      {/* Exercise Library Modal */}
      <Modal
        animationType="slide"
        onRequestClose={() => {
          setCreateOpen(false);
          setLibraryOpen(false);
        }}
        onShow={() => {
          void loadCustomExercises().catch(() => undefined);
        }}
        transparent
        visible={libraryOpen}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(spacing.lg, insets.bottom + spacing.md) },
            ]}
          >
            <ScreenHeader
              onBack={() => {
                if (createOpen) {
                  setCreateOpen(false);
                  setCustomError(null);
                } else {
                  setLibraryOpen(false);
                }
              }}
              title={createOpen ? 'New custom exercise' : 'Exercise library'}
            />

            {createOpen ? (
              <ScrollView contentContainerStyle={styles.createForm} keyboardShouldPersistTaps="handled">
                <TextField
                  editable={!creatingCustom}
                  label="Exercise name"
                  maxLength={120}
                  onChangeText={(val) => {
                    setCustomName(val);
                    if (customError) setCustomError(null);
                  }}
                  placeholder="e.g. Bulgarian Split Squat"
                  testID="custom-exercise-name-input"
                  value={customName}
                />
                <Text style={styles.metaLabel}>Muscle group</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll}>
                  {EXERCISE_CATEGORIES.map((cat) => (
                    <Button
                      compact
                      disabled={creatingCustom}
                      key={cat}
                      label={cat}
                      onPress={() => setCustomCategory(cat)}
                      style={styles.catBtn}
                      variant={customCategory === cat ? 'primary' : 'secondaryDark'}
                    />
                  ))}
                </ScrollView>
                <Text style={styles.metaLabel}>Equipment</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll}>
                  {EXERCISE_EQUIPMENT_TYPES.map((eq) => (
                    <Button
                      compact
                      disabled={creatingCustom}
                      key={eq}
                      label={eq}
                      onPress={() => {
                        setCustomEquipment(eq);
                        setCustomBodyweight(eq === 'bodyweight');
                      }}
                      style={styles.catBtn}
                      variant={customEquipment === eq ? 'primary' : 'secondaryDark'}
                    />
                  ))}
                </ScrollView>
                <Button
                  compact
                  disabled={creatingCustom}
                  label={customBodyweight ? 'Bodyweight: Yes' : 'Bodyweight: No'}
                  onPress={() => setCustomBodyweight((prev) => !prev)}
                  variant={customBodyweight ? 'secondaryOutline' : 'secondaryDark'}
                />
                {customError ? (
                  <Card style={styles.errorCard}>
                    <Text style={styles.errorText}>{customError}</Text>
                  </Card>
                ) : null}
                <Text style={styles.metaLabel}>
                  Saved offline immediately and synced when connected.
                </Text>
                <Button
                  label="Create & add to workout"
                  leadingIcon="plus"
                  loading={creatingCustom}
                  onPress={() => void handleCreateCustomExercise()}
                  testID="custom-exercise-save-btn"
                  variant="primary"
                />
              </ScrollView>
            ) : (
              <>
                <TextInput
                  onChangeText={setSearchQuery}
                  placeholder="Search exercises..."
                  placeholderTextColor={colors.textSecondary}
                  style={styles.searchInput}
                  testID="exercise-search-input"
                  value={searchQuery}
                />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll}>
                  {(['All', ...EXERCISE_CATEGORIES] as const).map((cat) => (
                    <Button
                      compact
                      key={cat}
                      label={cat}
                      onPress={() => setSelectedCategory(cat)}
                      style={styles.catBtn}
                      variant={selectedCategory === cat ? 'primary' : 'secondaryDark'}
                    />
                  ))}
                </ScrollView>
                <Button
                  compact
                  label="Create custom exercise"
                  leadingIcon="plus"
                  onPress={() => {
                    setCustomError(null);
                    setCustomName(searchQuery.trim());
                    setCreateOpen(true);
                  }}
                  testID="open-create-custom-exercise"
                  variant="secondaryOutline"
                />
                <ScrollView style={styles.exerciseListScroll}>
                  {catalogMatches.map((item) => (
                    <Pressable
                      key={item.id}
                      onPress={() => {
                        void addExercise(item);
                        setLibraryOpen(false);
                      }}
                      style={styles.catalogRow}
                    >
                      <View style={styles.catalogTextCol}>
                        <Text style={styles.cardTitle}>{item.name}</Text>
                        {item.isCustom ? (
                          <Text style={styles.metaLabel}>
                            Custom ·{' '}
                            {item.syncStatus === 'synced'
                              ? 'Synced'
                              : item.syncStatus === 'failed'
                                ? 'Sync failed'
                                : 'Pending sync'}
                          </Text>
                        ) : null}
                      </View>
                      <Badge
                        label={item.category}
                        tone={item.isCustom ? 'brand' : 'neutral'}
                      />
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Set Editor Modal */}
      <Modal animationType="fade" onRequestClose={() => setSetEditor(null)} transparent visible={Boolean(setEditor)}>
        <View style={styles.modalBackdropCenter}>
          <View style={styles.dialogCard}>
            <Text style={styles.cardTitle}>
              {setEditor?.editingSet ? 'Edit set' : 'Add set'} · {setEditor?.exerciseName}
            </Text>
            <TextField
              keyboardType="number-pad"
              label="Repetitions"
              onChangeText={setRepsInput}
              value={repsInput}
            />
            <View style={styles.rowGap}>
              <Button
                compact
                label={isBodyweight ? 'Bodyweight (ON)' : 'Bodyweight (OFF)'}
                onPress={() => setIsBodyweight((prev) => !prev)}
                style={styles.flexOne}
                variant={isBodyweight ? 'primary' : 'secondaryDark'}
              />
              <Button
                compact
                label={setCompleted ? 'Completed' : 'Incomplete'}
                onPress={() => setSetCompleted((prev) => !prev)}
                style={styles.flexOne}
                variant={setCompleted ? 'primary' : 'secondaryDark'}
              />
            </View>
            {!isBodyweight ? (
              <View style={styles.rowGap}>
                <View style={styles.flexTwo}>
                  <TextField
                    keyboardType="decimal-pad"
                    label="Weight"
                    onChangeText={setWeightInput}
                    value={weightInput}
                  />
                </View>
                <Button
                  compact
                  label={weightUnit.toUpperCase()}
                  onPress={() => setWeightUnit((u) => (u === 'kg' ? 'lb' : 'kg'))}
                  style={styles.unitBtn}
                  variant="secondaryDark"
                />
              </View>
            ) : null}
            {setFormError ? <Text style={styles.errorText}>{setFormError}</Text> : null}
            <View style={styles.rowGap}>
              <Button compact label="Cancel" onPress={() => setSetEditor(null)} style={styles.flexOne} variant="secondaryDark" />
              <Button compact label="Save set" onPress={() => void saveSetForm()} style={styles.flexOne} variant="primary" />
            </View>
          </View>
        </View>
      </Modal>

      <ConfirmDialog
        confirmLabel={confirmMode === 'finish' ? 'Save & finish' : 'Discard'}
        destructive={confirmMode === 'discard'}
        loading={isBusy}
        message={
          confirmMode === 'finish'
            ? 'Save this workout to your history?'
            : 'Delete this workout and all logged sets?'
        }
        onCancel={() => setConfirmMode('none')}
        onConfirm={() => void handleConfirm()}
        title={confirmMode === 'finish' ? 'Finish workout?' : 'Discard workout?'}
        visible={confirmMode !== 'none'}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  timerBlock: { alignItems: 'center', paddingVertical: spacing.md, gap: spacing.xs },
  timerValue: { ...typography.heroMetric, fontSize: 54, lineHeight: 58, color: colors.textPrimary },
  metaLabel: { ...typography.label, color: colors.textSecondary },
  cardTitle: { ...typography.cardTitle, color: colors.textPrimary },
  restCard: { gap: spacing.sm },
  restHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' },
  flexOne: { flex: 1 },
  flexTwo: { flex: 2 },
  unitBtn: { minWidth: 64 },
  exerciseCard: { gap: spacing.sm },
  exerciseHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerMiniActions: { flexDirection: 'row', gap: spacing.xs },
  miniBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgCanvas,
    borderRadius: radii.sm,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  setOrder: { ...typography.label, color: colors.textSecondary, width: 28 },
  setDetails: { ...typography.body, color: colors.textPrimary, flex: 1 },
  delSet: { paddingHorizontal: spacing.xs, paddingVertical: 4 },
  actions: { gap: spacing.sm, marginTop: spacing.xs },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  summaryCard: { width: '48.5%', gap: spacing.xs },
  statValue: { ...typography.statValue, color: colors.textPrimary },
  errorCard: { borderColor: colors.statusError, backgroundColor: colors.statusErrorTint },
  errorText: { ...typography.label, color: colors.statusError },
  modalBackdrop: { flex: 1, backgroundColor: colors.surfaceOverlay, justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: colors.bgCanvas,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    borderTopWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.lg,
    maxHeight: '85%',
    gap: spacing.sm,
  },
  searchInput: {
    backgroundColor: colors.surfaceInput,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radii.input,
    color: colors.textPrimary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  catScroll: { flexGrow: 0 },
  catBtn: { marginRight: spacing.xs },
  exerciseListScroll: { marginTop: spacing.xs },
  catalogRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  catalogTextCol: { flex: 1, gap: 2, paddingRight: spacing.sm },
  createForm: { gap: spacing.sm, paddingBottom: spacing.lg },
  modalBackdropCenter: {
    flex: 1,
    backgroundColor: colors.surfaceOverlay,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  dialogCard: {
    backgroundColor: colors.surfaceCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.md,
  },
});

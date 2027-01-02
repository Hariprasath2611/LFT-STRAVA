import type { SqliteExecutor } from './sqlite';

export interface AccountLocalCleanupResult {
  userId: string;
  activityConflictsDeleted: number;
  syncQueueDeleted: number;
  syncMetadataDeleted: number;
  indoorDraftsDeleted: number;
  gpsPointsDeleted: number;
  gymSetsDeleted: number;
  gymExercisesDeleted: number;
  swimLapsDeleted: number;
  swimSessionsDeleted: number;
  activeSessionsDeleted: number;
  activitiesDeleted: number;
  preferencesDeleted: number;
  customExercisesDeleted: number;
}

/**
 * Transactionally purges all local SQLite records belonging strictly to `userId`.
 * Intended to run ONLY after confirmed server-side account deletion succeeds.
 *
 * Ordering respects foreign keys (especially `activity_conflicts ON DELETE RESTRICT`)
 * and removes child rows attached to active/interrupted sessions before parent rows.
 * Never touches records owned by any other `user_id`.
 */
export async function purgeUserLocalData(
  db: SqliteExecutor,
  userId: string,
): Promise<AccountLocalCleanupResult> {
  const normalizedUserId = userId.trim();
  if (!normalizedUserId) {
    throw new Error('Cannot purge local account data without a valid userId.');
  }

  return db.withTransactionAsync(async (tx) => {
    const conflicts = await tx.runAsync(
      `DELETE FROM activity_conflicts WHERE user_id = ?`,
      [normalizedUserId],
    );
    const queue = await tx.runAsync(
      `DELETE FROM sync_queue WHERE user_id = ?`,
      [normalizedUserId],
    );
    const metadata = await tx.runAsync(
      `DELETE FROM sync_metadata WHERE user_id = ?`,
      [normalizedUserId],
    );
    const indoorDrafts = await tx.runAsync(
      `DELETE FROM local_indoor_drafts
       WHERE session_uuid IN (
         SELECT session_uuid FROM local_active_session WHERE user_id = ?
       )`,
      [normalizedUserId],
    );
    const gpsPoints = await tx.runAsync(
      `DELETE FROM local_gps_points
       WHERE activity_id IN (SELECT id FROM local_activities WHERE user_id = ?)
          OR session_uuid IN (SELECT session_uuid FROM local_active_session WHERE user_id = ?)`,
      [normalizedUserId, normalizedUserId],
    );
    const gymSets = await tx.runAsync(
      `DELETE FROM local_gym_sets
       WHERE activity_id IN (SELECT id FROM local_activities WHERE user_id = ?)
          OR session_uuid IN (SELECT session_uuid FROM local_active_session WHERE user_id = ?)`,
      [normalizedUserId, normalizedUserId],
    );
    const gymExercises = await tx.runAsync(
      `DELETE FROM local_gym_exercises
       WHERE activity_id IN (SELECT id FROM local_activities WHERE user_id = ?)
          OR session_uuid IN (SELECT session_uuid FROM local_active_session WHERE user_id = ?)`,
      [normalizedUserId, normalizedUserId],
    );
    const swimLaps = await tx.runAsync(
      `DELETE FROM local_swim_laps
       WHERE activity_id IN (SELECT id FROM local_activities WHERE user_id = ?)
          OR session_uuid IN (SELECT session_uuid FROM local_active_session WHERE user_id = ?)`,
      [normalizedUserId, normalizedUserId],
    );
    const swimSessions = await tx.runAsync(
      `DELETE FROM local_swim_sessions
       WHERE activity_id IN (SELECT id FROM local_activities WHERE user_id = ?)
          OR session_uuid IN (SELECT session_uuid FROM local_active_session WHERE user_id = ?)`,
      [normalizedUserId, normalizedUserId],
    );
    const activeSessions = await tx.runAsync(
      `DELETE FROM local_active_session WHERE user_id = ?`,
      [normalizedUserId],
    );
    const activities = await tx.runAsync(
      `DELETE FROM local_activities WHERE user_id = ?`,
      [normalizedUserId],
    );
    const preferences = await tx.runAsync(
      `DELETE FROM local_preferences WHERE user_id = ?`,
      [normalizedUserId],
    );
    const customExercises = await tx.runAsync(
      `DELETE FROM local_custom_exercises WHERE user_id = ?`,
      [normalizedUserId],
    );

    return {
      userId: normalizedUserId,
      activityConflictsDeleted: conflicts.changes,
      syncQueueDeleted: queue.changes,
      syncMetadataDeleted: metadata.changes,
      indoorDraftsDeleted: indoorDrafts.changes,
      gpsPointsDeleted: gpsPoints.changes,
      gymSetsDeleted: gymSets.changes,
      gymExercisesDeleted: gymExercises.changes,
      swimLapsDeleted: swimLaps.changes,
      swimSessionsDeleted: swimSessions.changes,
      activeSessionsDeleted: activeSessions.changes,
      activitiesDeleted: activities.changes,
      preferencesDeleted: preferences.changes,
      customExercisesDeleted: customExercises.changes,
    };
  });
}

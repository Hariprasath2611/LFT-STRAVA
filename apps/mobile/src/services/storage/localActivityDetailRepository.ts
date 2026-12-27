import {
  buildActivityDetailViewModel,
  type ActivityDetailViewModel,
} from '../../features/activity/activityDetailsDomain';
import {
  evaluatePersonalRecordCandidates,
  type PersonalRecordCandidate,
} from '../../features/activity/performanceFoundation';
import type { LocalActivityRepository } from './localActivityRepository';
import type { LocalGpsPointRepository } from './localGpsPointRepository';
import type { LocalIndoorRepository } from './localIndoorRepository';

/**
 * Ownership-scoped loader assembling complete persisted Activity Details strictly
 * from local SQLite tables (never transient navigation state).
 * Respects soft-delete tombstones and returns null for missing or unauthorized rows.
 */
export class LocalActivityDetailRepository {
  constructor(
    private readonly activityRepo: LocalActivityRepository,
    private readonly gpsPointRepo: LocalGpsPointRepository,
    private readonly indoorRepo: LocalIndoorRepository,
  ) {}

  async loadActivityDetail(
    userId: string,
    activityId: string,
  ): Promise<ActivityDetailViewModel | null> {
    const activity = await this.activityRepo.getActivityById(userId, activityId, {
      includeDeleted: false,
    });
    if (!activity || activity.status === 'discarded') {
      return null;
    }

    if (activity.engineType === 'outdoor_gps') {
      const gpsPoints = await this.gpsPointRepo.listByActivity(activity.id, {
        acceptedOnly: false,
      });
      return buildActivityDetailViewModel({ activity, gpsPoints });
    }

    if (activity.sportType === 'gym') {
      const gymExercises = await this.indoorRepo.loadGymWorkoutByActivity(activity.id);
      return buildActivityDetailViewModel({ activity, gymExercises });
    }

    const swimSession = await this.indoorRepo.loadSwimSessionByActivity(activity.id);
    return buildActivityDetailViewModel({ activity, swimSession });
  }

  async loadPersonalRecordCandidates(userId: string): Promise<PersonalRecordCandidate[]> {
    const activities = await this.activityRepo.listActivities(userId, {
      status: 'completed',
      includeDeleted: false,
      includeDiscarded: false,
      limit: 200,
    });
    return evaluatePersonalRecordCandidates(activities);
  }
}

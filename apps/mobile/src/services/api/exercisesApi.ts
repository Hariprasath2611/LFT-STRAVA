import type {
  CreateCustomExerciseRequest,
  ExerciseCatalogItem,
  ExerciseCategory,
  ExerciseListResponse,
  ExerciseScope,
} from '@lft-strava/shared';
import type { AuthApiClient } from './authApi';

export interface ExercisesApi {
  list(params?: {
    q?: string;
    category?: ExerciseCategory | 'All';
    scope?: ExerciseScope;
  }): Promise<ExerciseListResponse>;
  create(payload: CreateCustomExerciseRequest): Promise<ExerciseCatalogItem>;
  remove(exerciseId: string): Promise<{ deleted: true }>;
}

/**
 * Authenticated exercise catalog API client composing the shared `AuthApiClient`.
 * Reuses Firebase ID token attachment, single-flight 401 refresh, and error parsing.
 */
export function createExercisesApi(apiClient: AuthApiClient): ExercisesApi {
  return {
    list(params = {}) {
      const qs = new URLSearchParams();
      if (params.q?.trim()) qs.set('q', params.q.trim());
      if (params.category && params.category !== 'All') qs.set('category', params.category);
      if (params.scope) qs.set('scope', params.scope);
      const query = qs.toString();
      return apiClient.authenticatedRequest<ExerciseListResponse>(
        query ? `/exercises?${query}` : '/exercises',
        { method: 'GET' },
      );
    },
    create(payload) {
      return apiClient.authenticatedRequest<ExerciseCatalogItem>('/exercises', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    remove(exerciseId) {
      return apiClient.authenticatedRequest<{ deleted: true }>(
        `/exercises/${encodeURIComponent(exerciseId)}`,
        { method: 'DELETE' },
      );
    },
  };
}

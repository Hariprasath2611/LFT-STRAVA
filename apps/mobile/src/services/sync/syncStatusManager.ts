import type { ActivitySyncStatus, SyncQueueState } from '@lft-strava/shared';

export type EffectiveSyncDisplayState =
  | 'local_only'
  | 'pending'
  | 'syncing'
  | 'retry_wait'
  | 'synced'
  | 'failed'
  | 'conflict'
  | 'cancelled';

export interface SyncDisplayInfo {
  state: EffectiveSyncDisplayState;
  label: string;
  tone: 'neutral' | 'warning' | 'info' | 'brand' | 'error';
  canRetry: boolean;
  explanation: string;
}

export function resolveSyncDisplayInfo(params: {
  activitySyncStatus: ActivitySyncStatus;
  queueState?: SyncQueueState | null;
  errorMessage?: string | null;
  nextRetryAtUtc?: string | null;
}): SyncDisplayInfo {
  const effective: EffectiveSyncDisplayState = params.queueState
    ? params.queueState === 'uploading'
      ? 'syncing'
      : params.queueState
    : params.activitySyncStatus === 'uploading'
      ? 'syncing'
      : params.activitySyncStatus;

  switch (effective) {
    case 'synced':
      return {
        state: 'synced',
        label: 'Synced',
        tone: 'brand',
        canRetry: false,
        explanation: 'Backed up and confirmed by the server.',
      };
    case 'syncing':
      return {
        state: 'syncing',
        label: 'Syncing',
        tone: 'info',
        canRetry: false,
        explanation: 'Uploading workout to the server...',
      };
    case 'retry_wait':
      return {
        state: 'retry_wait',
        label: 'Retry scheduled',
        tone: 'warning',
        canRetry: true,
        explanation:
          params.errorMessage ??
          'Waiting to retry automatically. Your workout is safe on this device.',
      };
    case 'failed':
      return {
        state: 'failed',
        label: 'Sync failed',
        tone: 'error',
        canRetry: true,
        explanation:
          params.errorMessage ??
          'Upload failed. Your local copy is preserved and can be retried.',
      };
    case 'conflict':
      return {
        state: 'conflict',
        label: 'Conflict',
        tone: 'error',
        canRetry: false,
        explanation:
          params.errorMessage ??
          'This workout conflicts with an existing server record.',
      };
    case 'cancelled':
      return {
        state: 'cancelled',
        label: 'Cancelled',
        tone: 'neutral',
        canRetry: false,
        explanation: 'Superseded by a newer local action.',
      };
    case 'pending':
      return {
        state: 'pending',
        label: 'Sync pending',
        tone: 'warning',
        canRetry: true,
        explanation: 'Saved offline and waiting to upload.',
      };
    case 'local_only':
    default:
      return {
        state: 'local_only',
        label: 'Local only',
        tone: 'neutral',
        canRetry: false,
        explanation: 'Stored locally on this device.',
      };
  }
}

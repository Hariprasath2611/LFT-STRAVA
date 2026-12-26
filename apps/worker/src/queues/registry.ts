/**
 * Centralized BullMQ queue registry for LFT-STRAVA background worker.
 *
 * Milestone 01 registers only the internal `system-connectivity` queue processor.
 * Production business-processing queues are reserved as architectural constants only.
 */
export const WORKER_QUEUES = {
  SYSTEM_CONNECTIVITY: 'system-connectivity',
  ACTIVITY_PROCESSING: 'activity-processing',
  ROLLUPS: 'rollups',
  PRIVACY_REMASK: 'privacy-remask',
  MEDIA: 'media',
  NOTIFICATIONS: 'notifications',
  EMAIL: 'email',
  ACCOUNT_LIFECYCLE: 'account-lifecycle',
} as const;

export type WorkerQueueName = (typeof WORKER_QUEUES)[keyof typeof WORKER_QUEUES];

export const ACTIVE_FOUNDATION_QUEUES: readonly WorkerQueueName[] = [
  WORKER_QUEUES.SYSTEM_CONNECTIVITY,
];

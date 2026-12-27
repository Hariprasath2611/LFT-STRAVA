import { SYNC_LIMITS } from '@lft-strava/shared';

export interface RetryDecision {
  shouldRetry: boolean;
  delaySeconds: number;
  nextRetryAtUtc: string | null;
}

const BACKOFF_LADDER_SECONDS = [5, 15, 45, 120, 300, 600, 1200, 1800] as const;

/**
 * Exponential backoff with bounded jitter, honoring server Retry-After headers.
 * Pass `random` (0..1) in tests for deterministic jitter verification.
 */
export function computeSyncRetryDecision(params: {
  attemptCount: number;
  maxAttempts?: number;
  retryable: boolean;
  retryAfterSeconds?: number | null;
  nowMs?: number;
  random?: () => number;
}): RetryDecision {
  const maxAttempts = params.maxAttempts ?? SYNC_LIMITS.MAX_RETRY_ATTEMPTS;
  if (!params.retryable || params.attemptCount >= maxAttempts) {
    return { shouldRetry: false, delaySeconds: 0, nextRetryAtUtc: null };
  }

  const nowMs = params.nowMs ?? Date.now();
  const ladderIndex = Math.min(
    Math.max(0, params.attemptCount - 1),
    BACKOFF_LADDER_SECONDS.length - 1,
  );
  const baseDelay = BACKOFF_LADDER_SECONDS[ladderIndex]!;
  const rand = (params.random ?? Math.random)();
  // +/- 20% jitter avoids synchronized retry storms across devices.
  const jitterFactor = 0.8 + rand * 0.4;
  let delaySeconds = Math.max(1, Math.round(baseDelay * jitterFactor));

  if (
    typeof params.retryAfterSeconds === 'number' &&
    Number.isFinite(params.retryAfterSeconds) &&
    params.retryAfterSeconds > 0
  ) {
    delaySeconds = Math.max(delaySeconds, Math.ceil(params.retryAfterSeconds));
  }

  return {
    shouldRetry: true,
    delaySeconds,
    nextRetryAtUtc: new Date(nowMs + delaySeconds * 1000).toISOString(),
  };
}

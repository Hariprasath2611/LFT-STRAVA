import type { AppStateStatus } from 'react-native';

/**
 * Deliberate continuous hold duration required to unlock the GPS tracking screen.
 * Long enough to resist pocket/rain/sleeve touches outdoors without frustrating the athlete.
 */
export const HOLD_TO_UNLOCK_DURATION_MS = 1200;

/**
 * Timer cadence for updating visual hold-to-unlock progress feedback.
 */
export const UNLOCK_PROGRESS_TICK_MS = 40;

export interface ScreenLockState {
  isLocked: boolean;
  isHoldingUnlock: boolean;
  /** Normalized progress in [0, 1] while holding the unlock control. */
  unlockProgress: number;
  holdStartedAtMs: number | null;
  /** Short, actionable user hint shown on early release or blocked hardware Back. */
  hintMessage: string | null;
}

export const SCREEN_LOCK_HINTS = {
  keepHolding: 'Keep holding to unlock.',
  backBlocked: 'Screen is locked. Hold to unlock before exiting.',
} as const;

export function createInitialScreenLockState(): ScreenLockState {
  return {
    isLocked: false,
    isHoldingUnlock: false,
    unlockProgress: 0,
    holdStartedAtMs: null,
    hintMessage: null,
  };
}

/** Activates screen lock idempotently and clears any stale unlock hold progress. */
export function lockScreen(state: ScreenLockState): ScreenLockState {
  if (state.isLocked && !state.isHoldingUnlock && state.unlockProgress === 0 && !state.hintMessage) {
    return state;
  }
  return {
    isLocked: true,
    isHoldingUnlock: false,
    unlockProgress: 0,
    holdStartedAtMs: null,
    hintMessage: null,
  };
}

/** Unlocks the screen and resets all lock/hold state cleanly. */
export function unlockScreen(): ScreenLockState {
  return createInitialScreenLockState();
}

/** Starts a deliberate hold-to-unlock gesture when locked; no-op if unlocked. */
export function beginHoldUnlock(state: ScreenLockState, nowMs: number): ScreenLockState {
  if (!state.isLocked) {
    return state;
  }
  return {
    ...state,
    isHoldingUnlock: true,
    unlockProgress: 0,
    holdStartedAtMs: nowMs,
    hintMessage: null,
  };
}

/**
 * Advances hold-to-unlock progress based on monotonic elapsed time.
 * Returns `unlocked: true` and a clean unlocked state once `durationMs` is reached.
 */
export function tickHoldUnlock(
  state: ScreenLockState,
  nowMs: number,
  durationMs: number = HOLD_TO_UNLOCK_DURATION_MS,
): { state: ScreenLockState; unlocked: boolean } {
  if (!state.isLocked || !state.isHoldingUnlock || state.holdStartedAtMs === null) {
    return { state, unlocked: false };
  }
  const safeDuration = Math.max(1, durationMs);
  const elapsed = Math.max(0, nowMs - state.holdStartedAtMs);
  const progress = Math.min(1, elapsed / safeDuration);

  if (progress >= 1) {
    return {
      state: unlockScreen(),
      unlocked: true,
    };
  }

  return {
    state: {
      ...state,
      unlockProgress: progress,
    },
    unlocked: false,
  };
}

/** Cancels an incomplete unlock hold and resets visual progress immediately. */
export function cancelHoldUnlock(
  state: ScreenLockState,
  options: { showHint?: boolean; hint?: string } = {},
): ScreenLockState {
  if (!state.isLocked) {
    return createInitialScreenLockState();
  }
  return {
    ...state,
    isHoldingUnlock: false,
    unlockProgress: 0,
    holdStartedAtMs: null,
    hintMessage: options.showHint ? (options.hint ?? SCREEN_LOCK_HINTS.keepHolding) : null,
  };
}

/** Records a transient hint message while keeping the screen locked. */
export function setLockHint(state: ScreenLockState, message: string): ScreenLockState {
  if (!state.isLocked) {
    return state;
  }
  return {
    ...state,
    hintMessage: message,
  };
}

/**
 * Defense-in-depth action guard: prevents accidental pause/resume/finish/discard
 * invocations while locked even if triggered programmatically.
 */
export function canTriggerTrackingAction(isLocked: boolean): boolean {
  return !isLocked;
}

/**
 * Ensures the user is never trapped on a lock overlay after a workout ends
 * (completed, discarded, or missing snapshot).
 */
export function shouldResetLockOnTrackingChange(
  isLocked: boolean,
  status: 'created' | 'in_progress' | 'paused' | 'completed' | 'discarded' | null | undefined,
): boolean {
  if (!isLocked) {
    return false;
  }
  return status !== 'created' && status !== 'in_progress' && status !== 'paused';
}

/**
 * When the app backgrounds or turns inactive (e.g., screen off or incoming call),
 * cancel any mid-flight unlock hold so stale progress cannot unlock on wake,
 * while strictly keeping `isLocked: true`.
 */
export function shouldCancelHoldOnAppState(nextAppState: AppStateStatus): boolean {
  return nextAppState === 'background' || nextAppState === 'inactive';
}

export type BackPressDecision = 'locked_hint' | 'confirm_finish' | 'allow';

/** Resolves Android hardware Back press cleanly for active and locked tracking sessions. */
export function resolveHardwareBackWhileTracking(
  isLocked: boolean,
  isTrackingActive: boolean,
): BackPressDecision {
  if (!isTrackingActive) {
    return 'allow';
  }
  if (isLocked) {
    return 'locked_hint';
  }
  return 'confirm_finish';
}

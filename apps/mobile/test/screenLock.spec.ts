import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  HOLD_TO_UNLOCK_DURATION_MS,
  SCREEN_LOCK_HINTS,
  beginHoldUnlock,
  canTriggerTrackingAction,
  cancelHoldUnlock,
  createInitialScreenLockState,
  lockScreen,
  resolveHardwareBackWhileTracking,
  setLockHint,
  shouldCancelHoldOnAppState,
  shouldResetLockOnTrackingChange,
  tickHoldUnlock,
  unlockScreen,
} from '../src/features/gps/screenLock';

function readMobileFile(relPath: string): string {
  return readFileSync(path.resolve(__dirname, '../', relPath), 'utf8');
}

describe('GPS Screen Lock state controller', () => {
  it('activates lock idempotently and clears stale unlock state', () => {
    const initial = createInitialScreenLockState();
    expect(initial.isLocked).toBe(false);
    expect(canTriggerTrackingAction(initial.isLocked)).toBe(true);

    const locked = lockScreen(initial);
    expect(locked.isLocked).toBe(true);
    expect(locked.isHoldingUnlock).toBe(false);
    expect(locked.unlockProgress).toBe(0);
    expect(locked.hintMessage).toBeNull();
    expect(canTriggerTrackingAction(locked.isLocked)).toBe(false);

    // Calling lock again when cleanly locked preserves state reference
    expect(lockScreen(locked)).toBe(locked);

    // Locking again during stale hold clears progress cleanly
    const holding = beginHoldUnlock(locked, 1000);
    const relocked = lockScreen(holding);
    expect(relocked.isLocked).toBe(true);
    expect(relocked.isHoldingUnlock).toBe(false);
    expect(relocked.unlockProgress).toBe(0);
  });

  it('ignores unlock hold attempts when the screen is already unlocked', () => {
    const unlocked = createInitialScreenLockState();
    const result = beginHoldUnlock(unlocked, 500);
    expect(result).toBe(unlocked);
    expect(result.isHoldingUnlock).toBe(false);

    const tick = tickHoldUnlock(unlocked, 5000);
    expect(tick.unlocked).toBe(false);
    expect(tick.state).toBe(unlocked);
  });

  it('requires a deliberate continuous hold to unlock and resets state cleanly on completion', () => {
    const locked = lockScreen(createInitialScreenLockState());
    const holding = beginHoldUnlock(locked, 1000);
    expect(holding.isHoldingUnlock).toBe(true);
    expect(holding.unlockProgress).toBe(0);

    // Mid-hold progress
    const quarter = tickHoldUnlock(holding, 1000 + HOLD_TO_UNLOCK_DURATION_MS / 4);
    expect(quarter.unlocked).toBe(false);
    expect(quarter.state.isLocked).toBe(true);
    expect(quarter.state.unlockProgress).toBeCloseTo(0.25, 2);

    const almost = tickHoldUnlock(quarter.state, 1000 + HOLD_TO_UNLOCK_DURATION_MS - 50);
    expect(almost.unlocked).toBe(false);
    expect(almost.state.isLocked).toBe(true);
    expect(almost.state.unlockProgress).toBeLessThan(1);

    // Full duration reached -> unlocked and reset
    const done = tickHoldUnlock(almost.state, 1000 + HOLD_TO_UNLOCK_DURATION_MS);
    expect(done.unlocked).toBe(true);
    expect(done.state).toEqual(createInitialScreenLockState());
    expect(canTriggerTrackingAction(done.state.isLocked)).toBe(true);
  });

  it('cancels unlock cleanly on short press or early release and shows hint', () => {
    const locked = lockScreen(createInitialScreenLockState());
    const holding = beginHoldUnlock(locked, 2000);
    const partial = tickHoldUnlock(holding, 2400);
    expect(partial.unlocked).toBe(false);
    expect(partial.state.unlockProgress).toBeGreaterThan(0);

    const cancelled = cancelHoldUnlock(partial.state, { showHint: true });
    expect(cancelled.isLocked).toBe(true);
    expect(cancelled.isHoldingUnlock).toBe(false);
    expect(cancelled.unlockProgress).toBe(0);
    expect(cancelled.holdStartedAtMs).toBeNull();
    expect(cancelled.hintMessage).toBe(SCREEN_LOCK_HINTS.keepHolding);
    expect(canTriggerTrackingAction(cancelled.isLocked)).toBe(false);
  });

  it('cancels mid-flight hold progress on background/inactive AppState while preserving lock', () => {
    expect(shouldCancelHoldOnAppState('background')).toBe(true);
    expect(shouldCancelHoldOnAppState('inactive')).toBe(true);
    expect(shouldCancelHoldOnAppState('active')).toBe(false);

    const holding = beginHoldUnlock(lockScreen(createInitialScreenLockState()), 5000);
    const afterBg = cancelHoldUnlock(holding, { showHint: false });
    expect(afterBg.isLocked).toBe(true);
    expect(afterBg.isHoldingUnlock).toBe(false);
    expect(afterBg.unlockProgress).toBe(0);
    expect(afterBg.hintMessage).toBeNull();
  });

  it('auto-resets lock when tracking ends so the user is never trapped', () => {
    expect(shouldResetLockOnTrackingChange(true, 'in_progress')).toBe(false);
    expect(shouldResetLockOnTrackingChange(true, 'paused')).toBe(false);
    expect(shouldResetLockOnTrackingChange(true, 'created')).toBe(false);
    expect(shouldResetLockOnTrackingChange(true, 'completed')).toBe(true);
    expect(shouldResetLockOnTrackingChange(true, 'discarded')).toBe(true);
    expect(shouldResetLockOnTrackingChange(true, null)).toBe(true);
    expect(shouldResetLockOnTrackingChange(false, null)).toBe(false);

    expect(unlockScreen()).toEqual(createInitialScreenLockState());
  });

  it('blocks hardware Back navigation with a hint while locked and preserves finish confirm when unlocked', () => {
    expect(resolveHardwareBackWhileTracking(true, true)).toBe('locked_hint');
    expect(resolveHardwareBackWhileTracking(false, true)).toBe('confirm_finish');
    expect(resolveHardwareBackWhileTracking(false, false)).toBe('allow');
    expect(resolveHardwareBackWhileTracking(true, false)).toBe('allow');

    const locked = lockScreen(createInitialScreenLockState());
    const hinted = setLockHint(locked, SCREEN_LOCK_HINTS.backBlocked);
    expect(hinted.isLocked).toBe(true);
    expect(hinted.hintMessage).toBe(SCREEN_LOCK_HINTS.backBlocked);
  });
});

describe('GPS Screen Lock UI & engine non-interference contract checks', () => {
  it('blocks accidental tracking interactions and handles accessibility in ScreenLockOverlay', () => {
    const overlaySrc = readMobileFile('src/features/gps/components/ScreenLockOverlay.tsx');
    expect(overlaySrc).toContain('accessibilityViewIsModal');
    expect(overlaySrc).toContain('testID="screen-lock-backdrop"');
    expect(overlaySrc).toContain('onStartShouldSetResponder={() => true}');
    expect(overlaySrc).toContain('onMoveShouldSetResponder={() => true}');
    expect(overlaySrc).toContain('onResponderTerminationRequest={() => false}');
    expect(overlaySrc).toContain('pointerEvents="auto"');
    expect(overlaySrc).toContain('onPressIn={onHoldStart}');
    expect(overlaySrc).toContain('onPressOut={onHoldEnd}');
    expect(overlaySrc).toContain('onTouchCancel={onHoldEnd}');
    expect(overlaySrc).toContain('pressRetentionOffset');
    expect(overlaySrc).toContain('backgroundColor: colors.bgCanvas');
    expect(overlaySrc).toContain('testID="screen-lock-overlay"');
    expect(overlaySrc).toContain('testID="screen-lock-unlock-btn"');
    expect(overlaySrc).toContain('accessibilityLiveRegion="polite"');
    expect(overlaySrc).not.toContain('mapbox');
    expect(overlaySrc).not.toContain('react-native-maps');
  });

  it('integrates lock guards, AppState, BackHandler, and auto-reset cleanly into LiveTrackingScreen without touching GPS logic', () => {
    const screenSrc = readMobileFile('src/features/gps/screens/LiveTrackingScreen.tsx');
    expect(screenSrc).toContain('ScreenLockOverlay');
    expect(screenSrc).toContain('testID="live-lock-btn"');
    expect(screenSrc).toContain('canTriggerTrackingAction(lockState.isLocked)');
    expect(screenSrc).toContain('shouldResetLockOnTrackingChange');
    expect(screenSrc).toContain('shouldCancelHoldOnAppState');
    expect(screenSrc).toContain('resolveHardwareBackWhileTracking');
    expect(screenSrc).toContain("pointerEvents={lockState.isLocked ? 'none' : 'auto'}");
    expect(screenSrc).toContain('visible={!lockState.isLocked && confirmMode !== \'none\'}');
  });

  it('keeps the underlying GPS engine and background task completely free of UI lock state', () => {
    const engineSrc = readMobileFile('src/features/gps/outdoorGpsEngine.ts');
    const bgSrc = readMobileFile('src/features/gps/backgroundLocationTask.ts');
    const ctxSrc = readMobileFile('src/features/gps/GpsTrackingContext.tsx');
    expect(engineSrc).not.toContain('screenLock');
    expect(bgSrc).not.toContain('screenLock');
    expect(ctxSrc).not.toContain('screenLock');
  });
});

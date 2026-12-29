import {
  ALLOWED_CONFLICT_RESOLUTION_ACTIONS,
  CONFLICT_RETENTION_DAYS,
  CONFLICT_STATUSES,
  CONFLICT_TYPES,
  DELETED_ACTIVITY_CONTENT_RETENTION_DAYS,
  IncompatibleConflictActionError,
  InvalidConflictSnapshotError,
  InvalidConflictTransitionError,
  assertResolutionActionCompatible,
  canTransitionConflictStatus,
  compareThreeWayMetadata,
  computeConflictExpiryUtc,
  isConflictResolutionAction,
  isConflictStatus,
  isConflictType,
  isResolutionActionAllowed,
  transitionConflictStatus,
  validateConflictSnapshot,
  type ConflictServerSnapshot,
} from '../src';

function makeSnapshot(overrides: Partial<ConflictServerSnapshot> = {}): ConflictServerSnapshot {
  return {
    serverId: '44444444-4444-4444-8444-444444444444',
    clientActivityId: '55555555-5555-4555-8555-555555555555',
    sportType: 'running',
    engineType: 'outdoor_gps',
    title: 'Morning Tempo Run',
    notes: 'Felt strong',
    visibility: 'followers_only',
    version: 2,
    updatedAtUtc: '2026-12-29T06:00:00.000Z',
    deleted: false,
    deletedAtUtc: null,
    detailAvailability: { hasGpsRoute: true, gpsPointCount: 420 },
    ...overrides,
  };
}

describe('@lft-strava/shared conflict contracts', () => {
  it('validates conflict types, statuses, retention constants, and actions', () => {
    expect(CONFLICT_TYPES).toEqual([
      'version_conflict',
      'activity_deleted',
      'idempotency_conflict',
      'concurrent_update',
      'remote_deletion_with_local_changes',
    ]);
    expect(CONFLICT_STATUSES).toEqual(['open', 'resolving', 'resolved', 'dismissed']);
    expect(CONFLICT_RETENTION_DAYS).toBe(30);
    expect(DELETED_ACTIVITY_CONTENT_RETENTION_DAYS).toBe(90);

    expect(isConflictType('version_conflict')).toBe(true);
    expect(isConflictType('unknown_conflict')).toBe(false);
    expect(isConflictStatus('resolving')).toBe(true);
    expect(isConflictStatus('archived')).toBe(false);
    expect(isConflictResolutionAction('save_as_new')).toBe(true);
    expect(isConflictResolutionAction('force_overwrite')).toBe(false);
  });

  it('enforces valid conflict lifecycle transitions and rejects terminal mutations', () => {
    expect(canTransitionConflictStatus('open', 'resolving')).toBe(true);
    expect(canTransitionConflictStatus('open', 'resolved')).toBe(true);
    expect(canTransitionConflictStatus('open', 'dismissed')).toBe(true);
    expect(canTransitionConflictStatus('resolving', 'open')).toBe(true);
    expect(transitionConflictStatus('resolving', 'resolved')).toBe('resolved');

    expect(canTransitionConflictStatus('resolved', 'open')).toBe(false);
    expect(canTransitionConflictStatus('dismissed', 'resolving')).toBe(false);
    expect(() => transitionConflictStatus('resolved', 'dismissed')).toThrow(
      InvalidConflictTransitionError,
    );
  });

  it('enforces action compatibility per conflict category', () => {
    expect(isResolutionActionAllowed('version_conflict', 'merge_fields')).toBe(true);
    expect(isResolutionActionAllowed('concurrent_update', 'keep_local')).toBe(true);
    expect(ALLOWED_CONFLICT_RESOLUTION_ACTIONS.activity_deleted).toEqual([
      'remove_local',
      'save_as_new',
    ]);
    expect(isResolutionActionAllowed('activity_deleted', 'merge_fields')).toBe(false);
    expect(isResolutionActionAllowed('remote_deletion_with_local_changes', 'merge_fields')).toBe(false);
    expect(isResolutionActionAllowed('remote_deletion_with_local_changes', 'save_as_new')).toBe(true);
    expect(isResolutionActionAllowed('idempotency_conflict', 'merge_fields')).toBe(false);

    expect(() => assertResolutionActionCompatible('activity_deleted', 'merge_fields')).toThrow(
      IncompatibleConflictActionError,
    );
  });

  it('validates canonical snapshots and rejects embedded heavy arrays or bad metadata', () => {
    const valid = validateConflictSnapshot(makeSnapshot(), { requireServerIdentity: true });
    expect(valid.title).toBe('Morning Tempo Run');
    expect(valid.detailAvailability).toEqual({ hasGpsRoute: true, gpsPointCount: 420 });

    // Rejects missing serverId/version when requireServerIdentity is true
    expect(() =>
      validateConflictSnapshot(makeSnapshot({ serverId: null }), { requireServerIdentity: true }),
    ).toThrow(InvalidConflictSnapshotError);
    expect(() =>
      validateConflictSnapshot(makeSnapshot({ version: 0 }), { requireServerIdentity: true }),
    ).toThrow(InvalidConflictSnapshotError);

    // Rejects mismatched sport <-> engine
    expect(() =>
      validateConflictSnapshot(makeSnapshot({ sportType: 'gym', engineType: 'outdoor_gps' })),
    ).toThrow(InvalidConflictSnapshotError);

    // Rejects missing explicit notes key
    const withoutNotes = { ...makeSnapshot() } as Record<string, unknown>;
    delete withoutNotes.notes;
    expect(() => validateConflictSnapshot(withoutNotes)).toThrow(InvalidConflictSnapshotError);

    // Rejects embedded heavy arrays (GPS points, Gym sets, Swim laps)
    expect(() =>
      validateConflictSnapshot({ ...makeSnapshot(), points: [] }),
    ).toThrow(InvalidConflictSnapshotError);
    expect(() =>
      validateConflictSnapshot({ ...makeSnapshot(), exercises: [] }),
    ).toThrow(InvalidConflictSnapshotError);
    expect(() =>
      validateConflictSnapshot({ ...makeSnapshot(), laps: [] }),
    ).toThrow(InvalidConflictSnapshotError);

    // Deleted snapshot requires valid deletedAtUtc
    expect(() =>
      validateConflictSnapshot(makeSnapshot({ deleted: true, deletedAtUtc: null })),
    ).toThrow(InvalidConflictSnapshotError);
    const deletedOk = validateConflictSnapshot(
      makeSnapshot({ deleted: true, deletedAtUtc: '2026-12-29T07:00:00.000Z' }),
    );
    expect(deletedOk.deleted).toBe(true);
  });

  it('computes 30-day conflict expiry accurately', () => {
    expect(computeConflictExpiryUtc('2026-12-01T00:00:00.000Z')).toBe('2026-12-31T00:00:00.000Z');
  });

  it('performs strict 3-way metadata comparison preserving disjoint merges and null notes', () => {
    const base = {
      title: 'Morning Run',
      notes: 'Easy pace',
      visibility: 'followers_only' as const,
    };

    // Missing base -> cannot auto-merge
    expect(
      compareThreeWayMetadata({
        base: null,
        local: { title: 'Local' },
        server: { ...base, title: 'Server' },
      }),
    ).toMatchObject({ canAutoMerge: false, reason: 'missing_base', proposedMerge: null });

    // Remote deletion -> never auto-merge
    expect(
      compareThreeWayMetadata({
        base,
        local: { title: 'Local' },
        server: base,
        remoteDeleted: true,
      }),
    ).toMatchObject({ canAutoMerge: false, reason: 'remote_deleted' });

    // Strictly disjoint edits (local edits title, server edits visibility)
    const disjoint = compareThreeWayMetadata({
      base,
      local: { title: 'Tempo Run' }, // notes omitted -> unchanged
      server: { ...base, visibility: 'everyone' },
    });
    expect(disjoint.canAutoMerge).toBe(true);
    expect(disjoint.reason).toBe('disjoint_changes');
    expect(disjoint.localChangedFields).toEqual(['title']);
    expect(disjoint.remoteChangedFields).toEqual(['visibility']);
    expect(disjoint.overlappingFields).toEqual([]);
    expect(disjoint.proposedMerge).toEqual({
      title: 'Tempo Run',
      notes: 'Easy pace',
      visibility: 'everyone',
    });

    // Explicit notes: null clears notes (distinct from omitted notes)
    const clearedNotes = compareThreeWayMetadata({
      base,
      local: { notes: null },
      server: { ...base, title: 'Server Title' },
    });
    expect(clearedNotes.canAutoMerge).toBe(true);
    expect(clearedNotes.localChangedFields).toEqual(['notes']);
    expect(clearedNotes.remoteChangedFields).toEqual(['title']);
    expect(clearedNotes.proposedMerge).toEqual({
      title: 'Server Title',
      notes: null,
      visibility: 'followers_only',
    });

    // Overlapping edits -> manual resolution required
    const overlap = compareThreeWayMetadata({
      base,
      local: { title: 'Local Title', notes: null },
      server: { ...base, title: 'Server Title', notes: 'Server notes' },
    });
    expect(overlap.canAutoMerge).toBe(false);
    expect(overlap.reason).toBe('overlapping_conflict');
    expect(overlap.overlappingFields).toEqual(['title', 'notes']);
    expect(overlap.proposedMerge).toBeNull();

    // Converged edits (both made exact same change)
    const converged = compareThreeWayMetadata({
      base,
      local: { title: 'Same Title' },
      server: { ...base, title: 'Same Title' },
    });
    expect(converged.canAutoMerge).toBe(true);
    expect(converged.reason).toBe('converged');
    expect(converged.proposedMerge?.title).toBe('Same Title');

    // Invalid metadata -> never silently treated as unchanged
    const invalid = compareThreeWayMetadata({
      base,
      local: { title: '   ' },
      server: base,
    });
    expect(invalid.canAutoMerge).toBe(false);
    expect(invalid.reason).toBe('invalid_input');
  });
});

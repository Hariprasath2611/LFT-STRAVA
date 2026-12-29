import {
  ALLOWED_CONFLICT_RESOLUTION_ACTIONS,
  compareThreeWayMetadata,
  type ActivityConflictRecord,
  type ActivitySyncStatus,
  type ActivityVisibility,
  type ConflictMetadataField,
  type ConflictResolutionAction,
  type ConflictStatus,
  type ConflictType,
} from '@lft-strava/shared';
import type { BadgeTone } from '../../components/Badge';
import { formatVisibilityLabel } from './activityFormatters';

export interface ConflictFieldRowModel {
  field: ConflictMetadataField;
  label: string;
  baseDisplay: string | null;
  localDisplay: string;
  serverDisplay: string;
  localIsNull: boolean;
  serverIsNull: boolean;
  status: 'unchanged' | 'local_only' | 'remote_only' | 'both_same' | 'conflict' | 'unavailable';
}

export interface ConflictActionOption {
  action: ConflictResolutionAction;
  label: string;
  description: string;
  variant: 'primary' | 'secondaryDark' | 'destructive';
  requiresConfirm: boolean;
  confirmTitle: string;
  confirmMessage: string;
  confirmLabel: string;
}

const CONFLICT_TYPE_LABELS: Readonly<Record<ConflictType, string>> = {
  version_conflict: 'Version conflict',
  concurrent_update: 'Updated on another device',
  activity_deleted: 'Deleted on server',
  remote_deletion_with_local_changes: 'Deleted on another device',
  idempotency_conflict: 'Record mismatch',
};

const CONFLICT_TYPE_EXPLANATIONS: Readonly<Record<ConflictType, string>> = {
  version_conflict:
    'This workout changed on the server before your local edits could upload. Review both versions before choosing what to keep.',
  concurrent_update:
    'Your device and another device both updated this workout offline. Choose which version to keep or merge eligible fields.',
  activity_deleted:
    'This workout was deleted on the server. You can remove it here or save a copy as a new workout.',
  remote_deletion_with_local_changes:
    'Another device deleted this workout while you had unsynced local changes. Remove the local copy or save it as a new workout so nothing is lost.',
  idempotency_conflict:
    'This workout conflicts with an existing server record identifier. Review carefully before replacing or saving a new copy.',
};

export function formatConflictTypeLabel(type: ConflictType): string {
  return CONFLICT_TYPE_LABELS[type];
}

export function formatConflictTypeExplanation(type: ConflictType): string {
  return CONFLICT_TYPE_EXPLANATIONS[type];
}

export function formatConflictStatusInfo(status: ConflictStatus): {
  label: string;
  tone: BadgeTone;
} {
  switch (status) {
    case 'open':
      return { label: 'Conflict needs review', tone: 'error' };
    case 'resolving':
      return { label: 'Resolving conflict', tone: 'warning' };
    case 'resolved':
      return { label: 'Resolved', tone: 'brand' };
    case 'dismissed':
      return { label: 'Dismissed', tone: 'neutral' };
  }
}

export function formatNullableFieldDisplay(
  field: ConflictMetadataField,
  value: string | null | undefined,
): { text: string; isNull: boolean } {
  if (value === undefined) {
    return { text: 'Not available', isNull: false };
  }
  if (value === null) {
    return { text: field === 'notes' ? 'Cleared (no notes)' : 'None', isNull: true };
  }
  if (field === 'visibility') {
    return { text: formatVisibilityLabel(value as ActivityVisibility), isNull: false };
  }
  return { text: value, isNull: false };
}

/**
 * Builds truthful comparison rows for local vs server metadata.
 * Never fabricates missing server values and explicitly distinguishes `notes: null`.
 */
export function buildConflictComparisonRows(
  conflict: ActivityConflictRecord,
): ConflictFieldRowModel[] {
  const local = conflict.localSnapshot;
  const server = conflict.serverSnapshot;
  const base = conflict.baseSnapshot;

  const mergeResult =
    server && !server.deleted
      ? compareThreeWayMetadata({
          base: base
            ? { title: base.title, notes: base.notes, visibility: base.visibility }
            : null,
          local: { title: local.title, notes: local.notes, visibility: local.visibility },
          server: { title: server.title, notes: server.notes, visibility: server.visibility },
          localDeleted: local.deleted,
          remoteDeleted: server.deleted,
        })
      : null;

  const fieldLabels: Readonly<Record<ConflictMetadataField, string>> = {
    title: 'Title',
    notes: 'Notes',
    visibility: 'Visibility',
  };

  return (['title', 'notes', 'visibility'] as const).map((field) => {
    const localFormatted = formatNullableFieldDisplay(field, local[field]);
    const serverFormatted = server
      ? formatNullableFieldDisplay(field, server[field])
      : { text: 'Not available', isNull: false };
    const baseFormatted = base ? formatNullableFieldDisplay(field, base[field]).text : null;

    let status: ConflictFieldRowModel['status'];
    if (!server) {
      status = 'unavailable';
    } else if (mergeResult && mergeResult.fields.length > 0) {
      const match = mergeResult.fields.find((f) => f.field === field);
      status = match?.outcome ?? 'unchanged';
    } else if (local[field] === server[field]) {
      status = 'unchanged';
    } else if (conflict.conflictingFields.includes(field)) {
      status = 'conflict';
    } else {
      status = 'conflict';
    }

    return {
      field,
      label: fieldLabels[field],
      baseDisplay: baseFormatted,
      localDisplay: localFormatted.text,
      serverDisplay: serverFormatted.text,
      localIsNull: localFormatted.isNull,
      serverIsNull: serverFormatted.isNull,
      status,
    };
  });
}

/**
 * Returns only the resolution actions permitted for this conflict category.
 * `merge_fields` is exposed strictly when a valid disjoint `proposedMerge` exists.
 */
export function getAvailableConflictActions(
  conflict: ActivityConflictRecord,
): ConflictActionOption[] {
  const allowed = ALLOWED_CONFLICT_RESOLUTION_ACTIONS[conflict.conflictType];
  const hasValidDisjointMerge =
    conflict.proposedMerge !== null && conflict.conflictingFields.length === 0;
  const hasServerSnapshot = Boolean(conflict.serverSnapshot?.serverId && conflict.serverSnapshot?.version);

  const options: ConflictActionOption[] = [];

  for (const action of allowed) {
    if (action === 'merge_fields' && (!hasValidDisjointMerge || !hasServerSnapshot)) {
      continue;
    }
    if (
      (action === 'keep_local' || action === 'use_server' || action === 'delete_anyway') &&
      !hasServerSnapshot
    ) {
      continue;
    }

    switch (action) {
      case 'keep_local':
        options.push({
          action,
          label: 'Keep my version',
          description: 'Keep your title, notes, and visibility and retry with the latest server version.',
          variant: 'primary',
          requiresConfirm: true,
          confirmTitle: 'Keep your version?',
          confirmMessage:
            'Your local title, notes, and visibility will replace the server metadata on the next sync. Recorded sport data stays untouched.',
          confirmLabel: 'Keep mine',
        });
        break;
      case 'use_server':
        options.push({
          action,
          label: 'Use server version',
          description: 'Replace local title, notes, and visibility with the server version. Sport details stay safe.',
          variant: 'secondaryDark',
          requiresConfirm: true,
          confirmTitle: 'Use server version?',
          confirmMessage:
            'Your local title, notes, and visibility edits will be replaced by the server version. Recorded GPS, Gym, and Swimming data will not be deleted.',
          confirmLabel: 'Use server',
        });
        break;
      case 'merge_fields':
        options.push({
          action,
          label: 'Apply disjoint merge',
          description: 'Combine non-overlapping metadata edits without touching GPS, Gym, or Swimming data.',
          variant: 'primary',
          requiresConfirm: true,
          confirmTitle: 'Apply merged metadata?',
          confirmMessage:
            'Non-overlapping changes from both devices will be combined and synced using the latest server version.',
          confirmLabel: 'Apply merge',
        });
        break;
      case 'delete_anyway':
        options.push({
          action,
          label: 'Delete anyway',
          description: 'Delete this workout on the server using the latest version and keep a local tombstone.',
          variant: 'destructive',
          requiresConfirm: true,
          confirmTitle: 'Delete this workout?',
          confirmMessage:
            'This will delete the workout on both this device and the server. This cannot easily be undone.',
          confirmLabel: 'Delete workout',
        });
        break;
      case 'save_as_new':
        options.push({
          action,
          label: 'Save as new workout',
          description: 'Copy this workout and all recorded GPS, Gym, or Swimming details as a brand-new workout.',
          variant: 'primary',
          requiresConfirm: false,
          confirmTitle: '',
          confirmMessage: '',
          confirmLabel: 'Save as new',
        });
        break;
      case 'remove_local':
        options.push({
          action,
          label: 'Remove from this device',
          description: 'Accept the server deletion and remove this workout from your local history.',
          variant: 'destructive',
          requiresConfirm: true,
          confirmTitle: 'Remove local copy?',
          confirmMessage:
            'This workout will be removed from your history on this device to match the server deletion. Other accounts are not affected.',
          confirmLabel: 'Remove copy',
        });
        break;
    }
  }

  return options;
}

/**
 * Counts strictly unresolved (`open` or `resolving`) conflicts belonging to the active user.
 * Never counts `resolved`, `dismissed`, or ordinary pending uploads.
 */
export function countUnresolvedConflicts(
  conflicts: readonly ActivityConflictRecord[],
): number {
  let count = 0;
  for (const conflict of conflicts) {
    if (conflict.status === 'open' || conflict.status === 'resolving') {
      count += 1;
    }
  }
  return count;
}

/**
 * Resolves the authoritative sync badge state for an activity.
 * BUG-02 guarantee: an open conflict always takes precedence over newer pending queue jobs.
 */
export function resolveAuthoritativeSyncStatus(params: {
  activitySyncStatus: ActivitySyncStatus;
  hasOpenConflict: boolean;
}): ActivitySyncStatus {
  if (params.hasOpenConflict) {
    return 'conflict';
  }
  return params.activitySyncStatus;
}

export function formatConflictCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'conflict needs' : 'conflicts need'} review`;
}

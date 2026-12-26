import type { DatabaseErrorCode } from './database.types';

export class DatabaseError extends Error {
  constructor(
    public readonly code: DatabaseErrorCode,
    message: string,
    public readonly pgCode?: string,
    public readonly constraint?: string,
    public readonly detail?: string,
  ) {
    super(message);
    this.name = 'DatabaseError';
  }
}

interface PgErrorLike {
  code?: string;
  message?: string;
  constraint?: string;
  detail?: string;
}

const PG_CODE_MAP: Record<string, { code: DatabaseErrorCode; label: string }> = {
  '23505': { code: 'UNIQUE_VIOLATION', label: 'A record with this unique value already exists.' },
  '23503': { code: 'FOREIGN_KEY_VIOLATION', label: 'Referenced record does not exist.' },
  '23514': { code: 'CHECK_VIOLATION', label: 'Value violates database constraint.' },
  '23502': { code: 'NOT_NULL_VIOLATION', label: 'Required database field is missing.' },
  '22P02': { code: 'INVALID_INPUT', label: 'Invalid input syntax for database type.' },
  ECONNREFUSED: { code: 'CONNECTION_ERROR', label: 'Unable to connect to PostgreSQL.' },
  ETIMEDOUT: { code: 'CONNECTION_ERROR', label: 'PostgreSQL connection timed out.' },
  '57P01': { code: 'CONNECTION_ERROR', label: 'PostgreSQL connection terminated.' },
};

export function mapDatabaseError(error: unknown): DatabaseError {
  if (error instanceof DatabaseError) {
    return error;
  }

  const pgError = (typeof error === 'object' && error !== null ? error : {}) as PgErrorLike;
  const pgCode = typeof pgError.code === 'string' ? pgError.code : undefined;
  const mapped = pgCode ? PG_CODE_MAP[pgCode] : undefined;

  if (mapped) {
    return new DatabaseError(
      mapped.code,
      mapped.label,
      pgCode,
      pgError.constraint,
      pgError.detail,
    );
  }

  return new DatabaseError(
    'QUERY_ERROR',
    pgError.message ?? 'Unexpected database error.',
    pgCode,
    pgError.constraint,
    pgError.detail,
  );
}

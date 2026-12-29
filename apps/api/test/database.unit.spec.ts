import { DatabaseError, mapDatabaseError } from '../src/database/database.errors';
import { loadMigrations } from '../src/database/migrator';
import { validateApiEnv } from '../src/config/env';
import path from 'node:path';

describe('Database foundation unit tests', () => {
  it('maps PostgreSQL error codes cleanly into DatabaseError', () => {
    expect(mapDatabaseError({ code: '23505', constraint: 'ux_email' }).code).toBe(
      'UNIQUE_VIOLATION',
    );
    expect(mapDatabaseError({ code: '23503', constraint: 'fk_user' }).code).toBe(
      'FOREIGN_KEY_VIOLATION',
    );
    expect(mapDatabaseError({ code: '23514', constraint: 'chk_radius' }).code).toBe(
      'CHECK_VIOLATION',
    );
    expect(mapDatabaseError({ code: '23502' }).code).toBe('NOT_NULL_VIOLATION');
    expect(mapDatabaseError({ code: '22P02' }).code).toBe('INVALID_INPUT');
    expect(mapDatabaseError({ code: 'ECONNREFUSED' }).code).toBe('CONNECTION_ERROR');
    expect(mapDatabaseError(new Error('boom')).code).toBe('QUERY_ERROR');

    const existing = new DatabaseError('CHECK_VIOLATION', 'custom');
    expect(mapDatabaseError(existing)).toBe(existing);
  });

  it('rejects DATABASE_POOL_MIN greater than DATABASE_POOL_MAX', () => {
    expect(() =>
      validateApiEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost:5433/db',
        DATABASE_POOL_MIN: 12,
        DATABASE_POOL_MAX: 5,
      }),
    ).toThrow(/DATABASE_POOL_MIN cannot exceed DATABASE_POOL_MAX/);
  });

  it('loads all paired up/down SQL migrations with SHA-256 checksums', () => {
    const dir = path.resolve(__dirname, '../database/migrations');
    const migrations = loadMigrations(dir);
    expect(migrations.map((m) => m.version)).toEqual(['001', '002', '003', '004', '005', '006', '007']);
    for (const m of migrations) {
      expect(m.checksumSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(m.upSql.length).toBeGreaterThan(20);
      expect(m.downSql.length).toBeGreaterThan(20);
    }
  });
});

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Pool } from 'pg';

export interface MigrationFile {
  version: string;
  name: string;
  upPath: string;
  downPath: string;
  upSql: string;
  downSql: string;
  checksumSha256: string;
}

export interface AppliedMigration {
  version: string;
  name: string;
  checksumSha256: string;
  appliedAtUtc: string;
}

export interface MigrationStatus {
  applied: AppliedMigration[];
  pending: string[];
}

export function defaultMigrationsDir(): string {
  return path.resolve(__dirname, '../../database/migrations');
}

export function loadMigrations(dir = defaultMigrationsDir()): MigrationFile[] {
  const entries = readdirSync(dir);
  const upFiles = entries.filter((f) => f.endsWith('.up.sql')).sort();

  return upFiles.map((upFile) => {
    const base = upFile.replace(/\.up\.sql$/, '');
    const downFile = `${base}.down.sql`;
    if (!entries.includes(downFile)) {
      throw new Error(`Missing rollback migration file: ${downFile}`);
    }
    const separator = base.indexOf('_');
    if (separator === -1) {
      throw new Error(`Invalid migration filename format (expected NNN_name.up.sql): ${upFile}`);
    }
    const version = base.slice(0, separator);
    const name = base.slice(separator + 1);
    const upPath = path.join(dir, upFile);
    const downPath = path.join(dir, downFile);
    const upSql = readFileSync(upPath, 'utf8');
    const downSql = readFileSync(downPath, 'utf8');
    const checksumSha256 = createHash('sha256').update(upSql).digest('hex');

    return { version, name, upPath, downPath, upSql, downSql, checksumSha256 };
  });
}

async function ensureMigrationsTable(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version         TEXT PRIMARY KEY,
      name            TEXT NOT NULL,
      checksum_sha256 TEXT NOT NULL,
      applied_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function fetchApplied(pool: Pool): Promise<AppliedMigration[]> {
  await ensureMigrationsTable(pool);
  const res = await pool.query<{
    version: string;
    name: string;
    checksum_sha256: string;
    applied_at_utc: Date;
  }>(
    `SELECT version, name, checksum_sha256, applied_at_utc
     FROM schema_migrations
     ORDER BY version ASC`,
  );
  return res.rows.map((row) => ({
    version: row.version,
    name: row.name,
    checksumSha256: row.checksum_sha256,
    appliedAtUtc: row.applied_at_utc.toISOString(),
  }));
}

export async function getMigrationStatus(
  pool: Pool,
  dir = defaultMigrationsDir(),
): Promise<MigrationStatus> {
  const migrations = loadMigrations(dir);
  const applied = await fetchApplied(pool);
  const appliedSet = new Set(applied.map((m) => m.version));
  const pending = migrations.filter((m) => !appliedSet.has(m.version)).map((m) => `${m.version}_${m.name}`);
  return { applied, pending };
}

export async function runMigrationsUp(
  pool: Pool,
  dir = defaultMigrationsDir(),
): Promise<string[]> {
  const migrations = loadMigrations(dir);
  const applied = await fetchApplied(pool);
  const appliedMap = new Map(applied.map((m) => [m.version, m]));
  const executed: string[] = [];

  for (const migration of migrations) {
    const existing = appliedMap.get(migration.version);
    if (existing) {
      if (existing.checksumSha256 !== migration.checksumSha256) {
        throw new Error(
          `Migration checksum mismatch for ${migration.version}_${migration.name}: applied file was modified.`,
        );
      }
      continue;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(migration.upSql);
      await client.query(
        `INSERT INTO schema_migrations (version, name, checksum_sha256)
         VALUES ($1, $2, $3)`,
        [migration.version, migration.name, migration.checksumSha256],
      );
      await client.query('COMMIT');
      executed.push(`${migration.version}_${migration.name}`);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  return executed;
}

export async function runMigrationsDown(
  pool: Pool,
  steps = 1,
  dir = defaultMigrationsDir(),
): Promise<string[]> {
  if (steps < 1) {
    return [];
  }
  const migrations = loadMigrations(dir);
  const byVersion = new Map(migrations.map((m) => [m.version, m]));
  const applied = await fetchApplied(pool);
  const targets = applied.slice(-steps).reverse();
  const rolledBack: string[] = [];

  for (const entry of targets) {
    const migration = byVersion.get(entry.version);
    if (!migration) {
      throw new Error(`Cannot rollback ${entry.version}_${entry.name}: migration file not found.`);
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(migration.downSql);
      await client.query(`DELETE FROM schema_migrations WHERE version = $1`, [entry.version]);
      await client.query('COMMIT');
      rolledBack.push(`${migration.version}_${migration.name}`);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  return rolledBack;
}

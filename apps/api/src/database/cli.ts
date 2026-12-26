import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { getMigrationStatus, runMigrationsDown, runMigrationsUp } from './migrator';

function loadLocalEnvFile(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env.local'),
    path.resolve(process.cwd(), '.env'),
  ];
  for (const filePath of candidates) {
    if (!existsSync(filePath)) continue;
    const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const value = trimmed.slice(eq + 1).trim();
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  }
}

async function main(): Promise<void> {
  loadLocalEnvFile();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL must be set in environment or apps/api/.env');
  }

  const command = process.argv[2] ?? 'status';
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : false,
  });

  try {
    if (command === 'up') {
      const executed = await runMigrationsUp(pool);
      console.log(
        executed.length > 0
          ? `Applied migrations: ${executed.join(', ')}`
          : 'Database is already up to date.',
      );
      return;
    }

    if (command === 'down') {
      const stepsArg = Number(process.argv[3] ?? '1');
      const steps = Number.isInteger(stepsArg) && stepsArg >= 1 ? stepsArg : 1;
      const rolledBack = await runMigrationsDown(pool, steps);
      console.log(
        rolledBack.length > 0
          ? `Rolled back migrations: ${rolledBack.join(', ')}`
          : 'No applied migrations to roll back.',
      );
      return;
    }

    if (command === 'status') {
      const status = await getMigrationStatus(pool);
      console.log(JSON.stringify(status, null, 2));
      return;
    }

    throw new Error(`Unknown migration command "${command}". Expected: up | down [steps] | status`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

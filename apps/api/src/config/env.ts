import { z } from 'zod';

export const DEV_ONLY_JWT_SECRET = 'dev-only-insecure-jwt-secret-change-before-production-0000';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  CORS_ORIGINS: z.string().default('http://localhost:8081,http://localhost:3000'),
  RATE_LIMIT_TTL_MS: z.coerce.number().int().positive().default(60000),
  RATE_LIMIT_LIMIT: z.coerce.number().int().positive().default(100),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL must be configured via environment'),
  DATABASE_POOL_MIN: z.coerce.number().int().min(0).max(50).default(1),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30000),
  DATABASE_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(500).default(5000),
  DATABASE_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(500).default(10000),
  DATABASE_SSL: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
  REDIS_HOST: z.string().min(1).default('127.0.0.1'),
  REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6379),
  REDIS_PASSWORD: z.string().optional(),
  FIREBASE_PROJECT_ID: z.string().default(''),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().default(''),
  GOOGLE_APPLICATION_CREDENTIALS: z.string().default(''),
  FIREBASE_CHECK_REVOKED: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value !== 'false'),
  FIREBASE_AUTH_EMULATOR_HOST: z.string().default(''),
  JWT_ACCESS_SECRET: z.string().min(32).default(DEV_ONLY_JWT_SECRET),
  JWT_ISSUER: z.string().min(1).default('lft-strava-api'),
  JWT_AUDIENCE: z.string().min(1).default('lft-strava-mobile'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  EMAIL_VERIFY_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(120).default(30),
  EMAIL_PROVIDER: z.enum(['console', 'noop']).default('console'),
  GOOGLE_OAUTH_CLIENT_IDS: z.string().default(''),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().default(''),
  APPLE_OAUTH_CLIENT_IDS: z.string().default(''),
  APPLE_OAUTH_TEAM_ID: z.string().default(''),
  APPLE_OAUTH_KEY_ID: z.string().default(''),
  APPLE_OAUTH_PRIVATE_KEY: z.string().default(''),
});

export type ApiEnvConfig = z.infer<typeof envSchema>;

export function validateApiEnv(raw: Record<string, unknown>): ApiEnvConfig {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid API environment configuration: ${issues}`);
  }
  if (parsed.data.DATABASE_POOL_MIN > parsed.data.DATABASE_POOL_MAX) {
    throw new Error(
      'Invalid API environment configuration: DATABASE_POOL_MIN cannot exceed DATABASE_POOL_MAX',
    );
  }
  if (
    (parsed.data.NODE_ENV === 'staging' || parsed.data.NODE_ENV === 'production') &&
    !parsed.data.FIREBASE_PROJECT_ID.trim()
  ) {
    throw new Error(
      'Invalid API environment configuration: FIREBASE_PROJECT_ID must be set in staging/production',
    );
  }
  return parsed.data;
}

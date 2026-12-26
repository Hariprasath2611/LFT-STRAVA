import { z } from 'zod';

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
  return parsed.data;
}

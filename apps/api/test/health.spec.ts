import { BadRequestException, type ArgumentsHost } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DependencyCheckResult } from '@lft-strava/shared';
import type { Response } from 'express';
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter';
import { validateApiEnv } from '../src/config/env';
import { HealthController } from '../src/modules/health/health.controller';
import { ReadinessService } from '../src/modules/health/readiness.service';
import type { DatabaseService } from '../src/database/database.service';

class StubReadinessService extends ReadinessService {
  constructor(
    private readonly pgResult: DependencyCheckResult,
    private readonly redisResult: DependencyCheckResult,
  ) {
    super(new ConfigService(), {} as DatabaseService);
  }

  protected override async checkPostgres(): Promise<DependencyCheckResult> {
    return this.pgResult;
  }

  protected override async checkRedis(): Promise<DependencyCheckResult> {
    return this.redisResult;
  }
}

function createMockResponse(): {
  res: Response;
  statusCode: number;
  payload: unknown;
} {
  const holder = { statusCode: 0, payload: undefined as unknown };
  const res = {
    status(code: number) {
      holder.statusCode = code;
      return this;
    },
    json(body: unknown) {
      holder.payload = body;
      return this;
    },
  } as unknown as Response;
  return {
    res,
    get statusCode() {
      return holder.statusCode;
    },
    get payload() {
      return holder.payload;
    },
  };
}

describe('API foundation — health, readiness, env & errors', () => {
  it('returns liveness metadata from GET /health', () => {
    const controller = new HealthController(
      new StubReadinessService({ status: 'ok' }, { status: 'ok' }),
    );
    const result = controller.getHealth();
    expect(result.status).toBe('ok');
    expect(result.service).toBe('lft-strava-api');
    expect(typeof result.uptimeSeconds).toBe('number');
  });

  it('returns 200 on /ready when postgres and redis are healthy', async () => {
    const controller = new HealthController(
      new StubReadinessService(
        { status: 'ok', message: 'PostGIS 3.5' },
        { status: 'ok' },
      ),
    );
    const mock = createMockResponse();
    await controller.getReadiness(mock.res);
    expect(mock.statusCode).toBe(200);
    expect((mock.payload as { status: string }).status).toBe('ok');
  });

  it('returns 503 on /ready when any dependency fails', async () => {
    const controller = new HealthController(
      new StubReadinessService(
        { status: 'error', message: 'ECONNREFUSED' },
        { status: 'ok' },
      ),
    );
    const mock = createMockResponse();
    await controller.getReadiness(mock.res);
    expect(mock.statusCode).toBe(503);
    expect((mock.payload as { status: string }).status).toBe('degraded');
  });

  it('validates environment variables and rejects invalid port', () => {
    const valid = validateApiEnv({
      DATABASE_URL: 'postgresql://user:pass@localhost:5433/db',
    });
    expect(valid.API_PORT).toBe(3000);
    expect(valid.DATABASE_POOL_MAX).toBe(10);
    expect(() =>
      validateApiEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost:5433/db',
        API_PORT: 'not-a-port',
      }),
    ).toThrow(/Invalid API environment configuration/);
    expect(() => validateApiEnv({})).toThrow(/DATABASE_URL/);
  });

  it('formats HttpException into the shared ApiErrorResponse envelope', () => {
    const filter = new GlobalExceptionFilter();
    const mock = createMockResponse();
    const host = {
      switchToHttp: () => ({
        getResponse: () => mock.res,
        getRequest: () => ({ headers: { 'x-request-id': 'req-123' } }),
      }),
    } as unknown as ArgumentsHost;

    filter.catch(new BadRequestException(['email must be an email']), host);
    expect(mock.statusCode).toBe(400);
    expect(mock.payload).toMatchObject({
      error: {
        message: 'Request validation failed.',
        details: [{ issue: 'email must be an email' }],
        requestId: 'req-123',
      },
    });
  });
});

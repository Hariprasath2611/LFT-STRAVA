import { validateWorkerEnv } from '../src/config/env';
import { buildHealthPayload, buildReadinessPayload } from '../src/health-server';
import { ACTIVE_FOUNDATION_QUEUES, WORKER_QUEUES } from '../src/queues/registry';

describe('Worker foundation', () => {
  it('validates environment config and rejects invalid health port', () => {
    expect(validateWorkerEnv({}).WORKER_HEALTH_PORT).toBe(3001);
    expect(() => validateWorkerEnv({ WORKER_HEALTH_PORT: '99999' })).toThrow(
      /Invalid worker environment configuration/,
    );
  });

  it('registers only the internal connectivity queue as active in Milestone 01', () => {
    expect(ACTIVE_FOUNDATION_QUEUES).toEqual([WORKER_QUEUES.SYSTEM_CONNECTIVITY]);
    expect(WORKER_QUEUES.ACTIVITY_PROCESSING).toBe('activity-processing');
  });

  it('builds liveness and readiness payloads honestly', async () => {
    const health = buildHealthPayload();
    expect(health.status).toBe('ok');
    expect(health.service).toBe('lft-strava-worker');

    const ready = await buildReadinessPayload(async () => ({ status: 'ok', latencyMs: 2 }));
    expect(ready.httpStatus).toBe(200);
    expect(ready.body.status).toBe('ok');

    const degraded = await buildReadinessPayload(async () => ({
      status: 'error',
      message: 'ECONNREFUSED',
    }));
    expect(degraded.httpStatus).toBe(503);
    expect(degraded.body.status).toBe('degraded');
  });
});

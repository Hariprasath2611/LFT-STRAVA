import http, { type Server } from 'node:http';
import type { DependencyCheckResult, HealthResponse, ReadinessResponse } from '@lft-strava/shared';

export function buildHealthPayload(): HealthResponse {
  return {
    status: 'ok',
    service: 'lft-strava-worker',
    version: '0.1.0',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}

export async function buildReadinessPayload(
  checkRedis: () => Promise<DependencyCheckResult>,
): Promise<{ httpStatus: number; body: ReadinessResponse }> {
  const redis = await checkRedis();
  const isOk = redis.status === 'ok';
  return {
    httpStatus: isOk ? 200 : 503,
    body: {
      status: isOk ? 'ok' : 'degraded',
      service: 'lft-strava-worker',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
      dependencies: { redis },
    },
  };
}

export function createHealthServer(
  checkRedis: () => Promise<DependencyCheckResult>,
): Server {
  return http.createServer((req, res) => {
    const url = req.url ?? '/';
    res.setHeader('Content-Type', 'application/json');

    if (url === '/health') {
      res.statusCode = 200;
      res.end(JSON.stringify(buildHealthPayload()));
      return;
    }

    if (url === '/ready') {
      void buildReadinessPayload(checkRedis)
        .then(({ httpStatus, body }) => {
          res.statusCode = httpStatus;
          res.end(JSON.stringify(body));
        })
        .catch(() => {
          res.statusCode = 503;
          res.end(JSON.stringify({ status: 'error', service: 'lft-strava-worker' }));
        });
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } }));
  });
}

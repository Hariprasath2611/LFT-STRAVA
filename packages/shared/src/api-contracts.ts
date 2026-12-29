/**
 * Common API response, pagination, and error contracts shared across API, worker, and mobile.
 */

export interface ApiErrorDetail {
  field?: string;
  issue: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: ApiErrorDetail[];
  data?: Record<string, unknown>;
  requestId: string;
  timestamp: string;
}

export interface ApiErrorResponse {
  error: ApiErrorBody;
}

export interface ApiSuccessResponse<T> {
  data: T;
  requestId?: string;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export type ServiceHealthStatus = 'ok' | 'degraded' | 'error';

export interface DependencyCheckResult {
  status: ServiceHealthStatus;
  latencyMs?: number;
  message?: string;
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface ReadinessResponse {
  status: ServiceHealthStatus;
  service: string;
  version: string;
  timestamp: string;
  dependencies: Record<string, DependencyCheckResult>;
}

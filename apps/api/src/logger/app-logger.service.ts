import { Injectable, type LoggerService } from '@nestjs/common';

const REDACTED_KEYS = new Set([
  'password',
  'newpassword',
  'currentpassword',
  'passwordhash',
  'password_hash',
  'token',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'resettoken',
  'verificationtoken',
  'tokenhash',
  'token_hash',
  'authorization',
  'authorizationcode',
  'codeverifier',
  'nonce',
  'secret',
  'clientsecret',
  'privatekey',
  'cookie',
]);

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    clean[key] = REDACTED_KEYS.has(key.toLowerCase()) ? '[REDACTED]' : value;
  }
  return clean;
}

@Injectable()
export class AppLoggerService implements LoggerService {
  private readonly service = 'lft-strava-api';

  log(message: unknown, context?: string): void {
    this.emit('info', message, context);
  }

  error(message: unknown, trace?: string, context?: string): void {
    this.emit('error', message, context, trace ? { trace } : undefined);
  }

  warn(message: unknown, context?: string): void {
    this.emit('warn', message, context);
  }

  debug(message: unknown, context?: string): void {
    this.emit('debug', message, context);
  }

  verbose(message: unknown, context?: string): void {
    this.emit('debug', message, context);
  }

  info(message: string, meta?: Record<string, unknown>, context?: string): void {
    this.emit('info', message, context, meta);
  }

  private emit(
    level: 'debug' | 'info' | 'warn' | 'error',
    message: unknown,
    context?: string,
    meta?: Record<string, unknown>,
  ): void {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      service: this.service,
      context: context ?? 'App',
      message: typeof message === 'string' ? message : JSON.stringify(message),
      ...(meta ? { meta: sanitizeMeta(meta) } : {}),
    };
    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  }
}

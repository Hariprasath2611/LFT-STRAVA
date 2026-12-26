import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ApiEnvConfig } from '../../../config/env';
import { AppLoggerService } from '../../../logger/app-logger.service';

export interface EmailMessage {
  to: string;
  template: 'email_verification' | 'password_reset';
  expiresAtUtc: Date;
  actionToken: string;
}

export interface EmailSenderAdapter {
  sendVerificationEmail(to: string, actionToken: string, expiresAtUtc: Date): Promise<void>;
  sendPasswordResetEmail(to: string, actionToken: string, expiresAtUtc: Date): Promise<void>;
}

export const EMAIL_SENDER_ADAPTER = Symbol('EMAIL_SENDER_ADAPTER');

function redactEmailDomain(email: string): string {
  const atIndex = email.indexOf('@');
  if (atIndex < 0) return 'unknown';
  return `***@${email.slice(atIndex + 1)}`;
}

/**
 * Provider-independent email adapter for local development and tests.
 * Never logs plaintext passwords or raw action tokens in staging/production.
 */
@Injectable()
export class DefaultEmailSenderAdapter implements EmailSenderAdapter {
  private readonly mode: 'console' | 'noop';
  private readonly nodeEnv: string;

  constructor(
    config: ConfigService<ApiEnvConfig, true>,
    private readonly logger: AppLoggerService,
  ) {
    this.mode = config.get('EMAIL_PROVIDER', { infer: true });
    this.nodeEnv = config.get('NODE_ENV', { infer: true });
  }

  async sendVerificationEmail(to: string, _actionToken: string, expiresAtUtc: Date): Promise<void> {
    this.dispatch({ to, template: 'email_verification', expiresAtUtc, actionToken: _actionToken });
  }

  async sendPasswordResetEmail(to: string, _actionToken: string, expiresAtUtc: Date): Promise<void> {
    this.dispatch({ to, template: 'password_reset', expiresAtUtc, actionToken: _actionToken });
  }

  private dispatch(message: EmailMessage): void {
    if (this.mode === 'noop') {
      return;
    }
    this.logger.info(
      'Auth email dispatched via console adapter (configure transactional provider for production)',
      {
        recipient: redactEmailDomain(message.to),
        template: message.template,
        expiresAtUtc: message.expiresAtUtc.toISOString(),
        environment: this.nodeEnv,
      },
      'EmailSender',
    );
  }
}

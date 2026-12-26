import 'reflect-metadata';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';
import type { ApiEnvConfig } from './config/env';
import { AppLoggerService } from './logger/app-logger.service';

async function bootstrap(): Promise<void> {
  const logger = new AppLoggerService();
  const app = await NestFactory.create(AppModule, { logger });

  const config = app.get(ConfigService<ApiEnvConfig, true>);
  const port = config.get('API_PORT', { infer: true });
  const corsOrigins = config
    .get('CORS_ORIGINS', { infer: true })
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(requestIdMiddleware);
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  app.setGlobalPrefix('api');
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.enableShutdownHooks();

  await app.listen(port);
  logger.info('LFT-STRAVA API foundation started', { port, apiVersion: 'v1' }, 'Bootstrap');
}

void bootstrap();

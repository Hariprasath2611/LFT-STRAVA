import { Controller, Get, Res } from '@nestjs/common';
import type { HealthResponse } from '@lft-strava/shared';
import type { Response } from 'express';
import { ReadinessService } from './readiness.service';

@Controller()
export class HealthController {
  constructor(private readonly readiness: ReadinessService) {}

  @Get('health')
  getHealth(): HealthResponse {
    return {
      status: 'ok',
      service: 'lft-strava-api',
      version: '0.1.0',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  async getReadiness(@Res() res: Response): Promise<void> {
    const result = await this.readiness.checkReadiness();
    res.status(result.httpStatus).json(result.body);
  }
}

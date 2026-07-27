import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { HEALTH_OPTIONS, type HealthModuleOptions } from './health.options';
import { AppLifecycle } from './lifecycle.service';
import { HealthRegistry } from './health.registry';
import { HealthResponseDto, LivenessResponseDto } from './health.dto';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly registry: HealthRegistry,
    private readonly lifecycle: AppLifecycle,
    @Inject(HEALTH_OPTIONS) private readonly options: HealthModuleOptions,
  ) {}

  @Get('live')
  @ApiOperation({
    summary: 'Liveness — is the process itself working?',
    description:
      'Always 200 while the event loop is responsive. Never touches MongoDB or Redis: a failing ' +
      'liveness probe tells the orchestrator to restart the container, and a dependency being ' +
      'down is not a reason to restart a perfectly healthy service.',
  })
  @ApiOkResponse({ type: LivenessResponseDto })
  live(): LivenessResponseDto {
    return {
      status: 'ok',
      service: this.options.serviceName,
      uptimeSeconds: Math.round(process.uptime()),
    };
  }

  @Get('ready')
  @ApiOperation({
    summary: 'Readiness — should this instance receive traffic?',
    description:
      'Returns 200 only while every dependency answers **and** the process is not shutting down. ' +
      'Goes 503 the moment SIGTERM arrives, so traffic is drained away before the server closes.',
  })
  @ApiOkResponse({ type: HealthResponseDto })
  @ApiServiceUnavailableResponse({ type: HealthResponseDto })
  async ready(
    @Res({ passthrough: true }) res: Response,
  ): Promise<HealthResponseDto> {
    const body = await this.describe();
    const ready = this.lifecycle.isReady && body.status === 'ok';

    res.status(ready ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return body;
  }

  @Get()
  @ApiOperation({
    summary: 'Full health roll-up',
    description:
      'Readiness plus the per-dependency detail behind it — the endpoint to open when something ' +
      'is wrong and you want to know which dependency it is.',
  })
  @ApiOkResponse({ type: HealthResponseDto })
  @ApiServiceUnavailableResponse({ type: HealthResponseDto })
  async check(
    @Res({ passthrough: true }) res: Response,
  ): Promise<HealthResponseDto> {
    return this.ready(res);
  }

  private async describe(): Promise<HealthResponseDto> {
    const checks = await this.registry.runAll();
    const dependenciesOk = Object.values(checks).every(
      (status) => status === 'ok',
    );

    return {
      status: this.lifecycle.isReady && dependenciesOk ? 'ok' : 'degraded',
      state: this.lifecycle.current,
      service: this.options.serviceName,
      uptimeSeconds: Math.round(process.uptime()),
      checks,
    };
  }
}

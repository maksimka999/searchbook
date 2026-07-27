import { ApiProperty } from '@nestjs/swagger';
import type { CheckStatus } from './health.registry';
import type { LifecycleState } from './lifecycle.service';

export class LivenessResponseDto {
  @ApiProperty({ enum: ['ok'], example: 'ok' })
  status!: 'ok';

  @ApiProperty({ example: 'service-a' })
  service!: string;

  @ApiProperty({
    example: 42,
    description: 'Seconds since the process started',
  })
  uptimeSeconds!: number;
}

export class HealthResponseDto {
  @ApiProperty({ enum: ['ok', 'degraded'], example: 'ok' })
  status!: 'ok' | 'degraded';

  @ApiProperty({
    enum: ['live', 'draining'],
    example: 'live',
    description:
      '`draining` once SIGTERM has been received — readiness is off but requests in flight still complete',
  })
  state!: LifecycleState;

  @ApiProperty({ example: 'service-a' })
  service!: string;

  @ApiProperty({
    example: 42,
    description: 'Seconds since the process started',
  })
  uptimeSeconds!: number;

  @ApiProperty({
    description: 'Per-dependency probe results',
    example: { mongo: 'ok', redis: 'ok' },
    additionalProperties: { type: 'string', enum: ['ok', 'fail'] },
  })
  checks!: Record<string, CheckStatus>;
}

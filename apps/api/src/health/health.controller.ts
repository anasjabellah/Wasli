import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { assertReady, HealthService } from './health.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @SkipThrottle()
  @ApiOkResponse({ description: 'The API process is running' })
  live() {
    return this.health.live();
  }

  @Get('ready')
  @SkipThrottle()
  @ApiOkResponse({ description: 'Required database and Redis checks passed' })
  @ApiServiceUnavailableResponse({ description: 'A required dependency is unavailable' })
  async ready() {
    return assertReady(await this.health.ready());
  }
}

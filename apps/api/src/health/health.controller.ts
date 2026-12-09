import { Controller, Get } from '@nestjs/common';

/**
 * Liveness endpoint. The Lambda Web Adapter polls it (AWS_LWA_READINESS_CHECK_PATH)
 * during cold start before forwarding traffic, so it must not touch the database.
 */
@Controller('health')
export class HealthController {
  @Get()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}

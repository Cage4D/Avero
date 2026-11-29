import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { RateLimitPolicy } from '../../src/common/enums/rate-limits.js';
import { RateLimit } from '../../src/common/security/index.js';

export const RATE_LIMIT_PROBE_PATH = 'rate-limit-probe';

/** Test-only route on a fail-closed policy (E-12's), for Q-RL-03. */
@Controller(RATE_LIMIT_PROBE_PATH)
export class RateLimitProbeController {
    @Post('closed')
    @HttpCode(200)
    @RateLimit(RateLimitPolicy.ADMIN_LOGIN)
    closed(@Body() body: unknown) {
        return { received: typeof body };
    }
}

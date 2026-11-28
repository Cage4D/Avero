import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppException } from '../../../common/errors/app.exception.js';
import { SERVICE_UNAVAILABLE_MESSAGE } from '../../../common/errors/error-map.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    DependencyStatus,
    HealthStatus,
    POSTGRES_PROBE,
    UNKNOWN_VERSION,
} from '../../../common/enums/health.js';
import { ReadinessService } from '../../../common/observability/readiness.service.js';
import { HealthResponseDto } from './dto/index.js';

/**
 * S-22: pings the database (`SELECT 1`, 1 s timeout) through the shared
 * readiness probe and reports the build version. Degraded → 503 with the
 * same payload in the error envelope's `details`.
 */
@Injectable()
export class HealthService {
    private readonly version: string;

    constructor(
        private readonly readiness: ReadinessService,
        config: ConfigService,
    ) {
        this.version =
            config.get<string>('APP_VERSION') ??
            config.get<string>('VERCEL_GIT_COMMIT_SHA') ??
            UNKNOWN_VERSION;
    }

    async check(): Promise<HealthResponseDto> {
        const database = await this.readiness.run(POSTGRES_PROBE);
        const healthy = database === DependencyStatus.OK;
        const report: HealthResponseDto = {
            status: healthy ? HealthStatus.OK : HealthStatus.DEGRADED,
            checks: { database },
            version: this.version,
            time: new Date().toISOString(),
        };
        if (!healthy) {
            throw new AppException(
                ErrorCode.SERVICE_UNAVAILABLE,
                SERVICE_UNAVAILABLE_MESSAGE,
                { ...report },
            );
        }
        return report;
    }
}

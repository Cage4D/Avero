import { Global, Module } from '@nestjs/common';
import { LogHasher } from './log-hasher.js';
import { ObservabilityLoggerModule } from './logger.module.js';
import { MetricsService } from './metrics.service.js';
import { ReadinessService } from './readiness.service.js';

@Global()
@Module({
    imports: [ObservabilityLoggerModule],
    providers: [MetricsService, ReadinessService, LogHasher],
    exports: [MetricsService, ReadinessService, LogHasher],
})
export class ObservabilityModule {}

import { Global, Module } from '@nestjs/common';
import { ObservabilityLoggerModule } from './logger.module.js';
import { MetricsService } from './metrics.service.js';
import { ReadinessService } from './readiness.service.js';

@Global()
@Module({
    imports: [ObservabilityLoggerModule],
    providers: [MetricsService, ReadinessService],
    exports: [MetricsService, ReadinessService],
})
export class ObservabilityModule {}

import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { pinoHttp } from 'pino-http';
import { ACCESS_LOG } from '../enums/observability.js';
import { pinoHttpOptions } from './logger.options.js';
import { LogHasher } from './log-hasher.js';
import { ObservabilityLoggerModule } from './logger.module.js';
import { MetricsService } from './metrics.service.js';
import { ReadinessService } from './readiness.service.js';

@Global()
@Module({
    imports: [ObservabilityLoggerModule],
    providers: [
        MetricsService,
        ReadinessService,
        LogHasher,
        {
            provide: ACCESS_LOG,
            inject: [ConfigService],
            useFactory: (config: ConfigService) =>
                pinoHttp(pinoHttpOptions(config)),
        },
    ],
    exports: [MetricsService, ReadinessService, LogHasher, ACCESS_LOG],
})
export class ObservabilityModule {}

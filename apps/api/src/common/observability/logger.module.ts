import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { pinoHttpOptions } from './logger.options.js';

@Module({
    imports: [
        LoggerModule.forRootAsync({
            inject: [ConfigService],
            // The access log is mounted by `configureApp` ahead of the body
            // parser (ACCESS_LOG); nestjs-pino reuses its `req.log`, so
            // request-scoped lines still carry `requestId`.
            useFactory: (config: ConfigService) => ({
                pinoHttp: pinoHttpOptions(config),
                useExisting: true,
            }),
        }),
    ],
})
export class ObservabilityLoggerModule {}

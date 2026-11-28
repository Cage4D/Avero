import { stopTracing } from './instrument.js';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule } from '@nestjs/swagger';
import { Logger as NestLogger } from '@nestjs/common';
import { Logger as PinoLogger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import {
    API_PREFIX,
    DOCS_PATH,
    documentOptions,
    swaggerConfig,
} from './openapi.js';
import { METRICS_PATH, READY_PATH } from './common/enums/observability.js';
import {
    closeServer,
    createAdminServer,
    listenServer,
} from './common/observability/admin-server.js';
import { MetricsService } from './common/observability/metrics.service.js';
import { ReadinessService } from './common/observability/readiness.service.js';

const bootstrapLogger = new NestLogger('Bootstrap');

async function bootstrap() {
    const app = await NestFactory.create<NestExpressApplication>(AppModule, {
        bufferLogs: true,
    });
    const logger = app.get(PinoLogger);
    app.useLogger(logger);

    const config = app.get(ConfigService);
    configureApp(app);

    const document = SwaggerModule.createDocument(
        app,
        swaggerConfig,
        documentOptions,
    );
    // Vercel's file tracing cannot follow the assets @nestjs/swagger reads from
    // node_modules, so the build copies them next to src/ (scripts/copy-swagger-ui.mjs).
    const swaggerUiPath = join(__dirname, '..', 'swagger-ui');
    SwaggerModule.setup(DOCS_PATH, app, document, {
        customSwaggerUiPath: existsSync(swaggerUiPath)
            ? swaggerUiPath
            : undefined,
    });

    const port = config.getOrThrow<number>('PORT');
    const adminPort = config.get<number>('ADMIN_PORT');

    let adminServer: ReturnType<typeof createAdminServer> | undefined;
    if (adminPort !== undefined) {
        adminServer = createAdminServer(
            app.get(MetricsService),
            app.get(ReadinessService),
        );
        await listenServer(adminServer, adminPort);
    }
    await app.listen(port);

    let shuttingDown = false;
    const shutdown = (signal: string) => {
        if (shuttingDown) return;
        shuttingDown = true;
        logger.log(`Received ${signal}, shutting down gracefully`, 'Bootstrap');
        void Promise.allSettled([
            app.close(),
            adminServer ? closeServer(adminServer) : undefined,
            stopTracing(),
        ]).finally(() => process.exit(0));
    };

    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('SIGTERM', () => shutdown('SIGTERM'));

    const url = await app.getUrl();
    logger.log(`API running on ${url}/${API_PREFIX}`, 'Bootstrap');
    logger.log(`Swagger docs at ${url}/${DOCS_PATH}`, 'Bootstrap');
    if (adminServer) {
        logger.log(
            `Metrics at http://localhost:${adminPort}${METRICS_PATH}`,
            'Bootstrap',
        );
        logger.log(
            `Readiness at http://localhost:${adminPort}${READY_PATH}`,
            'Bootstrap',
        );
    }
}

void bootstrap().catch((err: unknown) => {
    bootstrapLogger.error('Failed to start application', err);
    void stopTracing().finally(() => process.exit(1));
});

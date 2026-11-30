import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import type { HttpLogger } from 'pino-http';
import { API_PREFIX } from './openapi.js';
import {
    AUTHORIZATION_HEADER,
    CONTENT_TYPE_HEADER,
    REQUEST_ID_HEADER,
} from './common/enums/observability.js';
import { RATE_LIMIT_RESPONSE_HEADERS } from './common/enums/rate-limits.js';
import { JSON_BODY_LIMIT } from './common/enums/http.js';
import { requestIdMiddleware } from './common/observability/request-id.js';
import { traceFlushMiddleware } from './common/observability/trace-flush.middleware.js';
import { ACCESS_LOG } from './common/enums/observability.js';
import { createMetricsMiddleware } from './common/observability/metrics.middleware.js';
import { MetricsService } from './common/observability/metrics.service.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { validationException } from './common/errors/validation.js';
import { CacheHeadersInterceptor } from './common/interceptors/cache-headers.interceptor.js';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';

export const configureApp = (app: NestExpressApplication): void => {
    const config = app.get(ConfigService);
    const metrics = app.get(MetricsService);

    app.use(helmet());
    // Request id, metrics and the access log run before the body parser, so a
    // request it rejects (413, malformed JSON) still gets all three (Q-OB-01).
    app.use(requestIdMiddleware);
    app.use(traceFlushMiddleware);
    app.use(createMetricsMiddleware(metrics));
    app.use(app.get<HttpLogger>(ACCESS_LOG));
    // Express's default is 100 KB, below the 200 KB TipTap cap (Q-IV-12).
    app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
    // Only cache classes send ETags (CacheHeadersInterceptor); Express's body-hash tags would vary with the envelope timestamp.
    app.set('etag', false);
    app.setGlobalPrefix(API_PREFIX);

    app.enableCors({
        origin: config.getOrThrow<string[]>('CORS_ORIGINS'),
        credentials: true,
        methods: ['GET', 'POST', 'PATCH', 'DELETE'],
        allowedHeaders: [
            AUTHORIZATION_HEADER,
            CONTENT_TYPE_HEADER,
            REQUEST_ID_HEADER,
        ],
        exposedHeaders: [REQUEST_ID_HEADER, ...RATE_LIMIT_RESPONSE_HEADERS],
    });

    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            transform: true,
            forbidNonWhitelisted: true,
            exceptionFactory: validationException,
        }),
    );

    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(
        new CacheHeadersInterceptor(app.get(Reflector)),
        new ResponseInterceptor(),
    );
};

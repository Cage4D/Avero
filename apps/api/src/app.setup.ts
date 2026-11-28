import { HttpStatus, INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { API_PREFIX } from './openapi.js';
import {
    AUTHORIZATION_HEADER,
    CONTENT_TYPE_HEADER,
    REQUEST_ID_HEADER,
} from './common/enums/observability.js';
import { requestIdMiddleware } from './common/observability/request-id.js';
import { createMetricsMiddleware } from './common/observability/metrics.middleware.js';
import { MetricsService } from './common/observability/metrics.service.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';

export const configureApp = (app: INestApplication): void => {
    const config = app.get(ConfigService);
    const metrics = app.get(MetricsService);

    app.use(helmet());
    app.use(requestIdMiddleware);
    app.use(createMetricsMiddleware(metrics));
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
        exposedHeaders: [REQUEST_ID_HEADER],
    });

    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            transform: true,
            forbidNonWhitelisted: true,
            errorHttpStatusCode: HttpStatus.BAD_REQUEST,
        }),
    );

    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
};

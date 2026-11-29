import { DocumentBuilder, SwaggerDocumentOptions } from '@nestjs/swagger';
import { ApiErrorDto } from './common/dto/index.js';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './common/enums/auth.js';

export const API_PREFIX = 'api/v1';

export const DOCS_PATH = `${API_PREFIX}/docs`;

export const swaggerConfig = new DocumentBuilder()
    .setTitle('AVERO API')
    .setDescription('Public and admin API for the AVERO website')
    .setVersion('1.0.0')
    // Admin sessions use cookies (I-02); bearer stays for tooling (R-10).
    .addCookieAuth(
        ACCESS_COOKIE,
        { type: 'apiKey', in: 'cookie' },
        ACCESS_COOKIE,
    )
    .addCookieAuth(
        REFRESH_COOKIE,
        { type: 'apiKey', in: 'cookie' },
        REFRESH_COOKIE,
    )
    .addBearerAuth()
    .build();

export const documentOptions: SwaggerDocumentOptions = {
    extraModels: [ApiErrorDto],
};

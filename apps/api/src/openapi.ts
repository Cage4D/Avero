import { DocumentBuilder, SwaggerDocumentOptions } from '@nestjs/swagger';
import { ApiErrorDto } from './common/dto/index.js';

export const API_PREFIX = 'api/v1';

export const DOCS_PATH = `${API_PREFIX}/docs`;

export const swaggerConfig = new DocumentBuilder()
    .setTitle('AVERO API')
    .setDescription('Public and admin API for the AVERO website')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

export const documentOptions: SwaggerDocumentOptions = {
    extraModels: [ApiErrorDto],
};

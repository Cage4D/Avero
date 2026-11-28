import { applyDecorators, HttpStatus } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { ApiErrorDto } from '../dto/api-error.dto.js';
import { ERROR_STATUS, ErrorCode } from '../enums/error-codes.js';

/** Documents a route's error responses: one entry per status, listing the codes it can carry. */
export const ApiErrors = (...codes: ErrorCode[]) => {
    const byStatus = new Map<HttpStatus, ErrorCode[]>();
    for (const code of codes) {
        const status = ERROR_STATUS[code];
        byStatus.set(status, [...(byStatus.get(status) ?? []), code]);
    }
    return applyDecorators(
        ApiExtraModels(ApiErrorDto),
        ...[...byStatus].map(([status, list]) =>
            ApiResponse({
                status,
                description: list.join(' | '),
                schema: { $ref: getSchemaPath(ApiErrorDto) },
            }),
        ),
    );
};

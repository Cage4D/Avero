import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ErrorCode } from '../enums/error-codes.js';

export class ApiErrorBodyDto {
    @ApiProperty({ enum: ErrorCode, enumName: 'ErrorCode' })
    code!: ErrorCode;

    @ApiProperty({ description: 'Human-readable; clients branch on `code`.' })
    message!: string;

    @ApiPropertyOptional({
        type: 'object',
        additionalProperties: true,
        description:
            'Code-specific context. VALIDATION_FAILED: `{ fields: [{ path, rule, message }] }`.',
    })
    details?: Record<string, unknown>;
}

/** Body of every error response (Phase 4 §1). */
export class ApiErrorDto {
    @ApiProperty({ type: ApiErrorBodyDto })
    error!: ApiErrorBodyDto;
}

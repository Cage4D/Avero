import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { IsString, MaxLength } from 'class-validator';
import { JSON_BODY_LIMIT_BYTES } from '../../src/common/enums/http.js';

export const BODY_LIMIT_PROBE_PATH = 'body-limit-probe';

class PaddingDto {
    @IsString()
    @MaxLength(2 * JSON_BODY_LIMIT_BYTES)
    padding!: string;
}

/** Test-only route that accepts any body the parser lets through (Q-IV-12). */
@Controller(BODY_LIMIT_PROBE_PATH)
export class BodyLimitProbeController {
    @Post()
    @HttpCode(HttpStatus.OK)
    echo(@Body() { padding }: PaddingDto) {
        return { bytes: padding.length };
    }
}

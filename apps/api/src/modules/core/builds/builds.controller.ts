import { Body, Controller, Get, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { CacheClass } from '../../../common/decorators/cache-class.decorator.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { RateLimitPolicy } from '../../../common/enums/rate-limits.js';
import { BUILDS_ROUTE } from '../../../common/enums/builds.js';
import { RateLimit } from '../../../common/security/rate-limit.decorator.js';
import { ValidateSelectionDto } from '../configurator/dto/index.js';
import { BuildsService } from './builds.service.js';
import { BuildResponseDto } from './dto/index.js';

@ApiTags('builds')
@Controller(BUILDS_ROUTE)
export class BuildsController {
    constructor(private readonly buildsService: BuildsService) {}

    @Post()
    @RateLimit(RateLimitPolicy.BUILD_SAVE)
    @ApiOperation({
        summary: 'Save a valid configuration as an AVERO Code',
        description:
            'Same body as POST /configurator/validate. Prices are computed server-side; no idempotency (BR-17).',
    })
    @ApiEnvelope(BuildResponseDto, { status: HttpStatus.CREATED })
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.TRIM_NOT_FOUND,
        ErrorCode.MODEL_NOT_CONFIGURABLE,
        ErrorCode.OPTION_NOT_AVAILABLE,
        ErrorCode.CONFIGURATION_INVALID,
        ErrorCode.RATE_LIMITED,
        ErrorCode.CODE_GENERATION_FAILED,
    )
    save(@Body() dto: ValidateSelectionDto) {
        return this.buildsService.save(dto);
    }

    @Get(':code')
    @CacheClass('build')
    @RateLimit(RateLimitPolicy.BUILD_READ)
    @ApiOperation({ summary: 'Restore a saved build by its AVERO Code' })
    @ApiParam({
        name: 'code',
        description: '`AV-XXXXXXXX` or `XXXXXXXX`, case-insensitive',
        example: 'AV-7KQ2M9XD',
    })
    @ApiEnvelope(BuildResponseDto)
    @ApiErrors(ErrorCode.BUILD_NOT_FOUND, ErrorCode.RATE_LIMITED)
    restore(@Param('code') code: string) {
        return this.buildsService.restore(code);
    }
}

import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { RateLimitPolicy } from '../../../common/enums/rate-limits.js';
import { RateLimit } from '../../../common/security/rate-limit.decorator.js';
import { ConfiguratorService } from './configurator.service.js';
import { ValidateSelectionDto, ValidationResultDto } from './dto/index.js';

@ApiTags('configurator')
@Controller('configurator')
export class ConfiguratorController {
    constructor(private readonly configuratorService: ConfiguratorService) {}

    @Post('validate')
    @HttpCode(HttpStatus.OK)
    @RateLimit(RateLimitPolicy.CONFIGURATOR_VALIDATE)
    @ApiOperation({
        summary: 'Validate a selection; returns price and conflicts',
        description: 'Answers 200 for both valid and invalid selections.',
    })
    @ApiEnvelope(ValidationResultDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.TRIM_NOT_FOUND,
        ErrorCode.MODEL_NOT_CONFIGURABLE,
        ErrorCode.OPTION_NOT_AVAILABLE,
        ErrorCode.RATE_LIMITED,
    )
    validate(@Body() dto: ValidateSelectionDto) {
        return this.configuratorService.validate(dto);
    }
}

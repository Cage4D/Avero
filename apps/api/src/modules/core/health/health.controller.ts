import { Controller, Get } from '@nestjs/common';
import { HealthResponseDto } from './dto/index.js';
import { HealthService } from './health.service.js';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
    constructor(private readonly healthService: HealthService) {}

    @Get()
    @ApiOperation({
        summary: 'Report database status and build version',
        description:
            'Degraded answers 503 SERVICE_UNAVAILABLE with this payload in error.details.',
    })
    @ApiEnvelope(HealthResponseDto)
    @ApiErrors(ErrorCode.RATE_LIMITED, ErrorCode.SERVICE_UNAVAILABLE)
    check() {
        return this.healthService.check();
    }
}

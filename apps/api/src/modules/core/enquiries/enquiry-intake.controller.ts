import { Body, Controller, HttpStatus, Ip, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { RateLimitPolicy } from '../../../common/enums/rate-limits.js';
import { ENQUIRIES_ROUTE } from '../../../common/enums/enquiries.js';
import { RateLimit } from '../../../common/security/rate-limit.decorator.js';
import { CreateEnquiryDto, EnquiryReceiptDto } from './dto/index.js';
import { EnquiryIntakeService } from './enquiry-intake.service.js';

@ApiTags('enquiries')
@Controller(ENQUIRIES_ROUTE)
export class EnquiryIntakeController {
    constructor(private readonly intake: EnquiryIntakeService) {}

    @Post()
    @RateLimit(RateLimitPolicy.ENQUIRY)
    @ApiOperation({
        summary: 'E-11: send an enquiry',
        description:
            'General, vehicle or test drive, optionally with an AVERO Code. Nobody is contacted (BR-24).',
    })
    @ApiEnvelope(EnquiryReceiptDto, { status: HttpStatus.CREATED })
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.CONSENT_REQUIRED,
        ErrorCode.BUILD_NOT_FOUND,
        ErrorCode.RATE_LIMITED,
    )
    submit(@Body() dto: CreateEnquiryDto, @Ip() ip: string) {
        return this.intake.submit(dto, { ip });
    }
}

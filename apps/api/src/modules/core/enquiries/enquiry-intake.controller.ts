import { Body, Controller, HttpStatus, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { RateLimitPolicy } from '../../../common/enums/rate-limits.js';
import { ENQUIRIES_ROUTE } from '../../../common/enums/enquiries.js';
import { RateLimit } from '../../../common/security/rate-limit.decorator.js';
import { CreateEnquiryDto, EnquiryReceiptDto } from './dto/index.js';
import { EnquiryIntakeService } from './enquiry-intake.service.js';
import { ClientIpResolver } from '../../../common/security/client-ip.resolver.js';

@ApiTags('enquiries')
@Controller(ENQUIRIES_ROUTE)
export class EnquiryIntakeController {
    constructor(
        private readonly intake: EnquiryIntakeService,
        private readonly clientIp: ClientIpResolver,
    ) {}

    @Post()
    @RateLimit(RateLimitPolicy.ENQUIRY)
    @ApiOperation({
        summary: 'E-11: send an enquiry',
        description:
            'General, vehicle or test drive, optionally with an AVERO Code. Send `captchaToken` when Turnstile is on (I-10). Nobody is contacted (BR-24).',
    })
    @ApiEnvelope(EnquiryReceiptDto, { status: HttpStatus.CREATED })
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.CAPTCHA_FAILED,
        ErrorCode.CONSENT_REQUIRED,
        ErrorCode.BUILD_NOT_FOUND,
        ErrorCode.RATE_LIMITED,
    )
    submit(@Body() dto: CreateEnquiryDto, @Req() req: Request) {
        // The same trusted client IP the S-19 rate limit keys on (I-10 remoteip).
        return this.intake.submit(dto, { ip: this.clientIp.resolve(req) });
    }
}

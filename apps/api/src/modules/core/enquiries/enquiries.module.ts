import { Module } from '@nestjs/common';
import { EnquiryAdminController } from './enquiry-admin.controller.js';
import { EnquiryAdminService } from './enquiry-admin.service.js';
import { EnquiryIntakeController } from './enquiry-intake.controller.js';
import { EnquiryIntakeService } from './enquiry-intake.service.js';
import { TurnstileClient } from './turnstile.client.js';
import { AlertEmailClient } from './alert-email.client.js';
import { ClientIpResolver } from '../../../common/security/client-ip.resolver.js';

@Module({
    controllers: [EnquiryIntakeController, EnquiryAdminController],
    providers: [
        EnquiryIntakeService,
        EnquiryAdminService,
        TurnstileClient,
        AlertEmailClient,
        ClientIpResolver,
    ],
})
export class EnquiriesModule {}

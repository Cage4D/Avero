import { Module } from '@nestjs/common';
import { EnquiryAdminController } from './enquiry-admin.controller.js';
import { EnquiryAdminService } from './enquiry-admin.service.js';
import { EnquiryIntakeController } from './enquiry-intake.controller.js';
import { EnquiryIntakeService } from './enquiry-intake.service.js';

@Module({
    controllers: [EnquiryIntakeController, EnquiryAdminController],
    providers: [EnquiryIntakeService, EnquiryAdminService],
})
export class EnquiriesModule {}

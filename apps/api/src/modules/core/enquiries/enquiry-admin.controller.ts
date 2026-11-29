import {
    Body,
    Controller,
    Get,
    Param,
    Patch,
    Query,
    UseGuards,
} from '@nestjs/common';
import {
    ApiBearerAuth,
    ApiCookieAuth,
    ApiOperation,
    ApiTags,
} from '@nestjs/swagger';
import { AdminRole } from '../../../../generated/prisma/enums.js';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { ACCESS_COOKIE } from '../../../common/enums/auth.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { ADMIN_ENQUIRIES_ROUTE } from '../../../common/enums/enquiries.js';
import {
    CurrentUser,
    JwtAuthGuard,
    OriginGuard,
    Roles,
    RolesGuard,
    type AuthUser,
} from '../../../common/security/index.js';
import {
    EnquiryDetailDto,
    EnquiryIdParamDto,
    EnquiryPageDto,
    ListEnquiriesQueryDto,
    UpdateEnquiryDto,
} from './dto/index.js';
import { EnquiryAdminService } from './enquiry-admin.service.js';

const ADMIN_ERRORS = [ErrorCode.UNAUTHORIZED, ErrorCode.FORBIDDEN] as const;

@ApiTags('admin-enquiries')
@Controller(ADMIN_ENQUIRIES_ROUTE)
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AdminRole.admin)
@ApiCookieAuth(ACCESS_COOKIE)
@ApiBearerAuth()
export class EnquiryAdminController {
    constructor(private readonly enquiries: EnquiryAdminService) {}

    @Get()
    @ApiOperation({ summary: 'E-16: enquiries, newest first, filtered' })
    @ApiEnvelope(EnquiryPageDto)
    @ApiErrors(ErrorCode.VALIDATION_FAILED, ...ADMIN_ERRORS)
    list(@Query() query: ListEnquiriesQueryDto) {
        return this.enquiries.list(query);
    }

    @Get(':id')
    @ApiOperation({ summary: 'E-17: one enquiry with its build and notes' })
    @ApiEnvelope(EnquiryDetailDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.ENQUIRY_NOT_FOUND,
        ...ADMIN_ERRORS,
    )
    findOne(@Param() { id }: EnquiryIdParamDto) {
        return this.enquiries.findOne(id);
    }

    @Patch(':id')
    @UseGuards(OriginGuard)
    @ApiOperation({ summary: 'E-18: move the status and/or add a note' })
    @ApiEnvelope(EnquiryDetailDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.ENQUIRY_NOT_FOUND,
        ErrorCode.INVALID_STATUS_TRANSITION,
        ErrorCode.CONFLICT,
        ...ADMIN_ERRORS,
    )
    update(
        @Param() { id }: EnquiryIdParamDto,
        @Body() dto: UpdateEnquiryDto,
        @CurrentUser() user: AuthUser,
    ) {
        return this.enquiries.update(id, dto, user.id);
    }
}

import { Controller, Get, Query, UseGuards } from '@nestjs/common';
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
import {
    JwtAuthGuard,
    Roles,
    RolesGuard,
} from '../../../common/security/index.js';
import { AdminBuildsService } from './admin-builds.service.js';
import {
    AdminBuildPageDto,
    ListAdminBuildsQueryDto,
    PopularOptionsDto,
    PopularOptionsQueryDto,
} from './dto/index.js';

@ApiTags('admin-builds')
@Controller('admin/builds')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AdminRole.admin)
@ApiCookieAuth(ACCESS_COOKIE)
@ApiBearerAuth()
export class AdminBuildsController {
    constructor(private readonly builds: AdminBuildsService) {}

    @Get()
    @ApiOperation({
        summary: 'E-19: saved builds, newest first, with enquiry counts',
    })
    @ApiEnvelope(AdminBuildPageDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.UNAUTHORIZED,
        ErrorCode.FORBIDDEN,
    )
    list(@Query() query: ListAdminBuildsQueryDto) {
        return this.builds.list(query);
    }

    @Get('popular-options')
    @ApiOperation({
        summary: 'E-20: most chosen options per category over a window',
    })
    @ApiEnvelope(PopularOptionsDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.UNAUTHORIZED,
        ErrorCode.FORBIDDEN,
    )
    popularOptions(@Query() query: PopularOptionsQueryDto) {
        return this.builds.popularOptions(query);
    }
}

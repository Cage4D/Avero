import {
    Body,
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    Patch,
    Post,
    Query,
    Res,
    UseGuards,
} from '@nestjs/common';
import {
    ApiBearerAuth,
    ApiCookieAuth,
    ApiOperation,
    ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AdminRole } from '../../../../generated/prisma/enums.js';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { ACCESS_COOKIE } from '../../../common/enums/auth.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { RateLimitPolicy } from '../../../common/enums/rate-limits.js';
import {
    CurrentUser,
    JwtAuthGuard,
    OriginGuard,
    RateLimit,
    Roles,
    RolesGuard,
    type AuthUser,
} from '../../../common/security/index.js';
import { AssetAdminService } from './asset-admin.service.js';
import { AssetRegisterService } from './asset-register.service.js';
import { AssetUploadService } from './asset-upload.service.js';
import {
    AdminAssetVersionDto,
    AssetVersionIdParamDto,
    AssetVersionPageDto,
    CreateUploadTokenDto,
    ListAssetVersionsQueryDto,
    RegisterAssetVersionDto,
    UpdateAssetVersionDto,
    UploadTokenDto,
} from './dto/index.js';

@ApiTags('admin-assets')
@Controller('admin/assets')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AdminRole.admin)
@ApiCookieAuth(ACCESS_COOKIE)
@ApiBearerAuth()
export class AssetAdminController {
    constructor(
        private readonly assets: AssetAdminService,
        private readonly uploads: AssetUploadService,
        private readonly registrations: AssetRegisterService,
    ) {}

    @Post()
    @UseGuards(OriginGuard)
    @ApiOperation({
        summary:
            'E-34: register an uploaded version; verified or rejected (OD-05). 200 on an identical replay',
    })
    @ApiEnvelope(AdminAssetVersionDto, { status: HttpStatus.CREATED })
    @ApiEnvelope(AdminAssetVersionDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.UNAUTHORIZED,
        ErrorCode.FORBIDDEN,
        ErrorCode.MODEL_NOT_FOUND,
        ErrorCode.MODEL_NOT_CONFIGURABLE,
        ErrorCode.VERSION_TAKEN,
        ErrorCode.ASSET_URL_INVALID,
        ErrorCode.ASSET_FILE_MISSING,
        ErrorCode.ASSET_INVALID,
        ErrorCode.SERVICE_UNAVAILABLE,
    )
    async register(
        @Body() input: RegisterAssetVersionDto,
        @CurrentUser() admin: AuthUser,
        @Res({ passthrough: true }) res: Response,
    ) {
        const { created, version } = await this.registrations.register(
            input,
            admin.id,
        );
        res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
        return version;
    }

    @Post('upload-token')
    @HttpCode(HttpStatus.OK)
    @UseGuards(OriginGuard)
    @RateLimit(RateLimitPolicy.ASSET_UPLOAD_TOKEN)
    @ApiOperation({
        summary: 'E-33: a presigned URL to upload one asset file to storage',
    })
    @ApiEnvelope(UploadTokenDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.UNAUTHORIZED,
        ErrorCode.FORBIDDEN,
        ErrorCode.MODEL_NOT_FOUND,
        ErrorCode.MODEL_NOT_CONFIGURABLE,
        ErrorCode.VERSION_TAKEN,
        ErrorCode.RATE_LIMITED,
        ErrorCode.SERVICE_UNAVAILABLE,
    )
    createUploadToken(@Body() request: CreateUploadTokenDto) {
        return this.uploads.createToken(request);
    }

    @Get()
    @ApiOperation({ summary: "E-35: a model's asset versions, newest first" })
    @ApiEnvelope(AssetVersionPageDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.UNAUTHORIZED,
        ErrorCode.FORBIDDEN,
    )
    list(@Query() query: ListAssetVersionsQueryDto) {
        return this.assets.list(query);
    }

    @Patch(':id')
    @UseGuards(OriginGuard)
    @ApiOperation({ summary: 'E-36: make a verified version the live one' })
    @ApiEnvelope(AdminAssetVersionDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.UNAUTHORIZED,
        ErrorCode.FORBIDDEN,
        ErrorCode.RESOURCE_NOT_FOUND,
        ErrorCode.ASSET_NOT_VERIFIED,
    )
    goLive(
        @Param() { id }: AssetVersionIdParamDto,
        @Body() change: UpdateAssetVersionDto,
    ) {
        return this.assets.goLive(id, change);
    }
}

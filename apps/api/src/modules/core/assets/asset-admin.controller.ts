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
import { RateLimitPolicy } from '../../../common/enums/rate-limits.js';
import {
    JwtAuthGuard,
    OriginGuard,
    RateLimit,
    Roles,
    RolesGuard,
} from '../../../common/security/index.js';
import { AssetAdminService } from './asset-admin.service.js';
import { AssetUploadService } from './asset-upload.service.js';
import {
    AdminAssetVersionDto,
    AssetVersionIdParamDto,
    AssetVersionPageDto,
    CreateUploadTokenDto,
    ListAssetVersionsQueryDto,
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
    ) {}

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

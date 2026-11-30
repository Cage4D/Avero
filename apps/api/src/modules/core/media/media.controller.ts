import {
    Body,
    Controller,
    HttpStatus,
    Post,
    UploadedFile,
    UseGuards,
    UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
    ApiBearerAuth,
    ApiBody,
    ApiConsumes,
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
    ADMIN_MEDIA_ROUTE,
    IMAGE_FILE_FIELD,
    IMAGE_MAX_BYTES,
    IMAGE_MAX_FIELDS,
    MEDIA_IMAGES_PATH,
} from '../../../common/enums/media.js';
import { RateLimitPolicy } from '../../../common/enums/rate-limits.js';
import { RateLimit } from '../../../common/security/rate-limit.decorator.js';
import {
    JwtAuthGuard,
    OriginGuard,
    Roles,
    RolesGuard,
} from '../../../common/security/index.js';
import {
    ImageUploadDto,
    UploadImageBodyDto,
    UploadImageDto,
} from './dto/index.js';
import { MediaService, type UploadedImage } from './media.service.js';

@ApiTags('admin-media')
@Controller(ADMIN_MEDIA_ROUTE)
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AdminRole.admin)
@ApiCookieAuth(ACCESS_COOKIE)
@ApiBearerAuth()
export class MediaController {
    constructor(private readonly media: MediaService) {}

    @Post(MEDIA_IMAGES_PATH)
    @UseGuards(OriginGuard)
    @RateLimit(RateLimitPolicy.MEDIA_UPLOAD)
    // Memory storage; multer answers 413 past 4 MB without reading further.
    @UseInterceptors(
        FileInterceptor(IMAGE_FILE_FIELD, {
            limits: {
                fileSize: IMAGE_MAX_BYTES,
                files: 1,
                fields: IMAGE_MAX_FIELDS,
            },
        }),
    )
    @ApiOperation({
        summary: 'E-26: upload a journal image',
        description:
            'Type is read from the bytes; EXIF, GPS, XMP, IPTC and ICC metadata are removed before storage (S-13).',
    })
    @ApiConsumes('multipart/form-data')
    @ApiBody({ type: UploadImageBodyDto })
    @ApiEnvelope(ImageUploadDto, { status: HttpStatus.CREATED })
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.UNAUTHORIZED,
        ErrorCode.FORBIDDEN,
        ErrorCode.PAYLOAD_TOO_LARGE,
        ErrorCode.UNSUPPORTED_MEDIA,
        ErrorCode.RATE_LIMITED,
        ErrorCode.SERVICE_UNAVAILABLE,
    )
    upload(
        @UploadedFile() file: UploadedImage | undefined,
        @Body() body: UploadImageDto,
    ) {
        return this.media.uploadImage(file, body.purpose);
    }
}

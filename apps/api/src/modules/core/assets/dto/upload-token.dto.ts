import { ApiProperty } from '@nestjs/swagger';
import {
    IsEnum,
    IsInt,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
} from 'class-validator';
import {
    CATALOGUE_CODE_MAX_LENGTH,
    CATALOGUE_CODE_PATTERN,
} from '../../../../common/enums/catalogue.js';
import {
    ASSET_VERSION_LABEL_MAX_LENGTH,
    ASSET_VERSION_LABEL_PATTERN,
    UPLOAD_FILE_NAME_MAX_LENGTH,
    UPLOAD_MAX_BYTES,
    UploadHttpMethod,
    UploadTier,
} from '../../../../common/enums/assets.js';

/** E-33: one file of a new asset version, before it is uploaded. */
export class CreateUploadTokenDto {
    @ApiProperty({
        example: 'gt',
        pattern: CATALOGUE_CODE_PATTERN.source,
        maxLength: CATALOGUE_CODE_MAX_LENGTH,
    })
    @IsString()
    @MaxLength(CATALOGUE_CODE_MAX_LENGTH)
    @Matches(CATALOGUE_CODE_PATTERN)
    modelCode!: string;

    @ApiProperty({
        example: '2027.01.3',
        description: 'I-14 label YYYY.MM.N, unused for the model',
        pattern: ASSET_VERSION_LABEL_PATTERN.source,
        maxLength: ASSET_VERSION_LABEL_MAX_LENGTH,
    })
    @IsString()
    @MaxLength(ASSET_VERSION_LABEL_MAX_LENGTH)
    @Matches(ASSET_VERSION_LABEL_PATTERN)
    version!: string;

    @ApiProperty({ enum: UploadTier, enumName: 'UploadTier' })
    @IsEnum(UploadTier)
    tier!: UploadTier;

    @ApiProperty({
        example: 'gt-desktop.glb',
        description:
            '<model>-<tier>.<ext>: .glb for desktop and mobile, .mp4 or .webp for poster, .hdr for environment',
        maxLength: UPLOAD_FILE_NAME_MAX_LENGTH,
    })
    @IsString()
    @MaxLength(UPLOAD_FILE_NAME_MAX_LENGTH)
    fileName!: string;

    @ApiProperty({
        type: 'integer',
        example: 13_800_000,
        minimum: 1,
        maximum: UPLOAD_MAX_BYTES,
    })
    @IsInt()
    @Min(1)
    @Max(UPLOAD_MAX_BYTES)
    bytes!: number;
}

/** E-33: a short-lived URL the browser PUTs exactly this one file to (I-03). */
export class UploadTokenDto {
    @ApiProperty({ example: 'gt/2027.01.3/gt-desktop.glb' })
    pathname!: string;

    @ApiProperty({
        description:
            'Presigned Vercel Blob URL scoped to pathname, content types and size; send the file as the body',
    })
    uploadUrl!: string;

    @ApiProperty({ enum: UploadHttpMethod, enumName: 'UploadHttpMethod' })
    method!: UploadHttpMethod;

    @ApiProperty({ type: String, format: 'date-time' })
    expiresAt!: Date;

    @ApiProperty({ type: 'integer', example: UPLOAD_MAX_BYTES })
    maxBytes!: number;

    @ApiProperty({
        type: [String],
        example: ['model/gltf-binary'],
        description: 'Send one of these as Content-Type',
    })
    allowedContentTypes!: string[];
}

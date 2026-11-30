import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
    IsInt,
    IsObject,
    IsOptional,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
    ValidateNested,
} from 'class-validator';
import {
    CATALOGUE_CODE_MAX_LENGTH,
    CATALOGUE_CODE_PATTERN,
} from '../../../../common/enums/catalogue.js';
import {
    ASSET_URL_MAX_LENGTH,
    ASSET_VERSION_LABEL_MAX_LENGTH,
    ASSET_VERSION_LABEL_PATTERN,
    UPLOAD_MAX_BYTES,
} from '../../../../common/enums/assets.js';

const URL_EXAMPLE =
    'https://abc123.public.blob.vercel-storage.com/gt/2027.01.3/gt-desktop.glb';

/** One uploaded file: the URL E-33 issued its path for, and its size. */
export class AssetFileInputDto {
    @ApiProperty({ example: URL_EXAMPLE, maxLength: ASSET_URL_MAX_LENGTH })
    @IsString()
    @MaxLength(ASSET_URL_MAX_LENGTH)
    url!: string;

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

export class AssetFilesInputDto {
    @ApiProperty({ type: AssetFileInputDto })
    @IsObject()
    @ValidateNested()
    @Type(() => AssetFileInputDto)
    desktop!: AssetFileInputDto;

    @ApiProperty({ type: AssetFileInputDto })
    @IsObject()
    @ValidateNested()
    @Type(() => AssetFileInputDto)
    mobile!: AssetFileInputDto;

    @ApiProperty({
        type: AssetFileInputDto,
        required: false,
        description: '.mp4 video or .webp still; optional',
    })
    @IsOptional()
    @IsObject()
    @ValidateNested()
    @Type(() => AssetFileInputDto)
    poster?: AssetFileInputDto;
}

/** E-34: register an uploaded version (S-16). */
export class RegisterAssetVersionDto {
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
        pattern: ASSET_VERSION_LABEL_PATTERN.source,
        maxLength: ASSET_VERSION_LABEL_MAX_LENGTH,
    })
    @IsString()
    @MaxLength(ASSET_VERSION_LABEL_MAX_LENGTH)
    @Matches(ASSET_VERSION_LABEL_PATTERN)
    version!: string;

    @ApiProperty({ type: AssetFilesInputDto })
    @IsObject()
    @ValidateNested()
    @Type(() => AssetFilesInputDto)
    files!: AssetFilesInputDto;

    @ApiProperty({
        example:
            'https://abc123.public.blob.vercel-storage.com/gt/2027.01.3/gt-environment.hdr',
        maxLength: ASSET_URL_MAX_LENGTH,
    })
    @IsString()
    @MaxLength(ASSET_URL_MAX_LENGTH)
    environmentUrl!: string;
}

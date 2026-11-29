import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
    Equals,
    IsInt,
    IsOptional,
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
    CURSOR_ID_MAX_LENGTH,
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
} from '../../../../common/enums/page.js';
import { ASSET_VERSION_ID_PATTERN } from '../../../../common/enums/assets.js';
import { AdminAssetVersionDto } from './admin-asset-version.dto.js';

/** E-35 query: one model's versions, newest first, cursor-paged. */
export class ListAssetVersionsQueryDto {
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
        required: false,
        type: 'integer',
        minimum: 1,
        maximum: MAX_PAGE_SIZE,
        default: DEFAULT_PAGE_SIZE,
    })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(MAX_PAGE_SIZE)
    limit: number = DEFAULT_PAGE_SIZE;

    @ApiProperty({ required: false, description: 'Opaque; from nextCursor' })
    @IsOptional()
    @IsString()
    cursor?: string;
}

export class AssetVersionPageDto {
    @ApiProperty({ type: [AdminAssetVersionDto] })
    items!: AdminAssetVersionDto[];

    @ApiProperty({ type: String, nullable: true })
    nextCursor!: string | null;
}

export class AssetVersionIdParamDto {
    @ApiProperty({
        example: 'cm5x0k2l40000abcd1234efgh',
        pattern: ASSET_VERSION_ID_PATTERN.source,
        maxLength: CURSOR_ID_MAX_LENGTH,
    })
    @IsString()
    @MaxLength(CURSOR_ID_MAX_LENGTH)
    @Matches(ASSET_VERSION_ID_PATTERN)
    id!: string;
}

/** E-36: only `true`; rollback means choosing an older version. */
export class UpdateAssetVersionDto {
    @ApiProperty({
        type: Boolean,
        example: true,
        description: 'Must be true; roll back by choosing an older version',
    })
    @Equals(true)
    isLive!: true;
}

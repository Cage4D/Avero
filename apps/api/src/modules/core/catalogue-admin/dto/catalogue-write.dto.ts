import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
    IsInt,
    IsOptional,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
} from 'class-validator';
import {
    CATALOGUE_ID_PATTERN,
    CatalogueWarningCode,
} from '../../../../common/enums/catalogue-admin.js';
import {
    CURSOR_ID_MAX_LENGTH,
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
} from '../../../../common/enums/page.js';

/** F-15 coupling: an offered option the model's live 3D asset has no variant for. */
export class CatalogueWarningDto {
    @ApiProperty({
        enum: CatalogueWarningCode,
        enumName: 'CatalogueWarningCode',
    })
    code!: CatalogueWarningCode;

    @ApiProperty({ example: 'paint-aurora-green' })
    optionCode!: string;

    @ApiProperty({ example: 'gt' })
    modelCode!: string;

    @ApiProperty({ example: '2027.01.3' })
    assetVersion!: string;
}

/** Phase 4 §9: every write returns `{ item, rulesVersion, warnings }`; subclasses add `item`. */
export class CatalogueWriteMetaDto {
    @ApiProperty({ type: 'integer', example: 4 })
    rulesVersion!: number;

    @ApiProperty({ type: [CatalogueWarningDto] })
    warnings!: CatalogueWarningDto[];
}

/** Paging shared by the E-27–E-32 lists. */
export class CatalogueListQueryDto {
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

/** `:id` of any catalogue record (cuid). */
export class CatalogueIdParamDto {
    @ApiProperty({
        example: 'cm5x0k2l40000abcd1234efgh',
        pattern: CATALOGUE_ID_PATTERN.source,
        maxLength: CURSOR_ID_MAX_LENGTH,
    })
    @IsString()
    @MaxLength(CURSOR_ID_MAX_LENGTH)
    @Matches(CATALOGUE_ID_PATTERN)
    id!: string;
}

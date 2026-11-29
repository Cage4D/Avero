import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
    IsBoolean,
    IsOptional,
    IsString,
    IsUrl,
    Matches,
    MaxLength,
} from 'class-validator';
import { Prisma } from '../../../../../generated/prisma/client.js';
import {
    CATALOGUE_TEXT_MAX_LENGTH,
    CATALOGUE_URL_MAX_LENGTH,
    SWATCH_HEX_PATTERN,
} from '../../../../common/enums/catalogue-admin.js';
import {
    CATALOGUE_CODE_MAX_LENGTH,
    CATALOGUE_CODE_PATTERN,
} from '../../../../common/enums/catalogue.js';
import { CodeField, NameField, SortOrderField } from './catalogue-fields.js';
import {
    CatalogueListQueryDto,
    CatalogueWriteMetaDto,
} from './catalogue-write.dto.js';

const NULLABLE = { type: String, required: false, nullable: true } as const;

/** E-30 body. The code equals the Blender variant name (BR-03). */
export class CreateOptionDto {
    @CodeField('paint-obsidian-black')
    code!: string;

    @CodeField('paint')
    categoryCode!: string;

    @NameField('Obsidian Black')
    name!: string;

    @ApiProperty({ ...NULLABLE, maxLength: CATALOGUE_TEXT_MAX_LENGTH })
    @IsOptional()
    @IsString()
    @MaxLength(CATALOGUE_TEXT_MAX_LENGTH)
    description?: string | null;

    @ApiProperty({
        ...NULLABLE,
        example: '#0b0b0f',
        pattern: SWATCH_HEX_PATTERN.source,
    })
    @IsOptional()
    @Matches(SWATCH_HEX_PATTERN)
    swatchHex?: string | null;

    @ApiProperty({ ...NULLABLE, maxLength: CATALOGUE_URL_MAX_LENGTH })
    @IsOptional()
    @IsUrl({ protocols: ['https'], require_protocol: true })
    @MaxLength(CATALOGUE_URL_MAX_LENGTH)
    thumbnailUrl?: string | null;

    @ApiProperty()
    @IsBoolean()
    isDefault!: boolean;

    @SortOrderField()
    sortOrder!: number;
}

export class UpdateOptionDto extends PartialType(CreateOptionDto) {}

export class OptionListQueryDto extends CatalogueListQueryDto {
    @ApiProperty({
        required: false,
        example: 'paint',
        pattern: CATALOGUE_CODE_PATTERN.source,
    })
    @IsOptional()
    @IsString()
    @MaxLength(CATALOGUE_CODE_MAX_LENGTH)
    @Matches(CATALOGUE_CODE_PATTERN)
    categoryCode?: string;
}

export class AdminOptionDto {
    @ApiProperty({ example: 'cm5x0k2l40000abcd1234efgh' })
    id!: string;

    @ApiProperty({ example: 'paint-obsidian-black' })
    code!: string;

    @ApiProperty({ example: 'paint' })
    categoryCode!: string;

    @ApiProperty({ example: 'Obsidian Black' })
    name!: string;

    @ApiProperty({ type: String, nullable: true })
    description!: string | null;

    @ApiProperty({ type: String, nullable: true })
    swatchHex!: string | null;

    @ApiProperty({ type: String, nullable: true })
    thumbnailUrl!: string | null;

    @ApiProperty()
    isDefault!: boolean;

    @ApiProperty({ type: 'integer' })
    sortOrder!: number;

    @ApiProperty({ type: String, format: 'date-time' })
    createdAt!: Date;

    @ApiProperty({ type: String, format: 'date-time' })
    updatedAt!: Date;
}

export class OptionWriteResponseDto extends CatalogueWriteMetaDto {
    @ApiProperty({ type: AdminOptionDto })
    item!: AdminOptionDto;
}

export class AdminOptionPageDto {
    @ApiProperty({ type: [AdminOptionDto] })
    items!: AdminOptionDto[];

    @ApiProperty({ type: String, nullable: true })
    nextCursor!: string | null;
}

export const adminOptionSelect = {
    id: true,
    code: true,
    category: { select: { code: true } },
    name: true,
    description: true,
    swatchHex: true,
    thumbnailUrl: true,
    isDefault: true,
    sortOrder: true,
    createdAt: true,
    updatedAt: true,
} as const satisfies Prisma.OptionSelect;

export type AdminOptionRow = Prisma.OptionGetPayload<{
    select: typeof adminOptionSelect;
}>;

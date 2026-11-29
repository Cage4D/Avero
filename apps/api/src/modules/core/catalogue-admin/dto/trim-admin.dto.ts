import { ApiProperty, OmitType, PartialType } from '@nestjs/swagger';
import { IsObject } from 'class-validator';
import { Prisma } from '../../../../../generated/prisma/client.js';
import { TrimSpecsDto } from '../../catalogue/dto/index.js';
import {
    CatalogueListQueryDto,
    CatalogueWriteMetaDto,
} from './catalogue-write.dto.js';
import {
    CodeField,
    NameField,
    PriceField,
    SortOrderField,
} from './catalogue-fields.js';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import {
    CATALOGUE_CODE_MAX_LENGTH,
    CATALOGUE_CODE_PATTERN,
} from '../../../../common/enums/catalogue.js';

/** E-28 body. `specs` is checked against the D-02 spec schema in the service. */
export class CreateTrimDto {
    @CodeField('gt-launch-edition')
    code!: string;

    @CodeField('gt')
    modelCode!: string;

    @NameField('Launch Edition')
    name!: string;

    @PriceField(9850000)
    basePrice!: number;

    @ApiProperty({ type: TrimSpecsDto })
    @IsObject()
    specs!: Prisma.InputJsonObject;

    @SortOrderField()
    sortOrder!: number;
}

/** A trim stays on its model: builds and assets are filed under it. */
export class UpdateTrimDto extends PartialType(
    OmitType(CreateTrimDto, ['modelCode'] as const),
) {}

export class TrimListQueryDto extends CatalogueListQueryDto {
    @ApiProperty({
        required: false,
        example: 'gt',
        pattern: CATALOGUE_CODE_PATTERN.source,
    })
    @IsOptional()
    @IsString()
    @MaxLength(CATALOGUE_CODE_MAX_LENGTH)
    @Matches(CATALOGUE_CODE_PATTERN)
    modelCode?: string;
}

export class AdminTrimDto {
    @ApiProperty({ example: 'cm5x0k2l40000abcd1234efgh' })
    id!: string;

    @ApiProperty({ example: 'gt-launch-edition' })
    code!: string;

    @ApiProperty({ example: 'gt' })
    modelCode!: string;

    @ApiProperty({ example: 'Launch Edition' })
    name!: string;

    @ApiProperty({ type: 'integer', example: 9850000 })
    basePrice!: number;

    @ApiProperty({ type: TrimSpecsDto })
    specs!: Prisma.JsonValue;

    @ApiProperty({ type: 'integer' })
    sortOrder!: number;

    @ApiProperty({ type: String, format: 'date-time' })
    createdAt!: Date;

    @ApiProperty({ type: String, format: 'date-time' })
    updatedAt!: Date;
}

export class TrimWriteResponseDto extends CatalogueWriteMetaDto {
    @ApiProperty({ type: AdminTrimDto })
    item!: AdminTrimDto;
}

export class AdminTrimPageDto {
    @ApiProperty({ type: [AdminTrimDto] })
    items!: AdminTrimDto[];

    @ApiProperty({ type: String, nullable: true })
    nextCursor!: string | null;
}

export const adminTrimSelect = {
    id: true,
    code: true,
    model: { select: { code: true } },
    name: true,
    basePrice: true,
    specs: true,
    sortOrder: true,
    createdAt: true,
    updatedAt: true,
} as const satisfies Prisma.TrimSelect;

export type AdminTrimRow = Prisma.TrimGetPayload<{
    select: typeof adminTrimSelect;
}>;

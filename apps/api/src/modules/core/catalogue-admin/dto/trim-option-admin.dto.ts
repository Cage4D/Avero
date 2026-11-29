import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength } from 'class-validator';
import { Prisma } from '../../../../../generated/prisma/client.js';
import { CATALOGUE_ID_PATTERN } from '../../../../common/enums/catalogue-admin.js';
import { CURSOR_ID_MAX_LENGTH } from '../../../../common/enums/page.js';
import { CodeField, PriceField } from './catalogue-fields.js';
import { CatalogueWriteMetaDto } from './catalogue-write.dto.js';

const ID = {
    example: 'cm5x0k2l40000abcd1234efgh',
    pattern: CATALOGUE_ID_PATTERN.source,
    maxLength: CURSOR_ID_MAX_LENGTH,
};

export class TrimIdParamDto {
    @ApiProperty(ID)
    @IsString()
    @MaxLength(CURSOR_ID_MAX_LENGTH)
    @Matches(CATALOGUE_ID_PATTERN)
    trimId!: string;
}

export class TrimOptionParamDto extends TrimIdParamDto {
    @ApiProperty(ID)
    @IsString()
    @MaxLength(CURSOR_ID_MAX_LENGTH)
    @Matches(CATALOGUE_ID_PATTERN)
    optionId!: string;
}

/** E-31 body: offer an option on the trim at a price. */
export class CreateTrimOptionDto {
    @CodeField('paint-obsidian-black')
    optionCode!: string;

    @PriceField(150000)
    price!: number;
}

/** E-31: only the price of an offered option changes. */
export class UpdateTrimOptionDto {
    @PriceField(150000)
    price!: number;
}

export class AdminTrimOptionDto {
    @ApiProperty({ example: 'cm5x0k2l40000abcd1234efgh' })
    trimId!: string;

    @ApiProperty({ example: 'gt-launch-edition' })
    trimCode!: string;

    @ApiProperty({ example: 'cm5x0k2l40000abcd1234efgh' })
    optionId!: string;

    @ApiProperty({ example: 'paint-obsidian-black' })
    optionCode!: string;

    @ApiProperty({ type: 'integer', example: 150000 })
    price!: number;
}

export class TrimOptionWriteResponseDto extends CatalogueWriteMetaDto {
    @ApiProperty({ type: AdminTrimOptionDto })
    item!: AdminTrimOptionDto;
}

export class AdminTrimOptionPageDto {
    @ApiProperty({ type: [AdminTrimOptionDto] })
    items!: AdminTrimOptionDto[];

    @ApiProperty({ type: String, nullable: true })
    nextCursor!: string | null;
}

export const adminTrimOptionSelect = {
    trimId: true,
    optionId: true,
    price: true,
    trim: { select: { code: true } },
    option: { select: { code: true, sortOrder: true } },
} as const satisfies Prisma.TrimOptionSelect;

export type AdminTrimOptionRow = Prisma.TrimOptionGetPayload<{
    select: typeof adminTrimOptionSelect;
}>;

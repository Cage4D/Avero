import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsEnum, ValidateIf } from 'class-validator';
import { Prisma } from '../../../../../generated/prisma/client.js';
import { SelectionMode } from '../../../../../generated/prisma/enums.js';
import { CodeField, NameField, SortOrderField } from './catalogue-fields.js';
import { CatalogueWriteMetaDto } from './catalogue-write.dto.js';

/** E-29 body. */
export class CreateCategoryDto {
    @CodeField('paint')
    code!: string;

    @NameField('Paint')
    name!: string;

    @ApiProperty({ enum: SelectionMode, enumName: 'SelectionMode' })
    @IsEnum(SelectionMode)
    selection!: SelectionMode;

    @ApiProperty()
    @IsBoolean()
    required!: boolean;

    @SortOrderField()
    sortOrder!: number;

    /** I-14 rule 1: options need a material variant in the GLB. Omitted = true. */
    @ApiPropertyOptional({ default: true })
    @ValidateIf((dto: CreateCategoryDto) => dto.rendersIn3d !== undefined)
    @IsBoolean()
    rendersIn3d?: boolean;
}

export class UpdateCategoryDto extends PartialType(CreateCategoryDto) {}

export class AdminCategoryDto {
    @ApiProperty({ example: 'cm5x0k2l40000abcd1234efgh' })
    id!: string;

    @ApiProperty({ example: 'paint' })
    code!: string;

    @ApiProperty({ example: 'Paint' })
    name!: string;

    @ApiProperty({ enum: SelectionMode, enumName: 'SelectionMode' })
    selection!: SelectionMode;

    @ApiProperty()
    required!: boolean;

    @ApiProperty({ type: 'integer' })
    sortOrder!: number;

    @ApiProperty({
        description: 'Options need a material variant in the GLB (E-34).',
    })
    rendersIn3d!: boolean;
}

export class CategoryWriteResponseDto extends CatalogueWriteMetaDto {
    @ApiProperty({ type: AdminCategoryDto })
    item!: AdminCategoryDto;
}

export class AdminCategoryPageDto {
    @ApiProperty({ type: [AdminCategoryDto] })
    items!: AdminCategoryDto[];

    @ApiProperty({ type: String, nullable: true })
    nextCursor!: string | null;
}

export const adminCategorySelect = {
    id: true,
    code: true,
    name: true,
    selection: true,
    required: true,
    sortOrder: true,
    rendersIn3d: true,
} as const satisfies Prisma.OptionCategorySelect;

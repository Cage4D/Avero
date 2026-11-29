import { ApiProperty, PartialType } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { Prisma } from '../../../../../generated/prisma/client.js';
import { ModelStatus } from '../../../../../generated/prisma/enums.js';
import { CATALOGUE_TEXT_MAX_LENGTH } from '../../../../common/enums/catalogue-admin.js';
import { CodeField, NameField, SortOrderField } from './catalogue-fields.js';
import { CatalogueWriteMetaDto } from './catalogue-write.dto.js';

/** E-27 body. */
export class CreateModelDto {
    @CodeField('gt')
    code!: string;

    @NameField('AVERO GT')
    name!: string;

    @ApiProperty({
        type: String,
        required: false,
        nullable: true,
        maxLength: CATALOGUE_TEXT_MAX_LENGTH,
    })
    @IsOptional()
    @IsString()
    @MaxLength(CATALOGUE_TEXT_MAX_LENGTH)
    tagline?: string | null;

    @ApiProperty({ enum: ModelStatus, enumName: 'ModelStatus' })
    @IsEnum(ModelStatus)
    status!: ModelStatus;

    @SortOrderField()
    sortOrder!: number;
}

export class UpdateModelDto extends PartialType(CreateModelDto) {}

export class AdminModelDto {
    @ApiProperty({ example: 'cm5x0k2l40000abcd1234efgh' })
    id!: string;

    @ApiProperty({ example: 'gt' })
    code!: string;

    @ApiProperty({ example: 'AVERO GT' })
    name!: string;

    @ApiProperty({ type: String, nullable: true })
    tagline!: string | null;

    @ApiProperty({ enum: ModelStatus, enumName: 'ModelStatus' })
    status!: ModelStatus;

    @ApiProperty({ type: 'integer' })
    sortOrder!: number;

    @ApiProperty({ type: String, format: 'date-time' })
    createdAt!: Date;

    @ApiProperty({ type: String, format: 'date-time' })
    updatedAt!: Date;
}

export class ModelWriteResponseDto extends CatalogueWriteMetaDto {
    @ApiProperty({ type: AdminModelDto })
    item!: AdminModelDto;
}

export class AdminModelPageDto {
    @ApiProperty({ type: [AdminModelDto] })
    items!: AdminModelDto[];

    @ApiProperty({ type: String, nullable: true })
    nextCursor!: string | null;
}

export const adminModelSelect = {
    id: true,
    code: true,
    name: true,
    tagline: true,
    status: true,
    sortOrder: true,
    createdAt: true,
    updatedAt: true,
} as const satisfies Prisma.ModelSelect;

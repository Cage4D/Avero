import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
    IsEnum,
    IsOptional,
    IsString,
    Matches,
    MaxLength,
    MinLength,
} from 'class-validator';
import { Prisma } from '../../../../../generated/prisma/client.js';
import { RuleType } from '../../../../../generated/prisma/enums.js';
import { RULE_MESSAGE_MAX_LENGTH } from '../../../../common/enums/catalogue-admin.js';
import {
    CATALOGUE_CODE_MAX_LENGTH,
    CATALOGUE_CODE_PATTERN,
} from '../../../../common/enums/catalogue.js';
import { CodeField } from './catalogue-fields.js';
import {
    CatalogueListQueryDto,
    CatalogueWriteMetaDto,
} from './catalogue-write.dto.js';

const OPTIONAL_CODE = {
    type: String,
    required: false,
    nullable: true,
    pattern: CATALOGUE_CODE_PATTERN.source,
    maxLength: CATALOGUE_CODE_MAX_LENGTH,
} as const;

/** E-32 body. Only `default` may omit the target (S-01 ruling 1); a null trim means every trim. */
export class CreateRuleDto {
    @ApiProperty({ enum: RuleType, enumName: 'RuleType' })
    @IsEnum(RuleType)
    type!: RuleType;

    @CodeField('seat-sport')
    optionCode!: string;

    @ApiProperty({ ...OPTIONAL_CODE, example: 'pkg-performance' })
    @IsOptional()
    @IsString()
    @MaxLength(CATALOGUE_CODE_MAX_LENGTH)
    @Matches(CATALOGUE_CODE_PATTERN)
    targetOptionCode?: string | null;

    @ApiProperty({ ...OPTIONAL_CODE, example: 'gt-launch-edition' })
    @IsOptional()
    @IsString()
    @MaxLength(CATALOGUE_CODE_MAX_LENGTH)
    @Matches(CATALOGUE_CODE_PATTERN)
    trimCode?: string | null;

    @ApiProperty({
        maxLength: RULE_MESSAGE_MAX_LENGTH,
        example: 'Sport seats need the Performance package.',
    })
    @IsString()
    @MinLength(1)
    @MaxLength(RULE_MESSAGE_MAX_LENGTH)
    message!: string;
}

export class UpdateRuleDto extends PartialType(CreateRuleDto) {}

export class RuleListQueryDto extends CatalogueListQueryDto {
    @ApiProperty({ required: false, enum: RuleType, enumName: 'RuleType' })
    @IsOptional()
    @IsEnum(RuleType)
    type?: RuleType;

    @ApiProperty({ required: false, pattern: CATALOGUE_CODE_PATTERN.source })
    @IsOptional()
    @IsString()
    @MaxLength(CATALOGUE_CODE_MAX_LENGTH)
    @Matches(CATALOGUE_CODE_PATTERN)
    trimCode?: string;
}

export class AdminRuleDto {
    @ApiProperty({ example: 'cm5x0k2l40000abcd1234efgh' })
    id!: string;

    @ApiProperty({ enum: RuleType, enumName: 'RuleType' })
    type!: RuleType;

    @ApiProperty({ example: 'seat-sport' })
    optionCode!: string;

    @ApiProperty({ type: String, nullable: true })
    targetOptionCode!: string | null;

    @ApiProperty({ type: String, nullable: true })
    trimCode!: string | null;

    @ApiProperty()
    message!: string;

    @ApiProperty({ type: String, format: 'date-time' })
    createdAt!: Date;

    @ApiProperty({ type: String, format: 'date-time' })
    updatedAt!: Date;
}

export class RuleWriteResponseDto extends CatalogueWriteMetaDto {
    @ApiProperty({ type: AdminRuleDto })
    item!: AdminRuleDto;
}

export class AdminRulePageDto {
    @ApiProperty({ type: [AdminRuleDto] })
    items!: AdminRuleDto[];

    @ApiProperty({ type: String, nullable: true })
    nextCursor!: string | null;
}

export const adminRuleSelect = {
    id: true,
    type: true,
    option: { select: { code: true } },
    targetOption: { select: { code: true } },
    trim: { select: { code: true } },
    message: true,
    createdAt: true,
    updatedAt: true,
} as const satisfies Prisma.OptionRuleSelect;

export type AdminRuleRow = Prisma.OptionRuleGetPayload<{
    select: typeof adminRuleSelect;
}>;

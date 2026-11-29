import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
    IsInt,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
    MinLength,
} from 'class-validator';
import {
    CATALOGUE_NAME_MAX_LENGTH,
    SORT_ORDER_MAX,
} from '../../../../common/enums/catalogue-admin.js';
import {
    CATALOGUE_CODE_MAX_LENGTH,
    CATALOGUE_CODE_PATTERN,
} from '../../../../common/enums/catalogue.js';
import { PRICE_CEILING } from '../../../../common/enums/rules-engine.js';

/** A lowercase-kebab catalogue code (D-04). */
export const CodeField = (example: string) =>
    applyDecorators(
        ApiProperty({
            example,
            pattern: CATALOGUE_CODE_PATTERN.source,
            maxLength: CATALOGUE_CODE_MAX_LENGTH,
        }),
        IsString(),
        MaxLength(CATALOGUE_CODE_MAX_LENGTH),
        Matches(CATALOGUE_CODE_PATTERN),
    );

export const NameField = (example: string) =>
    applyDecorators(
        ApiProperty({ example, maxLength: CATALOGUE_NAME_MAX_LENGTH }),
        IsString(),
        MinLength(1),
        MaxLength(CATALOGUE_NAME_MAX_LENGTH),
    );

export const SortOrderField = () =>
    applyDecorators(
        ApiProperty({ type: 'integer', minimum: 0, maximum: SORT_ORDER_MAX }),
        Type(() => Number),
        IsInt(),
        Min(0),
        Max(SORT_ORDER_MAX),
    );

/** INV-01: integer EUR cents, never negative. */
export const PriceField = (example: number) =>
    applyDecorators(
        ApiProperty({
            type: 'integer',
            minimum: 0,
            maximum: PRICE_CEILING - 1,
            example,
        }),
        IsInt(),
        Min(0),
        Max(PRICE_CEILING - 1),
    );

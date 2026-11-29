import { ApiExtraModels, ApiProperty, getSchemaPath } from '@nestjs/swagger';
import { Currency } from '../../../../common/enums/catalogue.js';
import { CONFLICT_TYPES } from '../../../../common/enums/rules-engine.js';
import type { ValidationResult } from '../../../../lib/rules-engine/index.js';
import type {
    Assert,
    Same,
} from '../../../../common/interfaces/type-assert.js';

const conflictType = { enum: CONFLICT_TYPES, enumName: 'ConflictType' };

export class FixDto {
    @ApiProperty({ type: [String], example: ['pkg-performance'] })
    add!: string[];

    @ApiProperty({ type: [String], example: [] })
    remove!: string[];
}

export class PriceDto {
    @ApiProperty({ type: 'integer', example: 18950000 })
    base!: number;

    @ApiProperty({ type: 'integer', example: 1200000 })
    options!: number;

    @ApiProperty({ type: 'integer', example: 20150000 })
    total!: number;

    @ApiProperty({ enum: Currency, enumName: 'Currency' })
    currency!: Currency;
}

abstract class ConflictBaseDto {
    @ApiProperty({ example: 'wheel-21-carbon' })
    option!: string;

    @ApiProperty({ example: 'Carbon wheels need the Performance Package.' })
    message!: string;

    @ApiProperty({ type: FixDto })
    fix!: FixDto;

    @ApiProperty({
        type: 'integer',
        example: 840000,
        description: 'Price delta, in cents, of applying `fix`',
    })
    fixPrice!: number;
}

export class RequiresConflictDto extends ConflictBaseDto {
    @ApiProperty({ ...conflictType, example: 'requires' })
    type!: 'requires';

    @ApiProperty({ example: 'pkg-performance' })
    needs!: string;
}

export class ExcludesConflictDto extends ConflictBaseDto {
    @ApiProperty({ ...conflictType, example: 'excludes' })
    type!: 'excludes';

    @ApiProperty({ example: 'paint-ivory-pearl' })
    conflictsWith!: string;
}

/** `option` is the category code. */
export class MissingRequiredConflictDto extends ConflictBaseDto {
    @ApiProperty({ ...conflictType, example: 'missing_required' })
    type!: 'missing_required';
}

type ConflictDto =
    RequiresConflictDto | ExcludesConflictDto | MissingRequiredConflictDto;

/** E-09 response: always 200, valid or not. */
@ApiExtraModels(
    RequiresConflictDto,
    ExcludesConflictDto,
    MissingRequiredConflictDto,
)
export class ValidationResultDto {
    @ApiProperty({ example: 'gt-launch-edition' })
    trim!: string;

    @ApiProperty()
    valid!: boolean;

    @ApiProperty({
        type: [String],
        description: 'Resolved selection, in display order',
    })
    selected!: string[];

    @ApiProperty({
        type: [String],
        description: 'Included options, priced at zero',
    })
    included!: string[];

    @ApiProperty({
        type: 'array',
        items: {
            oneOf: [
                { $ref: getSchemaPath(RequiresConflictDto) },
                { $ref: getSchemaPath(ExcludesConflictDto) },
                { $ref: getSchemaPath(MissingRequiredConflictDto) },
            ],
            discriminator: {
                propertyName: 'type',
                mapping: {
                    requires: getSchemaPath(RequiresConflictDto),
                    excludes: getSchemaPath(ExcludesConflictDto),
                    missing_required: getSchemaPath(MissingRequiredConflictDto),
                },
            },
        },
    })
    conflicts!: ConflictDto[];

    @ApiProperty({ type: PriceDto })
    price!: PriceDto;

    @ApiProperty({ type: 'integer', example: 3 })
    rulesVersion!: number;
}

/** Fails to compile if the documented shape drifts from the engine's result. */
export type ValidationResultMatchesEngine = Assert<
    Same<ValidationResultDto, ValidationResult>
>;

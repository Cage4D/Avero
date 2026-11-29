import { ApiProperty } from '@nestjs/swagger';
import {
    ArrayMaxSize,
    ArrayUnique,
    IsArray,
    IsString,
    Matches,
    MaxLength,
} from 'class-validator';
import {
    CATALOGUE_CODE_MAX_LENGTH,
    CATALOGUE_CODE_PATTERN,
    MAX_SELECTED_OPTIONS,
} from '../../../../common/enums/catalogue.js';

/** E-09 request: a trim and the visitor's option codes, in the order chosen. */
export class ValidateSelectionDto {
    @ApiProperty({
        example: 'gt-launch-edition',
        pattern: CATALOGUE_CODE_PATTERN.source,
        maxLength: CATALOGUE_CODE_MAX_LENGTH,
    })
    @IsString()
    @MaxLength(CATALOGUE_CODE_MAX_LENGTH)
    @Matches(CATALOGUE_CODE_PATTERN)
    trim!: string;

    @ApiProperty({
        type: 'array',
        items: {
            type: 'string',
            pattern: CATALOGUE_CODE_PATTERN.source,
            maxLength: CATALOGUE_CODE_MAX_LENGTH,
        },
        maxItems: MAX_SELECTED_OPTIONS,
        uniqueItems: true,
        example: ['paint-obsidian-black', 'wheel-21-carbon'],
    })
    @IsArray()
    @ArrayMaxSize(MAX_SELECTED_OPTIONS)
    @ArrayUnique()
    @IsString({ each: true })
    @MaxLength(CATALOGUE_CODE_MAX_LENGTH, { each: true })
    @Matches(CATALOGUE_CODE_PATTERN, { each: true })
    selected!: string[];
}

import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
    ArrayMaxSize,
    ArrayMinSize,
    ArrayUnique,
    IsArray,
    IsInt,
    IsISO8601,
    IsOptional,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
} from 'class-validator';
import {
    CATALOGUE_CODE_MAX_LENGTH,
    CATALOGUE_CODE_PATTERN,
} from '../../../../common/enums/catalogue.js';
import {
    DATE_ONLY_PATTERN,
    POPULAR_DEFAULT_CATEGORIES,
    POPULAR_DEFAULT_TOP,
    POPULAR_MAX_CATEGORIES,
    POPULAR_MAX_TOP,
    POPULAR_MIN_TOP,
} from '../../../../common/enums/build-analytics.js';
import {
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
} from '../../../../common/enums/page.js';

const dateProperty = (description: string) =>
    ApiProperty({
        required: false,
        type: String,
        format: 'date',
        example: '2027-02-01',
        description,
    });

/** `from`/`to`: strict `YYYY-MM-DD`; the window is `[from, to)` in UTC. */
class DateWindowQueryDto {
    @dateProperty('Inclusive, UTC')
    @IsOptional()
    @Matches(DATE_ONLY_PATTERN)
    @IsISO8601({ strict: true })
    from?: string;

    @dateProperty('Exclusive, UTC')
    @IsOptional()
    @Matches(DATE_ONLY_PATTERN)
    @IsISO8601({ strict: true })
    to?: string;
}

/** E-19 query. */
export class ListAdminBuildsQueryDto extends DateWindowQueryDto {
    @ApiProperty({
        required: false,
        example: 'gt-launch-edition',
        pattern: CATALOGUE_CODE_PATTERN.source,
        maxLength: CATALOGUE_CODE_MAX_LENGTH,
    })
    @IsOptional()
    @IsString()
    @MaxLength(CATALOGUE_CODE_MAX_LENGTH)
    @Matches(CATALOGUE_CODE_PATTERN)
    trim?: string;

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

/** E-20 query; defaults: last 30 days, `paint,wheels`, top 5. */
export class PopularOptionsQueryDto extends DateWindowQueryDto {
    @ApiProperty({
        required: false,
        type: String,
        example: 'paint,wheels',
        description: 'Comma-separated category codes',
        default: POPULAR_DEFAULT_CATEGORIES.join(','),
    })
    @IsOptional()
    @Transform(({ value }: { value: unknown }) =>
        typeof value === 'string'
            ? value.split(',').map((c) => c.trim())
            : value,
    )
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(POPULAR_MAX_CATEGORIES)
    @ArrayUnique()
    @IsString({ each: true })
    @MaxLength(CATALOGUE_CODE_MAX_LENGTH, { each: true })
    @Matches(CATALOGUE_CODE_PATTERN, { each: true })
    categories: string[] = [...POPULAR_DEFAULT_CATEGORIES];

    @ApiProperty({
        required: false,
        type: 'integer',
        minimum: POPULAR_MIN_TOP,
        maximum: POPULAR_MAX_TOP,
        default: POPULAR_DEFAULT_TOP,
    })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(POPULAR_MIN_TOP)
    @Max(POPULAR_MAX_TOP)
    top: number = POPULAR_DEFAULT_TOP;
}

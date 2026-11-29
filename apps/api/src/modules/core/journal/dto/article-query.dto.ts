import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
    IsEnum,
    IsInt,
    IsOptional,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
} from 'class-validator';
import {
    ArticleCategory,
    ArticleStatus,
} from '../../../../../generated/prisma/enums.js';
import { ARTICLE_ID_PATTERN } from '../../../../common/enums/journal.js';
import {
    CURSOR_ID_MAX_LENGTH,
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
} from '../../../../common/enums/page.js';

/** E-06 query: newest first, cursor-paged, optionally one category. */
export class ArticleQueryDto {
    @ApiProperty({
        required: false,
        enum: ArticleCategory,
        enumName: 'ArticleCategory',
    })
    @IsOptional()
    @IsEnum(ArticleCategory)
    category?: ArticleCategory;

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

/** E-21 query: E-06's plus a status filter; drafts included. */
export class AdminArticleQueryDto extends ArticleQueryDto {
    @ApiProperty({
        required: false,
        enum: ArticleStatus,
        enumName: 'ArticleStatus',
    })
    @IsOptional()
    @IsEnum(ArticleStatus)
    status?: ArticleStatus;
}

export class ArticleIdParamDto {
    @ApiProperty({
        example: 'cm5x0k2l40000abcd1234efgh',
        pattern: ARTICLE_ID_PATTERN.source,
        maxLength: CURSOR_ID_MAX_LENGTH,
    })
    @IsString()
    @MaxLength(CURSOR_ID_MAX_LENGTH)
    @Matches(ARTICLE_ID_PATTERN)
    id!: string;
}

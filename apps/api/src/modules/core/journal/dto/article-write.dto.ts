import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
    IsDate,
    IsEnum,
    IsNotEmpty,
    IsObject,
    IsOptional,
    IsString,
    IsUrl,
    isISO8601,
    Matches,
    MaxLength,
} from 'class-validator';
import { Prisma } from '../../../../../generated/prisma/client.js';
import {
    ArticleCategory,
    ArticleStatus,
} from '../../../../../generated/prisma/enums.js';
import { CATALOGUE_CODE_PATTERN } from '../../../../common/enums/catalogue.js';
import {
    ARTICLE_AUTHOR_MAX_LENGTH,
    ARTICLE_EXCERPT_MAX_LENGTH,
    ARTICLE_META_DESCRIPTION_MAX_LENGTH,
    ARTICLE_META_TITLE_MAX_LENGTH,
    ARTICLE_SLUG_MAX_LENGTH,
    ARTICLE_TITLE_MAX_LENGTH,
    ARTICLE_URL_MAX_LENGTH,
    DATE_TIME_PATTERN,
} from '../../../../common/enums/journal.js';

/** Full ISO 8601 date-times become Dates; anything else stays as sent and fails `@IsDate`. */
const isoDate = Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' &&
    DATE_TIME_PATTERN.test(value) &&
    isISO8601(value, { strict: true })
        ? new Date(value)
        : value,
);

const HTTPS_URL = { protocols: ['https'], require_protocol: true };
const DATE_TIME = { type: String, format: 'date-time' } as const;

/** E-23. Body, cover and OG image are checked against the allow-list and CDN in the service. */
export class CreateArticleDto {
    @ApiProperty({
        example: 'drawing-the-gt',
        pattern: CATALOGUE_CODE_PATTERN.source,
        maxLength: ARTICLE_SLUG_MAX_LENGTH,
    })
    @IsString()
    @MaxLength(ARTICLE_SLUG_MAX_LENGTH)
    @Matches(CATALOGUE_CODE_PATTERN)
    slug!: string;

    @ApiProperty({
        example: 'Drawing the GT',
        maxLength: ARTICLE_TITLE_MAX_LENGTH,
    })
    @IsString()
    @IsNotEmpty()
    @MaxLength(ARTICLE_TITLE_MAX_LENGTH)
    title!: string;

    @ApiProperty({ maxLength: ARTICLE_EXCERPT_MAX_LENGTH })
    @IsString()
    @IsNotEmpty()
    @MaxLength(ARTICLE_EXCERPT_MAX_LENGTH)
    excerpt!: string;

    @ApiProperty({ enum: ArticleCategory, enumName: 'ArticleCategory' })
    @IsEnum(ArticleCategory)
    category!: ArticleCategory;

    @ApiProperty({
        example: 'https://cdn.avero.example/journal/2027/03/cover.jpg',
        maxLength: ARTICLE_URL_MAX_LENGTH,
    })
    @IsUrl(HTTPS_URL)
    @MaxLength(ARTICLE_URL_MAX_LENGTH)
    coverImageUrl!: string;

    @ApiProperty({ example: 'Lena Vogt', maxLength: ARTICLE_AUTHOR_MAX_LENGTH })
    @IsString()
    @IsNotEmpty()
    @MaxLength(ARTICLE_AUTHOR_MAX_LENGTH)
    authorName!: string;

    @ApiProperty({
        type: 'object',
        additionalProperties: true,
        description: 'TipTap document (BR-27 allow-list, at most 200 KB)',
        example: { type: 'doc', content: [] },
    })
    @IsObject()
    body!: Prisma.InputJsonObject;

    @ApiProperty({
        required: false,
        enum: ArticleStatus,
        enumName: 'ArticleStatus',
        default: ArticleStatus.draft,
    })
    @IsOptional()
    @IsEnum(ArticleStatus)
    status?: ArticleStatus;

    @ApiProperty({ ...DATE_TIME, required: false, nullable: true })
    @IsOptional()
    @isoDate
    @IsDate()
    publishedAt?: Date | null;

    @ApiProperty({
        type: String,
        required: false,
        nullable: true,
        maxLength: ARTICLE_META_TITLE_MAX_LENGTH,
    })
    @IsOptional()
    @IsString()
    @MaxLength(ARTICLE_META_TITLE_MAX_LENGTH)
    metaTitle?: string | null;

    @ApiProperty({
        type: String,
        required: false,
        nullable: true,
        maxLength: ARTICLE_META_DESCRIPTION_MAX_LENGTH,
    })
    @IsOptional()
    @IsString()
    @MaxLength(ARTICLE_META_DESCRIPTION_MAX_LENGTH)
    metaDescription?: string | null;

    @ApiProperty({
        type: String,
        required: false,
        nullable: true,
        maxLength: ARTICLE_URL_MAX_LENGTH,
    })
    @IsOptional()
    @IsUrl(HTTPS_URL)
    @MaxLength(ARTICLE_URL_MAX_LENGTH)
    ogImageUrl?: string | null;
}

/** E-24: any subset of E-23 plus the `updatedAt` the editor loaded (optimistic lock). */
export class UpdateArticleDto extends PartialType(CreateArticleDto) {
    @ApiProperty(DATE_TIME)
    @isoDate
    @IsDate()
    expectedUpdatedAt!: Date;
}

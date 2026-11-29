import { ApiProperty, OmitType } from '@nestjs/swagger';
import { Prisma } from '../../../../../generated/prisma/client.js';
import { ArticleStatus } from '../../../../../generated/prisma/enums.js';
import { ArticleListItemDto } from './article-response.dto.js';

const NULLABLE_DATE = {
    type: String,
    format: 'date-time',
    nullable: true,
} as const;
const NULLABLE_STRING = { type: String, nullable: true } as const;

/** E-21 item: E-06's fields plus `id`, `status`, `updatedAt`; drafts may have no date. */
export class AdminArticleListItemDto extends OmitType(ArticleListItemDto, [
    'publishedAt',
] as const) {
    @ApiProperty({ example: 'cm5x0k2l40000abcd1234efgh' })
    id!: string;

    @ApiProperty({ enum: ArticleStatus, enumName: 'ArticleStatus' })
    status!: ArticleStatus;

    @ApiProperty(NULLABLE_DATE)
    publishedAt!: Date | null;

    @ApiProperty({ type: String, format: 'date-time' })
    updatedAt!: Date;
}

export class AdminArticlePageDto {
    @ApiProperty({ type: [AdminArticleListItemDto] })
    items!: AdminArticleListItemDto[];

    @ApiProperty({ type: String, nullable: true })
    nextCursor!: string | null;
}

/** E-22: the article as stored (D-10), SEO fields raw, without fallbacks. */
export class AdminArticleDto extends AdminArticleListItemDto {
    @ApiProperty({
        type: 'object',
        additionalProperties: true,
        description: 'TipTap document (BR-27 allow-list)',
        example: { type: 'doc', content: [] },
    })
    body!: Prisma.JsonValue;

    @ApiProperty(NULLABLE_STRING)
    metaTitle!: string | null;

    @ApiProperty(NULLABLE_STRING)
    metaDescription!: string | null;

    @ApiProperty(NULLABLE_STRING)
    ogImageUrl!: string | null;

    @ApiProperty(NULLABLE_DATE)
    revalidatedAt!: Date | null;

    @ApiProperty({ example: 'cm5x0k2l40000abcd1234efgh' })
    createdById!: string;

    @ApiProperty({ example: 'cm5x0k2l40000abcd1234efgh' })
    updatedById!: string;

    @ApiProperty({ type: String, format: 'date-time' })
    createdAt!: Date;
}

export const adminArticleListSelect = {
    id: true,
    slug: true,
    title: true,
    excerpt: true,
    category: true,
    coverImageUrl: true,
    authorName: true,
    status: true,
    publishedAt: true,
    updatedAt: true,
} as const satisfies Prisma.ArticleSelect;

export const adminArticleSelect = {
    ...adminArticleListSelect,
    body: true,
    metaTitle: true,
    metaDescription: true,
    ogImageUrl: true,
    revalidatedAt: true,
    createdById: true,
    updatedById: true,
    createdAt: true,
} as const satisfies Prisma.ArticleSelect;

export type AdminArticleRow = Prisma.ArticleGetPayload<{
    select: typeof adminArticleSelect;
}>;

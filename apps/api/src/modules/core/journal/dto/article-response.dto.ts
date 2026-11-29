import { ApiProperty } from '@nestjs/swagger';
import { Prisma } from '../../../../../generated/prisma/client.js';
import { ArticleCategory } from '../../../../../generated/prisma/enums.js';

export class ArticleListItemDto {
    @ApiProperty({ example: 'drawing-the-gt' })
    slug!: string;

    @ApiProperty({ example: 'Drawing the GT' })
    title!: string;

    @ApiProperty({ example: 'How the GT got its line.' })
    excerpt!: string;

    @ApiProperty({ enum: ArticleCategory, enumName: 'ArticleCategory' })
    category!: ArticleCategory;

    @ApiProperty({
        example: 'https://cdn.avero.example/journal/2027/03/cover.jpg',
    })
    coverImageUrl!: string;

    @ApiProperty({ example: 'Lena Vogt' })
    authorName!: string;

    @ApiProperty({ type: String, format: 'date-time' })
    publishedAt!: Date;
}

/** E-06: published journal list (F-09). */
export class ArticlePageDto {
    @ApiProperty({ type: [ArticleListItemDto] })
    items!: ArticleListItemDto[];

    @ApiProperty({ type: String, nullable: true })
    nextCursor!: string | null;
}

/** BR-29: never null; each field falls back as in D-10. */
export class ArticleSeoDto {
    @ApiProperty({ example: 'Drawing the GT · AVERO' })
    metaTitle!: string;

    @ApiProperty({ example: 'How the GT got its line.' })
    metaDescription!: string;

    @ApiProperty({
        example: 'https://cdn.avero.example/journal/2027/03/cover.jpg',
    })
    ogImageUrl!: string;
}

/** E-07: list item fields plus the body and resolved SEO. */
export class ArticleDto extends ArticleListItemDto {
    @ApiProperty({
        type: 'object',
        additionalProperties: true,
        description: 'TipTap document (BR-27 allow-list)',
        example: { type: 'doc', content: [] },
    })
    body!: Prisma.JsonValue;

    @ApiProperty({ type: ArticleSeoDto })
    seo!: ArticleSeoDto;
}

/** List rows carry `id` and `updatedAt` for the cursor and ETag; the mapper drops them. */
export const articleListSelect = {
    id: true,
    slug: true,
    title: true,
    excerpt: true,
    category: true,
    coverImageUrl: true,
    authorName: true,
    publishedAt: true,
    updatedAt: true,
} as const satisfies Prisma.ArticleSelect;

export const articleDetailSelect = {
    ...articleListSelect,
    body: true,
    metaTitle: true,
    metaDescription: true,
    ogImageUrl: true,
} as const satisfies Prisma.ArticleSelect;

export type ArticleListRow = Prisma.ArticleGetPayload<{
    select: typeof articleListSelect;
}>;

export type ArticleDetailRow = Prisma.ArticleGetPayload<{
    select: typeof articleDetailSelect;
}>;

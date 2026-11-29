import { validationFailed } from '../../../common/errors/validation.js';
import type { UpdateArticleDto } from './dto/index.js';

/** E-24 fields the article cannot be without; SEO fields and `publishedAt` may be null. */
const REQUIRED_FIELDS = [
    'slug',
    'title',
    'excerpt',
    'category',
    'coverImageUrl',
    'authorName',
    'body',
    'status',
] as const satisfies readonly (keyof UpdateArticleDto)[];

/**
 * `PartialType` marks every field `@IsOptional()`, which lets `null` through as
 * well as absence. A null required field would reach the database as a 500, so
 * it is a VALIDATION_FAILED here.
 */
export const rejectNulls = (dto: Partial<UpdateArticleDto>): void => {
    const nulled = REQUIRED_FIELDS.filter((field) => dto[field] === null);
    if (nulled.length > 0) {
        throw validationFailed(
            nulled.map((path) => ({
                path,
                rule: 'isNotNull',
                message: `${path} cannot be null`,
            })),
        );
    }
};

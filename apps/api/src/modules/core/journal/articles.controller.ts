import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { CacheClass } from '../../../common/decorators/cache-class.decorator.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { ArticlesService } from './articles.service.js';
import { ArticleDto, ArticlePageDto, ArticleQueryDto } from './dto/index.js';

@ApiTags('journal')
@Controller('articles')
export class ArticlesController {
    constructor(private readonly articles: ArticlesService) {}

    @Get()
    @CacheClass('journal')
    @ApiOperation({ summary: 'E-06: published journal list, newest first' })
    @ApiEnvelope(ArticlePageDto)
    @ApiErrors(ErrorCode.VALIDATION_FAILED, ErrorCode.SERVICE_UNAVAILABLE)
    list(@Query() query: ArticleQueryDto) {
        return this.articles.list(query);
    }

    @Get(':slug')
    @CacheClass('journal')
    @ApiOperation({ summary: 'E-07: one published article with resolved SEO' })
    @ApiParam({ name: 'slug', example: 'drawing-the-gt' })
    @ApiEnvelope(ArticleDto)
    @ApiErrors(ErrorCode.ARTICLE_NOT_FOUND)
    // Q-ER-06: a malformed slug is the same 404 as a draft or a missing one.
    findBySlug(@Param('slug') slug: string) {
        return this.articles.findBySlug(slug);
    }
}

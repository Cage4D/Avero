import {
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    Patch,
    Post,
    Query,
    UseGuards,
} from '@nestjs/common';
import {
    ApiBearerAuth,
    ApiCookieAuth,
    ApiNoContentResponse,
    ApiOperation,
    ApiTags,
} from '@nestjs/swagger';
import { AdminRole } from '../../../../generated/prisma/enums.js';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { ACCESS_COOKIE } from '../../../common/enums/auth.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    CurrentUser,
    JwtAuthGuard,
    OriginGuard,
    Roles,
    RolesGuard,
    type AuthUser,
} from '../../../common/security/index.js';
import { AdminArticlesService } from './admin-articles.service.js';
import { ArticleEditorService } from './article-editor.service.js';
import {
    AdminArticleDto,
    AdminArticlePageDto,
    AdminArticleQueryDto,
    ArticleIdParamDto,
    CreateArticleDto,
    UpdateArticleDto,
} from './dto/index.js';

const ADMIN_ERRORS = [ErrorCode.UNAUTHORIZED, ErrorCode.FORBIDDEN] as const;

@ApiTags('admin-journal')
@Controller('admin/articles')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AdminRole.admin)
@ApiCookieAuth(ACCESS_COOKIE)
@ApiBearerAuth()
export class AdminArticlesController {
    constructor(
        private readonly articles: AdminArticlesService,
        private readonly editor: ArticleEditorService,
    ) {}

    @Get()
    @ApiOperation({ summary: 'E-21: every article, drafts included' })
    @ApiEnvelope(AdminArticlePageDto)
    @ApiErrors(ErrorCode.VALIDATION_FAILED, ...ADMIN_ERRORS)
    list(@Query() query: AdminArticleQueryDto) {
        return this.articles.list(query);
    }

    @Get(':id')
    @ApiOperation({ summary: 'E-22: one article as stored' })
    @ApiEnvelope(AdminArticleDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.ARTICLE_NOT_FOUND,
        ...ADMIN_ERRORS,
    )
    get(@Param() { id }: ArticleIdParamDto) {
        return this.articles.get(id);
    }

    @Post()
    @UseGuards(OriginGuard)
    @ApiOperation({ summary: 'E-23: create an article' })
    @ApiEnvelope(AdminArticleDto, { status: HttpStatus.CREATED })
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.SLUG_TAKEN,
        ErrorCode.INVALID_STATUS_TRANSITION,
        ...ADMIN_ERRORS,
    )
    create(@Body() dto: CreateArticleDto, @CurrentUser() user: AuthUser) {
        return this.editor.create(dto, user);
    }

    @Patch(':id')
    @UseGuards(OriginGuard)
    @ApiOperation({ summary: 'E-24: edit an article (optimistic lock)' })
    @ApiEnvelope(AdminArticleDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.ARTICLE_NOT_FOUND,
        ErrorCode.SLUG_TAKEN,
        ErrorCode.CONFLICT,
        ErrorCode.INVALID_STATUS_TRANSITION,
        ...ADMIN_ERRORS,
    )
    update(
        @Param() { id }: ArticleIdParamDto,
        @Body() dto: UpdateArticleDto,
        @CurrentUser() user: AuthUser,
    ) {
        return this.editor.update(id, dto, user);
    }

    @Delete(':id')
    @UseGuards(OriginGuard)
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({ summary: 'E-25: delete an article' })
    @ApiNoContentResponse()
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.ARTICLE_NOT_FOUND,
        ...ADMIN_ERRORS,
    )
    remove(@Param() { id }: ArticleIdParamDto): Promise<void> {
        return this.editor.remove(id);
    }
}

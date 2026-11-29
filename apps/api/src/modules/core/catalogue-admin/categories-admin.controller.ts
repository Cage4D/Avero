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
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import {
    CurrentUser,
    OriginGuard,
    type AuthUser,
} from '../../../common/security/index.js';
import {
    CatalogueAdmin,
    GET_ERRORS,
    READ_ERRORS,
    WRITE_ERRORS,
} from './admin-guards.js';
import { CategoriesAdminService } from './categories-admin.service.js';
import { OptionReadsService } from './option-reads.service.js';
import {
    AdminCategoryDto,
    AdminCategoryPageDto,
    CatalogueIdParamDto,
    CatalogueListQueryDto,
    CreateCategoryDto,
    CategoryWriteResponseDto,
    UpdateCategoryDto,
} from './dto/index.js';

@ApiTags('admin-catalogue')
@Controller('admin/categories')
@CatalogueAdmin()
export class CategoriesAdminController {
    constructor(
        private readonly categories: CategoriesAdminService,
        private readonly reads: OptionReadsService,
    ) {}

    @Get()
    @ApiOperation({ summary: 'E-29: option categories in sort order' })
    @ApiEnvelope(AdminCategoryPageDto)
    @ApiErrors(...READ_ERRORS)
    list(@Query() query: CatalogueListQueryDto) {
        return this.reads.listCategories(query);
    }

    @Get(':id')
    @ApiOperation({ summary: 'E-29: one category' })
    @ApiEnvelope(AdminCategoryDto)
    @ApiErrors(...GET_ERRORS)
    get(@Param() { id }: CatalogueIdParamDto) {
        return this.reads.getCategory(id);
    }

    @Post()
    @UseGuards(OriginGuard)
    @ApiOperation({ summary: 'E-29: create a category' })
    @ApiEnvelope(CategoryWriteResponseDto, { status: HttpStatus.CREATED })
    @ApiErrors(...WRITE_ERRORS)
    create(@Body() dto: CreateCategoryDto, @CurrentUser() user: AuthUser) {
        return this.categories.create(dto, user);
    }

    @Patch(':id')
    @UseGuards(OriginGuard)
    @ApiOperation({
        summary:
            'E-29: edit a category (selection, required, sortOrder bump the version)',
    })
    @ApiEnvelope(CategoryWriteResponseDto)
    @ApiErrors(...WRITE_ERRORS)
    update(
        @Param() { id }: CatalogueIdParamDto,
        @Body() dto: UpdateCategoryDto,
        @CurrentUser() user: AuthUser,
    ) {
        return this.categories.update(id, dto, user);
    }

    @Delete(':id')
    @UseGuards(OriginGuard)
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({ summary: 'E-29: delete a category without options' })
    @ApiNoContentResponse()
    @ApiErrors(...WRITE_ERRORS)
    remove(
        @Param() { id }: CatalogueIdParamDto,
        @CurrentUser() user: AuthUser,
    ): Promise<void> {
        return this.categories.remove(id, user);
    }
}

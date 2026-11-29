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
import { ModelsAdminService } from './models-admin.service.js';
import { ModelReadsService } from './model-reads.service.js';
import {
    AdminModelDto,
    AdminModelPageDto,
    CatalogueIdParamDto,
    CatalogueListQueryDto,
    CreateModelDto,
    ModelWriteResponseDto,
    UpdateModelDto,
} from './dto/index.js';

@ApiTags('admin-catalogue')
@Controller('admin/models')
@CatalogueAdmin()
export class ModelsAdminController {
    constructor(
        private readonly models: ModelsAdminService,
        private readonly reads: ModelReadsService,
    ) {}

    @Get()
    @ApiOperation({ summary: 'E-27: models in sort order' })
    @ApiEnvelope(AdminModelPageDto)
    @ApiErrors(...READ_ERRORS)
    list(@Query() query: CatalogueListQueryDto) {
        return this.reads.listModels(query);
    }

    @Get(':id')
    @ApiOperation({ summary: 'E-27: one model' })
    @ApiEnvelope(AdminModelDto)
    @ApiErrors(...GET_ERRORS)
    get(@Param() { id }: CatalogueIdParamDto) {
        return this.reads.getModel(id);
    }

    @Post()
    @UseGuards(OriginGuard)
    @ApiOperation({ summary: 'E-27: create a model' })
    @ApiEnvelope(ModelWriteResponseDto, { status: HttpStatus.CREATED })
    @ApiErrors(...WRITE_ERRORS)
    create(@Body() dto: CreateModelDto, @CurrentUser() user: AuthUser) {
        return this.models.create(dto, user);
    }

    @Patch(':id')
    @UseGuards(OriginGuard)
    @ApiOperation({
        summary: 'E-27: edit a model (status bumps the rules version)',
    })
    @ApiEnvelope(ModelWriteResponseDto)
    @ApiErrors(...WRITE_ERRORS)
    update(
        @Param() { id }: CatalogueIdParamDto,
        @Body() dto: UpdateModelDto,
        @CurrentUser() user: AuthUser,
    ) {
        return this.models.update(id, dto, user);
    }

    @Delete(':id')
    @UseGuards(OriginGuard)
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({ summary: 'E-27: delete a model without trims or assets' })
    @ApiNoContentResponse()
    @ApiErrors(...WRITE_ERRORS)
    remove(
        @Param() { id }: CatalogueIdParamDto,
        @CurrentUser() user: AuthUser,
    ): Promise<void> {
        return this.models.remove(id, user);
    }
}

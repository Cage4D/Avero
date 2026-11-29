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
import { TrimsAdminService } from './trims-admin.service.js';
import { ModelReadsService } from './model-reads.service.js';
import {
    AdminTrimDto,
    AdminTrimPageDto,
    CatalogueIdParamDto,
    TrimListQueryDto,
    CreateTrimDto,
    TrimWriteResponseDto,
    UpdateTrimDto,
} from './dto/index.js';

@ApiTags('admin-catalogue')
@Controller('admin/trims')
@CatalogueAdmin()
export class TrimsAdminController {
    constructor(
        private readonly trims: TrimsAdminService,
        private readonly reads: ModelReadsService,
    ) {}

    @Get()
    @ApiOperation({
        summary: 'E-28: trims in sort order, optionally for one model',
    })
    @ApiEnvelope(AdminTrimPageDto)
    @ApiErrors(...READ_ERRORS)
    list(@Query() query: TrimListQueryDto) {
        return this.reads.listTrims(query);
    }

    @Get(':id')
    @ApiOperation({ summary: 'E-28: one trim' })
    @ApiEnvelope(AdminTrimDto)
    @ApiErrors(...GET_ERRORS)
    get(@Param() { id }: CatalogueIdParamDto) {
        return this.reads.getTrim(id);
    }

    @Post()
    @UseGuards(OriginGuard)
    @ApiOperation({ summary: 'E-28: create a trim (bumps the rules version)' })
    @ApiEnvelope(TrimWriteResponseDto, { status: HttpStatus.CREATED })
    @ApiErrors(...WRITE_ERRORS)
    create(@Body() dto: CreateTrimDto, @CurrentUser() user: AuthUser) {
        return this.trims.create(dto, user);
    }

    @Patch(':id')
    @UseGuards(OriginGuard)
    @ApiOperation({
        summary: 'E-28: edit a trim (basePrice bumps the rules version)',
    })
    @ApiEnvelope(TrimWriteResponseDto)
    @ApiErrors(...WRITE_ERRORS)
    update(
        @Param() { id }: CatalogueIdParamDto,
        @Body() dto: UpdateTrimDto,
        @CurrentUser() user: AuthUser,
    ) {
        return this.trims.update(id, dto, user);
    }

    @Delete(':id')
    @UseGuards(OriginGuard)
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({
        summary: 'E-28: delete a trim without builds (bumps the rules version)',
    })
    @ApiNoContentResponse()
    @ApiErrors(...WRITE_ERRORS)
    remove(
        @Param() { id }: CatalogueIdParamDto,
        @CurrentUser() user: AuthUser,
    ): Promise<void> {
        return this.trims.remove(id, user);
    }
}

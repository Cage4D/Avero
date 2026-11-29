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
import { ErrorCode } from '../../../common/enums/error-codes.js';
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
import { OptionsAdminService } from './options-admin.service.js';
import { OptionReadsService } from './option-reads.service.js';
import {
    AdminOptionDto,
    AdminOptionPageDto,
    CatalogueIdParamDto,
    OptionListQueryDto,
    CreateOptionDto,
    OptionWriteResponseDto,
    UpdateOptionDto,
} from './dto/index.js';

@ApiTags('admin-catalogue')
@Controller('admin/options')
@CatalogueAdmin()
export class OptionsAdminController {
    constructor(
        private readonly options: OptionsAdminService,
        private readonly reads: OptionReadsService,
    ) {}

    @Get()
    @ApiOperation({
        summary: 'E-30: options in sort order, optionally for one category',
    })
    @ApiEnvelope(AdminOptionPageDto)
    @ApiErrors(...READ_ERRORS)
    list(@Query() query: OptionListQueryDto) {
        return this.reads.listOptions(query);
    }

    @Get(':id')
    @ApiOperation({ summary: 'E-30: one option' })
    @ApiEnvelope(AdminOptionDto)
    @ApiErrors(...GET_ERRORS)
    get(@Param() { id }: CatalogueIdParamDto) {
        return this.reads.getOption(id);
    }

    @Post()
    @UseGuards(OriginGuard)
    @ApiOperation({ summary: 'E-30: create an option' })
    @ApiEnvelope(OptionWriteResponseDto, { status: HttpStatus.CREATED })
    @ApiErrors(...WRITE_ERRORS)
    create(@Body() dto: CreateOptionDto, @CurrentUser() user: AuthUser) {
        return this.options.create(dto, user);
    }

    @Patch(':id')
    @UseGuards(OriginGuard)
    @ApiOperation({
        summary:
            'E-30: edit an option (isDefault, categoryCode, sortOrder bump the version)',
    })
    @ApiEnvelope(OptionWriteResponseDto)
    @ApiErrors(...WRITE_ERRORS, ErrorCode.RULE_CONFLICT)
    update(
        @Param() { id }: CatalogueIdParamDto,
        @Body() dto: UpdateOptionDto,
        @CurrentUser() user: AuthUser,
    ) {
        return this.options.update(id, dto, user);
    }

    @Delete(':id')
    @UseGuards(OriginGuard)
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({ summary: 'E-30: delete an unreferenced option' })
    @ApiNoContentResponse()
    @ApiErrors(...WRITE_ERRORS)
    remove(
        @Param() { id }: CatalogueIdParamDto,
        @CurrentUser() user: AuthUser,
    ): Promise<void> {
        return this.options.remove(id, user);
    }
}

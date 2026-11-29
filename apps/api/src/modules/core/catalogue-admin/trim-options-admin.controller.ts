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
import { CatalogueAdmin, GET_ERRORS, WRITE_ERRORS } from './admin-guards.js';
import { TrimOptionsAdminService } from './trim-options-admin.service.js';
import { ModelReadsService } from './model-reads.service.js';
import {
    AdminTrimOptionPageDto,
    CatalogueListQueryDto,
    CreateTrimOptionDto,
    TrimIdParamDto,
    TrimOptionParamDto,
    TrimOptionWriteResponseDto,
    UpdateTrimOptionDto,
} from './dto/index.js';

@ApiTags('admin-catalogue')
@Controller('admin/trims/:trimId/options')
@CatalogueAdmin()
export class TrimOptionsAdminController {
    constructor(
        private readonly trimOptions: TrimOptionsAdminService,
        private readonly reads: ModelReadsService,
    ) {}

    @Get()
    @ApiOperation({ summary: 'E-31: options offered on a trim, with prices' })
    @ApiEnvelope(AdminTrimOptionPageDto)
    @ApiErrors(...GET_ERRORS)
    list(
        @Param() { trimId }: TrimIdParamDto,
        @Query() query: CatalogueListQueryDto,
    ) {
        return this.reads.listTrimOptions(trimId, query);
    }

    @Post()
    @UseGuards(OriginGuard)
    @ApiOperation({
        summary: 'E-31: offer an option on a trim (bumps the rules version)',
    })
    @ApiEnvelope(TrimOptionWriteResponseDto, { status: HttpStatus.CREATED })
    @ApiErrors(...WRITE_ERRORS)
    create(
        @Param() { trimId }: TrimIdParamDto,
        @Body() dto: CreateTrimOptionDto,
        @CurrentUser() user: AuthUser,
    ) {
        return this.trimOptions.create(trimId, dto, user);
    }

    @Patch(':optionId')
    @UseGuards(OriginGuard)
    @ApiOperation({
        summary:
            'E-31: change an offered option’s price (bumps the rules version)',
    })
    @ApiEnvelope(TrimOptionWriteResponseDto)
    @ApiErrors(...WRITE_ERRORS)
    update(
        @Param() { trimId, optionId }: TrimOptionParamDto,
        @Body() dto: UpdateTrimOptionDto,
        @CurrentUser() user: AuthUser,
    ) {
        return this.trimOptions.update(trimId, optionId, dto, user);
    }

    @Delete(':optionId')
    @UseGuards(OriginGuard)
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({
        summary:
            'E-31: withdraw an option from a trim (bumps the rules version)',
    })
    @ApiNoContentResponse()
    @ApiErrors(...WRITE_ERRORS)
    remove(
        @Param() { trimId, optionId }: TrimOptionParamDto,
        @CurrentUser() user: AuthUser,
    ): Promise<void> {
        return this.trimOptions.remove(trimId, optionId, user);
    }
}

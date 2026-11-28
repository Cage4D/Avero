import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CatalogueService } from './catalogue.service.js';
import {
    ConfiguratorResponseDto,
    LineupResponseDto,
    ModelCodeParamDto,
    ModelResponseDto,
} from './dto/index.js';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { CacheClass } from '../../../common/decorators/cache-class.decorator.js';

@ApiTags('catalogue')
@Controller('models')
export class CatalogueController {
    constructor(private readonly catalogueService: CatalogueService) {}

    @Get()
    @CacheClass('catalogue')
    @ApiOperation({ summary: 'The lineup, teasers included' })
    @ApiEnvelope(LineupResponseDto)
    @ApiErrors(ErrorCode.SERVICE_UNAVAILABLE)
    findLineup() {
        return this.catalogueService.findLineup();
    }

    @Get(':code')
    @CacheClass('catalogue')
    @ApiOperation({ summary: 'Model detail with trims and specs' })
    @ApiEnvelope(ModelResponseDto)
    @ApiErrors(ErrorCode.VALIDATION_FAILED, ErrorCode.MODEL_NOT_FOUND)
    findModel(@Param() { code }: ModelCodeParamDto) {
        return this.catalogueService.findModel(code);
    }

    @Get(':code/configurator')
    @CacheClass('catalogue')
    @ApiOperation({ summary: 'Everything the configurator needs, in one call' })
    @ApiEnvelope(ConfiguratorResponseDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.MODEL_NOT_FOUND,
        ErrorCode.MODEL_NOT_CONFIGURABLE,
    )
    findConfigurator(@Param() { code }: ModelCodeParamDto) {
        return this.catalogueService.findConfigurator(code);
    }
}

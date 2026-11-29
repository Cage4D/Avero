import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { CacheClass } from '../../../common/decorators/cache-class.decorator.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { ModelCodeParamDto } from '../catalogue/dto/index.js';
import { AssetManifestService } from './asset-manifest.service.js';
import { AssetManifestDto } from './dto/index.js';

@ApiTags('assets')
@Controller('models')
export class AssetManifestController {
    constructor(private readonly manifests: AssetManifestService) {}

    @Get(':code/assets')
    @CacheClass('manifest')
    @ApiOperation({
        summary: 'E-04: the live 3D asset manifest by device tier',
    })
    @ApiEnvelope(AssetManifestDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.MODEL_NOT_FOUND,
        ErrorCode.MODEL_NOT_CONFIGURABLE,
        ErrorCode.ASSET_NOT_PUBLISHED,
    )
    findManifest(@Param() { code }: ModelCodeParamDto) {
        return this.manifests.findManifest(code);
    }
}

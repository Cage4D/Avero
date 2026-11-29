import { Module } from '@nestjs/common';
import { AVERO_CODE_RANDOM } from '../../../common/enums/builds.js';
import { cryptoRandomSource } from '../../../lib/avero-code.js';
import { CatalogueModule } from '../catalogue/catalogue.module.js';
import { BuildsController } from './builds.controller.js';
import { BuildsService } from './builds.service.js';

@Module({
    imports: [CatalogueModule],
    controllers: [BuildsController],
    providers: [
        BuildsService,
        { provide: AVERO_CODE_RANDOM, useValue: cryptoRandomSource },
    ],
})
export class BuildsModule {}

import { Module } from '@nestjs/common';
import { CatalogueController } from './catalogue.controller.js';
import { CatalogueService } from './catalogue.service.js';
import { ConfiguratorSnapshotService } from './configurator-snapshot.service.js';

@Module({
    controllers: [CatalogueController],
    providers: [CatalogueService, ConfiguratorSnapshotService],
    exports: [ConfiguratorSnapshotService],
})
export class CatalogueModule {}

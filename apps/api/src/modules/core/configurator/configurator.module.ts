import { Module } from '@nestjs/common';
import { CatalogueModule } from '../catalogue/catalogue.module.js';
import { ConfiguratorController } from './configurator.controller.js';
import { ConfiguratorService } from './configurator.service.js';

@Module({
    imports: [CatalogueModule],
    controllers: [ConfiguratorController],
    providers: [ConfiguratorService],
})
export class ConfiguratorModule {}

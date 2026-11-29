import { Module } from '@nestjs/common';
import { CategoriesAdminController } from './categories-admin.controller.js';
import { CategoriesAdminService } from './categories-admin.service.js';
import { CatalogueInvariantService } from './catalogue-invariant.service.js';
import { CataloguePager } from './catalogue-pager.js';
import { CatalogueWarningsService } from './catalogue-warnings.service.js';
import { CatalogueWriteService } from './catalogue-write.service.js';
import { ModelsAdminController } from './models-admin.controller.js';
import { ModelReadsService } from './model-reads.service.js';
import { ModelsAdminService } from './models-admin.service.js';
import { OptionsAdminController } from './options-admin.controller.js';
import { OptionReadsService } from './option-reads.service.js';
import { OptionsAdminService } from './options-admin.service.js';
import { RulesAdminController } from './rules-admin.controller.js';
import { RulesAdminService } from './rules-admin.service.js';
import { TrimOptionsAdminController } from './trim-options-admin.controller.js';
import { TrimOptionsAdminService } from './trim-options-admin.service.js';
import { TrimsAdminController } from './trims-admin.controller.js';
import { TrimsAdminService } from './trims-admin.service.js';

/** S-05: admin catalogue writes (E-27–E-32). */
@Module({
    controllers: [
        ModelsAdminController,
        TrimsAdminController,
        CategoriesAdminController,
        OptionsAdminController,
        TrimOptionsAdminController,
        RulesAdminController,
    ],
    providers: [
        ModelsAdminService,
        TrimsAdminService,
        CategoriesAdminService,
        OptionsAdminService,
        TrimOptionsAdminService,
        RulesAdminService,
        ModelReadsService,
        OptionReadsService,
        CatalogueWriteService,
        CatalogueInvariantService,
        CatalogueWarningsService,
        CataloguePager,
    ],
})
export class CatalogueAdminModule {}

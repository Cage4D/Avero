import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../../../common/clock/clock.js';
import { StorageModule } from '../../../common/storage/storage.module.js';
import { AssetAdminController } from './asset-admin.controller.js';
import { AssetAdminService } from './asset-admin.service.js';
import { AssetFileInspector } from './asset-file.inspector.js';
import { AssetManifestController } from './asset-manifest.controller.js';
import { AssetManifestService } from './asset-manifest.service.js';
import { AssetRegisterService } from './asset-register.service.js';
import { AssetUploadService } from './asset-upload.service.js';
import { AssetVerificationService } from './asset-verification.service.js';

@Module({
    imports: [StorageModule],
    controllers: [AssetManifestController, AssetAdminController],
    providers: [
        AssetManifestService,
        AssetAdminService,
        AssetUploadService,
        AssetRegisterService,
        AssetVerificationService,
        AssetFileInspector,
        { provide: CLOCK, useValue: systemClock },
    ],
})
export class AssetsModule {}

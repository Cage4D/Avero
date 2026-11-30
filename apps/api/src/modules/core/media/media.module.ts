import { Module } from '@nestjs/common';
import { StorageModule } from '../../../common/storage/storage.module.js';
import { ImageSanitizer } from './image-sanitizer.js';
import { MediaController } from './media.controller.js';
import { MediaService } from './media.service.js';

/** E-26 admin media (S-13); journal articles reference the URLs it returns. */
@Module({
    imports: [StorageModule],
    controllers: [MediaController],
    providers: [MediaService, ImageSanitizer],
})
export class MediaModule {}

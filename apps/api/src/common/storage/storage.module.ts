import { Module } from '@nestjs/common';
import { BlobClient } from './blob.client.js';

/** Object storage (I-03, I-04); E-26 reuses it when it lands. */
@Module({
    providers: [BlobClient],
    exports: [BlobClient],
})
export class StorageModule {}

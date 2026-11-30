import { Module } from '@nestjs/common';
import { BlobClient } from './blob.client.js';
import { BlobWriter } from './blob-writer.js';

/** Object storage (I-03, I-04); E-26 reuses it when it lands. */
@Module({
    providers: [BlobClient, BlobWriter],
    exports: [BlobClient, BlobWriter],
})
export class StorageModule {}

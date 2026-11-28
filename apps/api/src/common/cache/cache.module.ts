import { Global, Module } from '@nestjs/common';
import { CacheService } from './cache.service.js';
import { EtagContext } from './etag-context.js';
import { RedisThrottlerStorage } from './throttler.storage.js';

@Global()
@Module({
    providers: [CacheService, RedisThrottlerStorage, EtagContext],
    exports: [CacheService, RedisThrottlerStorage, EtagContext],
})
export class CacheModule {}

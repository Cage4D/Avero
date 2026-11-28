import { Global, Module } from '@nestjs/common';
import { CacheService } from './cache.service.js';
import { RedisThrottlerStorage } from './throttler.storage.js';

@Global()
@Module({
    providers: [CacheService, RedisThrottlerStorage],
    exports: [CacheService, RedisThrottlerStorage],
})
export class CacheModule {}

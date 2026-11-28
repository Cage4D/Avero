import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './modules/core/auth/auth.module.js';
import { UsersModule } from './modules/core/users/users.module.js';
import { HealthModule } from './modules/core/health/health.module.js';
import { CatalogueModule } from './modules/core/catalogue/catalogue.module.js';
import { RepoModule } from './common/repos/repo.module.js';
import { PrismaModule } from './common/database/prisma.module.js';
import { ObservabilityModule } from './common/observability/observability.module.js';
import { CacheModule } from './common/cache/cache.module.js';
import { RedisThrottlerStorage } from './common/cache/throttler.storage.js';
import { THROTTLE_TTL_MS } from './common/enums/cache.js';
import { validateEnv } from './common/config/env.validation.js';

@Module({
    imports: [
        ConfigModule.forRoot({
            isGlobal: true,
            ignoreEnvFile: process.env.NODE_ENV === 'test',
            validate: validateEnv,
        }),
        PrismaModule,
        ObservabilityModule,
        CacheModule,
        ThrottlerModule.forRootAsync({
            inject: [ConfigService, RedisThrottlerStorage],
            useFactory: (
                config: ConfigService,
                storage: RedisThrottlerStorage,
            ) => ({
                throttlers: [
                    {
                        name: 'default',
                        ttl: THROTTLE_TTL_MS,
                        limit: config.getOrThrow<number>('THROTTLE_LIMIT'),
                    },
                ],
                storage,
            }),
        }),
        RepoModule,
        AuthModule,
        UsersModule,
        HealthModule,
        CatalogueModule,
    ],
    providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

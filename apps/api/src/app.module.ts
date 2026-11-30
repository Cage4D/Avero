import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AdminAuthModule } from './modules/core/admin-auth/admin-auth.module.js';
import { HealthModule } from './modules/core/health/health.module.js';
import { CatalogueModule } from './modules/core/catalogue/catalogue.module.js';
import { ConfiguratorModule } from './modules/core/configurator/configurator.module.js';
import { BuildsModule } from './modules/core/builds/builds.module.js';
import { AssetsModule } from './modules/core/assets/assets.module.js';
import { JournalModule } from './modules/core/journal/journal.module.js';
import { JobsModule } from './modules/core/jobs/jobs.module.js';
import { AdminBuildsModule } from './modules/core/admin-builds/admin-builds.module.js';
import { EnquiriesModule } from './modules/core/enquiries/enquiries.module.js';
import { MediaModule } from './modules/core/media/media.module.js';
import { CatalogueAdminModule } from './modules/core/catalogue-admin/catalogue-admin.module.js';
import { RepoModule } from './common/repos/repo.module.js';
import { PrismaModule } from './common/database/prisma.module.js';
import { ObservabilityModule } from './common/observability/observability.module.js';
import { CacheModule } from './common/cache/cache.module.js';
import { RedisThrottlerStorage } from './common/cache/throttler.storage.js';
import { THROTTLE_TTL_MS } from './common/enums/cache.js';
import { validateEnv } from './common/config/env.validation.js';
import { RateLimitGuard } from './common/security/rate-limit.guard.js';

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
        AdminAuthModule,
        HealthModule,
        CatalogueModule,
        ConfiguratorModule,
        BuildsModule,
        AssetsModule,
        JournalModule,
        JobsModule,
        AdminBuildsModule,
        EnquiriesModule,
        MediaModule,
        CatalogueAdminModule,
    ],
    providers: [{ provide: APP_GUARD, useClass: RateLimitGuard }],
})
export class AppModule {}

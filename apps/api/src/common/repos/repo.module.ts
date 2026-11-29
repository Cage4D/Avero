import { AdminUserRepo } from './admin-user.repo.js';
import { AdminSessionRepo } from './admin-session.repo.js';
import { CatalogueRepo } from './catalogue.repo.js';
import { BuildRepo } from './build.repo.js';
import { AssetRepo } from './asset.repo.js';
import { ArticleRepo } from './article.repo.js';
import { RetentionRepo } from './retention.repo.js';
import { EnquiryRepo } from './enquiry.repo.js';
import { CatalogueAdminRepo } from './catalogue-admin.repo.js';
import { Global, Module } from '@nestjs/common';

const repos = [
    AdminUserRepo,
    AdminSessionRepo,
    CatalogueRepo,
    BuildRepo,
    AssetRepo,
    ArticleRepo,
    RetentionRepo,
    EnquiryRepo,
    CatalogueAdminRepo,
];

@Global()
@Module({
    providers: repos,
    exports: repos,
})
export class RepoModule {}

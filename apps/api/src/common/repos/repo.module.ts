import { AdminUserRepo } from './admin-user.repo.js';
import { CatalogueRepo } from './catalogue.repo.js';
import { Global, Module } from '@nestjs/common';

const repos = [AdminUserRepo, CatalogueRepo];

@Global()
@Module({
    providers: repos,
    exports: repos,
})
export class RepoModule {}

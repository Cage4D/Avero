import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { CatalogueGuardQueries } from './catalogue-admin-guards.repo.js';
import { CatalogueModelQueries } from './catalogue-admin-models.repo.js';
import { CatalogueOptionQueries } from './catalogue-admin-options.repo.js';
import { CatalogueRuleQueries } from './catalogue-admin-rules.repo.js';

/** Every S-05 query, bound to one client: the pool for reads, or a write's transaction. */
export class CatalogueAdminQueries {
    readonly models: CatalogueModelQueries;
    readonly options: CatalogueOptionQueries;
    readonly rules: CatalogueRuleQueries;
    readonly guards: CatalogueGuardQueries;

    constructor(db: Prisma.TransactionClient) {
        this.models = new CatalogueModelQueries(db);
        this.options = new CatalogueOptionQueries(db);
        this.rules = new CatalogueRuleQueries(db);
        this.guards = new CatalogueGuardQueries(db);
    }
}

/** E-27–E-32 data access. Reads use the pool; writes go through `transaction`. */
@Injectable()
export class CatalogueAdminRepo extends CatalogueAdminQueries {
    constructor(private readonly prisma: PrismaService) {
        super(prisma);
    }

    /** One read-committed interactive transaction; callers take `guards.lock()` first. */
    transaction<T>(fn: (tx: CatalogueAdminQueries) => Promise<T>): Promise<T> {
        return this.prisma.$transaction((tx) =>
            fn(new CatalogueAdminQueries(tx)),
        );
    }
}

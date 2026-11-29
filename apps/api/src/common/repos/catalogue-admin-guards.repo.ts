import { Prisma } from '../../../generated/prisma/client.js';
import { CATALOGUE_WRITE_LOCK } from '../enums/catalogue-admin.js';
import { repoCall } from './repo-call.js';

/** Where a code is referenced outside the catalogue (INV-07). */
export interface CodeUse {
    builds: boolean;
    assets: boolean;
}

/** S-05 guard reads and the revision write, over any client (also inside a catalogue write). */
export class CatalogueGuardQueries {
    constructor(private readonly db: Prisma.TransactionClient) {}

    /**
     * D4: serialises every catalogue write for the rest of the transaction. A
     * transaction-scoped advisory lock works on an empty revision table and lets
     * the next `max(version)` read see the previous writer's commit.
     */
    async lock(): Promise<void> {
        await repoCall(
            'Failed to take the catalogue write lock',
            () =>
                this.db
                    .$executeRaw`SELECT pg_advisory_xact_lock(${CATALOGUE_WRITE_LOCK}::bigint)`,
        );
    }

    /** The current rules version, or null before the first revision. */
    async currentVersion(): Promise<number | null> {
        const { _max } = await repoCall(
            'Failed to read the rules version',
            () =>
                this.db.catalogueRevision.aggregate({
                    _max: { version: true },
                }),
        );
        return _max.version;
    }

    /** INV-09: the next version, recorded in the caller's transaction. Hold `lock()` first. */
    async recordRevision(
        summary: string,
        changedById: string,
    ): Promise<number> {
        const version = ((await this.currentVersion()) ?? 0) + 1;
        await repoCall('Failed to record the catalogue revision', () =>
            this.db.catalogueRevision.create({
                data: { version, summary, changedById },
            }),
        );
        return version;
    }

    /** INV-07: is this option code in a saved build or an asset version's variants? */
    async optionCodeUse(code: string): Promise<CodeUse> {
        const [build, asset] = await repoCall('Failed to check the code', () =>
            Promise.all([
                this.db.build.findFirst({
                    where: {
                        OR: [
                            { selectedOptionCodes: { has: code } },
                            { includedOptionCodes: { has: code } },
                        ],
                    },
                    select: { id: true },
                }),
                this.db.assetVersion.findFirst({
                    where: { variants: { has: code } },
                    select: { id: true },
                }),
            ]),
        );
        return { builds: build !== null, assets: asset !== null };
    }

    /** Builds snapshot `trimCode`; a trim that has builds keeps its code (indexed by trimId). */
    async trimHasBuilds(trimId: string): Promise<boolean> {
        const build = await repoCall('Failed to check the trim', () =>
            this.db.build.findFirst({
                where: { trimId },
                select: { id: true },
            }),
        );
        return build !== null;
    }

    /** INV-02 input: every live model's trims, offered options and in-scope rules. */
    async readSnapshotRows<
        M extends Prisma.ModelFindManyArgs,
        O extends Prisma.TrimOptionFindManyArgs,
        R extends Prisma.OptionRuleFindManyArgs,
    >(args: {
        models: Prisma.SelectSubset<M, Prisma.ModelFindManyArgs>;
        trimOptions: Prisma.SelectSubset<O, Prisma.TrimOptionFindManyArgs>;
        rules: Prisma.SelectSubset<R, Prisma.OptionRuleFindManyArgs>;
    }) {
        const [models, trimOptions, rules] = await repoCall(
            'Failed to read the catalogue for INV-02',
            () =>
                Promise.all([
                    this.db.model.findMany(args.models),
                    this.db.trimOption.findMany(args.trimOptions),
                    this.db.optionRule.findMany(args.rules),
                ]),
        );
        return { models, trimOptions, rules };
    }
}

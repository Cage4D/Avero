import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { RepoError } from '../errors/repo.error.js';
import { PrismaService } from '../database/prisma.service.js';

type Tx = Prisma.TransactionClient;

/** Inputs of the catalogue ETag (S-23), read alongside the data they describe. */
export interface CatalogueStamps {
    rulesVersion: number | null;
    modelUpdatedAt: Date | null;
    trimUpdatedAt: Date | null;
}

/**
 * Every read runs in one repeatable-read transaction, so the data, the rules
 * version and the ETag inputs come from the same snapshot (S-03 consistency).
 */
@Injectable()
export class CatalogueRepo {
    constructor(private readonly prisma: PrismaService) {}

    /** E-01: the lineup plus its ETag inputs. */
    async readLineup<T extends Prisma.ModelFindManyArgs>(
        args: Prisma.SelectSubset<T, Prisma.ModelFindManyArgs>,
    ) {
        return this.snapshot('Failed to read the lineup', async (tx) => {
            const [models, stamps] = await Promise.all([
                tx.model.findMany(args),
                this.stamps(tx),
            ]);
            return { models, stamps };
        });
    }

    /** E-02: one model plus the catalogue ETag inputs. */
    async readModelDetail<T extends Prisma.ModelFindUniqueArgs>(
        args: Prisma.SelectSubset<T, Prisma.ModelFindUniqueArgs>,
    ) {
        return this.snapshot('Failed to read the model', async (tx) => {
            const [model, stamps] = await Promise.all([
                tx.model.findUnique(args),
                this.stamps(tx),
            ]);
            return { model, stamps };
        });
    }

    /**
     * S-03: the model, its trim options and candidate rules, and the rules
     * version. Four Prisma operations; Prisma batches each relation level, so
     * the SQL statement count stays constant as the catalogue grows (Q-PF-03).
     */
    async readConfiguratorSnapshot<
        M extends Prisma.ModelFindUniqueArgs,
        O extends Prisma.TrimOptionFindManyArgs,
        R extends Prisma.OptionRuleFindManyArgs,
    >(args: {
        model: Prisma.SelectSubset<M, Prisma.ModelFindUniqueArgs>;
        trimOptions: Prisma.SelectSubset<O, Prisma.TrimOptionFindManyArgs>;
        rules: Prisma.SelectSubset<R, Prisma.OptionRuleFindManyArgs>;
    }) {
        return this.snapshot(
            'Failed to read the configurator snapshot',
            async (tx) => {
                const [model, trimOptions, rules, revision] = await Promise.all(
                    [
                        tx.model.findUnique(args.model),
                        tx.trimOption.findMany(args.trimOptions),
                        tx.optionRule.findMany(args.rules),
                        tx.catalogueRevision.aggregate({
                            _max: { version: true },
                        }),
                    ],
                );
                return {
                    model,
                    trimOptions,
                    rules,
                    rulesVersion: revision._max.version,
                };
            },
        );
    }

    private async stamps(tx: Tx): Promise<CatalogueStamps> {
        const [revisions, models, trims] = await Promise.all([
            tx.catalogueRevision.aggregate({ _max: { version: true } }),
            tx.model.aggregate({ _max: { updatedAt: true } }),
            tx.trim.aggregate({ _max: { updatedAt: true } }),
        ]);
        return {
            rulesVersion: revisions._max.version,
            modelUpdatedAt: models._max.updatedAt,
            trimUpdatedAt: trims._max.updatedAt,
        };
    }

    private async snapshot<T>(
        failure: string,
        read: (tx: Tx) => Promise<T>,
    ): Promise<T> {
        try {
            return await this.prisma.$transaction(read, {
                isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
            });
        } catch (error) {
            throw new RepoError(
                failure,
                HttpStatus.INTERNAL_SERVER_ERROR,
                error,
            );
        }
    }
}

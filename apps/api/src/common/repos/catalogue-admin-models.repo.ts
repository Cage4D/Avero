import { Prisma } from '../../../generated/prisma/client.js';
import { repoCall } from './repo-call.js';

/** E-27, E-28: models and trims, over any client (also inside a catalogue write). */
export class CatalogueModelQueries {
    constructor(private readonly db: Prisma.TransactionClient) {}

    findManyModels<T extends Prisma.ModelFindManyArgs>(
        args: Prisma.SelectSubset<T, Prisma.ModelFindManyArgs>,
    ) {
        return repoCall('Failed to list models', () =>
            this.db.model.findMany(args),
        );
    }

    findModel<T extends Prisma.ModelFindUniqueArgs>(
        args: Prisma.SelectSubset<T, Prisma.ModelFindUniqueArgs>,
    ) {
        return repoCall('Failed to find the model', () =>
            this.db.model.findUnique(args),
        );
    }

    createModel<T extends Prisma.ModelCreateArgs>(
        args: Prisma.SelectSubset<T, Prisma.ModelCreateArgs>,
    ) {
        return repoCall('Failed to create the model', () =>
            this.db.model.create(args),
        );
    }

    updateModel<T extends Prisma.ModelUpdateArgs>(
        args: Prisma.SelectSubset<T, Prisma.ModelUpdateArgs>,
    ) {
        return repoCall('Failed to update the model', () =>
            this.db.model.update(args),
        );
    }

    deleteModel<T extends Prisma.ModelDeleteArgs>(
        args: Prisma.SelectSubset<T, Prisma.ModelDeleteArgs>,
    ) {
        return repoCall('Failed to delete the model', () =>
            this.db.model.delete(args),
        );
    }

    findManyTrims<T extends Prisma.TrimFindManyArgs>(
        args: Prisma.SelectSubset<T, Prisma.TrimFindManyArgs>,
    ) {
        return repoCall('Failed to list trims', () =>
            this.db.trim.findMany(args),
        );
    }

    findTrim<T extends Prisma.TrimFindUniqueArgs>(
        args: Prisma.SelectSubset<T, Prisma.TrimFindUniqueArgs>,
    ) {
        return repoCall('Failed to find the trim', () =>
            this.db.trim.findUnique(args),
        );
    }

    createTrim<T extends Prisma.TrimCreateArgs>(
        args: Prisma.SelectSubset<T, Prisma.TrimCreateArgs>,
    ) {
        return repoCall('Failed to create the trim', () =>
            this.db.trim.create(args),
        );
    }

    updateTrim<T extends Prisma.TrimUpdateArgs>(
        args: Prisma.SelectSubset<T, Prisma.TrimUpdateArgs>,
    ) {
        return repoCall('Failed to update the trim', () =>
            this.db.trim.update(args),
        );
    }

    deleteTrim<T extends Prisma.TrimDeleteArgs>(
        args: Prisma.SelectSubset<T, Prisma.TrimDeleteArgs>,
    ) {
        return repoCall('Failed to delete the trim', () =>
            this.db.trim.delete(args),
        );
    }
}

import { Prisma } from '../../../generated/prisma/client.js';
import { repoCall } from './repo-call.js';

/** E-29, E-30: option categories and options, over any client (also inside a catalogue write). */
export class CatalogueOptionQueries {
    constructor(private readonly db: Prisma.TransactionClient) {}

    findManyCategories<T extends Prisma.OptionCategoryFindManyArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionCategoryFindManyArgs>,
    ) {
        return repoCall('Failed to list categories', () =>
            this.db.optionCategory.findMany(args),
        );
    }

    findCategory<T extends Prisma.OptionCategoryFindUniqueArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionCategoryFindUniqueArgs>,
    ) {
        return repoCall('Failed to find the category', () =>
            this.db.optionCategory.findUnique(args),
        );
    }

    createCategory<T extends Prisma.OptionCategoryCreateArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionCategoryCreateArgs>,
    ) {
        return repoCall('Failed to create the category', () =>
            this.db.optionCategory.create(args),
        );
    }

    updateCategory<T extends Prisma.OptionCategoryUpdateArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionCategoryUpdateArgs>,
    ) {
        return repoCall('Failed to update the category', () =>
            this.db.optionCategory.update(args),
        );
    }

    deleteCategory<T extends Prisma.OptionCategoryDeleteArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionCategoryDeleteArgs>,
    ) {
        return repoCall('Failed to delete the category', () =>
            this.db.optionCategory.delete(args),
        );
    }

    findManyOptions<T extends Prisma.OptionFindManyArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionFindManyArgs>,
    ) {
        return repoCall('Failed to list options', () =>
            this.db.option.findMany(args),
        );
    }

    findOption<T extends Prisma.OptionFindUniqueArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionFindUniqueArgs>,
    ) {
        return repoCall('Failed to find the option', () =>
            this.db.option.findUnique(args),
        );
    }

    createOption<T extends Prisma.OptionCreateArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionCreateArgs>,
    ) {
        return repoCall('Failed to create the option', () =>
            this.db.option.create(args),
        );
    }

    updateOption<T extends Prisma.OptionUpdateArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionUpdateArgs>,
    ) {
        return repoCall('Failed to update the option', () =>
            this.db.option.update(args),
        );
    }

    deleteOption<T extends Prisma.OptionDeleteArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionDeleteArgs>,
    ) {
        return repoCall('Failed to delete the option', () =>
            this.db.option.delete(args),
        );
    }
}

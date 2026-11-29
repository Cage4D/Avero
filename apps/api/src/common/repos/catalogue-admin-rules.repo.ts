import { Prisma } from '../../../generated/prisma/client.js';
import { repoCall } from './repo-call.js';

/** E-31, E-32: trim availability (with prices) and option rules, over any client (also inside a catalogue write). */
export class CatalogueRuleQueries {
    constructor(private readonly db: Prisma.TransactionClient) {}

    findManyTrimOptions<T extends Prisma.TrimOptionFindManyArgs>(
        args: Prisma.SelectSubset<T, Prisma.TrimOptionFindManyArgs>,
    ) {
        return repoCall('Failed to list trim options', () =>
            this.db.trimOption.findMany(args),
        );
    }

    findTrimOption<T extends Prisma.TrimOptionFindUniqueArgs>(
        args: Prisma.SelectSubset<T, Prisma.TrimOptionFindUniqueArgs>,
    ) {
        return repoCall('Failed to find the rule option', () =>
            this.db.trimOption.findUnique(args),
        );
    }

    createTrimOption<T extends Prisma.TrimOptionCreateArgs>(
        args: Prisma.SelectSubset<T, Prisma.TrimOptionCreateArgs>,
    ) {
        return repoCall('Failed to create the rule option', () =>
            this.db.trimOption.create(args),
        );
    }

    updateTrimOption<T extends Prisma.TrimOptionUpdateArgs>(
        args: Prisma.SelectSubset<T, Prisma.TrimOptionUpdateArgs>,
    ) {
        return repoCall('Failed to update the rule option', () =>
            this.db.trimOption.update(args),
        );
    }

    deleteTrimOption<T extends Prisma.TrimOptionDeleteArgs>(
        args: Prisma.SelectSubset<T, Prisma.TrimOptionDeleteArgs>,
    ) {
        return repoCall('Failed to delete the rule option', () =>
            this.db.trimOption.delete(args),
        );
    }

    findManyRules<T extends Prisma.OptionRuleFindManyArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionRuleFindManyArgs>,
    ) {
        return repoCall('Failed to list rules', () =>
            this.db.optionRule.findMany(args),
        );
    }

    findRule<T extends Prisma.OptionRuleFindUniqueArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionRuleFindUniqueArgs>,
    ) {
        return repoCall('Failed to find the rule', () =>
            this.db.optionRule.findUnique(args),
        );
    }

    createRule<T extends Prisma.OptionRuleCreateArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionRuleCreateArgs>,
    ) {
        return repoCall('Failed to create the rule', () =>
            this.db.optionRule.create(args),
        );
    }

    updateRule<T extends Prisma.OptionRuleUpdateArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionRuleUpdateArgs>,
    ) {
        return repoCall('Failed to update the rule', () =>
            this.db.optionRule.update(args),
        );
    }

    deleteRule<T extends Prisma.OptionRuleDeleteArgs>(
        args: Prisma.SelectSubset<T, Prisma.OptionRuleDeleteArgs>,
    ) {
        return repoCall('Failed to delete the rule', () =>
            this.db.optionRule.delete(args),
        );
    }

    /** Trim deletion: its trim-scoped rules go with it (no FK cascade on OptionRule.trim). */
    deleteRulesOfTrim(trimId: string) {
        return repoCall('Failed to delete the trim rules', () =>
            this.db.optionRule.deleteMany({ where: { trimId } }),
        );
    }
}

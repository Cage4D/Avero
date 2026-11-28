import { byKeys } from './compare.js';
import type { RulesSnapshot } from './rules-engine/types.js';
import type {
    CatalogueSnapshot,
    CatalogueOption,
    SnapshotRows,
} from './configurator-snapshot.types.js';

/**
 * Shapes S-03's rows. Trims arrive in sort order. Only categories and options
 * offered on some trim appear; a rule appears when its trim is null or one of
 * the model's, and each of its ends is offered on some trim.
 */
export const buildCatalogueSnapshot = (
    rows: SnapshotRows,
): CatalogueSnapshot => {
    const trimCode = new Map(rows.model.trims.map((t) => [t.id, t.code]));
    const offers = new Map<
        string,
        SnapshotRows['trimOptions'][number]['option']
    >();
    const priceBy = new Map<string, Map<string, number>>();
    for (const { trimId, price, option } of rows.trimOptions) {
        offers.set(option.id, option);
        priceBy.set(
            option.id,
            (priceBy.get(option.id) ?? new Map<string, number>()).set(
                trimId,
                price,
            ),
        );
    }

    type Category = CatalogueSnapshot['categories'][number];
    const categories = new Map<string, Category>();
    const priced: { category: Category; option: CatalogueOption }[] = [];
    for (const [id, { category, ...option }] of offers) {
        categories.set(category.code, category);
        const prices: Record<string, number> = {};
        for (const trim of rows.model.trims) {
            const price = priceBy.get(id)?.get(trim.id);
            if (price !== undefined) prices[trim.code] = price;
        }
        priced.push({
            category,
            option: { ...option, category: category.code, prices },
        });
    }

    const codeOf = (id: string | null) =>
        id === null ? null : offers.get(id)?.code;
    const rules = rows.rules.flatMap(
        ({ type, optionId, targetOptionId, trimId, message }) => {
            const option = codeOf(optionId);
            const target = codeOf(targetOptionId);
            const trim = trimId === null ? null : trimCode.get(trimId);
            if (!option || target === undefined || trim === undefined)
                return [];
            return [{ type, option, target, trim, message }];
        },
    );

    return {
        model: rows.model.code,
        rulesVersion: rows.rulesVersion,
        trims: rows.model.trims.map(({ code, name, basePrice }) => ({
            code,
            name,
            basePrice,
        })),
        categories: [...categories.values()].sort(
            byKeys(
                (c) => c.sortOrder,
                (c) => c.code,
            ),
        ),
        options: priced
            .sort(
                byKeys(
                    ({ category }) => category.sortOrder,
                    ({ category }) => category.code,
                    ({ option }) => option.sortOrder,
                    ({ option }) => option.code,
                ),
            )
            .map(({ option }) => option),
        rules: rules.sort(
            byKeys(
                (r) => r.type,
                (r) => r.option,
                (r) => r.target ?? '',
                (r) => r.trim ?? '',
            ),
        ),
    };
};

/** Looks a trim up by code (E-09, E-10); undefined if the model lacks it. */
export const rulesSnapshotFor = (
    snapshot: CatalogueSnapshot,
    code: string,
): RulesSnapshot | undefined => {
    const trim = snapshot.trims.find((t) => t.code === code);
    return trim && rulesSnapshotOf(snapshot, trim);
};

/**
 * S-01's input for one of the snapshot's trims: its offered options at its
 * prices, the categories they belong to, and the rules scoped to it with both
 * ends offered on it.
 */
export const rulesSnapshotOf = (
    snapshot: CatalogueSnapshot,
    trim: CatalogueSnapshot['trims'][number],
): RulesSnapshot => {
    const { code } = trim;
    const offered = snapshot.options.filter((o) => code in o.prices);
    const offeredCodes = new Set(offered.map((o) => o.code));
    const categoryCodes = new Set(offered.map((o) => o.category));

    return {
        trim: { code: trim.code, basePrice: trim.basePrice },
        rulesVersion: snapshot.rulesVersion,
        categories: snapshot.categories
            .filter((c) => categoryCodes.has(c.code))
            .map(({ code: c, selection, required, sortOrder }) => ({
                code: c,
                selection,
                required,
                sortOrder,
            })),
        options: offered.map((o) => ({
            code: o.code,
            category: o.category,
            price: o.prices[code],
            isDefault: o.isDefault,
            sortOrder: o.sortOrder,
        })),
        rules: snapshot.rules
            .filter(
                (r) =>
                    (r.trim === null || r.trim === code) &&
                    offeredCodes.has(r.option) &&
                    (r.target === null || offeredCodes.has(r.target)),
            )
            .map(({ type, option, target, message }) => ({
                type,
                option,
                target,
                message,
            })),
    };
};

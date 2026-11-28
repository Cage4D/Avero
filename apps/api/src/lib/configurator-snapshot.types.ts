import type { RuleType } from '../common/enums/rules-engine.js';
import type { SnapshotCategory } from './rules-engine/types.js';

/** Rows S-03 reads in one repeatable-read transaction. */
export interface SnapshotRows {
    model: {
        code: string;
        trims: { id: string; code: string; name: string; basePrice: number }[];
    };
    trimOptions: {
        trimId: string;
        price: number;
        option: {
            id: string;
            code: string;
            name: string;
            description: string | null;
            swatchHex: string | null;
            thumbnailUrl: string | null;
            isDefault: boolean;
            sortOrder: number;
            category: SnapshotCategory & { name: string };
        };
    }[];
    rules: {
        type: RuleType;
        optionId: string;
        targetOptionId: string | null;
        trimId: string | null;
        message: string;
    }[];
    rulesVersion: number;
}

export interface CatalogueOption {
    code: string;
    category: string;
    name: string;
    description: string | null;
    swatchHex: string | null;
    thumbnailUrl: string | null;
    isDefault: boolean;
    sortOrder: number;
    /** Trim code → price, for the trims that offer the option, in trim order. */
    prices: Record<string, number>;
}

/** One model's configurator data, shared by E-03 and, per trim (`rulesSnapshotFor`), by S-01. */
export interface CatalogueSnapshot {
    model: string;
    rulesVersion: number;
    trims: { code: string; name: string; basePrice: number }[];
    categories: (SnapshotCategory & { name: string })[];
    options: CatalogueOption[];
    rules: {
        type: RuleType;
        option: string;
        target: string | null;
        trim: string | null;
        message: string;
    }[];
}

import type { Currency } from '../../common/enums/catalogue.js';
import type {
    RuleType,
    SelectionMode,
} from '../../common/enums/rules-engine.js';

/** Everything S-01 needs for one trim, as loaded by S-03. Prices are integer cents. */
export interface RulesSnapshot {
    trim: { code: string; basePrice: number };
    rulesVersion: number;
    categories: {
        code: string;
        selection: SelectionMode;
        required: boolean;
        sortOrder: number;
    }[];
    /** Only the options offered on this trim. */
    options: {
        code: string;
        category: string;
        price: number;
        isDefault: boolean;
        sortOrder: number;
    }[];
    /** Already filtered to this trim; `target` is null only for a plain default rule. */
    rules: {
        type: RuleType;
        option: string;
        target: string | null;
        message: string;
    }[];
}

export type SnapshotCategory = RulesSnapshot['categories'][number];
export type SnapshotOption = RulesSnapshot['options'][number];
export type SnapshotRule = RulesSnapshot['rules'][number];

export interface Fix {
    add: string[];
    remove: string[];
}

interface ConflictBase {
    option: string;
    message: string;
    fix: Fix;
    /** Price delta, in cents, of applying `fix`. */
    fixPrice: number;
}

export interface RequiresConflict extends ConflictBase {
    type: 'requires';
    needs: string;
}

export interface ExcludesConflict extends ConflictBase {
    type: 'excludes';
    conflictsWith: string;
}

/** `option` is the category code. */
export interface MissingRequiredConflict extends ConflictBase {
    type: 'missing_required';
}

export type Conflict =
    RequiresConflict | ExcludesConflict | MissingRequiredConflict;

type Unpriced<C> = C extends Conflict ? Omit<C, 'fixPrice'> : never;

/** A conflict before step 7 prices its fix. */
export type DraftConflict = Unpriced<Conflict>;

export interface Price {
    base: number;
    options: number;
    total: number;
    currency: Currency;
}

/** The E-09 response payload. */
export interface ValidationResult {
    trim: string;
    valid: boolean;
    selected: string[];
    included: string[];
    conflicts: Conflict[];
    price: Price;
    rulesVersion: number;
}

/** Admin catalogue writes (Phase 4 §9, E-27–E-32; Phase 5 S-05). */

export const CATALOGUE_RESOURCES = [
    'models',
    'trims',
    'categories',
    'options',
    'trimOptions',
    'rules',
] as const;
export type CatalogueResource = (typeof CATALOGUE_RESOURCES)[number];

export type CatalogueWriteOp = 'created' | 'updated' | 'deleted';

export interface VersionBumpRule {
    create: boolean;
    delete: boolean;
    /** Fields whose change bumps `rulesVersion` on update; `all` = every update. */
    fields: readonly string[] | 'all';
}

/**
 * Phase 4 §9 "Version bump on" column, as data, so code and spec cannot drift.
 * Creating a category or option does not bump: it reaches the configurator only
 * through E-31 availability, which does.
 */
export const CATALOGUE_VERSION_BUMPS: Readonly<
    Record<CatalogueResource, VersionBumpRule>
> = {
    models: { create: false, delete: false, fields: ['status'] },
    trims: { create: true, delete: true, fields: ['basePrice'] },
    categories: {
        create: false,
        delete: false,
        fields: ['selection', 'required', 'sortOrder'],
    },
    options: {
        create: false,
        delete: false,
        fields: ['isDefault', 'categoryCode', 'sortOrder'],
    },
    trimOptions: { create: true, delete: true, fields: 'all' },
    rules: { create: true, delete: true, fields: 'all' },
};

/** `pg_advisory_xact_lock` key serialising catalogue writes and version bumps (D4). */
export const CATALOGUE_WRITE_LOCK = 0x41_56_45_52; // "AVER"

/** CatalogueRevision.summary is free text; this keeps it readable in the admin. */
export const REVISION_SUMMARY_MAX_LENGTH = 500;

/** F-15 coupling: non-blocking warnings on catalogue write responses. */
export enum CatalogueWarningCode {
    OPTION_NOT_IN_LIVE_ASSET = 'OPTION_NOT_IN_LIVE_ASSET',
}

export const CATALOGUE_NAME_MAX_LENGTH = 120;
export const CATALOGUE_TEXT_MAX_LENGTH = 500;
export const RULE_MESSAGE_MAX_LENGTH = 300;
export const CATALOGUE_URL_MAX_LENGTH = 2048;
export const SWATCH_HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;
/** Sort orders are small display ranks. */
export const SORT_ORDER_MAX = 100_000;

export const CODE_IN_USE_BY_BUILDS =
    'This code is used by saved builds and cannot change.';
export const CODE_IN_USE_BY_ASSETS =
    'This code is a variant in a 3D asset version and cannot change.';
export const MODEL_CODE_LOCKED =
    'A model code cannot change once the model is live or has assets.';
export const CATEGORY_CODE_LOCKED =
    'A category code cannot change while it has options.';
export const STILL_REFERENCED =
    'Remove what still uses this record first (see details).';
export const RULE_CONFLICT_MESSAGE = 'This rule conflicts with existing rules.';
export const CATALOGUE_INVARIANT_MESSAGE =
    'This change would leave a live model unconfigurable.';
export const RULE_TARGET_REQUIRED =
    'Only a default rule may omit targetOptionCode.';
export const UNKNOWN_REFERENCE = 'A referenced code does not exist.';

/** Catalogue record ids are cuids. */
export const CATALOGUE_ID_PATTERN = /^[a-z0-9]+$/;

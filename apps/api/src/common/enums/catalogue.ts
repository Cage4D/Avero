/** Lowercase-kebab catalogue code: model, trim, category and option codes (Phase 3 §7, D-04). */
export const CATALOGUE_CODE_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const CATALOGUE_CODE_MAX_LENGTH = 64;

/** Every price is integer cents in this currency (Phase 3 §7). */
export enum Currency {
    EUR = 'EUR',
}

export const MODEL_NOT_FOUND = 'Model not found';

export const MODEL_NOT_CONFIGURABLE = 'This model is not configurable yet.';

/** Rules version reported before any CatalogueRevision exists. */
export const NO_RULES_VERSION = 0;

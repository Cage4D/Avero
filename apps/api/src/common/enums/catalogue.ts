/** Lowercase-kebab catalogue code: model, trim, category and option codes (Phase 3 §7, D-04). */
export const CATALOGUE_CODE_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const CATALOGUE_CODE_MAX_LENGTH = 64;

/** E-09/E-10: at most this many option codes in one selection. */
export const MAX_SELECTED_OPTIONS = 50;

/** Every price is integer cents in this currency (Phase 3 §7). */
export enum Currency {
    EUR = 'EUR',
}

export const MODEL_NOT_FOUND = 'Model not found';

export const MODEL_NOT_CONFIGURABLE = 'This model is not configurable yet.';

export const TRIM_NOT_FOUND = 'Trim not found';

export const OPTION_NOT_AVAILABLE =
    'Some options are not offered on this trim.';

/** Rules version reported before any CatalogueRevision exists. */
export const NO_RULES_VERSION = 0;

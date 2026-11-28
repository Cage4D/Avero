import type { components } from './generated/api';

// Stable error codes (Phase 4 §2). Clients branch on `error.code`, never on `message`.
export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'CONSENT_REQUIRED',
  'CAPTCHA_FAILED',
  'UNAUTHORIZED',
  'INVALID_CREDENTIALS',
  'SESSION_EXPIRED',
  'FORBIDDEN',
  'MODEL_NOT_FOUND',
  'TRIM_NOT_FOUND',
  'BUILD_NOT_FOUND',
  'ARTICLE_NOT_FOUND',
  'ENQUIRY_NOT_FOUND',
  'RESOURCE_NOT_FOUND',
  'ASSET_NOT_PUBLISHED',
  'MODEL_NOT_CONFIGURABLE',
  'OPTION_NOT_AVAILABLE',
  'CONFIGURATION_INVALID',
  'INVALID_STATUS_TRANSITION',
  'RULE_CONFLICT',
  'CATALOGUE_INVARIANT',
  'ASSET_URL_INVALID',
  'ASSET_INVALID',
  'ASSET_FILE_MISSING',
  'ASSET_NOT_VERIFIED',
  'UNSUPPORTED_MEDIA',
  'PAYLOAD_TOO_LARGE',
  'SLUG_TAKEN',
  'CODE_TAKEN',
  'CODE_IN_USE',
  'VERSION_TAKEN',
  'CONFLICT',
  'RATE_LIMITED',
  'CODE_GENERATION_FAILED',
  'INTERNAL_ERROR',
  'SERVICE_UNAVAILABLE',
] as const satisfies readonly components['schemas']['ErrorCode'][];

export type ErrorCode = (typeof ERROR_CODES)[number];

// Fails typecheck if the API's ErrorCode enum gains a code this list lacks.
type MissingCodes = Exclude<components['schemas']['ErrorCode'], ErrorCode>;
const allCodesListed: [MissingCodes] extends [never] ? true : MissingCodes = true;
void allCodesListed;

/** Body of every error response: `{ error: { code, message, details? } }`. */
export type ApiError = components['schemas']['ApiErrorDto'];

/**
 * Enquiry vocabulary (D-08, BR-20, BR-22). `src/lib` cannot import the Prisma
 * enums, so the values live here; enquiry.mapper.ts asserts they match.
 */
export const ENQUIRY_TYPES = ['general', 'vehicle', 'test_drive'] as const;
export type EnquiryKind = (typeof ENQUIRY_TYPES)[number];

export const ENQUIRY_STATUSES = [
    'new',
    'contacted',
    'scheduled',
    'closed',
] as const;
export type EnquiryState = (typeof ENQUIRY_STATUSES)[number];

/** The type whose enquiries may be `scheduled`, and the only one with a date or showroom. */
export const TEST_DRIVE: EnquiryKind = 'test_drive';

export const ENQUIRIES_ROUTE = 'enquiries';

export const ADMIN_ENQUIRIES_ROUTE = 'admin/enquiries';

// E-11 field rules.
export const ENQUIRY_NAME_MAX_LENGTH = 120;
export const ENQUIRY_EMAIL_MAX_LENGTH = 254;
export const ENQUIRY_PHONE_MAX_LENGTH = 32;
export const ENQUIRY_PHONE_PATTERN = /^[0-9 +()-]+$/;
export const ENQUIRY_MESSAGE_MAX_LENGTH = 4000;
/** Generous for `AV-` + 8 plus stray whitespace; S-06 parsing decides validity. */
export const ENQUIRY_BUILD_CODE_MAX_LENGTH = 32;
export const ENQUIRY_HONEYPOT_MAX_LENGTH = 2000;
export const ENQUIRY_NOTE_MAX_LENGTH = 2000;
export const ENQUIRY_ID_PATTERN = /^[a-z0-9-]+$/;
export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** S-20 heuristic, logged only in V1. */
export const SPAM_LINK_THRESHOLD = 3;

/** E-11 reference: `c` + 24 base36 characters, the shape of a Prisma cuid. */
export const ENQUIRY_REFERENCE_PREFIX = 'c';
export const ENQUIRY_REFERENCE_BODY_LENGTH = 24;

export const ENQUIRY_TX_TIMEOUT_MS = 10_000;

export const CONSENT_REQUIRED = 'Consent is required to send an enquiry.';
export const ENQUIRY_NOT_FOUND = 'Enquiry not found';
export const INVALID_STATUS_TRANSITION =
    'This status change is not allowed for the enquiry.';
export const ENQUIRY_STATUS_CONFLICT =
    'The enquiry changed since it was read; reload and try again.';
export const CAPTCHA_FAILED = 'The anti-spam check failed; please try again.';

// I-10 Turnstile (OD-04).
export const TURNSTILE_VERIFY_URL =
    'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const TURNSTILE_TIMEOUT_MS = 3_000;
export const TURNSTILE_TOKEN_MAX_LENGTH = 2048;
/** siteverify codes that mean the visitor's token is bad, not that the check is down. */
export const TURNSTILE_TOKEN_ERRORS: readonly string[] = [
    'missing-input-response',
    'invalid-input-response',
    'timeout-or-duplicate',
];
/** siteverify codes that mean our secret is wrong: accept, but log as an error. */
export const TURNSTILE_SECRET_ERRORS: readonly string[] = [
    'missing-input-secret',
    'invalid-input-secret',
];

// I-11 staff alert email via Resend (OD-03).
export const RESEND_EMAILS_URL = 'https://api.resend.com/emails';
export const ALERT_TIMEOUT_MS = 3_000;
export const ALERT_MAX_RECIPIENTS = 50;
export const ENQUIRY_TYPE_LABELS: Readonly<Record<EnquiryKind, string>> = {
    general: 'general',
    vehicle: 'vehicle',
    test_drive: 'test drive',
};

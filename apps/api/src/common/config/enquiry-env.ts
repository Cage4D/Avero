import { z } from 'zod';
import { AppEnv } from '../enums/env.js';
import { ALERT_MAX_RECIPIENTS } from '../enums/enquiries.js';

const blankAsAbsent = (value: unknown): unknown =>
    typeof value === 'string' && value.trim() === '' ? undefined : value;

/** `a@b.c` or `Name <a@b.c>`, as Resend's `from` accepts. */
const SENDER =
    /^(?:[^<>]+ <[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>|[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)$/;

const recipients = z
    .string()
    .transform((value) =>
        value
            .split(',')
            .map((address) => address.trim())
            .filter(Boolean),
    )
    .pipe(z.array(z.email()).min(1).max(ALERT_MAX_RECIPIENTS));

/** I-10 (OD-04) and I-11 (OD-03): each feature is off while its variables are unset. */
export const enquiryEnvFields = {
    TURNSTILE_SECRET_KEY: z.preprocess(
        blankAsAbsent,
        z.string().min(1).optional(),
    ),
    RESEND_API_KEY: z.preprocess(blankAsAbsent, z.string().min(1).optional()),
    ALERT_EMAIL_FROM: z.preprocess(
        blankAsAbsent,
        z.string().regex(SENDER).optional(),
    ),
    ALERT_EMAIL_TO: z.preprocess(blankAsAbsent, recipients.optional()),
    /** Base of the admin enquiry page; the reference is appended. */
    ADMIN_ENQUIRY_URL: z.preprocess(blankAsAbsent, z.url().optional()),
};

const ALERT_KEYS = [
    'RESEND_API_KEY',
    'ALERT_EMAIL_FROM',
    'ALERT_EMAIL_TO',
    'ADMIN_ENQUIRY_URL',
] as const;

type EnquiryEnv = z.output<z.ZodObject<typeof enquiryEnvFields>> & {
    APP_ENV: AppEnv;
};

/**
 * The alert is all or nothing, so it can't be half-configured; production
 * requires both features (the owner decided they are on, 2026-11-29); the
 * deep link is https outside local.
 */
export const checkEnquiryEnv = (
    data: EnquiryEnv,
    ctx: z.RefinementCtx,
): void => {
    const set = ALERT_KEYS.filter((key) => data[key] !== undefined);
    const production = data.APP_ENV === AppEnv.PRODUCTION;
    if (set.length > 0 || production) {
        for (const key of ALERT_KEYS.filter((k) => data[k] === undefined)) {
            ctx.addIssue({
                code: 'custom',
                path: [key],
                message: production
                    ? `${key} is required when APP_ENV=production (OD-03)`
                    : `${key} is required when any staff-alert variable is set`,
            });
        }
    }
    if (production && !data.TURNSTILE_SECRET_KEY) {
        ctx.addIssue({
            code: 'custom',
            path: ['TURNSTILE_SECRET_KEY'],
            message:
                'TURNSTILE_SECRET_KEY is required when APP_ENV=production (OD-04)',
        });
    }
    if (
        data.ADMIN_ENQUIRY_URL &&
        data.APP_ENV !== AppEnv.LOCAL &&
        !data.ADMIN_ENQUIRY_URL.startsWith('https://')
    ) {
        ctx.addIssue({
            code: 'custom',
            path: ['ADMIN_ENQUIRY_URL'],
            message: 'ADMIN_ENQUIRY_URL must be https outside APP_ENV=local',
        });
    }
};

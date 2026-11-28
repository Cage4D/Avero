import { z } from 'zod';
import { AppEnv } from '../enums/env.js';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../enums/auth.js';
import {
    DEFAULT_SEED_ADMIN_EMAIL,
    DEFAULT_SEED_ADMIN_PASSWORD,
    SEED_DEFAULT_CREDENTIALS_REFUSED,
    SEED_DEMO_REFUSED,
} from '../enums/seed.js';

const blankAsAbsent = (value: unknown): unknown =>
    typeof value === 'string' && value.trim() === '' ? undefined : value;

/** Seed-only variables. The app accepts them but never reads them. */
export const seedEnvFields = {
    SEED_ADMIN_EMAIL: z.preprocess(blankAsAbsent, z.email().optional()),
    SEED_ADMIN_PASSWORD: z.preprocess(
        blankAsAbsent,
        z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH).optional(),
    ),
    SEED_DEMO: z.preprocess(blankAsAbsent, z.stringbool().optional()),
};

const seedEnvSchema = z
    .object({
        APP_ENV: z.preprocess(blankAsAbsent, z.enum(AppEnv)),
        ...seedEnvFields,
    })
    .transform((env) => ({
        appEnv: env.APP_ENV,
        adminEmail: (
            env.SEED_ADMIN_EMAIL ?? DEFAULT_SEED_ADMIN_EMAIL
        ).toLowerCase(),
        adminPassword: env.SEED_ADMIN_PASSWORD ?? DEFAULT_SEED_ADMIN_PASSWORD,
        demo: env.SEED_DEMO ?? false,
    }))
    .refine(
        (env) =>
            env.appEnv !== AppEnv.PRODUCTION ||
            (env.adminEmail !== DEFAULT_SEED_ADMIN_EMAIL &&
                env.adminPassword !== DEFAULT_SEED_ADMIN_PASSWORD),
        { message: SEED_DEFAULT_CREDENTIALS_REFUSED },
    )
    .refine((env) => env.appEnv !== AppEnv.PRODUCTION || !env.demo, {
        message: SEED_DEMO_REFUSED,
    });

export type SeedEnv = z.infer<typeof seedEnvSchema>;

/** Throws a `ZodError` on invalid values or on default credentials in production. */
export const parseSeedEnv = (env: Record<string, unknown>): SeedEnv =>
    seedEnvSchema.parse(env);

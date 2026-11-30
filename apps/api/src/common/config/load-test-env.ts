import { z } from 'zod';
import { AppEnv } from '../enums/env.js';
import { LOAD_TEST_BYPASS_MIN_LENGTH } from '../enums/load-test.js';

const blankAsAbsent = (value: unknown): unknown =>
    typeof value === 'string' && value.trim() === '' ? undefined : value;

/** Q-PF-02: staging (or local) only; unset means the limiter applies to everyone. */
export const loadTestEnvFields = {
    LOAD_TEST_BYPASS_SECRET: z.preprocess(
        blankAsAbsent,
        z.string().min(LOAD_TEST_BYPASS_MIN_LENGTH).optional(),
    ),
};

type LoadTestEnv = z.output<z.ZodObject<typeof loadTestEnvFields>> & {
    APP_ENV: AppEnv;
};

/** Production refuses to boot with the bypass set; the guard also ignores it there. */
export const checkLoadTestEnv = (
    data: LoadTestEnv,
    ctx: z.RefinementCtx,
): void => {
    if (data.APP_ENV === AppEnv.PRODUCTION && data.LOAD_TEST_BYPASS_SECRET) {
        ctx.addIssue({
            code: 'custom',
            path: ['LOAD_TEST_BYPASS_SECRET'],
            message:
                'LOAD_TEST_BYPASS_SECRET must be unset when APP_ENV=production',
        });
    }
};

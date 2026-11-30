import { loadavg } from 'node:os';

/**
 * A 1-minute load under this is a quiet run (this team's 8-core machines);
 * the same gate Q-PF-05 uses.
 */
export const PERF_QUIET_LOAD = 8;

/**
 * The limit a timing test asserts: the real budget on a controlled run (CI, or
 * a quiet machine), else a looser ceiling that still catches a real slowdown.
 * Shared agent sessions load the machine to 12–50, and a gate that fails on
 * load teaches people to ignore red.
 */
export const timingLimit = (budgetMs: number, loadedMs: number): number =>
    process.env.CI === 'true' || loadavg()[0] < PERF_QUIET_LOAD
        ? budgetMs
        : loadedMs;

import { RULES_ENGINE_BUDGET_MS } from '../../common/enums/rules-engine.js';
import { timingLimit } from '../../../test/perf-gate.js';
import { measureBudgetCase } from './budget-snapshot.fixture.js';
import { validateSelection } from './index.js';

/**
 * Under load the median of 200 runs still drifts past 1 ms, so a busy run
 * asserts this ceiling instead: it still fails if the engine goes quadratic.
 * The 1 ms budget itself is asserted in CI and on a quiet machine, and
 * `pnpm bench` prints the median and p95 against it.
 */
const LOADED_CEILING_MS = 5;

// S-01 performance budget over 200 options and 500 rules.
describe('rules engine performance', () => {
    const limit = timingLimit(RULES_ENGINE_BUDGET_MS, LOADED_CEILING_MS);

    it(`validates 200 options and 500 rules in under ${limit} ms (median; budget ${RULES_ENGINE_BUDGET_MS} ms)`, () => {
        expect(measureBudgetCase(validateSelection).medianMs).toBeLessThan(
            limit,
        );
    });
});

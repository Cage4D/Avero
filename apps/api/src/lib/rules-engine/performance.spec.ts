import { RULES_ENGINE_BUDGET_MS } from '../../common/enums/rules-engine.js';
import { measureBudgetCase } from './budget-snapshot.fixture.js';
import { validateSelection } from './index.js';

// S-01 performance budget; the median of 200 runs absorbs noise from a busy machine.
describe('rules engine performance', () => {
    it('validates 200 options and 500 rules in under 1 ms (median)', () => {
        expect(measureBudgetCase(validateSelection).medianMs).toBeLessThan(
            RULES_ENGINE_BUDGET_MS,
        );
    });
});

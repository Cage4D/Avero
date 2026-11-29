import { BuildRepo } from './build.repo.js';

describe('BuildRepo (Q-DI-03)', () => {
    const methods = Object.getOwnPropertyNames(BuildRepo.prototype).filter(
        (name) => name !== 'constructor',
    );

    it('exposes only insert and read methods', () => {
        expect(methods.sort()).toEqual([
            'countPopularOptions',
            'create',
            'currentRulesVersion',
            'findUnique',
            'listForAdmin',
        ]);
    });

    it('has no method that could change or remove a build', () => {
        expect(methods.filter((m) => /update|upsert|delete/i.test(m))).toEqual(
            [],
        );
    });
});

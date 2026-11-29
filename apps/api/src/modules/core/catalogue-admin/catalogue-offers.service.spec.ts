import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    errorCode,
    fakeTx,
    outcomeOf,
    passThroughWrites,
    USER,
} from './catalogue-admin.fixture.js';
import { OptionsAdminService } from './options-admin.service.js';
import { RulesAdminService } from './rules-admin.service.js';
import { TrimOptionsAdminService } from './trim-options-admin.service.js';

const optionRow = (overrides: object = {}) => ({
    id: 'o1',
    code: 'paint-black',
    category: { code: 'paint' },
    name: 'Black',
    description: null,
    swatchHex: null,
    thumbnailUrl: null,
    isDefault: true,
    sortOrder: 1,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
});
const offerRow = (price = 100) => ({
    trimId: 't1',
    optionId: 'o1',
    price,
    trim: { code: 'gt-launch' },
    option: { code: 'paint-black', sortOrder: 1 },
});
const ruleRow = (overrides: object = {}) => ({
    id: 'r1',
    type: 'requires',
    option: { code: 'seat-sport' },
    targetOption: { code: 'pkg-perf' },
    trim: null,
    message: 'Needs the package.',
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
});

const setup = () => {
    const { tx, queries } = fakeTx();
    const writes = passThroughWrites(queries);
    tx.options.findOption.mockImplementation(
        ({ where }: { where: { id?: string; code?: string } }) =>
            Promise.resolve(
                where.code === 'nope'
                    ? null
                    : {
                          ...optionRow(),
                          id: where.code === 'pkg-perf' ? 'o2' : 'o1',
                          category: {
                              code:
                                  where.code === 'pkg-perf'
                                      ? 'package'
                                      : 'interior',
                          },
                      },
            ),
    );
    return {
        tx,
        writes,
        options: new OptionsAdminService(writes.service),
        offers: new TrimOptionsAdminService(writes.service),
        rules: new RulesAdminService(writes.service),
    };
};

describe('OptionsAdminService (E-30)', () => {
    it('INV-07 / Q-DI-05: refuses to rename a code a build uses', async () => {
        const { tx, options } = setup();
        tx.options.findOption.mockResolvedValue(optionRow());
        tx.guards.optionCodeUse.mockResolvedValue({
            builds: true,
            assets: false,
        });
        expect(
            await errorCode(options.update('o1', { code: 'paint-onyx' }, USER)),
        ).toBe(ErrorCode.CODE_IN_USE);
        expect(tx.options.updateOption).not.toHaveBeenCalled();
    });

    it('renames an unused code and warns for the models offering it (F-15)', async () => {
        const { tx, options, writes } = setup();
        tx.options.findOption.mockResolvedValue(optionRow());
        tx.options.updateOption.mockResolvedValue(
            optionRow({ code: 'paint-onyx' }),
        );
        tx.rules.findManyTrimOptions.mockResolvedValue([
            { trim: { modelId: 'm1' } },
        ]);
        await options.update('o1', { code: 'paint-onyx' }, USER);
        expect((await outcomeOf(writes.write)).warnModelIds).toEqual(['m1']);
    });

    it('moves an option to another category and reports categoryCode for the bump', async () => {
        const { tx, options, writes } = setup();
        tx.options.findOption.mockResolvedValue(optionRow());
        tx.options.findCategory.mockResolvedValue({ id: 'c2' });
        tx.options.updateOption.mockResolvedValue(
            optionRow({ category: { code: 'wheels' } }),
        );
        await options.update('o1', { categoryCode: 'wheels' }, USER);
        expect(tx.options.updateOption).toHaveBeenCalledWith(
            expect.objectContaining({ data: { categoryId: 'c2' } }),
        );
        expect((await outcomeOf(writes.write)).changes).toEqual([
            { field: 'categoryCode', from: 'paint', to: 'wheels' },
        ]);
    });

    it('allows null on description, swatch and thumbnail only', async () => {
        const { tx, options } = setup();
        tx.options.findOption.mockResolvedValue(optionRow());
        tx.options.updateOption.mockResolvedValue(optionRow());
        await options.update('o1', { swatchHex: null }, USER);
        expect(
            await errorCode(() =>
                options.update('o1', { isDefault: null } as never, USER),
            ),
        ).toBe(ErrorCode.VALIDATION_FAILED);
    });

    it('D7: refuses to delete an option that is offered or ruled', async () => {
        const { tx, options } = setup();
        tx.options.findOption.mockResolvedValue({
            code: 'paint-black',
            _count: { trims: 1, rulesAsSubject: 0, rulesAsTarget: 1 },
        });
        const promise = options.remove('o1', USER);
        expect(await errorCode(promise)).toBe(ErrorCode.CODE_IN_USE);
        await promise.catch((e: { details: unknown }) =>
            expect(e.details).toEqual({ trimOptions: 1, rules: 1 }),
        );
    });

    it('Q-DI-05: refuses to delete an option a build uses, even when unoffered', async () => {
        const { tx, options } = setup();
        tx.options.findOption.mockResolvedValue({
            code: 'paint-black',
            _count: { trims: 0, rulesAsSubject: 0, rulesAsTarget: 0 },
        });
        tx.guards.optionCodeUse.mockResolvedValue({
            builds: true,
            assets: false,
        });
        expect(await errorCode(options.remove('o1', USER))).toBe(
            ErrorCode.CODE_IN_USE,
        );
        tx.guards.optionCodeUse.mockResolvedValue({
            builds: false,
            assets: false,
        });
        await options.remove('o1', USER);
        expect(tx.options.deleteOption).toHaveBeenCalled();
    });
});

describe('TrimOptionsAdminService (E-31)', () => {
    it('offers an option and asks for an F-15 check on the trim’s model', async () => {
        const { tx, offers, writes } = setup();
        tx.models.findTrim.mockResolvedValue({ modelId: 'm1' });
        tx.rules.createTrimOption.mockResolvedValue(offerRow());
        await expect(
            offers.create(
                't1',
                { optionCode: 'paint-black', price: 100 },
                USER,
            ),
        ).resolves.toMatchObject({
            item: {
                trimCode: 'gt-launch',
                optionCode: 'paint-black',
                price: 100,
            },
        });
        expect(await outcomeOf(writes.write)).toMatchObject({
            label: 'gt-launch/paint-black',
            warnModelIds: ['m1'],
        });
    });

    it('is RESOURCE_NOT_FOUND for an unknown trim and VALIDATION_FAILED for an unknown option', async () => {
        const { tx, offers } = setup();
        tx.models.findTrim
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({ modelId: 'm1' });
        expect(
            await errorCode(
                offers.create(
                    't9',
                    { optionCode: 'paint-black', price: 1 },
                    USER,
                ),
            ),
        ).toBe(ErrorCode.RESOURCE_NOT_FOUND);
        expect(
            await errorCode(
                offers.create('t1', { optionCode: 'nope', price: 1 }, USER),
            ),
        ).toBe(ErrorCode.VALIDATION_FAILED);
    });

    it('changes a price and withdraws an offer', async () => {
        const { tx, offers, writes } = setup();
        tx.rules.findTrimOption.mockResolvedValue(offerRow());
        tx.rules.updateTrimOption.mockResolvedValue(offerRow(250));
        await offers.update('t1', 'o1', { price: 250 }, USER);
        expect((await outcomeOf(writes.write)).changes).toEqual([
            { field: 'price', from: 100, to: 250 },
        ]);
        await offers.remove('t1', 'o1', USER);
        expect(tx.rules.deleteTrimOption).toHaveBeenCalled();
        tx.rules.findTrimOption.mockResolvedValue(null);
        expect(await errorCode(offers.remove('t1', 'o1', USER))).toBe(
            ErrorCode.RESOURCE_NOT_FOUND,
        );
    });
});

describe('RulesAdminService (E-32)', () => {
    it('creates a checked rule with a readable label', async () => {
        const { tx, rules, writes } = setup();
        tx.rules.createRule.mockResolvedValue(ruleRow());
        await rules.create(
            {
                type: 'requires',
                optionCode: 'seat-sport',
                targetOptionCode: 'pkg-perf',
                message: 'm',
            },
            USER,
        );
        expect(tx.rules.createRule).toHaveBeenCalledWith(
            expect.objectContaining({
                data: {
                    type: 'requires',
                    message: 'm',
                    optionId: 'o1',
                    targetOptionId: 'o2',
                    trimId: null,
                },
            }),
        );
        expect((await outcomeOf(writes.write)).label).toBe(
            'requires seat-sport → pkg-perf',
        );
    });

    it('checks an edit as the rule it will become', async () => {
        const { tx, rules } = setup();
        tx.rules.findRule.mockResolvedValue(ruleRow());
        tx.rules.findManyRules.mockResolvedValue([
            {
                id: 'r1',
                type: 'requires',
                option: { code: 'seat-sport' },
                targetOption: { code: 'pkg-perf' },
                trim: null,
            },
            {
                id: 'r2',
                type: 'requires',
                option: { code: 'pkg-perf' },
                targetOption: { code: 'seat-sport' },
                trim: null,
            },
        ]);
        expect(
            await errorCode(rules.update('r1', { message: 'x' }, USER)),
        ).toBe(ErrorCode.RULE_CONFLICT);
        tx.rules.findManyRules.mockResolvedValue([]);
        tx.rules.updateRule.mockResolvedValue(ruleRow({ type: 'excludes' }));
        await rules.update('r1', { type: 'excludes' }, USER);
        const [args] = tx.rules.updateRule.mock.calls[0] as [object];
        expect(args).toMatchObject({ data: { type: 'excludes' } });
    });

    it('deletes a rule and is RESOURCE_NOT_FOUND for an unknown one', async () => {
        const { tx, rules } = setup();
        tx.rules.findRule
            .mockResolvedValueOnce(
                ruleRow({
                    trim: { code: 'gt-launch' },
                    targetOption: null,
                    type: 'default',
                }),
            )
            .mockResolvedValueOnce(null);
        await rules.remove('r1', USER);
        expect(tx.rules.deleteRule).toHaveBeenCalled();
        expect(await errorCode(rules.remove('r9', USER))).toBe(
            ErrorCode.RESOURCE_NOT_FOUND,
        );
    });
});

import { ErrorCode } from '../../../common/enums/error-codes.js';
import { CategoriesAdminService } from './categories-admin.service.js';
import {
    errorCode,
    fakeTx,
    outcomeOf,
    passThroughWrites,
    USER,
} from './catalogue-admin.fixture.js';
import { ModelsAdminService } from './models-admin.service.js';
import { TrimsAdminService } from './trims-admin.service.js';

const SPECS = {
    powerKw: 400,
    torqueNm: 700,
    zeroTo100S: 3.4,
    topSpeedKmh: 300,
    weightKg: 1900,
    extras: {},
};
const trimRow = (overrides: object = {}) => ({
    id: 't1',
    code: 'gt-launch',
    model: { code: 'gt' },
    name: 'Launch',
    basePrice: 100,
    specs: SPECS,
    sortOrder: 1,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
});

const setup = () => {
    const { tx, queries } = fakeTx();
    const writes = passThroughWrites(queries);
    return {
        tx,
        writes,
        models: new ModelsAdminService(writes.service),
        trims: new TrimsAdminService(writes.service),
        categories: new CategoriesAdminService(writes.service),
    };
};

describe('ModelsAdminService (E-27)', () => {
    const stored = (status: string, assets = 0) => ({
        id: 'm1',
        code: 'gt',
        status,
        sortOrder: 0,
        _count: { assets },
    });

    it.each([
        ['live', 0],
        ['teaser', 1],
    ])(
        'locks the code of a %s model with %i assets (D6)',
        async (status, assets) => {
            const { tx, models } = setup();
            tx.models.findModel.mockResolvedValue(stored(status, assets));
            expect(
                await errorCode(models.update('m1', { code: 'gt-2' }, USER)),
            ).toBe(ErrorCode.CODE_IN_USE);
            expect(tx.models.updateModel).not.toHaveBeenCalled();
        },
    );

    it('renames an unlaunched model and reports a status change', async () => {
        const { tx, models, writes } = setup();
        tx.models.findModel.mockResolvedValue(stored('teaser'));
        tx.models.updateModel.mockResolvedValue({ code: 'gt-2' });
        await models.update('m1', { code: 'gt-2', status: 'live' }, USER);
        expect((await outcomeOf(writes.write)).changes).toEqual([
            { field: 'code', from: 'gt', to: 'gt-2' },
            { field: 'status', from: 'teaser', to: 'live' },
        ]);
    });

    it('rejects null on a required field before any query', async () => {
        const { tx, models } = setup();
        expect(
            await errorCode(() =>
                models.update('m1', { name: null } as never, USER),
            ),
        ).toBe(ErrorCode.VALIDATION_FAILED);
        expect(tx.models.findModel).not.toHaveBeenCalled();
    });

    it('refuses to delete a model with trims or assets', async () => {
        const { tx, models } = setup();
        tx.models.findModel.mockResolvedValue({
            code: 'gt',
            _count: { trims: 1, assets: 0 },
        });
        expect(await errorCode(models.remove('m1', USER))).toBe(
            ErrorCode.CODE_IN_USE,
        );
    });

    it('deletes an empty model and is RESOURCE_NOT_FOUND for an unknown one', async () => {
        const { tx, models } = setup();
        tx.models.findModel
            .mockResolvedValueOnce({
                code: 'x',
                _count: { trims: 0, assets: 0 },
            })
            .mockResolvedValueOnce(null);
        await models.remove('m1', USER);
        expect(tx.models.deleteModel).toHaveBeenCalled();
        expect(await errorCode(models.remove('m2', USER))).toBe(
            ErrorCode.RESOURCE_NOT_FOUND,
        );
    });
});

describe('TrimsAdminService (E-28)', () => {
    it('validates the D-02 spec sheet before writing', async () => {
        const { tx, trims } = setup();
        const call = () =>
            trims.create(
                {
                    code: 'gt-x',
                    modelCode: 'gt',
                    name: 'X',
                    basePrice: 1,
                    specs: { powerKw: -1 },
                    sortOrder: 0,
                },
                USER,
            );
        expect(await errorCode(call)).toBe(ErrorCode.VALIDATION_FAILED);
        expect(tx.models.createTrim).not.toHaveBeenCalled();
    });

    it('creates under a known model and reports an unknown one on modelCode', async () => {
        const { tx, trims } = setup();
        tx.models.findModel
            .mockResolvedValueOnce({ id: 'm1' })
            .mockResolvedValueOnce(null);
        tx.models.createTrim.mockResolvedValue(trimRow());
        const dto = {
            code: 'gt-launch',
            modelCode: 'gt',
            name: 'L',
            basePrice: 1,
            specs: SPECS,
            sortOrder: 0,
        };
        await expect(trims.create(dto, USER)).resolves.toMatchObject({
            item: { modelCode: 'gt' },
        });
        expect(await errorCode(trims.create(dto, USER))).toBe(
            ErrorCode.VALIDATION_FAILED,
        );
    });

    it('keeps the code of a trim that has builds', async () => {
        const { tx, trims } = setup();
        tx.models.findTrim.mockResolvedValue(trimRow());
        tx.guards.trimHasBuilds.mockResolvedValue(true);
        expect(
            await errorCode(trims.update('t1', { code: 'gt-renamed' }, USER)),
        ).toBe(ErrorCode.CODE_IN_USE);
    });

    it('reports a basePrice change for the version bump', async () => {
        const { tx, trims, writes } = setup();
        tx.models.findTrim.mockResolvedValue(trimRow());
        tx.models.updateTrim.mockResolvedValue(trimRow({ basePrice: 200 }));
        await trims.update('t1', { basePrice: 200 }, USER);
        expect((await outcomeOf(writes.write)).changes).toEqual([
            { field: 'basePrice', from: 100, to: 200 },
        ]);
    });

    it('deletes a trim with its scoped rules, unless builds hold it', async () => {
        const { tx, trims } = setup();
        tx.models.findTrim.mockResolvedValue({ code: 'gt-launch' });
        await trims.remove('t1', USER);
        expect(tx.rules.deleteRulesOfTrim).toHaveBeenCalledWith('t1');
        expect(tx.models.deleteTrim).toHaveBeenCalled();
        tx.guards.trimHasBuilds.mockResolvedValue(true);
        expect(await errorCode(trims.remove('t1', USER))).toBe(
            ErrorCode.CODE_IN_USE,
        );
    });
});

describe('CategoriesAdminService (E-29)', () => {
    it('locks the code of a category that has options (D6)', async () => {
        const { tx, categories } = setup();
        tx.options.findCategory.mockResolvedValue({
            id: 'c1',
            code: 'paint',
            _count: { options: 2 },
        });
        expect(
            await errorCode(categories.update('c1', { code: 'colour' }, USER)),
        ).toBe(ErrorCode.CODE_IN_USE);
    });

    it('reports selection, required and sortOrder changes', async () => {
        const { tx, categories, writes } = setup();
        tx.options.findCategory.mockResolvedValue({
            id: 'c1',
            code: 'paint',
            selection: 'single',
            required: true,
            sortOrder: 1,
            _count: { options: 2 },
        });
        tx.options.updateCategory.mockResolvedValue({ code: 'paint' });
        await categories.update('c1', { sortOrder: 2, required: true }, USER);
        expect((await outcomeOf(writes.write)).changes).toEqual([
            { field: 'sortOrder', from: 1, to: 2 },
        ]);
    });

    it('refuses to delete a category that has options', async () => {
        const { tx, categories } = setup();
        tx.options.findCategory.mockResolvedValue({
            code: 'paint',
            _count: { options: 1 },
        });
        expect(await errorCode(categories.remove('c1', USER))).toBe(
            ErrorCode.CODE_IN_USE,
        );
    });

    it('creates and deletes an empty category', async () => {
        const { tx, categories } = setup();
        tx.options.createCategory.mockResolvedValue({ code: 'package' });
        await categories.create(
            {
                code: 'package',
                name: 'P',
                selection: 'multi',
                required: false,
                sortOrder: 4,
            },
            USER,
        );
        tx.options.findCategory.mockResolvedValue({
            code: 'package',
            _count: { options: 0 },
        });
        await categories.remove('c1', USER);
        expect(tx.options.deleteCategory).toHaveBeenCalled();
    });
});

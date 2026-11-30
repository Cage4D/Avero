import {
    GlbInvalidError,
    glbPrefixLength,
    inspectGlb,
    inspectGlbPrefix,
} from './glb.js';
import {
    BIN_TYPE,
    chunk,
    glb,
    JSON_TYPE,
    pad4,
} from '../../test/fixtures/glb.js';

const withVariants = {
    asset: { version: '2.0' },
    extensionsUsed: ['KHR_materials_variants', 'KHR_draco_mesh_compression'],
    extensions: {
        KHR_materials_variants: {
            variants: [
                { name: 'paint-obsidian-black' },
                { name: 'paint-titanium-silver' },
                { name: 'wheel-21-carbon' },
            ],
        },
    },
    meshes: [{}, {}],
    materials: [{}, {}, {}],
};

const reasonOf = (bytes: Uint8Array): string => {
    try {
        inspectGlb(bytes);
    } catch (error) {
        if (error instanceof GlbInvalidError) return error.reason;
        throw error;
    }
    throw new Error('expected GlbInvalidError');
};

describe('inspectGlb (S-17)', () => {
    it('reads variant names, extensions and counts', () => {
        expect(inspectGlb(glb(withVariants))).toEqual({
            variants: [
                'paint-obsidian-black',
                'paint-titanium-silver',
                'wheel-21-carbon',
            ],
            extensionsUsed: [
                'KHR_materials_variants',
                'KHR_draco_mesh_compression',
            ],
            meshCount: 2,
            materialCount: 3,
        });
    });

    it('returns no variants when the extension is absent', () => {
        expect(inspectGlb(glb({ asset: { version: '2.0' } }))).toEqual({
            variants: [],
            extensionsUsed: [],
            meshCount: 0,
            materialCount: 0,
        });
    });

    it('ignores the binary chunk', () => {
        const text = new TextEncoder().encode(JSON.stringify(withVariants));
        const bytes = glb(null, {
            chunks: [
                chunk(JSON_TYPE, pad4(text, 0x20)),
                chunk(BIN_TYPE, new Uint8Array([0xff, 0xfe, 0x00, 0x01])),
            ],
        });
        expect(inspectGlb(bytes).variants).toHaveLength(3);
    });

    it('reads a GLB that sits inside a larger buffer', () => {
        const bytes = glb(withVariants);
        const host = new Uint8Array(bytes.length + 8);
        host.set(bytes, 4);
        expect(
            inspectGlb(host.subarray(4, 4 + bytes.length)).variants,
        ).toHaveLength(3);
    });

    it.each<[string, () => Uint8Array, string]>([
        [
            'a header shorter than 12 bytes',
            () => glb(withVariants).subarray(0, 10),
            'truncated header',
        ],
        [
            'wrong magic',
            () => glb(withVariants, { magic: 0x12345678 }),
            'bad magic',
        ],
        [
            'glTF 1.0',
            () => glb(withVariants, { version: 1 }),
            'unsupported glTF version 1',
        ],
        [
            'a truncated file',
            () => {
                const bytes = glb(withVariants);
                return bytes.subarray(0, bytes.length - 4);
            },
            'length does not match the file (truncated?)',
        ],
        [
            'no chunk at all',
            () => glb(null, { chunks: [] }),
            'missing JSON chunk',
        ],
        [
            'a binary first chunk',
            () => glb(null, { chunks: [chunk(BIN_TYPE, new Uint8Array(4))] }),
            'first chunk is not JSON',
        ],
        [
            'a chunk longer than the file',
            () => {
                const bytes = glb(withVariants);
                new DataView(bytes.buffer).setUint32(12, bytes.length, true);
                return bytes;
            },
            'JSON chunk overruns the file',
        ],
        [
            'invalid UTF-8',
            () =>
                glb(null, {
                    chunks: [
                        chunk(
                            JSON_TYPE,
                            new Uint8Array([0xc3, 0x28, 0x20, 0x20]),
                        ),
                    ],
                }),
            'JSON chunk is not UTF-8',
        ],
        [
            'JSON that does not parse',
            () =>
                glb(null, {
                    chunks: [
                        chunk(
                            JSON_TYPE,
                            pad4(new TextEncoder().encode('{"a":'), 0x20),
                        ),
                    ],
                }),
            'JSON chunk does not parse',
        ],
        ['an array root', () => glb([1, 2]), 'JSON root is not an object'],
        [
            'extensions that are not an object',
            () => glb({ extensions: [] }),
            'extensions is not an object',
        ],
        [
            'a variants extension without a list',
            () => glb({ extensions: { KHR_materials_variants: {} } }),
            'KHR_materials_variants has no variants list',
        ],
        [
            'a variant without a string name',
            () =>
                glb({
                    extensions: {
                        KHR_materials_variants: { variants: [{ name: 7 }] },
                    },
                }),
            'a variant has no name',
        ],
        [
            'extensionsUsed that are not strings',
            () => glb({ extensionsUsed: [1] }),
            'extensionsUsed is not a list of strings',
        ],
        [
            'meshes that are not a list',
            () => glb({ meshes: {} }),
            'meshes is not an array',
        ],
    ])('rejects %s', (_, build, reason) => {
        expect(reasonOf(build())).toBe(reason);
    });
});

describe('streamed GLB (E-34)', () => {
    const json = {
        asset: { version: '2.0' },
        extensions: {
            KHR_materials_variants: { variants: [{ name: 'paint-a' }] },
        },
    };

    it('needs 20 bytes before it knows the prefix length', () => {
        const file = glb(json);
        expect(glbPrefixLength(file.subarray(0, 19))).toBeUndefined();
        const length = glbPrefixLength(file.subarray(0, 20));
        expect(length).toBeGreaterThan(20);
        expect(length).toBeLessThanOrEqual(file.byteLength);
    });

    it('reads the variants from the prefix alone, checked against the streamed length', () => {
        const file = glb(json);
        const prefix = file.subarray(0, glbPrefixLength(file));
        expect(inspectGlbPrefix(prefix, file.byteLength).variants).toEqual([
            'paint-a',
        ]);
    });

    it('rejects a stream shorter than the header says', () => {
        const file = glb(json);
        const prefix = file.subarray(0, glbPrefixLength(file));
        expect(() => inspectGlbPrefix(prefix, file.byteLength - 4)).toThrow(
            GlbInvalidError,
        );
    });

    it('rejects a prefix cut inside the JSON chunk', () => {
        const file = glb(json);
        expect(() =>
            inspectGlbPrefix(file.subarray(0, 24), file.byteLength),
        ).toThrow(/overruns/);
    });
});

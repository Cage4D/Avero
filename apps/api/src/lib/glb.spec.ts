import { GlbInvalidError, inspectGlb } from './glb.js';

const MAGIC = 0x46546c67;
const JSON_TYPE = 0x4e4f534a;
const BIN_TYPE = 0x004e4942;

const pad4 = (bytes: Uint8Array, fill: number): Uint8Array => {
    const padded = new Uint8Array(Math.ceil(bytes.length / 4) * 4).fill(fill);
    padded.set(bytes);
    return padded;
};

const chunk = (type: number, data: Uint8Array): Uint8Array => {
    const out = new Uint8Array(8 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length, true);
    view.setUint32(4, type, true);
    out.set(data, 8);
    return out;
};

interface GlbOptions {
    magic?: number;
    version?: number;
    /** Overrides the header's total length. */
    length?: number;
    chunks?: Uint8Array[];
}

/** A tiny GLB built in memory, so no binary fixtures are committed. */
const glb = (json: unknown, options: GlbOptions = {}): Uint8Array => {
    const text = new TextEncoder().encode(JSON.stringify(json));
    const chunks = options.chunks ?? [chunk(JSON_TYPE, pad4(text, 0x20))];
    const total = 12 + chunks.reduce((sum, c) => sum + c.length, 0);
    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);
    view.setUint32(0, options.magic ?? MAGIC, true);
    view.setUint32(4, options.version ?? 2, true);
    view.setUint32(8, options.length ?? total, true);
    let offset = 12;
    for (const c of chunks) {
        out.set(c, offset);
        offset += c.length;
    }
    return out;
};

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

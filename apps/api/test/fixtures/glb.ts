/** Builds GLB bytes in memory (S-17 tests, E-34), so no binary fixtures are committed. */
export const MAGIC = 0x46546c67;
export const JSON_TYPE = 0x4e4f534a;
export const BIN_TYPE = 0x004e4942;

export const pad4 = (bytes: Uint8Array, fill: number): Uint8Array => {
    const padded = new Uint8Array(Math.ceil(bytes.length / 4) * 4).fill(fill);
    padded.set(bytes);
    return padded;
};

export const chunk = (type: number, data: Uint8Array): Uint8Array => {
    const out = new Uint8Array(8 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length, true);
    view.setUint32(4, type, true);
    out.set(data, 8);
    return out;
};

export interface GlbOptions {
    magic?: number;
    version?: number;
    /** Overrides the header's total length. */
    length?: number;
    chunks?: Uint8Array[];
}

/** A tiny GLB built in memory, so no binary fixtures are committed. */
export const glb = (json: unknown, options: GlbOptions = {}): Uint8Array => {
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

/**
 * A GLB whose material variants are `names`, padded with a binary chunk to
 * about `binBytes`, so streamed reads span many chunks.
 */
export const glbWithVariants = (names: string[], binBytes = 0): Uint8Array => {
    const json = {
        asset: { version: '2.0' },
        extensionsUsed: ['KHR_materials_variants'],
        extensions: {
            KHR_materials_variants: {
                variants: names.map((name) => ({ name })),
            },
        },
    };
    const text = new TextEncoder().encode(JSON.stringify(json));
    const chunks = [chunk(JSON_TYPE, pad4(text, 0x20))];
    if (binBytes > 0)
        chunks.push(
            chunk(BIN_TYPE, new Uint8Array(Math.ceil(binBytes / 4) * 4)),
        );
    return glb(json, { chunks });
};

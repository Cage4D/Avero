import {
    GLB_CHUNK_HEADER_BYTES,
    GLB_CHUNK_JSON,
    GLB_HEADER_BYTES,
    GLB_MAGIC,
    GLB_VERSION,
} from '../common/enums/assets.js';

/** S-17: what the GLB inspector reads from a binary glTF's JSON chunk. */
export interface GlbInspection {
    /** `KHR_materials_variants` names, which are option codes (I-14). */
    variants: string[];
    extensionsUsed: string[];
    meshCount: number;
    materialCount: number;
}

/** The bytes are not a glTF 2.0 binary this inspector can read. Maps to ASSET_INVALID. */
export class GlbInvalidError extends Error {
    constructor(readonly reason: string) {
        super(`Invalid GLB: ${reason}`);
        this.name = GlbInvalidError.name;
    }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const lengthOf = (value: unknown, field: string): number => {
    if (value === undefined) return 0;
    if (!Array.isArray(value))
        throw new GlbInvalidError(`${field} is not an array`);
    return value.length;
};

const stringsOf = (value: unknown, field: string): string[] => {
    if (value === undefined) return [];
    if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
        throw new GlbInvalidError(`${field} is not a list of strings`);
    }
    return value;
};

/** Reads and parses chunk 0, which glTF 2.0 requires to be the JSON chunk. */
const jsonChunk = (view: DataView, bytes: Uint8Array): unknown => {
    if (view.byteLength < GLB_HEADER_BYTES + GLB_CHUNK_HEADER_BYTES) {
        throw new GlbInvalidError('missing JSON chunk');
    }
    const chunkLength = view.getUint32(GLB_HEADER_BYTES, true);
    if (view.getUint32(GLB_HEADER_BYTES + 4, true) !== GLB_CHUNK_JSON) {
        throw new GlbInvalidError('first chunk is not JSON');
    }
    const start = GLB_HEADER_BYTES + GLB_CHUNK_HEADER_BYTES;
    if (start + chunkLength > view.byteLength) {
        throw new GlbInvalidError('JSON chunk overruns the file');
    }
    let text: string;
    try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(
            bytes.subarray(start, start + chunkLength),
        );
    } catch {
        throw new GlbInvalidError('JSON chunk is not UTF-8');
    }
    try {
        // Trailing spaces pad the chunk to 4 bytes; JSON.parse ignores them.
        return JSON.parse(text);
    } catch {
        throw new GlbInvalidError('JSON chunk does not parse');
    }
};

const variantNames = (extensions: unknown): string[] => {
    if (extensions === undefined) return [];
    if (!isRecord(extensions))
        throw new GlbInvalidError('extensions is not an object');
    const ext = extensions.KHR_materials_variants;
    if (ext === undefined) return [];
    if (!isRecord(ext) || !Array.isArray(ext.variants)) {
        throw new GlbInvalidError(
            'KHR_materials_variants has no variants list',
        );
    }
    return ext.variants.map((variant) => {
        if (!isRecord(variant) || typeof variant.name !== 'string') {
            throw new GlbInvalidError('a variant has no name');
        }
        return variant.name;
    });
};

/**
 * How many leading bytes hold the header and the whole JSON chunk, so a
 * streamed file can keep just those. Undefined until the first 20 bytes
 * (header and chunk header) are in.
 */
export const glbPrefixLength = (head: Uint8Array): number | undefined => {
    if (head.byteLength < GLB_HEADER_BYTES + GLB_CHUNK_HEADER_BYTES) {
        return undefined;
    }
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    return (
        GLB_HEADER_BYTES +
        GLB_CHUNK_HEADER_BYTES +
        view.getUint32(GLB_HEADER_BYTES, true)
    );
};

/**
 * S-17 on a streamed file: `prefix` is its first bytes (at least the header
 * and JSON chunk, see `glbPrefixLength`), `totalBytes` its full length. Checks
 * the 12-byte header (magic, version 2, total length) and reads only the JSON
 * chunk; the binary chunk is never parsed.
 */
export const inspectGlbPrefix = (
    prefix: Uint8Array,
    totalBytes: number,
): GlbInspection => {
    if (prefix.byteLength < GLB_HEADER_BYTES)
        throw new GlbInvalidError('truncated header');
    const view = new DataView(
        prefix.buffer,
        prefix.byteOffset,
        prefix.byteLength,
    );
    if (view.getUint32(0, true) !== GLB_MAGIC)
        throw new GlbInvalidError('bad magic');
    const version = view.getUint32(4, true);
    if (version !== GLB_VERSION) {
        throw new GlbInvalidError(`unsupported glTF version ${version}`);
    }
    if (view.getUint32(8, true) !== totalBytes) {
        throw new GlbInvalidError(
            'length does not match the file (truncated?)',
        );
    }

    const json = jsonChunk(view, prefix);
    if (!isRecord(json))
        throw new GlbInvalidError('JSON root is not an object');
    return {
        variants: variantNames(json.extensions),
        extensionsUsed: stringsOf(json.extensionsUsed, 'extensionsUsed'),
        meshCount: lengthOf(json.meshes, 'meshes'),
        materialCount: lengthOf(json.materials, 'materials'),
    };
};

/** S-17 on a whole file in memory. */
export const inspectGlb = (bytes: Uint8Array): GlbInspection =>
    inspectGlbPrefix(bytes, bytes.byteLength);

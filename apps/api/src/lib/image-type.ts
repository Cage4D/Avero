import type { ImageFormat } from '../common/enums/media.js';

const startsWith = (bytes: Uint8Array, signature: number[], at = 0) =>
    signature.every((byte, i) => bytes[at + i] === byte);

const ascii = (bytes: Uint8Array, from: number, to: number) =>
    String.fromCharCode(...bytes.subarray(from, to));

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const AVIF_BRANDS = new Set(['avif', 'avis']);
/** ISOBMFF `ftyp`: size(4) 'ftyp'(4) major(4) minor(4) compatible(4 each). */
const FTYP_BRANDS_FROM = 16;

/** True when the `ftyp` box names an AVIF brand (major or compatible). */
const isAvif = (bytes: Uint8Array): boolean => {
    if (bytes.length < FTYP_BRANDS_FROM || ascii(bytes, 4, 8) !== 'ftyp') {
        return false;
    }
    if (AVIF_BRANDS.has(ascii(bytes, 8, 12))) return true;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const end = Math.min(view.getUint32(0), bytes.length);
    for (let at = FTYP_BRANDS_FROM; at + 4 <= end; at += 4) {
        if (AVIF_BRANDS.has(ascii(bytes, at, at + 4))) return true;
    }
    return false;
};

/**
 * Q-IV-10: the image type from its first bytes, never from the file name or
 * the client's content type. Undefined for anything else (HEIC included).
 */
export const imageTypeOf = (bytes: Uint8Array): ImageFormat | undefined => {
    if (startsWith(bytes, JPEG)) return 'jpeg';
    if (startsWith(bytes, PNG)) return 'png';
    if (
        bytes.length >= 12 &&
        ascii(bytes, 0, 4) === 'RIFF' &&
        ascii(bytes, 8, 12) === 'WEBP'
    ) {
        return 'webp';
    }
    return isAvif(bytes) ? 'avif' : undefined;
};

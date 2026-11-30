import { imageTypeOf } from './image-type.js';

const bytes = (...parts: (number[] | string)[]) =>
    Uint8Array.from(
        parts.flatMap((p) =>
            typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p,
        ),
    );
const u32 = (n: number) => [
    n >>> 24,
    (n >>> 16) & 255,
    (n >>> 8) & 255,
    n & 255,
];

describe('imageTypeOf (Q-IV-10)', () => {
    it.each([
        ['jpeg', bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0])],
        ['png', bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a, 0])],
        ['webp', bytes('RIFF', [1, 0, 0, 0], 'WEBPVP8 ')],
        ['avif', bytes(u32(20), 'ftypavif', u32(0), 'mif1')],
        ['avif', bytes(u32(24), 'ftypmif1', u32(0), 'miafavif')],
    ])('reads %s from the bytes', (type, data) => {
        expect(imageTypeOf(data)).toBe(type);
    });

    it.each([
        ['text', bytes('hello, world')],
        ['GIF', bytes('GIF89a', [0, 0, 0, 0, 0, 0])],
        ['HEIC', bytes(u32(24), 'ftypheic', u32(0), 'mif1heic')],
        ['RIFF that is not WebP', bytes('RIFF', [1, 0, 0, 0], 'WAVEfmt ')],
        [
            'an AVIF brand past the ftyp box',
            bytes(u32(16), 'ftypmif1', u32(0), 'avif'),
        ],
        ['empty', bytes()],
        ['a truncated PNG signature', bytes([0x89], 'PN')],
    ])('refuses %s', (_, data) => {
        expect(imageTypeOf(data)).toBeUndefined();
    });
});

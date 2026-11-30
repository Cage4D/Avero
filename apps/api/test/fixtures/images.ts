import { crc32 } from 'node:zlib';
import sharp, { type Sharp } from 'sharp';
import type { ImageFormat } from '../../src/common/enums/media.js';

/** Strings planted in each kind of metadata; none may survive sanitising. */
export const SECRETS = {
    exif: 'EXIF-SECRET-OWNER',
    xmp: 'XMP-SECRET-AUTHOR',
    iptc: 'IPTC-SECRET-BYLINE',
} as const;

const XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" dc:creator="${SECRETS.xmp}"/></rdf:RDF></x:xmpmeta>`;

const encode = (image: Sharp, format: ImageFormat): Sharp =>
    format === 'avif' ? image.avif() : image.toFormat(format);

/**
 * A 64×48 image whose EXIF carries a GPS block (Lisbon) and an owner, plus XMP,
 * a P3 ICC profile and EXIF orientation 6 (stored sideways).
 */
export const imageWithMetadata = (format: ImageFormat): Promise<Buffer> =>
    encode(
        sharp({
            create: {
                width: 64,
                height: 48,
                channels: 3,
                background: '#c0392b',
            },
        })
            .withIccProfile('p3')
            .withExif({
                IFD0: { Artist: SECRETS.exif, Copyright: SECRETS.exif },
                IFD3: {
                    GPSLatitudeRef: 'N',
                    GPSLatitude: '38/1 42/1 0/1',
                    GPSLongitudeRef: 'W',
                    GPSLongitude: '9/1 8/1 0/1',
                },
            })
            .withXmp(XMP)
            .withMetadata({ orientation: 6 }),
        format,
    ).toBuffer();

/** A JPEG with an extra APP13 (Photoshop IRB) IPTC by-line after SOI. */
export const withIptc = (jpeg: Buffer): Buffer => {
    const dataset = Buffer.concat([
        Buffer.from([0x1c, 0x02, 0x50, 0x00, SECRETS.iptc.length]),
        Buffer.from(SECRETS.iptc),
    ]);
    const irb = Buffer.concat([
        Buffer.from('Photoshop 3.0\0'),
        Buffer.from('8BIM'),
        Buffer.from([0x04, 0x04, 0x00, 0x00]),
        Buffer.from([0, 0, 0, dataset.length]),
        dataset,
    ]);
    const length = Buffer.alloc(2);
    length.writeUInt16BE(irb.length + 2);
    const app13 = Buffer.concat([Buffer.from([0xff, 0xed]), length, irb]);
    return Buffer.concat([jpeg.subarray(0, 2), app13, jpeg.subarray(2)]);
};

/** A real PNG whose IHDR claims `width`×`height`, with a valid CRC. */
export const pngClaiming = async (width: number, height: number) => {
    const png = await sharp({
        create: { width: 2, height: 2, channels: 3, background: '#000' },
    })
        .png()
        .toBuffer();
    const out = Buffer.from(png);
    out.writeUInt32BE(width, 16);
    out.writeUInt32BE(height, 20);
    out.writeUInt32BE(crc32(out.subarray(12, 29)), 29);
    return out;
};

/** True when a TIFF/EXIF block's IFD0 has the GPS IFD pointer (tag 0x8825). */
export const hasGpsBlock = (exif: Buffer): boolean => {
    // sharp returns the APP1 payload: "Exif\0\0", then the TIFF header.
    const tiff = exif.subarray(
        exif.toString('latin1', 0, 4) === 'Exif' ? 6 : 0,
    );
    const le = tiff.toString('latin1', 0, 2) === 'II';
    const u16 = (at: number) =>
        le ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at);
    const u32 = (at: number) =>
        le ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at);
    const ifd0 = u32(4);
    for (let i = 0; i < u16(ifd0); i++) {
        if (u16(ifd0 + 2 + i * 12) === 0x8825) return true;
    }
    return false;
};

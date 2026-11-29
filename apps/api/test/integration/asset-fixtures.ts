import {
    AssetStatus,
    AssetTier,
    type PrismaClient,
} from '../../generated/prisma/client.js';

const CDN = 'https://cdn.avero.example';

/** A D-11 version with its three D-12 files, as E-34 would register it. */
export const createAssetVersion = (
    prisma: PrismaClient,
    input: {
        modelCode: string;
        version: string;
        createdById: string;
        status?: AssetStatus;
        createdAt?: Date;
    },
) => {
    const base = `${CDN}/${input.modelCode}/${input.version}`;
    const file = (
        tier: AssetTier,
        ext: string,
        bytes: number,
        contentType: string,
    ) => ({
        tier,
        url: `${base}/${input.modelCode}-${tier}.${ext}`,
        bytes,
        checksum: `sha256:${tier}-${input.version}`,
        contentType,
    });
    return prisma.assetVersion.create({
        data: {
            model: { connect: { code: input.modelCode } },
            version: input.version,
            environmentUrl: `${CDN}/env/studio-2k.hdr`,
            variants: ['paint-obsidian-black', 'wheel-21-forged-graphite'],
            missingCodes: [],
            extraVariants: [],
            status: input.status ?? AssetStatus.verified,
            createdBy: { connect: { id: input.createdById } },
            ...(input.createdAt && { createdAt: input.createdAt }),
            files: {
                create: [
                    file(
                        AssetTier.desktop,
                        'glb',
                        13_800_000,
                        'model/gltf-binary',
                    ),
                    file(
                        AssetTier.mobile,
                        'glb',
                        5_400_000,
                        'model/gltf-binary',
                    ),
                    file(AssetTier.poster, 'mp4', 2_600_000, 'video/mp4'),
                ],
            },
        },
    });
};

import { ApiProperty } from '@nestjs/swagger';
import { Prisma } from '../../../../../generated/prisma/client.js';

export class AssetTierFileDto {
    @ApiProperty({
        example: 'https://cdn.avero.example/gt/2027.01.3/gt-desktop.glb',
    })
    url!: string;

    @ApiProperty({ example: 13_800_000 })
    bytes!: number;

    @ApiProperty({
        example: 'model/gltf-binary',
        description: 'As stored; a poster is video/mp4 or image/webp',
    })
    contentType!: string;
}

export class AssetTiersDto {
    @ApiProperty({ type: AssetTierFileDto })
    desktop!: AssetTierFileDto;

    @ApiProperty({ type: AssetTierFileDto })
    mobile!: AssetTierFileDto;

    @ApiProperty({ type: AssetTierFileDto, required: false })
    poster?: AssetTierFileDto;
}

/** E-04: the live 3D asset manifest of a model (S-15). */
export class AssetManifestDto {
    @ApiProperty({ example: 'gt' })
    model!: string;

    @ApiProperty({ example: '2027.01.3' })
    version!: string;

    @ApiProperty({ type: AssetTiersDto })
    tiers!: AssetTiersDto;

    @ApiProperty({ example: 'https://cdn.avero.example/env/studio-2k.hdr' })
    environment!: string;

    @ApiProperty({
        type: [String],
        description: 'Material variant names, which are option codes (I-14)',
        example: ['paint-obsidian-black', 'wheel-21-forged-graphite'],
    })
    variants!: string[];
}

/** S-15 read: the model's status and its live version with files. */
export const manifestModelSelect = {
    code: true,
    status: true,
    assets: {
        where: { isLive: true },
        take: 1,
        select: {
            version: true,
            environmentUrl: true,
            variants: true,
            files: {
                select: {
                    tier: true,
                    url: true,
                    bytes: true,
                    contentType: true,
                },
            },
        },
    },
} as const satisfies Prisma.ModelSelect;

export type ManifestModel = Prisma.ModelGetPayload<{
    select: typeof manifestModelSelect;
}>;

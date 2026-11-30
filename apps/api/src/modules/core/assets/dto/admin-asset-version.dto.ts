import { ApiProperty } from '@nestjs/swagger';
import { Prisma } from '../../../../../generated/prisma/client.js';
import {
    AssetStatus,
    AssetTier,
} from '../../../../../generated/prisma/enums.js';
import {
    AssetWarningCode,
    type AssetTierName,
} from '../../../../common/enums/assets.js';
import type {
    Assert,
    Same,
} from '../../../../common/interfaces/type-assert.js';

/** Fails to compile if the lib tier list drifts from the schema enum. */
export type AssetTierMatchesSchema = Assert<Same<AssetTier, AssetTierName>>;

export class AssetFileDto {
    @ApiProperty({ enum: AssetTier, enumName: 'AssetTier' })
    tier!: AssetTier;

    @ApiProperty({
        example: 'https://cdn.avero.example/gt/2027.01.3/gt-desktop.glb',
    })
    url!: string;

    @ApiProperty({ example: 13_800_000 })
    bytes!: number;

    @ApiProperty({ example: 'sha256:9f86d081884c7d659a2feaa0c55ad015…' })
    checksum!: string;
}

export class AssetWarningDto {
    @ApiProperty({ enum: AssetWarningCode, enumName: 'AssetWarningCode' })
    code!: AssetWarningCode;

    @ApiProperty({ enum: AssetTier, enumName: 'AssetTier', required: false })
    tier?: AssetTier;

    @ApiProperty({ required: false, example: 15_400_000 })
    bytes?: number;

    @ApiProperty({ required: false, example: 15_000_000 })
    budget?: number;
}

/** E-34 response shape, used by E-35 items and the E-36 response. */
export class AdminAssetVersionDto {
    @ApiProperty({ example: 'cm5x0k2l40000abcd1234efgh' })
    id!: string;

    @ApiProperty({ example: 'gt' })
    model!: string;

    @ApiProperty({ example: '2027.01.3' })
    version!: string;

    @ApiProperty({ enum: AssetStatus, enumName: 'AssetStatus' })
    status!: AssetStatus;

    @ApiProperty()
    isLive!: boolean;

    @ApiProperty({ type: [String], example: ['paint-obsidian-black'] })
    variants!: string[];

    @ApiProperty({ type: [String], example: [] })
    missingCodes!: string[];

    @ApiProperty({ type: [String], example: [] })
    extraVariants!: string[];

    @ApiProperty({ type: [AssetWarningDto] })
    warnings!: AssetWarningDto[];

    @ApiProperty({ type: [AssetFileDto] })
    files!: AssetFileDto[];
}

export const adminAssetVersionSelect = {
    id: true,
    model: { select: { code: true } },
    version: true,
    status: true,
    isLive: true,
    variants: true,
    missingCodes: true,
    extraVariants: true,
    warnings: true,
    createdAt: true,
    files: {
        select: { tier: true, url: true, bytes: true, checksum: true },
        orderBy: { tier: 'asc' },
    },
} as const satisfies Prisma.AssetVersionSelect;

export type AdminAssetVersionRow = Prisma.AssetVersionGetPayload<{
    select: typeof adminAssetVersionSelect;
}>;

/** E-34 replay check: the stored version plus what the request is compared on. */
export const registeredAssetVersionSelect = {
    ...adminAssetVersionSelect,
    environmentUrl: true,
} as const satisfies Prisma.AssetVersionSelect;

export type RegisteredAssetVersionRow = Prisma.AssetVersionGetPayload<{
    select: typeof registeredAssetVersionSelect;
}>;

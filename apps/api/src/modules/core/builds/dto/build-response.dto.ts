import { ApiProperty } from '@nestjs/swagger';
import type { Prisma } from '../../../../../generated/prisma/client.js';
import { PriceDto } from '../../configurator/dto/index.js';

/** The stored D-07 columns E-05 returns, plus the model code via the trim. */
export const buildSelect = {
    code: true,
    trimCode: true,
    selectedOptionCodes: true,
    includedOptionCodes: true,
    basePrice: true,
    optionsPrice: true,
    totalPrice: true,
    currency: true,
    rulesVersion: true,
    createdAt: true,
    trim: { select: { model: { select: { code: true } } } },
} satisfies Prisma.BuildSelect;

export type BuildRow = Prisma.BuildGetPayload<{ select: typeof buildSelect }>;

/** E-05 and the E-10 201 body: stored values only (BR-16). */
export class BuildResponseDto {
    @ApiProperty({ example: 'AV-7KQ2M9XD' })
    code!: string;

    @ApiProperty({ example: 'gt' })
    model!: string;

    @ApiProperty({ example: 'gt-launch-edition' })
    trim!: string;

    @ApiProperty({
        type: [String],
        description: 'Resolved selection, as saved',
        example: ['paint-obsidian-black', 'wheel-21-carbon', 'pkg-performance'],
    })
    selected!: string[];

    @ApiProperty({
        type: [String],
        description: 'Included options, priced at zero',
        example: ['brakes-carbon-ceramic'],
    })
    included!: string[];

    @ApiProperty({
        type: PriceDto,
        description: 'Frozen at save time, never repriced',
    })
    price!: PriceDto;

    @ApiProperty({ type: 'integer', example: 3 })
    rulesVersion!: number;

    @ApiProperty({
        description: 'True once the catalogue rules version has moved on',
    })
    outdated!: boolean;

    @ApiProperty({ type: String, format: 'date-time' })
    createdAt!: Date;
}

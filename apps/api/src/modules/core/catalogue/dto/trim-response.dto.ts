import { ApiProperty } from '@nestjs/swagger';
import { Prisma } from '../../../../../generated/prisma/client.js';
import { Currency } from '../../../../common/enums/catalogue.js';
import type { TrimSpecs } from '../../../../lib/trim-specs.js';

export class TrimSpecsDto {
    @ApiProperty({ type: 'integer', example: 485 })
    powerKw!: number;

    @ApiProperty({ type: 'integer', example: 800 })
    torqueNm!: number;

    @ApiProperty({ example: 3.4 })
    zeroTo100S!: number;

    @ApiProperty({ type: 'integer', example: 315 })
    topSpeedKmh!: number;

    @ApiProperty({ type: 'integer', example: 1790 })
    weightKg!: number;

    @ApiProperty({
        type: 'object',
        additionalProperties: {
            oneOf: [{ type: 'string' }, { type: 'number' }],
        },
        example: {},
    })
    extras!: TrimSpecs['extras'];
}

export class TrimResponseDto {
    @ApiProperty({ example: 'gt-launch-edition' })
    code!: string;

    @ApiProperty({ example: 'Launch Edition' })
    name!: string;

    @ApiProperty({
        type: 'integer',
        minimum: 0,
        example: 18950000,
        description: 'Integer cents in `currency`',
    })
    basePrice!: number;

    @ApiProperty({ enum: Currency, enumName: 'Currency' })
    currency!: Currency;

    @ApiProperty({ type: TrimSpecsDto })
    specs!: TrimSpecsDto;
}

export const trimSelect = {
    code: true,
    name: true,
    basePrice: true,
    specs: true,
} as const satisfies Prisma.TrimSelect;

type TrimRow = Prisma.TrimGetPayload<{ select: typeof trimSelect }>;

export type TrimResponse = Omit<TrimRow, 'specs'> & {
    currency: Currency;
    specs: TrimSpecs;
};

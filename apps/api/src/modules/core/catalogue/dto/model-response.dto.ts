import { ApiProperty } from '@nestjs/swagger';
import { Prisma } from '../../../../../generated/prisma/client.js';
import { ModelStatus } from '../../../../../generated/prisma/enums.js';
import {
    TrimResponseDto,
    trimSelect,
    type TrimResponse,
} from './trim-response.dto.js';

export class ModelResponseDto {
    @ApiProperty({ example: 'gt' })
    code!: string;

    @ApiProperty({ example: 'AVERO GT' })
    name!: string;

    @ApiProperty({
        type: String,
        nullable: true,
        example: 'Grand touring, redrawn.',
    })
    tagline!: string | null;

    @ApiProperty({ enum: ModelStatus, enumName: 'ModelStatus' })
    status!: ModelStatus;

    @ApiProperty({
        type: [TrimResponseDto],
        description: 'Empty for teaser models',
    })
    trims!: TrimResponseDto[];
}

export const modelDetailSelect = {
    code: true,
    name: true,
    tagline: true,
    status: true,
    trims: { select: trimSelect, orderBy: { sortOrder: 'asc' } },
} as const satisfies Prisma.ModelSelect;

type ModelRow = Prisma.ModelGetPayload<{ select: typeof modelDetailSelect }>;

export type ModelResponse = Omit<ModelRow, 'trims'> & {
    trims: TrimResponse[];
};

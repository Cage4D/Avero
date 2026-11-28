import { ApiProperty } from '@nestjs/swagger';
import { Prisma } from '../../../../../generated/prisma/client.js';
import { ModelStatus } from '../../../../../generated/prisma/enums.js';

export class LineupItemDto {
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

    @ApiProperty({ type: 'integer', example: 0 })
    sortOrder!: number;
}

/** E-01: the lineup, teasers included (BR-05). */
export class LineupResponseDto {
    @ApiProperty({ type: [LineupItemDto] })
    items!: LineupItemDto[];
}

export const lineupSelect = {
    code: true,
    name: true,
    tagline: true,
    status: true,
    sortOrder: true,
} as const satisfies Prisma.ModelSelect;

export type LineupItem = Prisma.ModelGetPayload<{
    select: typeof lineupSelect;
}>;

export interface LineupResponse {
    items: LineupItem[];
}

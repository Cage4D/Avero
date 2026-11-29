import { ApiProperty } from '@nestjs/swagger';
import type { Prisma } from '../../../../../generated/prisma/client.js';
import { BuildResponseDto, buildSelect } from '../../builds/dto/index.js';

/** E-19 item: the E-05 shape plus how many enquiries reference the build. */
export class AdminBuildDto extends BuildResponseDto {
    @ApiProperty({ type: 'integer', example: 2 })
    enquiryCount!: number;
}

export class AdminBuildPageDto {
    @ApiProperty({ type: [AdminBuildDto] })
    items!: AdminBuildDto[];

    @ApiProperty({ type: String, nullable: true })
    nextCursor!: string | null;
}

/** E-05 columns, the id for the cursor, and the enquiry count in the same query. */
export const adminBuildSelect = {
    ...buildSelect,
    id: true,
    _count: { select: { enquiries: true } },
} satisfies Prisma.BuildSelect;

export type AdminBuildRow = Prisma.BuildGetPayload<{
    select: typeof adminBuildSelect;
}>;

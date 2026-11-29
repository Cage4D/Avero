import { ApiProperty } from '@nestjs/swagger';
import { Prisma } from '../../../../../generated/prisma/client.js';
import { AdminRole } from '../../../../../generated/prisma/enums.js';

export class AdminProfileDto {
    @ApiProperty({ format: 'uuid' })
    id!: string;

    @ApiProperty({ format: 'email' })
    email!: string;

    @ApiProperty()
    name!: string;

    @ApiProperty({ enum: AdminRole, enumName: 'AdminRole' })
    role!: AdminRole;
}

export const adminProfileSelect = {
    id: true,
    email: true,
    name: true,
    role: true,
} as const satisfies Record<keyof AdminProfileDto, true>;

export type AdminProfile = Prisma.AdminUserGetPayload<{
    select: typeof adminProfileSelect;
}>;

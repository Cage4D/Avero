import { ApiProperty } from '@nestjs/swagger';
import { Prisma } from '../../../../../generated/prisma/client.js';
import {
    AdminRole,
    AdminStatus,
} from '../../../../../generated/prisma/enums.js';

export class AdminUserResponseDto {
    @ApiProperty({ format: 'uuid' })
    id!: string;

    @ApiProperty({ format: 'email' })
    email!: string;

    @ApiProperty()
    name!: string;

    @ApiProperty({ enum: AdminRole, enumName: 'AdminRole' })
    role!: AdminRole;

    @ApiProperty({ enum: AdminStatus, enumName: 'AdminStatus' })
    status!: AdminStatus;

    @ApiProperty({ type: String, format: 'date-time', nullable: true })
    lastLoginAt!: string | null;

    @ApiProperty({ format: 'date-time' })
    createdAt!: string;

    @ApiProperty({ format: 'date-time' })
    updatedAt!: string;
}

export const adminUserSelect = {
    id: true,
    email: true,
    name: true,
    role: true,
    status: true,
    lastLoginAt: true,
    createdAt: true,
    updatedAt: true,
} as const satisfies Record<keyof AdminUserResponseDto, true>;

export type AdminUserResponse = Prisma.AdminUserGetPayload<{
    select: typeof adminUserSelect;
}>;

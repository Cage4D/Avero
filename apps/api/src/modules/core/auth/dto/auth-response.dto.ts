import { ApiProperty } from '@nestjs/swagger';
import { AdminRole } from '../../../../../generated/prisma/enums.js';

export class AuthResponseUserDto {
    @ApiProperty({ format: 'uuid' })
    id!: string;

    @ApiProperty()
    name!: string;

    @ApiProperty({ format: 'email' })
    email!: string;

    @ApiProperty({ enum: AdminRole, enumName: 'AdminRole' })
    role!: AdminRole;
}

export class AuthResponseDto {
    @ApiProperty({ type: AuthResponseUserDto })
    user!: AuthResponseUserDto;

    @ApiProperty()
    accessToken!: string;
}

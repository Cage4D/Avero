import { CreateUserDto } from './create-user.dto.js';
import { UserAccountStatus } from '../../../../../generated/prisma/enums.js';
import { ApiProperty, PartialType } from '@nestjs/swagger';

import { IsOptional, IsEnum } from 'class-validator';

export class UpdateUserDto extends PartialType(CreateUserDto) {
    @ApiProperty({
        enum: UserAccountStatus,
        enumName: 'UserAccountStatus',
        required: false,
    })
    @IsOptional()
    @IsEnum(UserAccountStatus)
    status?: UserAccountStatus;
}

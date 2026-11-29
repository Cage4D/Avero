import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length } from 'class-validator';
import {
    LOGIN_PASSWORD_MAX_LENGTH,
    PASSWORD_MIN_LENGTH,
} from '../../../../common/enums/auth.js';

export class AdminLoginDto {
    @ApiProperty({ format: 'email', example: 'admin@avero.local' })
    @IsEmail()
    email!: string;

    @ApiProperty({
        minLength: PASSWORD_MIN_LENGTH,
        maxLength: LOGIN_PASSWORD_MAX_LENGTH,
        example: 'change-me-locally',
    })
    @IsString()
    @Length(PASSWORD_MIN_LENGTH, LOGIN_PASSWORD_MAX_LENGTH)
    password!: string;
}

import { IsEmail, IsString, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LoginDto {
    @ApiProperty({ example: 'admin@avero.local' })
    @IsEmail()
    email!: string;

    @ApiProperty({ example: 'change-me-locally' })
    @IsString()
    @IsNotEmpty()
    password!: string;
}

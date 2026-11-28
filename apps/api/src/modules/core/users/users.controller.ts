import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UsersService } from './users.service.js';
import { AdminUserResponseDto } from './dto/index.js';
import {
    CurrentUser,
    JwtAuthGuard,
    type AuthUser,
} from '../../../common/security/index.js';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
    constructor(private readonly usersService: UsersService) {}

    @Get('me')
    @UseGuards(JwtAuthGuard)
    @ApiOperation({ summary: 'Get the signed-in admin' })
    @ApiEnvelope(AdminUserResponseDto)
    @ApiErrors(ErrorCode.UNAUTHORIZED, ErrorCode.RESOURCE_NOT_FOUND)
    getMe(@CurrentUser() user: AuthUser) {
        return this.usersService.findOne(user.id);
    }
}

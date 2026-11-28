import { AuthService } from './auth.service.js';
import { LoginDto, AuthResponseDto } from './dto/index.js';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Post, Body, HttpCode, Controller, HttpStatus } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    AUTH_THROTTLE_LIMIT,
    THROTTLE_TTL_MS,
} from '../../../common/enums/cache.js';

@ApiTags('auth')
@Throttle({ default: { ttl: THROTTLE_TTL_MS, limit: AUTH_THROTTLE_LIMIT } })
@Controller('auth')
export class AuthController {
    constructor(private readonly authService: AuthService) {}

    @Post('login')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Login and get JWT token' })
    @ApiEnvelope(AuthResponseDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.INVALID_CREDENTIALS,
        ErrorCode.RATE_LIMITED,
    )
    async login(@Body() dto: LoginDto) {
        return this.authService.login(dto);
    }
}

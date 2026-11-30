import {
    Body,
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Post,
    Req,
    Res,
    UseGuards,
} from '@nestjs/common';
import {
    ApiBearerAuth,
    ApiCookieAuth,
    ApiOperation,
    ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ClientIpResolver } from '../../../common/security/client-ip.resolver.js';
import { AdminRole } from '../../../../generated/prisma/enums.js';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { RateLimitPolicy } from '../../../common/enums/rate-limits.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
    REFRESH_COOKIE,
} from '../../../common/enums/auth.js';
import {
    CurrentUser,
    JwtAuthGuard,
    OriginGuard,
    readCookie,
    RateLimit,
    Roles,
    RolesGuard,
    type AuthUser,
} from '../../../common/security/index.js';
import { AdminAuthService } from './admin-auth.service.js';
import { AdminCookies } from './admin-cookies.js';
import { AdminLoginDto, AdminSessionResponseDto } from './dto/index.js';

@ApiTags('admin-auth')
@UseGuards(OriginGuard)
@Controller(ADMIN_AUTH_ROUTE)
export class AdminAuthController {
    constructor(
        private readonly auth: AdminAuthService,
        private readonly cookies: AdminCookies,
        private readonly clientIp: ClientIpResolver,
    ) {}

    @Post('login')
    @HttpCode(HttpStatus.OK)
    @RateLimit(RateLimitPolicy.ADMIN_LOGIN)
    @ApiOperation({ summary: 'E-12: sign in and receive the session cookies' })
    @ApiEnvelope(AdminSessionResponseDto)
    @ApiErrors(
        ErrorCode.VALIDATION_FAILED,
        ErrorCode.INVALID_CREDENTIALS,
        ErrorCode.FORBIDDEN,
        ErrorCode.RATE_LIMITED,
        ErrorCode.SERVICE_UNAVAILABLE,
    )
    async login(
        @Body() dto: AdminLoginDto,
        @Req() req: Request,
        @Res({ passthrough: true }) res: Response,
    ) {
        const { admin, ...tokens } = await this.auth.login(dto, {
            ip: this.clientIp.resolve(req),
            userAgent: req.headers['user-agent'],
        });
        this.cookies.set(res, tokens);
        return { admin };
    }

    @Post('refresh')
    @HttpCode(HttpStatus.OK)
    @RateLimit(RateLimitPolicy.ADMIN_REFRESH)
    @ApiCookieAuth(REFRESH_COOKIE)
    @ApiOperation({ summary: 'E-14: rotate the refresh token' })
    @ApiEnvelope(AdminSessionResponseDto)
    @ApiErrors(
        ErrorCode.SESSION_EXPIRED,
        ErrorCode.FORBIDDEN,
        ErrorCode.RATE_LIMITED,
    )
    async refresh(
        @Req() req: Request,
        @Res({ passthrough: true }) res: Response,
    ) {
        try {
            const { admin, ...tokens } = await this.auth.refresh(
                readCookie(req, REFRESH_COOKIE),
            );
            this.cookies.set(res, tokens);
            return { admin };
        } catch (error) {
            // A dead session should not leave stale cookies behind.
            this.cookies.clear(res);
            throw error;
        }
    }

    @Post('logout')
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiCookieAuth(REFRESH_COOKIE)
    @ApiOperation({ summary: 'E-13: revoke the session and clear the cookies' })
    @ApiErrors(ErrorCode.FORBIDDEN)
    async logout(
        @Req() req: Request,
        @Res({ passthrough: true }) res: Response,
    ): Promise<void> {
        await this.auth.logout(readCookie(req, REFRESH_COOKIE));
        this.cookies.clear(res);
    }

    @Get('me')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(AdminRole.admin)
    @ApiCookieAuth(ACCESS_COOKIE)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'E-15: the signed-in admin' })
    @ApiEnvelope(AdminSessionResponseDto)
    @ApiErrors(ErrorCode.UNAUTHORIZED, ErrorCode.FORBIDDEN)
    me(@CurrentUser() user: AuthUser) {
        return this.auth.me(user.id);
    }
}

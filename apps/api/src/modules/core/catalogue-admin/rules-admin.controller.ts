import {
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    Patch,
    Post,
    Query,
    UseGuards,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope } from '../../../common/decorators/api-envelope.decorator.js';
import { ApiErrors } from '../../../common/decorators/api-errors.decorator.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    CurrentUser,
    OriginGuard,
    type AuthUser,
} from '../../../common/security/index.js';
import {
    CatalogueAdmin,
    GET_ERRORS,
    READ_ERRORS,
    WRITE_ERRORS,
} from './admin-guards.js';
import { RulesAdminService } from './rules-admin.service.js';
import { OptionReadsService } from './option-reads.service.js';
import {
    AdminRuleDto,
    AdminRulePageDto,
    CatalogueIdParamDto,
    RuleListQueryDto,
    CreateRuleDto,
    RuleWriteResponseDto,
    UpdateRuleDto,
} from './dto/index.js';

@ApiTags('admin-catalogue')
@Controller('admin/rules')
@CatalogueAdmin()
export class RulesAdminController {
    constructor(
        private readonly rules: RulesAdminService,
        private readonly reads: OptionReadsService,
    ) {}

    @Get()
    @ApiOperation({
        summary: 'E-32: rules, oldest first, optionally by type or trim',
    })
    @ApiEnvelope(AdminRulePageDto)
    @ApiErrors(...READ_ERRORS)
    list(@Query() query: RuleListQueryDto) {
        return this.reads.listRules(query);
    }

    @Get(':id')
    @ApiOperation({ summary: 'E-32: one rule' })
    @ApiEnvelope(AdminRuleDto)
    @ApiErrors(...GET_ERRORS)
    get(@Param() { id }: CatalogueIdParamDto) {
        return this.reads.getRule(id);
    }

    @Post()
    @UseGuards(OriginGuard)
    @ApiOperation({ summary: 'E-32: create a rule (bumps the rules version)' })
    @ApiEnvelope(RuleWriteResponseDto, { status: HttpStatus.CREATED })
    @ApiErrors(...WRITE_ERRORS, ErrorCode.RULE_CONFLICT)
    create(@Body() dto: CreateRuleDto, @CurrentUser() user: AuthUser) {
        return this.rules.create(dto, user);
    }

    @Patch(':id')
    @UseGuards(OriginGuard)
    @ApiOperation({ summary: 'E-32: edit a rule (bumps the rules version)' })
    @ApiEnvelope(RuleWriteResponseDto)
    @ApiErrors(...WRITE_ERRORS, ErrorCode.RULE_CONFLICT)
    update(
        @Param() { id }: CatalogueIdParamDto,
        @Body() dto: UpdateRuleDto,
        @CurrentUser() user: AuthUser,
    ) {
        return this.rules.update(id, dto, user);
    }

    @Delete(':id')
    @UseGuards(OriginGuard)
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({ summary: 'E-32: delete a rule (bumps the rules version)' })
    @ApiNoContentResponse()
    @ApiErrors(...WRITE_ERRORS)
    remove(
        @Param() { id }: CatalogueIdParamDto,
        @CurrentUser() user: AuthUser,
    ): Promise<void> {
        return this.rules.remove(id, user);
    }
}

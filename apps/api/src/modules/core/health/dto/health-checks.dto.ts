import { ApiProperty } from '@nestjs/swagger';
import { DependencyStatus } from '../../../../common/enums/health.js';

export class HealthChecksDto {
    @ApiProperty({ enum: DependencyStatus, enumName: 'DependencyStatus' })
    database!: DependencyStatus;
}

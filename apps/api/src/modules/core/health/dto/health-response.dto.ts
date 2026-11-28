import { ApiProperty } from '@nestjs/swagger';
import { HealthStatus } from '../../../../common/enums/health.js';
import { HealthChecksDto } from './health-checks.dto.js';

/** E-08 payload. A 503 carries the same shape in `error.details`. */
export class HealthResponseDto {
    @ApiProperty({ enum: HealthStatus, enumName: 'HealthStatus' })
    status!: HealthStatus;

    @ApiProperty({ type: HealthChecksDto })
    checks!: HealthChecksDto;

    @ApiProperty({ example: 'fa1eade47b73733d6312d5abfad33ce9e4068081' })
    version!: string;

    @ApiProperty({ format: 'date-time' })
    time!: string;
}

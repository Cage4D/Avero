import { Injectable } from '@nestjs/common';
import { HealthResponseDto } from './dto/index.js';
import { HealthStatus } from '../../../common/enums/health.js';

@Injectable()
export class HealthService {
    check(): HealthResponseDto {
        return { status: HealthStatus.OK };
    }
}

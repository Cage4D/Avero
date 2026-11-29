import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../../../common/clock/clock.js';
import { AdminBuildsController } from './admin-builds.controller.js';
import { AdminBuildsService } from './admin-builds.service.js';

@Module({
    controllers: [AdminBuildsController],
    providers: [AdminBuildsService, { provide: CLOCK, useValue: systemClock }],
})
export class AdminBuildsModule {}

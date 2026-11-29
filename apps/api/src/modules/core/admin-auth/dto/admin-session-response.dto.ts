import { ApiProperty } from '@nestjs/swagger';
import { AdminProfileDto, type AdminProfile } from './admin-profile.dto.js';

/** Body of E-12, E-14 and E-15; the tokens travel only in cookies (I-02). */
export class AdminSessionResponseDto {
    @ApiProperty({ type: AdminProfileDto })
    admin!: AdminProfileDto;
}

export interface AdminSessionResponse {
    admin: AdminProfile;
}

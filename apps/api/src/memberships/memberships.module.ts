import { Module } from '@nestjs/common';

/**
 * Center invitations are issued by InvitationService from the directory create
 * endpoints. They may target PARENT, TEACHER, or RECEPTION only and must never
 * grant CENTER_ADMIN or PLATFORM_ADMIN.
 */
@Module({})
export class MembershipsModule {}

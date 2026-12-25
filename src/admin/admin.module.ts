import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/prisma.module';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';
import { SystemAdminGuard } from './system-admin.guard';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [AdminUsersController],
  providers: [AdminUsersService, SystemAdminGuard],
})
export class AdminModule {}

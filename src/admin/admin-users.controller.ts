import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  AdminUserQueryDto,
  UpdateSystemAdminDto,
  UpdateUserStatusDto,
} from './dto/admin-user.dto';
import { AdminUsersService } from './admin-users.service';
import { SystemAdminGuard } from './system-admin.guard';

@ApiTags('Admin users')
@ApiBearerAuth()
@Controller('admin/users')
@UseGuards(JwtAuthGuard, SystemAdminGuard)
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  list(@Query() query: AdminUserQueryDto) {
    return this.users.list(query);
  }

  @Get(':userId')
  get(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.users.get(userId);
  }

  @Patch(':userId/status')
  updateStatus(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    return this.users.updateStatus(userId, dto.isActive);
  }

  @Patch(':userId/system-role')
  updateSystemRole(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateSystemAdminDto,
  ) {
    return this.users.updateSystemRole(userId, dto.isSystemAdmin);
  }
}

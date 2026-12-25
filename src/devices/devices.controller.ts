import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../common/http/authenticated-request';
import { RegisterDeviceDto, RemoveDeviceDto } from './dto/device.dto';
import { DevicesService } from './devices.service';

@Controller('devices')
@UseGuards(JwtAuthGuard)
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Post()
  register(
    @Req() request: AuthenticatedRequest,
    @Body() dto: RegisterDeviceDto,
  ) {
    return this.devices.register(request.user.id, dto);
  }

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.devices.listActive(request.user.id);
  }

  @Delete()
  remove(@Req() request: AuthenticatedRequest, @Body() dto: RemoveDeviceDto) {
    return this.devices.revoke(request.user.id, dto.fcmToken);
  }
}

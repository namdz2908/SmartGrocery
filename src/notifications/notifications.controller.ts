import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../common/http/authenticated-request';
import {
  NotificationQueryDto,
  SendTestNotificationDto,
} from './dto/notification.dto';
import { ExpiryReminderJob } from './jobs/expiry-reminder.job';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly expiryReminderJob: ExpiryReminderJob,
  ) {}

  @Get()
  list(
    @Req() request: AuthenticatedRequest,
    @Query() query: NotificationQueryDto,
  ) {
    return this.notifications.listForUser(request.user.id, query);
  }

  @Get('unread-count')
  unreadCount(@Req() request: AuthenticatedRequest) {
    return this.notifications.unreadCountForUser(request.user.id);
  }

  @Patch(':id/read')
  markAsRead(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.notifications.markAsRead(request.user.id, id);
  }

  @Post('test')
  sendTest(
    @Req() request: AuthenticatedRequest,
    @Body() dto: SendTestNotificationDto,
  ) {
    return this.notifications.sendTestNotification(request.user, dto);
  }

  /** Cho phép admin (hoặc môi trường dev) kích hoạt quét nhắc hạn thủ công để kiểm thử/demo. */
  @Post('trigger-expiry-check')
  triggerExpiryCheck(@Req() request: AuthenticatedRequest) {
    if (process.env.NODE_ENV === 'production' && !request.user.isSystemAdmin) {
      throw new ForbiddenException(
        'Chỉ quản trị viên mới được kích hoạt quét nhắc hạn thủ công',
      );
    }
    return this.expiryReminderJob.runExpiryReminderSweep();
  }

  /** Kích hoạt gửi ngay các thông báo PENDING (ví dụ SHOPPING_LIST_ASSIGNED). */
  @Post('trigger-pending-delivery')
  triggerPendingDelivery(@Req() request: AuthenticatedRequest) {
    if (process.env.NODE_ENV === 'production' && !request.user.isSystemAdmin) {
      throw new ForbiddenException(
        'Chỉ quản trị viên mới được kích hoạt gửi thông báo chờ thủ công',
      );
    }
    return this.expiryReminderJob.runPendingDeliverySweep();
  }
}

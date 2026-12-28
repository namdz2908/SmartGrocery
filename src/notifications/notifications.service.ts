import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { NotificationStatus } from '../../generated/prisma/enums';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { diffInDays } from '../common/utils/date.util';
import { PrismaService } from '../database/prisma.service';
import { DevicesService } from '../devices/devices.service';
import { FirebaseService } from '../integrations/firebase/firebase.service';
import {
  NotificationQueryDto,
  SendTestNotificationDto,
} from './dto/notification.dto';

export const NOTIFICATION_TYPES = {
  FRIDGE_EXPIRY_DIGEST: 'FRIDGE_EXPIRY_DIGEST',
  GROUP_DELETED: 'GROUP_DELETED',
  TEST_PUSH: 'TEST_PUSH',
} as const;

export interface ExpiringLotForDigest {
  id: string;
  expiryDate: Date;
  foodName: string;
}

export interface SendUserNotificationInput {
  userId: string;
  groupId?: string | null;
  notificationType: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface ExpiryDigestGroupResult {
  groupId: string;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private pendingSweepRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly devices: DevicesService,
    private readonly firebase: FirebaseService,
  ) {}

  async listForUser(userId: string, query: NotificationQueryDto) {
    const where: Prisma.NotificationLogWhereInput = {
      userId,
      status: query.status,
      notificationType: query.notificationType,
    };

    const skip = (query.page - 1) * query.pageSize;
    const [data, total] = await this.prisma.$transaction([
      this.prisma.notificationLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize,
        select: {
          id: true,
          groupId: true,
          notificationType: true,
          title: true,
          body: true,
          status: true,
          sentAt: true,
          readAt: true,
          createdAt: true,
        },
      }),
      this.prisma.notificationLog.count({ where }),
    ]);

    return {
      data,
      meta: { page: query.page, pageSize: query.pageSize, total },
    };
  }

  async unreadCountForUser(userId: string) {
    const count = await this.prisma.notificationLog.count({
      where: {
        userId,
        status: NotificationStatus.SENT,
        readAt: null,
      },
    });
    return { count };
  }

  async markAsRead(userId: string, id: string) {
    const changed = await this.prisma.notificationLog.updateMany({
      where: {
        id,
        userId,
        status: NotificationStatus.SENT,
        readAt: null,
      },
      data: { readAt: new Date() },
    });
    const notification = await this.prisma.notificationLog.findFirst({
      where: { id, userId, status: NotificationStatus.SENT },
      select: {
        id: true,
        groupId: true,
        notificationType: true,
        title: true,
        body: true,
        status: true,
        sentAt: true,
        readAt: true,
        createdAt: true,
      },
    });
    if (!notification) {
      throw new NotFoundException('Notification not found');
    }
    if (changed.count === 0 && notification.readAt == null) {
      throw new NotFoundException('Notification not found');
    }
    return notification;
  }

  /** Tạo NotificationLog (PENDING) rồi gửi ngay qua FCM và cập nhật kết quả. */
  async sendToUser(input: SendUserNotificationInput) {
    const log = await this.prisma.notificationLog.create({
      data: {
        userId: input.userId,
        groupId: input.groupId ?? null,
        notificationType: input.notificationType,
        title: input.title,
        body: input.body,
        status: NotificationStatus.PENDING,
      },
    });

    return this.deliverLog(log, input.data);
  }

  /**
   * Gửi gộp (digest) 1 thông báo mỗi ngày cho mỗi thành viên đang hoạt động
   * của một nhóm có thực phẩm sắp/đã hết hạn. Tự chống gửi trùng trong ngày.
   */
  async sendExpiryDigestForGroup(params: {
    groupId: string;
    groupName: string;
    items: ExpiringLotForDigest[];
    today: Date;
    startOfDayUtc: Date;
  }): Promise<ExpiryDigestGroupResult> {
    const { groupId, groupName, items, today, startOfDayUtc } = params;
    if (items.length === 0) {
      return { groupId, sentCount: 0, skippedCount: 0, failedCount: 0 };
    }

    const members = await this.prisma.groupMember.findMany({
      where: {
        groupId,
        user: { isActive: true },
      },
      select: { userId: true },
    });
    if (members.length === 0) {
      return { groupId, sentCount: 0, skippedCount: 0, failedCount: 0 };
    }

    const memberIds = members.map((member) => member.userId);
    const alreadyNotified = await this.prisma.notificationLog.findMany({
      where: {
        groupId,
        userId: { in: memberIds },
        notificationType: NOTIFICATION_TYPES.FRIDGE_EXPIRY_DIGEST,
        status: { in: [NotificationStatus.PENDING, NotificationStatus.SENT] },
        createdAt: { gte: startOfDayUtc },
      },
      select: { userId: true },
    });
    const notifiedSet = new Set(
      alreadyNotified
        .map((row) => row.userId)
        .filter((id): id is string => id !== null),
    );

    const { title, body } = this.buildExpiryDigestMessage(
      groupName,
      items,
      today,
    );
    const data: Record<string, string> = {
      type: NOTIFICATION_TYPES.FRIDGE_EXPIRY_DIGEST,
      groupId,
      itemCount: String(items.length),
      fridgeItemIds: items
        .slice(0, 20)
        .map((item) => item.id)
        .join(','),
    };

    let sentCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    for (const userId of memberIds) {
      if (notifiedSet.has(userId)) {
        skippedCount += 1;
        continue;
      }

      const result = await this.sendToUser({
        userId,
        groupId,
        notificationType: NOTIFICATION_TYPES.FRIDGE_EXPIRY_DIGEST,
        title,
        body,
        data,
      });

      if (result.status === NotificationStatus.SENT) {
        sentCount += 1;
      } else {
        failedCount += 1;
      }
    }

    return { groupId, sentCount, skippedCount, failedCount };
  }

  /**
   * Gửi các bản ghi NotificationLog đang ở trạng thái PENDING do module khác tạo
   * (ví dụ SHOPPING_LIST_ASSIGNED từ module mua sắm của Hoàng).
   */
  async deliverPendingLogs(limit = 50) {
    if (this.pendingSweepRunning) {
      return { processed: 0, sent: 0, failed: 0, skipped: true };
    }
    this.pendingSweepRunning = true;
    try {
      const pendingLogs = await this.prisma.notificationLog.findMany({
        where: {
          status: NotificationStatus.PENDING,
          userId: { not: null },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: limit,
      });

      let sent = 0;
      let failed = 0;
      for (const log of pendingLogs) {
        const updated = await this.deliverLog(log, {
          type: log.notificationType,
          ...(log.groupId ? { groupId: log.groupId } : {}),
          notificationId: log.id,
        });
        if (updated.status === NotificationStatus.SENT) {
          sent += 1;
        } else if (updated.status === NotificationStatus.FAILED) {
          failed += 1;
        }
      }

      return {
        processed: pendingLogs.length,
        sent,
        failed,
        skipped: false,
      };
    } finally {
      this.pendingSweepRunning = false;
    }
  }

  /** Gửi thử một push tới các thiết bị của chính người dùng (chỉ dev hoặc admin). */
  async sendTestNotification(
    user: AuthenticatedUser,
    dto: SendTestNotificationDto,
  ) {
    if (process.env.NODE_ENV === 'production' && !user.isSystemAdmin) {
      throw new ForbiddenException(
        'Chỉ quản trị viên mới được gửi thông báo thử trên môi trường production',
      );
    }

    return this.sendToUser({
      userId: user.id,
      notificationType: NOTIFICATION_TYPES.TEST_PUSH,
      title: dto.title ?? 'SmartGrocery — Kiểm tra thông báo',
      body:
        dto.body ??
        'Thiết bị của bạn đã kết nối thành công với dịch vụ nhắc nhở tủ lạnh.',
      data: { type: NOTIFICATION_TYPES.TEST_PUSH },
    });
  }

  buildExpiryDigestMessage(
    groupName: string,
    items: ExpiringLotForDigest[],
    today: Date,
  ): { title: string; body: string } {
    const sorted = [...items].sort(
      (a, b) => a.expiryDate.getTime() - b.expiryDate.getTime(),
    );
    const expiredCount = sorted.filter(
      (item) => item.expiryDate < today,
    ).length;

    let title: string;
    if (expiredCount === sorted.length) {
      title = `Có ${expiredCount} thực phẩm đã hết hạn`;
    } else if (expiredCount === 0) {
      title = `Có ${sorted.length} thực phẩm sắp hết hạn`;
    } else {
      title = `Có ${sorted.length} thực phẩm sắp/đã hết hạn`;
    }

    const previewLimit = 4;
    const parts = sorted.slice(0, previewLimit).map((item) => {
      const days = diffInDays(today, item.expiryDate);
      if (days < 0) return `${item.foodName} (quá hạn ${Math.abs(days)} ngày)`;
      if (days === 0) return `${item.foodName} (hết hạn hôm nay)`;
      if (days === 1) return `${item.foodName} (còn 1 ngày)`;
      return `${item.foodName} (còn ${days} ngày)`;
    });

    const extraCount = sorted.length - previewLimit;
    const summaryList =
      extraCount > 0
        ? `${parts.join(', ')} và ${extraCount} món khác`
        : parts.join(', ');

    const body = groupName ? `[${groupName}] ${summaryList}` : summaryList;
    return { title: title.slice(0, 160), body };
  }

  private async deliverLog(
    log: {
      id: string;
      userId: string | null;
      title: string;
      body: string;
    },
    data?: Record<string, string>,
  ) {
    if (!log.userId) {
      return this.markLogStatus(log.id, {
        status: NotificationStatus.FAILED,
        errorMessage: 'Thiếu userId người nhận',
      });
    }

    const userDevices = await this.devices.activeTokensForUsers([log.userId]);
    const tokens = userDevices.map((device) => device.fcmToken);

    if (tokens.length === 0) {
      return this.markLogStatus(log.id, {
        status: NotificationStatus.FAILED,
        errorMessage: 'Người dùng chưa đăng ký thiết bị nhận thông báo',
      });
    }

    const result = await this.firebase.sendMulticast(tokens, {
      title: log.title,
      body: log.body,
      data,
    });

    if (result.invalidTokens.length > 0) {
      const revoked = await this.devices.revokeTokens(result.invalidTokens);
      this.logger.log(
        `Đã thu hồi ${revoked} token FCM không hợp lệ cho user ${log.userId}`,
      );
    }

    if (result.successCount > 0) {
      return this.markLogStatus(log.id, {
        status: NotificationStatus.SENT,
        providerMessageId: result.providerMessageId,
        errorMessage: null,
        sentAt: new Date(),
      });
    }

    return this.markLogStatus(log.id, {
      status: NotificationStatus.FAILED,
      providerMessageId: null,
      errorMessage: result.errorMessage ?? 'Gửi thông báo FCM thất bại',
    });
  }

  private async markLogStatus(
    id: string,
    data: {
      status: NotificationStatus;
      providerMessageId?: string | null;
      errorMessage?: string | null;
      sentAt?: Date | null;
    },
  ) {
    await this.prisma.notificationLog.updateMany({
      where: { id, status: NotificationStatus.PENDING },
      data,
    });
    return this.prisma.notificationLog.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        userId: true,
        groupId: true,
        notificationType: true,
        title: true,
        body: true,
        status: true,
        providerMessageId: true,
        errorMessage: true,
        sentAt: true,
        createdAt: true,
      },
    });
  }
}

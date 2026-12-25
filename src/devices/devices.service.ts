import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { RegisterDeviceDto } from './dto/device.dto';

const deviceSelect = {
  id: true,
  platform: true,
  deviceName: true,
  lastSeenAt: true,
  createdAt: true,
} as const;

@Injectable()
export class DevicesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lưu hoặc cập nhật token FCM của thiết bị.
   * fcmToken là unique: nếu token đã tồn tại (kể cả của tài khoản khác đăng nhập
   * trước đó trên cùng máy) thì chuyển quyền sở hữu sang người dùng hiện tại.
   */
  async register(userId: string, dto: RegisterDeviceDto) {
    const now = new Date();
    return this.prisma.userDevice.upsert({
      where: { fcmToken: dto.fcmToken },
      create: {
        userId,
        fcmToken: dto.fcmToken,
        platform: dto.platform,
        deviceName: dto.deviceName ?? null,
        lastSeenAt: now,
      },
      update: {
        userId,
        platform: dto.platform,
        deviceName: dto.deviceName ?? undefined,
        lastSeenAt: now,
        revokedAt: null,
      },
      select: deviceSelect,
    });
  }

  async listActive(userId: string) {
    return this.prisma.userDevice.findMany({
      where: { userId, revokedAt: null },
      orderBy: { lastSeenAt: 'desc' },
      select: deviceSelect,
    });
  }

  /** Gọi khi đăng xuất: thiết bị sẽ không còn nhận thông báo. */
  async revoke(userId: string, fcmToken: string) {
    const result = await this.prisma.userDevice.updateMany({
      where: { userId, fcmToken, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (result.count === 0) {
      throw new NotFoundException('Không tìm thấy thiết bị đang hoạt động');
    }
    return { message: 'Đã hủy đăng ký thiết bị' };
  }

  /** Token hoạt động của nhiều người dùng, dùng khi gửi thông báo. */
  async activeTokensForUsers(userIds: string[]) {
    if (userIds.length === 0) return [];
    return this.prisma.userDevice.findMany({
      where: { userId: { in: userIds }, revokedAt: null },
      select: { id: true, userId: true, fcmToken: true },
    });
  }

  /** Đánh dấu các token bị FCM từ chối (đã gỡ app, token hết hạn...). */
  async revokeTokens(tokens: string[]) {
    if (tokens.length === 0) return 0;
    const result = await this.prisma.userDevice.updateMany({
      where: { fcmToken: { in: tokens }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return result.count;
  }
}

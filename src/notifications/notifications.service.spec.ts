jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));
jest.mock('../database/prisma.service', () => ({ PrismaService: class {} }));

import { NotificationStatus } from '../../generated/prisma/enums';
import {
  NOTIFICATION_TYPES,
  NotificationsService,
} from './notifications.service';

describe('NotificationsService', () => {
  const createMocks = () => {
    const prisma = {
      groupMember: { findMany: jest.fn() },
      notificationLog: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        count: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    const devices = {
      activeTokensForUsers: jest.fn(),
      revokeTokens: jest.fn().mockResolvedValue(1),
    };
    const firebase = {
      sendMulticast: jest.fn(),
    };
    return { prisma, devices, firebase };
  };

  it('counts only this user’s sent unread notifications', async () => {
    const { prisma, devices, firebase } = createMocks();
    prisma.notificationLog.count.mockResolvedValue(3);
    const service = new NotificationsService(
      prisma as never,
      devices as never,
      firebase as never,
    );

    await expect(service.unreadCountForUser('user-1')).resolves.toEqual({
      count: 3,
    });
    expect(prisma.notificationLog.count).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        status: NotificationStatus.SENT,
        readAt: null,
      },
    });
  });

  it('marks a sent notification read only for its recipient and is idempotent', async () => {
    const { prisma, devices, firebase } = createMocks();
    prisma.notificationLog.updateMany.mockResolvedValue({ count: 1 });
    prisma.notificationLog.findFirst.mockResolvedValue({
      id: 'notice-1',
      status: NotificationStatus.SENT,
      readAt: new Date('2026-12-28T00:00:00.000Z'),
    });
    const service = new NotificationsService(
      prisma as never,
      devices as never,
      firebase as never,
    );

    await expect(
      service.markAsRead('recipient-1', 'notice-1'),
    ).resolves.toMatchObject({
      id: 'notice-1',
      status: NotificationStatus.SENT,
    });
    expect(prisma.notificationLog.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'notice-1',
        userId: 'recipient-1',
        status: NotificationStatus.SENT,
        readAt: null,
      },
      data: { readAt: expect.any(Date) },
    });
    expect(prisma.notificationLog.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'notice-1',
          userId: 'recipient-1',
          status: NotificationStatus.SENT,
        },
      }),
    );
  });

  it('does not expose another user’s notification when marking it read', async () => {
    const { prisma, devices, firebase } = createMocks();
    prisma.notificationLog.updateMany.mockResolvedValue({ count: 0 });
    prisma.notificationLog.findFirst.mockResolvedValue(null);
    const service = new NotificationsService(
      prisma as never,
      devices as never,
      firebase as never,
    );

    await expect(service.markAsRead('recipient-1', 'notice-2')).rejects.toThrow(
      'Notification not found',
    );
  });

  it('builds a Vietnamese expiry digest message listing top items and overflow count', () => {
    const { prisma, devices, firebase } = createMocks();
    const service = new NotificationsService(
      prisma as never,
      devices as never,
      firebase as never,
    );
    const today = new Date('2026-12-12T00:00:00.000Z');
    const message = service.buildExpiryDigestMessage(
      'Nhà Minh',
      [
        {
          id: '1',
          foodName: 'Sữa tươi',
          expiryDate: new Date('2026-12-12T00:00:00.000Z'),
        },
        {
          id: '2',
          foodName: 'Thịt bò',
          expiryDate: new Date('2026-12-11T00:00:00.000Z'),
        },
        {
          id: '3',
          foodName: 'Trứng gà',
          expiryDate: new Date('2026-12-13T00:00:00.000Z'),
        },
        {
          id: '4',
          foodName: 'Rau cải',
          expiryDate: new Date('2026-12-14T00:00:00.000Z'),
        },
        {
          id: '5',
          foodName: 'Phô mai',
          expiryDate: new Date('2026-12-15T00:00:00.000Z'),
        },
      ],
      today,
    );

    expect(message.title).toContain('5 thực phẩm');
    expect(message.body).toContain('[Nhà Minh]');
    expect(message.body).toContain('Thịt bò (quá hạn 1 ngày)');
    expect(message.body).toContain('Sữa tươi (hết hạn hôm nay)');
    expect(message.body).toContain('Trứng gà (còn 1 ngày)');
    expect(message.body).toContain('và 1 món khác');
  });

  it('deduplicates daily expiry digest per user/group and revokes invalid tokens', async () => {
    const { prisma, devices, firebase } = createMocks();
    prisma.groupMember.findMany.mockResolvedValue([
      { userId: 'user-already-sent' },
      { userId: 'user-to-notify' },
    ]);
    prisma.notificationLog.findMany.mockResolvedValue([
      { userId: 'user-already-sent' },
    ]);
    prisma.notificationLog.create.mockResolvedValue({
      id: 'log-1',
      userId: 'user-to-notify',
      groupId: 'group-1',
      title: 'Có 1 thực phẩm sắp hết hạn',
      body: '[Nhà Minh] Sữa tươi (hết hạn hôm nay)',
      status: NotificationStatus.PENDING,
    });
    devices.activeTokensForUsers.mockResolvedValue([
      { id: 'd1', userId: 'user-to-notify', fcmToken: 'good-token' },
      { id: 'd2', userId: 'user-to-notify', fcmToken: 'stale-token' },
    ]);
    firebase.sendMulticast.mockResolvedValue({
      successCount: 1,
      failureCount: 1,
      providerMessageId: 'fcm-msg-1',
      invalidTokens: ['stale-token'],
      errorMessage: null,
      dryRun: false,
    });
    prisma.notificationLog.updateMany.mockResolvedValue({ count: 1 });
    prisma.notificationLog.findUniqueOrThrow.mockResolvedValue({
      id: 'log-1',
      status: NotificationStatus.SENT,
    });

    const service = new NotificationsService(
      prisma as never,
      devices as never,
      firebase as never,
    );
    const result = await service.sendExpiryDigestForGroup({
      groupId: 'group-1',
      groupName: 'Nhà Minh',
      items: [
        {
          id: 'lot-1',
          foodName: 'Sữa tươi',
          expiryDate: new Date('2026-12-12T00:00:00.000Z'),
        },
      ],
      today: new Date('2026-12-12T00:00:00.000Z'),
      startOfDayUtc: new Date('2026-12-11T17:00:00.000Z'),
    });

    expect(result).toEqual({
      groupId: 'group-1',
      sentCount: 1,
      skippedCount: 1,
      failedCount: 0,
    });
    expect(devices.revokeTokens).toHaveBeenCalledWith(['stale-token']);
    expect(prisma.notificationLog.create).toHaveBeenCalledTimes(1);
    const createCalls = prisma.notificationLog.create.mock.calls as Array<
      [{ data: Record<string, unknown> }]
    >;
    expect(createCalls[0][0].data).toMatchObject({
      userId: 'user-to-notify',
      notificationType: NOTIFICATION_TYPES.FRIDGE_EXPIRY_DIGEST,
    });
  });

  it('delivers PENDING notifications created by other modules (e.g. SHOPPING_LIST_ASSIGNED)', async () => {
    const { prisma, devices, firebase } = createMocks();
    prisma.notificationLog.findMany.mockResolvedValue([
      {
        id: 'pending-1',
        userId: 'user-2',
        groupId: 'group-1',
        notificationType: 'SHOPPING_LIST_ASSIGNED',
        title: 'Shopping list assigned',
        body: 'You were assigned to shopping list: Weekend market',
        status: NotificationStatus.PENDING,
      },
    ]);
    devices.activeTokensForUsers.mockResolvedValue([
      { id: 'd1', userId: 'user-2', fcmToken: 'token-2' },
    ]);
    firebase.sendMulticast.mockResolvedValue({
      successCount: 1,
      failureCount: 0,
      providerMessageId: 'msg-99',
      invalidTokens: [],
      errorMessage: null,
      dryRun: false,
    });
    prisma.notificationLog.updateMany.mockResolvedValue({ count: 1 });
    prisma.notificationLog.findUniqueOrThrow.mockResolvedValue({
      id: 'pending-1',
      status: NotificationStatus.SENT,
    });

    const service = new NotificationsService(
      prisma as never,
      devices as never,
      firebase as never,
    );
    const summary = await service.deliverPendingLogs();

    expect(summary).toEqual({
      processed: 1,
      sent: 1,
      failed: 0,
      skipped: false,
    });
    const [tokens, payload] = firebase.sendMulticast.mock.calls[0] as [
      string[],
      { title: string; data: Record<string, string> },
    ];
    expect(tokens).toEqual(['token-2']);
    expect(payload.title).toBe('Shopping list assigned');
    expect(payload.data).toMatchObject({
      type: 'SHOPPING_LIST_ASSIGNED',
      notificationId: 'pending-1',
    });
  });
});

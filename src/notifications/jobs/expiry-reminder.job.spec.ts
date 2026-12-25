jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));
jest.mock('../../database/prisma.service', () => ({ PrismaService: class {} }));

import { ExpiryReminderJob } from './expiry-reminder.job';

describe('ExpiryReminderJob', () => {
  it('groups expiring fridge lots by groupId and triggers NotificationsService per group', async () => {
    const prisma = {
      fridgeItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'lot-1',
            groupId: 'group-a',
            expiryDate: new Date('2026-12-12T00:00:00.000Z'),
            group: { name: 'Nhóm A' },
            food: { name: 'Sữa tươi' },
          },
          {
            id: 'lot-2',
            groupId: 'group-a',
            expiryDate: new Date('2026-12-13T00:00:00.000Z'),
            group: { name: 'Nhóm A' },
            food: { name: 'Trứng' },
          },
          {
            id: 'lot-3',
            groupId: 'group-b',
            expiryDate: new Date('2026-12-14T00:00:00.000Z'),
            group: { name: 'Nhóm B' },
            food: { name: 'Cá hồi' },
          },
        ]),
      },
    };
    const notifications = {
      sendExpiryDigestForGroup: jest
        .fn()
        .mockResolvedValueOnce({
          groupId: 'group-a',
          sentCount: 2,
          skippedCount: 0,
          failedCount: 0,
        })
        .mockResolvedValueOnce({
          groupId: 'group-b',
          sentCount: 1,
          skippedCount: 1,
          failedCount: 0,
        }),
      deliverPendingLogs: jest.fn(),
    };
    const configService = {
      get: jest.fn().mockReturnValue(undefined),
    };
    const schedulerRegistry = {
      addCronJob: jest.fn(),
      doesExist: jest.fn().mockReturnValue(false),
    };

    const job = new ExpiryReminderJob(
      prisma as never,
      notifications as never,
      configService as never,
      schedulerRegistry as never,
    );

    const summary = await job.runExpiryReminderSweep(
      new Date('2026-12-12T01:00:00.000Z'),
    );

    expect(summary).toEqual({
      skipped: false,
      groupsChecked: 2,
      sentCount: 3,
      skippedCount: 1,
      failedCount: 0,
    });
    expect(notifications.sendExpiryDigestForGroup).toHaveBeenCalledTimes(2);
    const digestCalls = notifications.sendExpiryDigestForGroup.mock
      .calls as Array<
      [
        {
          groupId: string;
          groupName: string;
          items: Array<{ id: string; foodName: string }>;
        },
      ]
    >;
    const firstArg = digestCalls[0][0];
    expect(firstArg.groupId).toBe('group-a');
    expect(firstArg.groupName).toBe('Nhóm A');
    expect(firstArg.items.map((item) => item.id)).toEqual(['lot-1', 'lot-2']);
  });
});

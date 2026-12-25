import { NotFoundException } from '@nestjs/common';
import { DevicePlatform } from '../../generated/prisma/enums';
import { DevicesService } from './devices.service';

jest.mock('../database/prisma.service', () => ({ PrismaService: class {} }));

describe('DevicesService', () => {
  const createPrismaMock = () => ({
    userDevice: {
      upsert: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
  });

  it('upserts token and reassigns ownership to current user while clearing revokedAt', async () => {
    const prisma = createPrismaMock();
    const record = {
      id: 'dev-1',
      platform: DevicePlatform.ANDROID,
      deviceName: 'Pixel 9',
      lastSeenAt: new Date(),
      createdAt: new Date(),
    };
    prisma.userDevice.upsert.mockResolvedValue(record);

    const service = new DevicesService(prisma as never);
    const result = await service.register('user-1', {
      fcmToken: 'token-abc',
      platform: DevicePlatform.ANDROID,
      deviceName: 'Pixel 9',
    });

    expect(result).toEqual(record);
    const calls = prisma.userDevice.upsert.mock.calls as Array<
      [
        {
          where: { fcmToken: string };
          update: {
            userId: string;
            platform: DevicePlatform;
            deviceName?: string;
            revokedAt: Date | null;
          };
        },
      ]
    >;
    const call = calls[0][0];
    expect(call.where).toEqual({ fcmToken: 'token-abc' });
    expect(call.update).toMatchObject({
      userId: 'user-1',
      platform: DevicePlatform.ANDROID,
      deviceName: 'Pixel 9',
      revokedAt: null,
    });
  });

  it('throws NotFoundException when revoking an unknown or already revoked device', async () => {
    const prisma = createPrismaMock();
    prisma.userDevice.updateMany.mockResolvedValue({ count: 0 });

    const service = new DevicesService(prisma as never);
    await expect(
      service.revoke('user-1', 'missing-token'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('skips DB call when activeTokensForUsers receives an empty array', async () => {
    const prisma = createPrismaMock();
    const service = new DevicesService(prisma as never);

    expect(await service.activeTokensForUsers([])).toEqual([]);
    expect(prisma.userDevice.findMany).not.toHaveBeenCalled();
  });

  it('revokes invalid tokens returned by FCM', async () => {
    const prisma = createPrismaMock();
    prisma.userDevice.updateMany.mockResolvedValue({ count: 2 });

    const service = new DevicesService(prisma as never);
    const count = await service.revokeTokens(['bad-1', 'bad-2']);

    expect(count).toBe(2);
    expect(prisma.userDevice.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { fcmToken: { in: ['bad-1', 'bad-2'] }, revokedAt: null },
      }),
    );
  });
});

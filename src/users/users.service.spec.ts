jest.mock('../database/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../database/prisma.service';
import {
  comparePasswordHelper,
  hashPasswordHelper,
} from '../common/utils/hashPassword';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    user: {
      count: jest.Mock;
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    authRefreshToken: {
      updateMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      user: {
        count: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      authRefreshToken: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn((callback: unknown) => {
        const transaction = {
          user: {
            count: prisma.user.count,
            findUnique: prisma.user.findUnique,
            updateMany: prisma.user.updateMany,
          },
          authRefreshToken: {
            updateMany: prisma.authRefreshToken.updateMany,
          },
        };
        if (typeof callback !== 'function') {
          throw new Error('Expected an interactive transaction callback');
        }
        return (callback as (client: typeof transaction) => unknown)(
          transaction,
        );
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [UsersService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('returns only the current user profile fields', async () => {
    const profile = {
      id: 'user-id',
      email: 'person@example.com',
      username: 'person',
      fullName: 'Test User',
    };
    prisma.user.findUnique.mockResolvedValue(profile);

    await expect(service.getProfile('user-id')).resolves.toBe(profile);
    const findUniqueCall = prisma.user.findUnique.mock.calls[0] as unknown as [
      {
        where: { id: string };
        select: Record<string, boolean>;
      },
    ];
    expect(findUniqueCall[0].where).toEqual({ id: 'user-id' });
    expect(findUniqueCall[0].select).not.toHaveProperty('passwordHash');
  });

  it('rejects a username already owned by another user', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'another-user' });

    await expect(
      service.updateProfile('user-id', { username: 'taken-name' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('deactivates the account and revokes refresh tokens atomically', async () => {
    prisma.user.findUnique.mockResolvedValue({
      isActive: true,
      isSystemAdmin: false,
    });
    await expect(service.deleteAccount('user-id')).resolves.toEqual({
      message: 'Tài khoản đã được vô hiệu hóa thành công',
    });

    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-id', isActive: true },
      data: { isActive: false },
    });
    expect(prisma.authRefreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-id', revokedAt: null },
      }),
    );
  });

  it('prevents self-deactivation of the final active system admin', async () => {
    prisma.user.findUnique.mockResolvedValue({
      isActive: true,
      isSystemAdmin: true,
    });
    prisma.user.count.mockResolvedValue(1);

    await expect(service.deleteAccount('admin-id')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.authRefreshToken.updateMany).not.toHaveBeenCalled();
  });

  it('rejects a wrong current password', async () => {
    prisma.user.findUnique.mockResolvedValue({
      passwordHash: await hashPasswordHelper('current-password'),
    });

    await expect(
      service.changePassword('user-id', {
        oldPassword: 'wrong-password',
        newPassword: 'new-password',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('updates the password and revokes refresh tokens after verification', async () => {
    prisma.user.findUnique.mockResolvedValue({
      passwordHash: await hashPasswordHelper('current-password'),
    });

    await expect(
      service.changePassword('user-id', {
        oldPassword: 'current-password',
        newPassword: 'new-password',
      }),
    ).resolves.toEqual({
      message:
        'Đổi mật khẩu thành công; refresh token đã bị thu hồi. Access token hiện tại hết hạn theo cấu hình.',
    });

    const updateCall = prisma.user.updateMany.mock.calls[0] as unknown as [
      {
        where: Record<string, unknown>;
        data: { passwordHash: string };
      },
    ];
    expect(updateCall[0].where).toEqual(
      expect.objectContaining({ id: 'user-id' }),
    );
    expect(
      await comparePasswordHelper(
        'new-password',
        updateCall[0].data.passwordHash,
      ),
    ).toBe(true);
    expect(prisma.authRefreshToken.updateMany).toHaveBeenCalled();
  });
});

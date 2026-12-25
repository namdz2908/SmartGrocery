import { BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AdminUsersService } from './admin-users.service';
import { AdminUserQueryDto } from './dto/admin-user.dto';

jest.mock('../database/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

describe('AdminUsersService', () => {
  let service: AdminUsersService;
  let prisma: {
    user: {
      count: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      findUniqueOrThrow: jest.Mock;
      updateMany: jest.Mock;
    };
    authRefreshToken: { updateMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let transaction: {
    user: {
      count: jest.Mock;
      findUnique: jest.Mock;
      findUniqueOrThrow: jest.Mock;
      updateMany: jest.Mock;
    };
    authRefreshToken: { updateMany: jest.Mock };
  };

  beforeEach(() => {
    transaction = {
      user: {
        count: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        updateMany: jest.fn(),
      },
      authRefreshToken: { updateMany: jest.fn() },
    };
    prisma = {
      user: {
        count: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        updateMany: jest.fn(),
      },
      authRefreshToken: { updateMany: jest.fn() },
      $transaction: jest.fn((operation: unknown) => {
        if (Array.isArray(operation)) {
          return Promise.all(operation as Promise<unknown>[]);
        }
        if (typeof operation === 'function') {
          return (operation as (client: typeof transaction) => unknown)(
            transaction,
          );
        }
        throw new Error('Unexpected transaction operation');
      }),
    };
    service = new AdminUsersService(prisma as unknown as PrismaService);
  });

  it('lists only safe account fields with pagination metadata', async () => {
    const user = { id: 'user-id', email: 'person@example.com' };
    prisma.user.findMany.mockResolvedValue([user]);
    prisma.user.count.mockResolvedValue(1);

    await expect(service.list(new AdminUserQueryDto())).resolves.toEqual({
      data: [user],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    const findManyCall = prisma.user.findMany.mock.calls[0] as unknown as [
      {
        select: Record<string, boolean>;
      },
    ];
    const options = findManyCall[0];
    expect(options.select).not.toHaveProperty('passwordHash');
    expect(options.select).not.toHaveProperty('refreshTokens');
  });

  it('does not deactivate the last active system administrator', async () => {
    transaction.user.findUnique.mockResolvedValue({
      id: 'admin-id',
      isActive: true,
      isSystemAdmin: true,
    });
    transaction.user.count.mockResolvedValue(0);

    await expect(
      service.updateStatus('admin-id', false),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.user.updateMany).not.toHaveBeenCalled();
  });

  it('requires an active verified account before granting system admin', async () => {
    transaction.user.findUnique.mockResolvedValue({
      id: 'user-id',
      isActive: true,
      emailVerifiedAt: null,
      isSystemAdmin: false,
    });

    await expect(
      service.updateSystemRole('user-id', true),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.user.updateMany).not.toHaveBeenCalled();
  });

  it('revokes refresh tokens when deactivating an account', async () => {
    transaction.user.findUnique.mockResolvedValue({
      id: 'user-id',
      isActive: true,
      isSystemAdmin: false,
    });
    transaction.user.updateMany.mockResolvedValue({ count: 1 });
    transaction.user.findUniqueOrThrow.mockResolvedValue({
      id: 'user-id',
      isActive: false,
      isSystemAdmin: false,
    });

    await service.updateStatus('user-id', false);

    expect(transaction.authRefreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-id', revokedAt: null },
      }),
    );
  });
});

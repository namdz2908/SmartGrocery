import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AdminUserQueryDto } from './dto/admin-user.dto';

const adminUserSelect = {
  id: true,
  email: true,
  username: true,
  fullName: true,
  emailVerifiedAt: true,
  isSystemAdmin: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  groupMemberships: {
    select: {
      role: true,
    },
  },
} satisfies Prisma.UserSelect;

function withGroupRoles<
  T extends { groupMemberships?: Array<{ role: unknown }> },
>(user: T) {
  const { groupMemberships = [], ...data } = user;
  return {
    ...data,
    groupRoles: [...new Set(groupMemberships.map((membership) => membership.role))],
  };
}

@Injectable()
export class AdminUsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AdminUserQueryDto) {
    const where: Prisma.UserWhereInput = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.isSystemAdmin !== undefined
        ? { isSystemAdmin: query.isSystemAdmin }
        : {}),
      ...(query.search
        ? {
            OR: [
              {
                email: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                username: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                fullName: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: adminUserSelect,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data: data.map(withGroupRoles),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async get(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: adminUserSelect,
    });
    if (!user) throw new NotFoundException('Không tìm thấy tài khoản');
    return withGroupRoles(user);
  }

  async updateStatus(userId: string, isActive: boolean) {
    return this.runSerializable(async (transaction) => {
      const user = await transaction.user.findUnique({
        where: { id: userId },
        select: adminUserSelect,
      });
      if (!user) throw new NotFoundException('Không tìm thấy tài khoản');
      if (user.isActive === isActive) return user;

      if (user.isSystemAdmin && user.isActive && !isActive) {
        await this.assertAnotherActiveAdmin(transaction, userId);
      }

      const updated = await transaction.user.updateMany({
        where: { id: userId, isActive: user.isActive },
        data: { isActive },
      });
      if (updated.count !== 1) {
        throw new ConflictException(
          'Trạng thái tài khoản vừa được thay đổi; vui lòng tải lại',
        );
      }

      if (!isActive) await this.revokeRefreshTokens(transaction, userId);
      return transaction.user.findUniqueOrThrow({
        where: { id: userId },
        select: adminUserSelect,
      });
    });
  }

  async updateSystemRole(userId: string, isSystemAdmin: boolean) {
    return this.runSerializable(async (transaction) => {
      const user = await transaction.user.findUnique({
        where: { id: userId },
        select: adminUserSelect,
      });
      if (!user) throw new NotFoundException('Không tìm thấy tài khoản');
      if (user.isSystemAdmin === isSystemAdmin) return user;

      if (isSystemAdmin && (!user.isActive || !user.emailVerifiedAt)) {
        throw new BadRequestException(
          'Chỉ tài khoản đang hoạt động và đã xác minh email mới được cấp quyền Admin',
        );
      }

      if (user.isSystemAdmin && user.isActive && !isSystemAdmin) {
        await this.assertAnotherActiveAdmin(transaction, userId);
      }

      const updated = await transaction.user.updateMany({
        where: { id: userId, isSystemAdmin: user.isSystemAdmin },
        data: { isSystemAdmin },
      });
      if (updated.count !== 1) {
        throw new ConflictException(
          'Quyền tài khoản vừa được thay đổi; vui lòng tải lại',
        );
      }

      await this.revokeRefreshTokens(transaction, userId);
      return transaction.user.findUniqueOrThrow({
        where: { id: userId },
        select: adminUserSelect,
      });
    });
  }

  private async assertAnotherActiveAdmin(
    transaction: Prisma.TransactionClient,
    userId: string,
  ) {
    const count = await transaction.user.count({
      where: { isSystemAdmin: true, isActive: true, id: { not: userId } },
    });
    if (count === 0) {
      throw new ConflictException(
        'Không thể vô hiệu hóa hoặc hạ quyền Admin hệ thống cuối cùng',
      );
    }
  }

  private revokeRefreshTokens(
    transaction: Prisma.TransactionClient,
    userId: string,
  ) {
    return transaction.authRefreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async runSerializable<T>(
    action: (transaction: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(action, {
        isolationLevel: 'Serializable',
      });
    } catch (error) {
      if (this.hasPrismaErrorCode(error, 'P2034')) {
        throw new ConflictException(
          'Thao tác phân quyền xảy ra đồng thời; vui lòng thử lại',
        );
      }
      throw error;
    }
  }

  private hasPrismaErrorCode(
    error: unknown,
    code: string,
  ): error is { code: string } {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === code
    );
  }
}

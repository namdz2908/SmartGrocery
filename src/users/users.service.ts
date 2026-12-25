import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  comparePasswordHelper,
  hashPasswordHelper,
} from '../common/utils/hashPassword';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

const profileSelect = {
  id: true,
  email: true,
  username: true,
  fullName: true,
  gender: true,
  preferredLanguage: true,
  timezone: true,
  avatarStoragePath: true,
  emailVerifiedAt: true,
  isSystemAdmin: true,
  createdAt: true,
  updatedAt: true,
};

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: profileSelect,
    });

    if (!user) {
      throw new NotFoundException('Không tìm thấy tài khoản');
    }

    return user;
  }

  async updateProfile(userId: string, updateProfileDto: UpdateProfileDto) {
    const username = updateProfileDto.username.trim();
    const existingUser = await this.prisma.user.findFirst({
      where: {
        username: { equals: username, mode: 'insensitive' },
        id: { not: userId },
      },
      select: { id: true },
    });

    if (existingUser) {
      throw new ConflictException('Username đã được sử dụng');
    }

    try {
      return await this.prisma.user.update({
        where: { id: userId },
        data: { username },
        select: profileSelect,
      });
    } catch (error) {
      if (this.hasPrismaErrorCode(error, 'P2002')) {
        throw new ConflictException('Username đã được sử dụng');
      }
      if (this.hasPrismaErrorCode(error, 'P2025')) {
        throw new NotFoundException('Không tìm thấy tài khoản');
      }
      throw error;
    }
  }

  async changePassword(
    userId: string,
    changePasswordDto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });

    if (!user) {
      throw new NotFoundException('Không tìm thấy tài khoản');
    }

    const currentPasswordMatches = await comparePasswordHelper(
      changePasswordDto.oldPassword,
      user.passwordHash,
    );
    if (!currentPasswordMatches) {
      throw new BadRequestException('Mật khẩu hiện tại không chính xác');
    }

    const newPasswordMatches = await comparePasswordHelper(
      changePasswordDto.newPassword,
      user.passwordHash,
    );
    if (newPasswordMatches) {
      throw new BadRequestException('Mật khẩu mới phải khác mật khẩu hiện tại');
    }

    const newPasswordHash = await hashPasswordHelper(
      changePasswordDto.newPassword,
    );
    const now = new Date();

    await this.prisma.$transaction(async (transaction) => {
      const updatedUser = await transaction.user.updateMany({
        where: {
          id: userId,
          passwordHash: user.passwordHash,
        },
        data: { passwordHash: newPasswordHash },
      });

      if (updatedUser.count !== 1) {
        throw new ConflictException('Mật khẩu tài khoản vừa được thay đổi');
      }

      await transaction.authRefreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
    });

    return {
      message:
        'Đổi mật khẩu thành công; refresh token đã bị thu hồi. Access token hiện tại hết hạn theo cấu hình.',
    };
  }

  async deleteAccount(userId: string): Promise<{ message: string }> {
    const now = new Date();

    try {
      await this.prisma.$transaction(
        async (transaction) => {
          const user = await transaction.user.findUnique({
            where: { id: userId },
            select: { isActive: true, isSystemAdmin: true },
          });
          if (!user?.isActive) {
            throw new NotFoundException(
              'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa',
            );
          }

          if (user.isSystemAdmin) {
            const activeAdminCount = await transaction.user.count({
              where: { isSystemAdmin: true, isActive: true },
            });
            if (activeAdminCount <= 1) {
              throw new ConflictException(
                'Không thể vô hiệu hóa quản trị viên hệ thống cuối cùng',
              );
            }
          }

          const deactivatedUser = await transaction.user.updateMany({
            where: { id: userId, isActive: true },
            data: { isActive: false },
          });

          if (deactivatedUser.count !== 1) {
            throw new NotFoundException(
              'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa',
            );
          }

          await transaction.authRefreshToken.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: now },
          });
        },
        { isolationLevel: 'Serializable' },
      );
    } catch (error) {
      if (this.hasPrismaErrorCode(error, 'P2034')) {
        throw new ConflictException(
          'Thao tác tài khoản xảy ra đồng thời; vui lòng tải lại và thử lại',
        );
      }
      throw error;
    }

    return { message: 'Tài khoản đã được vô hiệu hóa thành công' };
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

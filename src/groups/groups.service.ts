import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { GroupMemberRole } from '../../generated/prisma/enums';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateGroupDto } from './dto/create-group.dto';
import {
  GroupMemberDto,
  UpdateGroupMemberRoleDto,
} from './dto/group-member.dto';

const memberUserSelect = {
  id: true,
  username: true,
  fullName: true,
  avatarStoragePath: true,
};

@Injectable()
export class GroupsService {
  constructor(private readonly prisma: PrismaService) {}

  async createGroup(userId: string, createGroupDto: CreateGroupDto) {
    const name = createGroupDto.name.trim();
    if (!name) {
      throw new BadRequestException('Tên nhóm không được để trống');
    }

    return this.runSerializable(async (transaction) => {
      return transaction.familyGroup.create({
        data: {
          name,
          createdByUserId: userId,
          members: {
            create: { userId, role: GroupMemberRole.LEADER },
          },
        },
        select: {
          id: true,
          name: true,
          createdAt: true,
          members: {
            select: {
              role: true,
              user: { select: memberUserSelect },
            },
          },
        },
      });
    });
  }

  async addMember(userId: string, groupMemberDto: GroupMemberDto) {
    return this.runSerializable(async (transaction) => {
      const leader = await this.requireLeader(
        transaction,
        userId,
        groupMemberDto.groupId,
      );
      const target = await this.findUserByUsername(
        transaction,
        groupMemberDto.username,
      );

      if (!target || !target.isActive) {
        throw new NotFoundException('Không tìm thấy người dùng đang hoạt động');
      }

      const existingMembership = await transaction.groupMember.findUnique({
        where: {
          groupId_userId: { groupId: leader.groupId, userId: target.id },
        },
        select: { groupId: true },
      });

      if (existingMembership) {
        throw new ConflictException('Người này đã thuộc về nhóm này');
      }

      return transaction.groupMember.create({
        data: {
          groupId: leader.groupId,
          userId: target.id,
          role: GroupMemberRole.MEMBER,
        },
        select: {
          groupId: true,
          role: true,
          joinedAt: true,
          user: { select: memberUserSelect },
        },
      });
    });
  }

  async removeMember(userId: string, groupMemberDto: GroupMemberDto) {
    return this.runSerializable(async (transaction) => {
      const leader = await this.requireLeader(
        transaction,
        userId,
        groupMemberDto.groupId,
      );
      const target = await this.findUserByUsername(
        transaction,
        groupMemberDto.username,
      );

      if (!target) {
        throw new NotFoundException('Không tìm thấy thành viên trong nhóm');
      }
      if (target.id === userId) {
        throw new BadRequestException(
          'Trưởng nhóm cần chuyển quyền trước khi rời nhóm',
        );
      }

      const targetMembership = await transaction.groupMember.findUnique({
        where: {
          groupId_userId: { groupId: leader.groupId, userId: target.id },
        },
        select: { groupId: true, userId: true },
      });

      if (!targetMembership) {
        throw new NotFoundException('Không tìm thấy thành viên trong nhóm');
      }

      await transaction.groupMember.delete({
        where: {
          groupId_userId: {
            groupId: targetMembership.groupId,
            userId: targetMembership.userId,
          },
        },
      });

      return { message: 'Xóa thành viên khỏi nhóm thành công' };
    });
  }

  async listGroups(userId: string) {
    const memberships = await this.prisma.groupMember.findMany({
      where: { userId },
      orderBy: { joinedAt: 'asc' },
      select: {
        role: true,
        joinedAt: true,
        group: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });
    return memberships.map((membership) => ({
      id: membership.group.id,
      name: membership.group.name,
      role: membership.role,
      joinedAt: membership.joinedAt,
    }));
  }

  async getMembers(userId: string, groupId?: string) {
    const memberships = await this.prisma.groupMember.findMany({
      where: { userId },
      select: {
        groupId: true,
        group: { select: { name: true } },
      },
    });

    if (memberships.length === 0) {
      throw new NotFoundException('Bạn chưa thuộc về nhóm nào');
    }
    let membership;
    if (groupId) {
      membership = memberships.find((item) => item.groupId === groupId);
      if (!membership)
        throw new ForbiddenException('Bạn không thuộc nhóm được chọn');
    } else if (memberships.length === 1) {
      membership = memberships[0];
    } else {
      throw new BadRequestException(
        'Tài khoản thuộc nhiều nhóm; vui lòng cung cấp groupId',
      );
    }

    const members = await this.prisma.groupMember.findMany({
      where: { groupId: membership.groupId },
      orderBy: { joinedAt: 'asc' },
      select: {
        role: true,
        joinedAt: true,
        user: { select: memberUserSelect },
      },
    });

    return {
      groupId: membership.groupId,
      name: membership.group.name,
      members,
    };
  }

  async updateMemberRole(
    userId: string,
    updateGroupMemberRoleDto: UpdateGroupMemberRoleDto,
  ) {
    return this.runSerializable(async (transaction) => {
      const leader = await this.requireLeader(
        transaction,
        userId,
        updateGroupMemberRoleDto.groupId,
      );
      const target = await this.findUserByUsername(
        transaction,
        updateGroupMemberRoleDto.username,
      );

      if (!target) {
        throw new NotFoundException('Không tìm thấy thành viên trong nhóm');
      }

      const targetMembership = await transaction.groupMember.findUnique({
        where: {
          groupId_userId: { groupId: leader.groupId, userId: target.id },
        },
        select: { groupId: true, userId: true, role: true },
      });

      if (!targetMembership) {
        throw new NotFoundException('Không tìm thấy thành viên trong nhóm');
      }

      if (targetMembership.role === updateGroupMemberRoleDto.role) {
        return targetMembership;
      }

      if (updateGroupMemberRoleDto.role === GroupMemberRole.LEADER) {
        await transaction.groupMember.updateMany({
          where: { groupId: leader.groupId, role: GroupMemberRole.LEADER },
          data: { role: GroupMemberRole.MEMBER },
        });
      } else if (targetMembership.role === GroupMemberRole.LEADER) {
        throw new BadRequestException(
          'Không thể hạ vai trò trưởng nhóm; hãy chuyển quyền cho thành viên khác',
        );
      }

      return transaction.groupMember.update({
        where: {
          groupId_userId: {
            groupId: targetMembership.groupId,
            userId: targetMembership.userId,
          },
        },
        data: { role: updateGroupMemberRoleDto.role },
        select: {
          groupId: true,
          role: true,
          joinedAt: true,
          user: { select: memberUserSelect },
        },
      });
    });
  }

  private async requireLeader(
    transaction: Prisma.TransactionClient,
    userId: string,
    selectedGroupId?: string,
  ) {
    const memberships = await transaction.groupMember.findMany({
      where: { userId },
      select: { groupId: true, role: true },
    });

    if (memberships.length === 0) {
      throw new NotFoundException('Bạn chưa thuộc về nhóm nào');
    }
    let membership;
    if (selectedGroupId) {
      membership = memberships.find((item) => item.groupId === selectedGroupId);
      if (!membership)
        throw new ForbiddenException('Bạn không thuộc nhóm được chọn');
    } else if (memberships.length === 1) {
      membership = memberships[0];
    } else {
      throw new BadRequestException(
        'Tài khoản thuộc nhiều nhóm; vui lòng cung cấp groupId',
      );
    }
    if (membership.role !== GroupMemberRole.LEADER) {
      throw new ForbiddenException('Bạn không phải trưởng nhóm');
    }

    return membership;
  }

  private async findUserByUsername(
    transaction: Prisma.TransactionClient,
    username: string,
  ) {
    const users = await transaction.user.findMany({
      where: {
        username: { equals: username.trim(), mode: 'insensitive' },
      },
      take: 2,
      select: { id: true, isActive: true },
    });

    if (users.length > 1) {
      throw new ConflictException(
        'Username không duy nhất; vui lòng yêu cầu người dùng đổi username',
      );
    }

    return users[0] ?? null;
  }

  private async runSerializable<T>(
    action: (transaction: Prisma.TransactionClient) => Promise<T>,
    conflictMessage = 'Thao tác nhóm xung đột với một cập nhật đồng thời',
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(action, {
        isolationLevel: 'Serializable',
      });
    } catch (error) {
      if (
        this.hasPrismaErrorCode(error, 'P2034') ||
        this.hasPrismaErrorCode(error, 'P2002')
      ) {
        throw new ConflictException(conflictMessage);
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

jest.mock('../database/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  GroupMemberRole,
  NotificationStatus,
} from '../../generated/prisma/enums';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../database/prisma.service';
import {
  NotificationsService,
  type SendUserNotificationInput,
} from '../notifications/notifications.service';
import { GroupsService } from './groups.service';

type MockOperation = jest.Mock<Promise<unknown>, unknown[]>;

type TransactionMock = {
  groupMember: Record<
    | 'create'
    | 'delete'
    | 'findFirst'
    | 'findMany'
    | 'findUnique'
    | 'update'
    | 'updateMany',
    MockOperation
  >;
  familyGroup: Record<'create' | 'delete' | 'findUnique', MockOperation>;
  user: { findMany: MockOperation };
};

type PrismaMock = {
  groupMember: { findFirst: MockOperation; findMany: MockOperation };
  $transaction: jest.Mock<
    Promise<unknown>,
    [
      callback: (transaction: TransactionMock) => Promise<unknown>,
      options?: unknown,
    ]
  >;
};

describe('GroupsService', () => {
  let service: GroupsService;
  let prisma: PrismaMock;
  let transaction: TransactionMock;
  let notifications: {
    sendToUser: jest.Mock<
      Promise<{ status: NotificationStatus }>,
      [input: SendUserNotificationInput]
    >;
  };

  beforeEach(async () => {
    transaction = {
      groupMember: {
        create: jest.fn<Promise<unknown>, unknown[]>(),
        delete: jest.fn<Promise<unknown>, unknown[]>(),
        findFirst: jest.fn<Promise<unknown>, unknown[]>(),
        findMany: jest.fn<Promise<unknown>, unknown[]>(),
        findUnique: jest.fn<Promise<unknown>, unknown[]>(),
        update: jest.fn<Promise<unknown>, unknown[]>(),
        updateMany: jest.fn<Promise<unknown>, unknown[]>(),
      },
      familyGroup: {
        create: jest.fn<Promise<unknown>, unknown[]>(),
        delete: jest.fn<Promise<unknown>, unknown[]>(),
        findUnique: jest.fn<Promise<unknown>, unknown[]>(),
      },
      user: { findMany: jest.fn<Promise<unknown>, unknown[]>() },
    };
    notifications = {
      sendToUser: jest
        .fn<
          Promise<{ status: NotificationStatus }>,
          [input: SendUserNotificationInput]
        >()
        .mockResolvedValue({ status: NotificationStatus.SENT }),
    };
    prisma = {
      groupMember: {
        findFirst: jest.fn<Promise<unknown>, unknown[]>(),
        findMany: jest.fn<Promise<unknown>, unknown[]>(),
      },
      $transaction: jest.fn(
        (callback: (transaction: TransactionMock) => Promise<unknown>) =>
          callback(transaction),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GroupsService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: notifications },
      ],
    }).compile();

    service = module.get<GroupsService>(GroupsService);
  });

  it('creates a group and assigns its creator as leader atomically', async () => {
    const group = { id: 'group-id', name: 'Nhà mình' };
    transaction.familyGroup.create.mockResolvedValue(group);

    await expect(
      service.createGroup('leader-id', { name: ' Nhà mình ' }),
    ).resolves.toBe(group);

    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
    expect(transaction.familyGroup.create).toHaveBeenCalledWith({
      data: {
        name: 'Nhà mình',
        createdByUserId: 'leader-id',
        members: {
          create: { userId: 'leader-id', role: GroupMemberRole.LEADER },
        },
      },
      select: {
        id: true,
        name: true,
        createdAt: true,
        members: {
          select: {
            role: true,
            user: {
              select: {
                id: true,
                username: true,
                fullName: true,
                avatarStoragePath: true,
              },
            },
          },
        },
      },
    });
  });

  it('allows a creator to belong to and create multiple groups', async () => {
    transaction.familyGroup.create.mockResolvedValue({
      id: 'new-group',
      name: 'Nhóm mới',
    });
    await expect(
      service.createGroup('member-id', { name: 'Nhóm mới' }),
    ).resolves.toEqual({
      id: 'new-group',
      name: 'Nhóm mới',
    });
    expect(transaction.familyGroup.create).toHaveBeenCalled();
  });

  it('requires membership before adding users', async () => {
    transaction.groupMember.findMany.mockResolvedValue([]);

    await expect(
      service.addMember('member-id', { username: 'new-person' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(transaction.user.findMany).not.toHaveBeenCalled();
  });

  it('does not let a member remove another member', async () => {
    transaction.groupMember.findMany.mockResolvedValue([
      { groupId: 'group-id', role: GroupMemberRole.MEMBER },
    ]);

    await expect(
      service.removeMember('member-id', { username: 'another-member' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(transaction.user.findMany).not.toHaveBeenCalled();
  });

  it('adds an unassigned active user as a member when called by the leader', async () => {
    transaction.groupMember.findMany.mockResolvedValueOnce([
      {
        groupId: 'group-id',
        role: GroupMemberRole.LEADER,
      },
    ]);
    transaction.groupMember.findUnique.mockResolvedValue(null);
    transaction.user.findMany.mockResolvedValue([
      { id: 'member-id', isActive: true },
    ]);
    const newMember = {
      groupId: 'group-id',
      userId: 'member-id',
      role: GroupMemberRole.MEMBER,
    };
    transaction.groupMember.create.mockResolvedValue(newMember);

    await expect(
      service.addMember('leader-id', { username: 'member' }),
    ).resolves.toBe(newMember);
    expect(transaction.groupMember.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          groupId: 'group-id',
          userId: 'member-id',
          role: GroupMemberRole.MEMBER,
        },
      }),
    );
  });

  it('rejects adding a user who already belongs to a group', async () => {
    transaction.groupMember.findMany.mockResolvedValue([
      { groupId: 'group-id', role: GroupMemberRole.LEADER },
    ]);
    transaction.user.findMany.mockResolvedValue([
      { id: 'member-id', isActive: true },
    ]);
    transaction.groupMember.findUnique.mockResolvedValue({
      groupId: 'group-id',
      userId: 'member-id',
    });

    await expect(
      service.addMember('leader-id', { username: 'member' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.groupMember.create).not.toHaveBeenCalled();
  });

  it('allows a regular member to add another active user', async () => {
    transaction.groupMember.findMany.mockResolvedValue([
      { groupId: 'group-id', role: GroupMemberRole.MEMBER },
    ]);
    transaction.user.findMany.mockResolvedValue([
      { id: 'new-member-id', isActive: true },
    ]);
    transaction.groupMember.findUnique.mockResolvedValue(null);
    transaction.groupMember.create.mockResolvedValue({
      groupId: 'group-id',
      userId: 'new-member-id',
      role: GroupMemberRole.MEMBER,
    });

    await expect(
      service.addMember('member-id', {
        username: 'new-member',
        groupId: 'group-id',
      }),
    ).resolves.toMatchObject({ userId: 'new-member-id' });
  });

  it('lets a member leave their group', async () => {
    transaction.groupMember.findMany.mockResolvedValue([
      { groupId: 'group-id', role: GroupMemberRole.MEMBER },
    ]);

    await expect(service.leaveGroup('member-id', 'group-id')).resolves.toEqual({
      message: 'Bạn đã rời nhóm thành công',
    });
    expect(transaction.groupMember.delete).toHaveBeenCalledWith({
      where: {
        groupId_userId: { groupId: 'group-id', userId: 'member-id' },
      },
    });
  });

  it('does not let a leader leave instead of deleting the group', async () => {
    transaction.groupMember.findMany.mockResolvedValue([
      { groupId: 'group-id', role: GroupMemberRole.LEADER },
    ]);

    await expect(
      service.leaveGroup('leader-id', 'group-id'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(transaction.groupMember.delete).not.toHaveBeenCalled();
  });

  it('lets only the leader delete a group and notifies its members', async () => {
    transaction.groupMember.findMany.mockResolvedValue([
      { groupId: 'group-id', role: GroupMemberRole.LEADER },
    ]);
    transaction.familyGroup.findUnique.mockResolvedValue({
      id: 'group-id',
      name: 'Nhà mình',
      members: [{ userId: 'member-id' }],
    });

    await expect(service.deleteGroup('leader-id', 'group-id')).resolves.toEqual(
      {
        message: 'Xóa nhóm thành công',
        notifiedMemberCount: 1,
        notificationFailureCount: 0,
      },
    );

    expect(transaction.familyGroup.delete).toHaveBeenCalledWith({
      where: { id: 'group-id' },
    });
    expect(notifications.sendToUser).toHaveBeenCalledWith({
      userId: 'member-id',
      notificationType: 'GROUP_DELETED',
      title: 'Nhóm đã bị xóa',
      body: 'Trưởng nhóm đã xóa nhóm "Nhà mình". Bạn không còn quyền truy cập dữ liệu của nhóm.',
      data: {
        type: 'GROUP_DELETED',
        groupId: 'group-id',
        groupName: 'Nhà mình',
      },
    });
  });

  it('rejects group deletion by a member', async () => {
    transaction.groupMember.findMany.mockResolvedValue([
      { groupId: 'group-id', role: GroupMemberRole.MEMBER },
    ]);

    await expect(
      service.deleteGroup('member-id', 'group-id'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(transaction.familyGroup.delete).not.toHaveBeenCalled();
    expect(notifications.sendToUser).not.toHaveBeenCalled();
  });

  it('removes a member only from the leader’s own group', async () => {
    transaction.groupMember.findMany.mockResolvedValue([
      { groupId: 'group-id', role: GroupMemberRole.LEADER },
    ]);
    transaction.user.findMany.mockResolvedValue([
      { id: 'member-id', isActive: true },
    ]);
    transaction.groupMember.findUnique.mockResolvedValue({
      groupId: 'group-id',
      userId: 'member-id',
    });

    await expect(
      service.removeMember('leader-id', { username: 'member' }),
    ).resolves.toEqual({ message: 'Xóa thành viên khỏi nhóm thành công' });

    expect(transaction.groupMember.delete).toHaveBeenCalledWith({
      where: {
        groupId_userId: { groupId: 'group-id', userId: 'member-id' },
      },
    });
  });

  it('promotes a member by transferring the leader role in one transaction', async () => {
    transaction.groupMember.findMany.mockResolvedValue([
      {
        groupId: 'group-id',
        role: GroupMemberRole.LEADER,
      },
    ]);
    transaction.user.findMany.mockResolvedValue([
      {
        id: 'member-id',
        isActive: true,
      },
    ]);
    transaction.groupMember.findUnique.mockResolvedValue({
      groupId: 'group-id',
      userId: 'member-id',
      role: GroupMemberRole.MEMBER,
    });
    const updatedMember = {
      groupId: 'group-id',
      userId: 'member-id',
      role: GroupMemberRole.LEADER,
    };
    transaction.groupMember.update.mockResolvedValue(updatedMember);

    await expect(
      service.updateMemberRole('leader-id', {
        username: 'member',
        role: GroupMemberRole.LEADER,
      }),
    ).resolves.toBe(updatedMember);

    expect(transaction.groupMember.updateMany).toHaveBeenCalledWith({
      where: { groupId: 'group-id', role: GroupMemberRole.LEADER },
      data: { role: GroupMemberRole.MEMBER },
    });
    expect(transaction.groupMember.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { role: GroupMemberRole.LEADER },
      }),
    );
  });

  it('returns members only after confirming the requester belongs to the group', async () => {
    const membership = {
      groupId: 'group-id',
      group: { name: 'Nhà mình' },
    };
    const members = [
      {
        role: GroupMemberRole.LEADER,
        user: { id: 'leader-id', username: 'leader' },
      },
    ];
    prisma.groupMember.findMany
      .mockResolvedValueOnce([membership])
      .mockResolvedValueOnce(members);

    await expect(service.getMembers('leader-id')).resolves.toEqual({
      groupId: 'group-id',
      name: 'Nhà mình',
      members,
    });
    expect(prisma.groupMember.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { userId: 'leader-id' } }),
    );
    expect(prisma.groupMember.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { groupId: 'group-id' } }),
    );
  });
});

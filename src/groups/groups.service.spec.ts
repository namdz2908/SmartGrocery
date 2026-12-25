jest.mock('../database/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

import { ConflictException, ForbiddenException } from '@nestjs/common';
import { GroupMemberRole } from '../../generated/prisma/enums';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../database/prisma.service';
import { GroupsService } from './groups.service';

describe('GroupsService', () => {
  let service: GroupsService;
  let prisma: Record<string, any>;
  let transaction: Record<string, any>;

  beforeEach(async () => {
    transaction = {
      groupMember: {
        create: jest.fn(),
        delete: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      familyGroup: { create: jest.fn() },
      user: { findMany: jest.fn() },
    };
    prisma = {
      groupMember: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
      },
      $transaction: jest.fn((callback) => callback(transaction)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [GroupsService, { provide: PrismaService, useValue: prisma }],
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
    expect(transaction.familyGroup.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Nhà mình',
          createdByUserId: 'leader-id',
          members: {
            create: { userId: 'leader-id', role: GroupMemberRole.LEADER },
          },
        }),
      }),
    );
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

  it('requires a leader role before group management', async () => {
    transaction.groupMember.findMany.mockResolvedValue([
      {
        groupId: 'group-id',
        role: GroupMemberRole.MEMBER,
      },
    ]);

    await expect(
      service.addMember('member-id', { username: 'new-person' }),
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
    transaction.groupMember.findFirst.mockResolvedValue(null);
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

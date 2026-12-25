import {
  BadRequestException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { GroupMemberRole } from '../../../generated/prisma/enums';
import { GroupDomainService } from './group-domain.service';

jest.mock('../../database/prisma.service', () => ({ PrismaService: class {} }));

describe('GroupDomainService', () => {
  it('derives the only group from the verified user identity', async () => {
    const prisma = {
      groupMember: {
        findMany: jest.fn().mockResolvedValue([{ groupId: 'group-a' }]),
      },
    };
    const service = new GroupDomainService(prisma as never);
    await expect(service.contextForUser('user-a')).resolves.toEqual({
      userId: 'user-a',
      groupId: 'group-a',
    });
  });

  it('requires groupId when a user belongs to multiple groups', async () => {
    const prisma = {
      groupMember: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ groupId: 'group-a' }, { groupId: 'group-b' }]),
      },
    };
    const service = new GroupDomainService(prisma as never);
    await expect(service.contextForUser('user-a')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('uses the selected group when it is in the user memberships', async () => {
    const prisma = {
      groupMember: {
        findUnique: jest.fn().mockResolvedValue({ groupId: 'group-b' }),
      },
    };
    const service = new GroupDomainService(prisma as never);
    await expect(
      service.contextForUser('user-a', 'group-b'),
    ).resolves.toEqual({
      userId: 'user-a',
      groupId: 'group-b',
    });
  });

  it('rejects a user who belongs to a different group', async () => {
    const prisma = {
      groupMember: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const service = new GroupDomainService(prisma as never);
    await expect(
      service.assertMember({ userId: 'user-a', groupId: 'group-b' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires the group leader role for leader-only operations', async () => {
    const findUnique = jest
      .fn()
      .mockResolvedValue({ role: GroupMemberRole.MEMBER });
    const prisma = {
      groupMember: { findUnique },
    };
    const service = new GroupDomainService(prisma as never);
    const context = { userId: 'user-a', groupId: 'group-a' };

    await expect(service.assertLeader(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(findUnique).toHaveBeenCalledWith({
      where: { groupId_userId: { groupId: 'group-a', userId: 'user-a' } },
      select: { role: true },
    });

    findUnique.mockResolvedValue({ role: GroupMemberRole.LEADER });
    await expect(service.assertLeader(context)).resolves.toBeUndefined();
  });

  it('does not expose a food owned by another group', async () => {
    const prisma = { food: { findFirst: jest.fn().mockResolvedValue(null) } };
    const service = new GroupDomainService(prisma as never);
    await expect(
      service.assertFood('group-a', 'private-food-b'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('requires exactly one valid catalog or custom unit selection', async () => {
    const findUnique = jest.fn().mockResolvedValue({ id: 'unit-a' });
    const service = new GroupDomainService(
      { unit: { findUnique } } as never,
    );

    await expect(
      service.assertUnitSelection('unit-a', null),
    ).resolves.toBeUndefined();
    await expect(
      service.assertUnitSelection(null, 'bunch'),
    ).resolves.toBeUndefined();
    await expect(
      service.assertUnitSelection('unit-a', 'bunch'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.assertUnitSelection(null, '   '),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(findUnique).toHaveBeenCalledTimes(1);
  });
});

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { GroupMemberRole } from '../../../generated/prisma/enums';
import { PrismaService } from '../../database/prisma.service';
import type { RequestContext } from '../dto/pagination.dto';

@Injectable()
export class GroupDomainService {
  constructor(private readonly prisma: PrismaService) {}

  async contextForRequest(request: {
    user: { id: string };
    headers?: Record<string, string | string[] | undefined>;
  }): Promise<RequestContext> {
    const header = request.headers?.['x-group-id'];
    const selectedGroupId = Array.isArray(header) ? header[0] : header;
    return this.contextForUser(request.user.id, selectedGroupId);
  }

  async contextForUser(
    userId: string,
    selectedGroupId?: string,
  ): Promise<RequestContext> {
    if (selectedGroupId) {
      const membership = await this.prisma.groupMember.findUnique({
        where: {
          groupId_userId: {
            groupId: selectedGroupId,
            userId,
          },
        },
        select: { groupId: true },
      });
      if (!membership) {
        throw new ForbiddenException(
          'User is not a member of the selected group',
        );
      }
      return { userId, groupId: membership.groupId };
    }

    const memberships = await this.prisma.groupMember.findMany({
      where: { userId },
      select: { groupId: true },
    });
    if (memberships.length === 0) {
      throw new NotFoundException('User does not belong to a group');
    }
    if (memberships.length > 1) {
      throw new BadRequestException(
        'Provide groupId because the user belongs to multiple groups',
      );
    }
    return { userId, groupId: memberships[0].groupId };
  }

  async assertMember(context: RequestContext): Promise<void> {
    const membership = await this.prisma.groupMember.findUnique({
      where: {
        groupId_userId: {
          groupId: context.groupId,
          userId: context.userId,
        },
      },
      select: { userId: true },
    });
    if (!membership) {
      throw new ForbiddenException('User is not a member of this group');
    }
  }

  async assertLeader(context: RequestContext): Promise<void> {
    const membership = await this.prisma.groupMember.findUnique({
      where: {
        groupId_userId: {
          groupId: context.groupId,
          userId: context.userId,
        },
      },
      select: { role: true },
    });
    if (membership?.role !== GroupMemberRole.LEADER) {
      throw new ForbiddenException('Group leader permission required');
    }
  }

  async assertAssignee(
    groupId: string,
    userId: string | null | undefined,
  ): Promise<void> {
    if (!userId) return;
    const membership = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      select: { userId: true },
    });
    if (!membership) {
      throw new BadRequestException('Assignee must be a member of the group');
    }
  }

  async assertFood(
    groupId: string,
    foodId: string,
    globalOnly = false,
  ): Promise<void> {
    const food = await this.prisma.food.findFirst({
      where: {
        id: foodId,
        isActive: true,
        ...(globalOnly
          ? { groupId: null }
          : { OR: [{ groupId: null }, { groupId }] }),
      },
      select: { id: true },
    });
    if (!food)
      throw new NotFoundException('Food is not available to this group');
  }

  async assertUnit(unitId: string): Promise<void> {
    const unit = await this.prisma.unit.findUnique({
      where: { id: unitId },
      select: { id: true },
    });
    if (!unit) throw new NotFoundException('Unit not found');
  }

  async assertUnitSelection(
    unitId: string | null | undefined,
    customUnit: string | null | undefined,
  ): Promise<void> {
    const hasUnitId = Boolean(unitId);
    const hasCustomUnit = Boolean(customUnit?.trim());
    if (customUnit != null && !hasCustomUnit) {
      throw new BadRequestException('Custom unit cannot be empty');
    }
    if (hasUnitId === hasCustomUnit) {
      throw new BadRequestException(
        'Provide exactly one catalog unit or custom unit',
      );
    }
    if (unitId) await this.assertUnit(unitId);
  }

  async assertProduct(
    foodId: string,
    productId?: string | null,
  ): Promise<void> {
    if (!productId) return;
    const product = await this.prisma.packagedProduct.findFirst({
      where: { id: productId, foodId },
      select: { id: true },
    });
    if (!product) {
      throw new BadRequestException(
        'Product does not belong to the selected food',
      );
    }
  }
}

import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
export interface CatalogActor {
  id: string;
  isSystemAdmin: boolean;
  groupId?: string;
}
@Injectable()
export class CatalogAccessService {
  constructor(private readonly db: PrismaService) {}
  admin(actor: CatalogActor) {
    if (!actor?.id) throw new UnauthorizedException();
    if (!actor.isSystemAdmin)
      throw new ForbiddenException('System admin required');
  }
  async group(actor: CatalogActor, groupId: string, write = false) {
    const membership = await this.db.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: actor.id } },
    });
    // Admin status does not grant access to private family data.
    if (!membership || (write && membership.role !== 'LEADER'))
      throw new ForbiddenException(
        'Group membership/leader permission required',
      );
  }
  async write(actor: CatalogActor, groupId: string | null) {
    if (groupId) await this.group(actor, groupId, true);
    else this.admin(actor);
  }
  async read(actor: CatalogActor, groupId: string | null) {
    if (groupId) await this.group(actor, groupId);
  }
  async scope(actor: CatalogActor, groupId?: string) {
    if (groupId) {
      await this.group(actor, groupId);
      return { OR: [{ groupId: null }, { groupId }] };
    }
    return { groupId: null };
  }
  async resolveGroup(actor: CatalogActor, groupId?: string) {
    const selectedGroupId = groupId ?? actor.groupId;
    if (selectedGroupId) {
      await this.group(actor, selectedGroupId);
      return selectedGroupId;
    }
    const memberships = await this.db.groupMember.findMany({
      where: { userId: actor.id },
      select: { groupId: true },
    });
    if (memberships.length === 0)
      throw new BadRequestException(
        'User does not belong to a group',
      );
    if (memberships.length > 1)
      throw new BadRequestException(
        'Provide groupId because the user belongs to multiple groups',
      );
    return memberships[0].groupId;
  }
}

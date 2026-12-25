import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import { PrismaService } from '../database/prisma.service';
import { CatalogActor } from './catalog-access.service';
import type { Request } from 'express';
type CatalogRequest = Request & { catalogActor?: CatalogActor };
@Injectable()
export class CatalogAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly db: PrismaService,
  ) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<CatalogRequest>();
    const match = /^Bearer ([^ ]+)$/i.exec(req.headers.authorization ?? '');
    if (!match) throw new UnauthorizedException('Bearer access token required');
    let sub: string;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; exp: number }>(
        match[1],
        {
          secret: this.config.getOrThrow<string>('JWT_ACCESS_TOKEN_SECRET'),
          algorithms: ['HS256'],
        },
      );
      if (!isUUID(payload.sub) || !Number.isFinite(payload.exp))
        throw new Error('Invalid claims');
      sub = payload.sub;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
    const user = await this.db.user.findUnique({
      where: { id: sub },
      select: {
        id: true,
        isSystemAdmin: true,
        isActive: true,
        emailVerifiedAt: true,
      },
    });
    if (!user?.isActive || !user.emailVerifiedAt)
      throw new UnauthorizedException('Active verified account required');
    const selectedGroupId = req.headers['x-group-id'];
    req.catalogActor = {
      id: user.id,
      isSystemAdmin: user.isSystemAdmin,
      groupId:
        typeof selectedGroupId === 'string' &&
        isUUID(selectedGroupId)
          ? selectedGroupId
          : undefined,
    };
    return true;
  }
}
export const Actor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): CatalogActor => {
    const actor = ctx.switchToHttp().getRequest<CatalogRequest>().catalogActor;
    if (!actor) throw new UnauthorizedException();
    return actor;
  },
);

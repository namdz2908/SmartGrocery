import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { GroupDomainService } from '../src/common/domain/group-domain.service';
import { ShoppingController } from '../src/shopping/shopping.controller';
import { ShoppingService } from '../src/shopping/shopping.service';

jest.mock('@nestjs/passport', () => ({
  AuthGuard: () => class {},
}));

jest.mock('../src/database/prisma.service', () => ({
  PrismaService: class {},
}));

class FixtureAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      headers: { authorization?: string };
      user?: { id: string };
    }>();
    if (request.headers.authorization !== 'Bearer test-token') {
      throw new UnauthorizedException();
    }
    request.user = { id: 'verified-user' };
    return true;
  }
}

describe('Hoang HTTP authentication seam (e2e)', () => {
  let app: INestApplication;
  const shopping = { findAll: jest.fn() };
  const domain = { contextForUser: jest.fn() };

  beforeAll(async () => {
    shopping.findAll.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0 },
    });
    domain.contextForUser.mockResolvedValue({
      userId: 'verified-user',
      groupId: 'group-a',
    });
    const moduleRef = await Test.createTestingModule({
      controllers: [ShoppingController],
      providers: [
        JwtAuthGuard,
        { provide: GroupDomainService, useValue: domain },
        { provide: ShoppingService, useValue: shopping },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(FixtureAuthGuard)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.init();
  });

  afterAll(async () => app.close());

  it('uses only the identity supplied by the overridden authentication layer', async () => {
    const server = app.getHttpServer() as import('http').Server;
    await request(server)
      .get('/shopping-lists?page=1&pageSize=20')
      .set('Authorization', 'Bearer test-token')
      .expect(200);

    expect(shopping.findAll).toHaveBeenCalledWith(
      { userId: 'verified-user', groupId: 'group-a' },
      expect.objectContaining({ page: 1, pageSize: 20 }),
    );
  });

  it('rejects a request when the authentication layer supplies no identity', async () => {
    const server = app.getHttpServer() as import('http').Server;
    await request(server).get('/shopping-lists').expect(401);
    expect(shopping.findAll).toHaveBeenCalledTimes(1);
  });
});

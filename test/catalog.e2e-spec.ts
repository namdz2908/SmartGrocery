/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- Partial Prisma and HTTP response fixtures. */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { CatalogModule } from '../src/catalog/catalog.module';
import { PrismaService } from '../src/database/prisma.service';

// HTTP integration: real controllers, DTOs, guards and services, mocked persistence only.
describe('Catalog HTTP integration', () => {
  let app: INestApplication;
  let db: any;
  let token: string;
  const secret = 'catalog-http-test-secret';
  const userId = '11111111-1111-4111-8111-111111111111';
  const id = '22222222-2222-4222-8222-222222222222';
  beforeAll(async () => {
    const delegate = () => ({
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    db = {
      user: delegate(),
      category: delegate(),
      unit: delegate(),
      food: delegate(),
      groupMember: delegate(),
      systemLog: delegate(),
      $transaction: jest.fn((q) => Promise.all(q)),
    };
    db.user.findUnique.mockResolvedValue({
      id: userId,
      isSystemAdmin: true,
      isActive: true,
      emailVerifiedAt: new Date(),
    });
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_TOKEN_SECRET: secret })],
        }),
        CatalogModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('it4788');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    token = new JwtService().sign({ sub: userId }, { secret, expiresIn: 60 });
  });
  afterAll(async () => {
    await app?.close();
  });
  const auth = () => ({ Authorization: `Bearer ${token}` });
  it('rejects missing credentials', async () => {
    await request(app.getHttpServer()).get('/it4788/foods').expect(401);
  });
  it('rejects forged owner and invalid UUID fields', async () => {
    await request(app.getHttpServer())
      .post('/it4788/categories')
      .set(auth())
      .send({ name: 'Rau', createdByUserId: userId })
      .expect(400);
    await request(app.getHttpServer())
      .post('/it4788/foods')
      .set(auth())
      .send({ name: 'Gà', categoryId: 'bad', defaultUnitId: 'bad' })
      .expect(400);
  });
  it('creates and updates categories with authenticated ownership', async () => {
    db.category.create.mockResolvedValue({ id, name: 'Rau' });
    await request(app.getHttpServer())
      .post('/it4788/categories')
      .set(auth())
      .send({ name: ' Rau ' })
      .expect(201)
      .expect(({ body }) => expect(body.name).toBe('Rau'));
    expect(db.category.create).toHaveBeenCalledWith({
      data: { name: 'Rau', createdByUserId: userId },
    });
    db.category.findUnique.mockResolvedValue({ id, groupId: null });
    db.category.update.mockResolvedValue({ id, name: 'Rau củ' });
    await request(app.getHttpServer())
      .patch(`/it4788/categories/${id}`)
      .set(auth())
      .send({ name: 'Rau củ' })
      .expect(200);
  });
  it('keeps GET /food/category ahead of dynamic detail routes', async () => {
    await request(app.getHttpServer())
      .get('/it4788/food/category')
      .set(auth())
      .expect(200);
  });
  it('validates query pagination and IDs at HTTP boundary', async () => {
    await request(app.getHttpServer())
      .get('/it4788/foods?limit=101')
      .set(auth())
      .expect(400);
    await request(app.getHttpServer())
      .get('/it4788/foods/not-a-uuid')
      .set(auth())
      .expect(400);
    await request(app.getHttpServer())
      .get('/it4788/foods?isActive=false')
      .set(auth())
      .expect(200);
    expect(db.food.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { groupId: null, isActive: false } }),
    );
  });
  it('supports course unit create and rename by name', async () => {
    db.unit.create.mockResolvedValue({ id, name: 'kg', abbreviation: 'kg' });
    await request(app.getHttpServer())
      .post('/it4788/admin/unit')
      .set(auth())
      .type('form')
      .send({ unitName: 'kg' })
      .expect(201)
      .expect(({ body }) => expect(body.code).toBe('00116'));
    db.unit.findFirst.mockResolvedValue({ id });
    db.unit.findUnique.mockResolvedValue({ id });
    db.unit.update.mockResolvedValue({ id, name: 'Kilôgam' });
    await request(app.getHttpServer())
      .put('/it4788/admin/unit')
      .set(auth())
      .send({ oldName: 'kg', newName: 'Kilôgam' })
      .expect(200);
  });
  it('rejects regular users at admin routes and hides other groups', async () => {
    db.user.findUnique.mockResolvedValue({
      id: userId,
      isSystemAdmin: false,
      isActive: true,
      emailVerifiedAt: new Date(),
    });
    await request(app.getHttpServer())
      .get('/it4788/admin/category')
      .set(auth())
      .expect(403);
    await request(app.getHttpServer())
      .get(`/it4788/foods?groupId=${id}`)
      .set(auth())
      .expect(403);
    db.category.findUnique.mockResolvedValue({ id, groupId: id });
    await request(app.getHttpServer())
      .get(`/it4788/categories/${id}`)
      .set(auth())
      .expect(403);
  });
});

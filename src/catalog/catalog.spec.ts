/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument -- Partial Prisma mocks and intentionally invalid request fixtures. */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { CatalogAccessService } from './catalog-access.service';
import { CatalogAuthGuard } from './catalog-auth.guard';
import { CategoryService } from '../category/category.service';
import { UnitService } from '../unit/unit.service';
import { FoodService } from '../food/food.service';
import { FoodImageService } from '../food/food-image.service';
import { catalogWrite } from './catalog-errors';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CreateCategoryDto,
  CreateFoodDto,
  FoodQueryDto,
  UpdateFoodDto,
  UpdateUnitDto,
} from './dto/catalog.dto';
import { createClient } from '@supabase/supabase-js';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

describe('Catalog business rules', () => {
  const member = { id: 'user', isSystemAdmin: false };
  const admin = { id: 'admin', isSystemAdmin: true };
  let db: any;
  let access: CatalogAccessService;
  beforeEach(() => {
    const delegate = () => ({
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    db = {
      user: delegate(),
      groupMember: delegate(),
      category: delegate(),
      unit: delegate(),
      food: delegate(),
      $transaction: jest.fn((queries) => Promise.all(queries)),
    };
    access = new CatalogAccessService(db);
  });
  it('requires admin to write shared data', async () => {
    await expect(access.write(member, null)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(access.write(admin, null)).resolves.toBeUndefined();
  });
  it('does not give an admin implicit access to private groups', async () => {
    db.groupMember.findUnique.mockResolvedValue(null);
    await expect(access.group(admin, 'other-group')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
  it('allows members to read and only leaders to write', async () => {
    db.groupMember.findUnique.mockResolvedValue({ role: 'MEMBER' });
    await expect(access.group(member, 'group')).resolves.toBeUndefined();
    await expect(access.group(member, 'group', true)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    db.groupMember.findUnique.mockResolvedValue({ role: 'LEADER' });
    await expect(access.group(member, 'group', true)).resolves.toBeUndefined();
  });
  it('fails closed when legacy group selection is ambiguous', async () => {
    db.groupMember.findMany.mockResolvedValue([
      { groupId: 'one' },
      { groupId: 'two' },
    ]);
    await expect(access.resolveGroup(member)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
  it('does not leak group data through category detail', async () => {
    db.category.findUnique.mockResolvedValue({ groupId: 'other' });
    await expect(
      new CategoryService(db, access).get(member, 'id'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('maps concurrent unique and foreign-key errors to conflicts', async () => {
    for (const code of ['P2002', 'P2003'])
      await expect(
        catalogWrite(() =>
          Promise.reject(Object.assign(new Error('constraint'), { code })),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      catalogWrite(() =>
        Promise.reject(Object.assign(new Error('missing'), { code: 'P2025' })),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      catalogWrite(() => Promise.reject(new Error('outage'))),
    ).rejects.toThrow('outage');
  });
  it('preserves author from authenticated user', async () => {
    await new CategoryService(db, access).create(admin, { name: 'Rau' });
    expect(db.category.create).toHaveBeenCalledWith({
      data: { name: 'Rau', createdByUserId: 'admin' },
    });
  });
  it('blocks a category from another group when creating food', async () => {
    db.groupMember.findUnique.mockResolvedValue({ role: 'LEADER' });
    db.category.findUnique.mockResolvedValue({ groupId: 'other' });
    db.unit.findUnique.mockResolvedValue({ id: 'unit' });
    await expect(
      new FoodService(db, access).create(member, {
        name: 'Food',
        groupId: 'group',
        categoryId: 'cat',
        defaultUnitId: 'unit',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.food.create).not.toHaveBeenCalled();
  });
  it('rejects empty updates', async () => {
    await expect(
      new FoodService(db, access).update(admin, 'id', {}),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      new UnitService(db, access).update(admin, 'id', {}),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
  it('blocks food deletion while images remain', async () => {
    db.food.findUnique.mockResolvedValue({
      groupId: null,
      images: [{ id: 'img' }],
    });
    await expect(
      new FoodService(db, access).remove(admin, 'food'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.food.delete).not.toHaveBeenCalled();
  });
  it('uses bound pagination, category, status and scope filters', async () => {
    db.food.findMany.mockResolvedValue([]);
    db.food.count.mockResolvedValue(0);
    const q = plainToInstance(FoodQueryDto, {
      page: '2',
      limit: '5',
      isActive: 'false',
      search: ' gà ',
    });
    expect(await validate(q)).toHaveLength(0);
    const data = await new FoodService(db, access).list(member, q);
    expect(data.meta).toEqual({ page: 2, limit: 5, total: 0, totalPages: 0 });
    expect(db.food.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 5,
        take: 5,
        where: {
          groupId: null,
          isActive: false,
          name: { contains: 'gà', mode: 'insensitive' },
        },
      }),
    );
  });
  it.each([
    [CreateCategoryDto, { name: '   ' }],
    [
      CreateFoodDto,
      { name: 'A', categoryId: 'invalid', defaultUnitId: 'invalid' },
    ],
    [UpdateFoodDto, { isActive: null }],
    [UpdateUnitDto, { name: null }],
    [FoodQueryDto, { limit: '101' }],
    [FoodQueryDto, { isActive: 'no' }],
  ])('rejects invalid DTO input %p', async (dto, data) => {
    expect(
      (await validate(plainToInstance(dto as new () => object, data))).length,
    ).toBeGreaterThan(0);
  });
  it('checks actual image signatures, not just filenames and MIME', () => {
    const images = new FoodImageService(
      db,
      new FoodService(db, access),
      access,
      new ConfigService(),
    );
    expect(() =>
      images.validate({
        mimetype: 'image/png',
        buffer: Buffer.from('<script>'),
      } as any),
    ).toThrow(BadRequestException);
    expect(() => images.validate(undefined as any)).toThrow(
      BadRequestException,
    );
    expect(
      images.validate({
        mimetype: 'image/png',
        buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]),
      } as any),
    ).toBe('image/png');
  });
  it('validates signed JWT and reads current admin status from DB', async () => {
    const jwt = new JwtService();
    const secret = 'test-only-secret-for-catalog';
    const guard = new CatalogAuthGuard(
      jwt,
      new ConfigService({ JWT_ACCESS_TOKEN_SECRET: secret }),
      db,
    );
    const req: any = { headers: {} };
    const ctx: any = { switchToHttp: () => ({ getRequest: () => req }) };
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    req.headers.authorization = `Bearer ${jwt.sign({ sub: '11111111-1111-4111-8111-111111111111', isSystemAdmin: true }, { secret, expiresIn: 60 })}`;
    db.user.findUnique.mockResolvedValue({
      id: 'db-user',
      isSystemAdmin: false,
      isActive: true,
      emailVerifiedAt: new Date(),
    });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.catalogActor).toEqual({ id: 'db-user', isSystemAdmin: false });
    db.user.findUnique.mockResolvedValue({ isActive: false });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    req.headers.authorization = `Bearer ${jwt.sign({ sub: '11111111-1111-4111-8111-111111111111' }, { secret: 'wrong', expiresIn: 60 })}`;
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
  it('creates and updates food using only valid global relations', async () => {
    db.category.findUnique.mockResolvedValue({ groupId: null });
    db.unit.findUnique.mockResolvedValue({ id: 'unit' });
    db.food.create.mockResolvedValue({ id: 'food' });
    const service = new FoodService(db, access);
    await service.create(admin, {
      name: 'Gà',
      categoryId: 'cat',
      defaultUnitId: 'unit',
    });
    expect(db.food.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          name: 'Gà',
          categoryId: 'cat',
          defaultUnitId: 'unit',
          createdByUserId: admin.id,
        },
      }),
    );
    db.food.findUnique.mockResolvedValue({
      id: 'food',
      groupId: null,
      categoryId: 'cat',
      defaultUnitId: 'unit',
      images: [],
    });
    await service.update(admin, 'food', { isActive: false });
    expect(db.food.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isActive: false } }),
    );
    await service.remove(admin, 'food');
    expect(db.food.delete).toHaveBeenCalledWith({ where: { id: 'food' } });
  });
  it('compensates storage upload when DB metadata creation fails', async () => {
    db.food.findUnique.mockResolvedValue({ groupId: null, images: [] });
    db.foodImage = { create: jest.fn().mockRejectedValue({ code: 'P2003' }) };
    const bucket = {
      upload: jest.fn().mockResolvedValue({ error: null }),
      remove: jest.fn().mockResolvedValue({ error: null }),
    };
    (createClient as jest.Mock).mockReturnValue({
      storage: { from: () => bucket },
    });
    const config = new ConfigService({
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'test',
      SUPABASE_FOOD_BUCKET: 'food-images',
    });
    const images = new FoodImageService(
      db,
      new FoodService(db, access),
      access,
      config,
    );
    await expect(
      images.upload(admin, 'food', {
        mimetype: 'image/png',
        buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]),
      } as any),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(bucket.remove).toHaveBeenCalledWith([
      expect.stringMatching(/^food\/.+\.png$/),
    ]);
  });
  it('does not delete metadata if storage deletion fails', async () => {
    db.food.findUnique.mockResolvedValue({ groupId: null, images: [] });
    db.foodImage = {
      findFirst: jest.fn().mockResolvedValue({ storagePath: 'food/image.png' }),
      deleteMany: jest.fn(),
    };
    const bucket = {
      remove: jest.fn().mockResolvedValue({ error: new Error('unavailable') }),
    };
    (createClient as jest.Mock).mockReturnValue({
      storage: { from: () => bucket },
    });
    const config = new ConfigService({
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'test',
      SUPABASE_FOOD_BUCKET: 'food-images',
    });
    await expect(
      new FoodImageService(
        db,
        new FoodService(db, access),
        access,
        config,
      ).remove(admin, 'food', 'image'),
    ).rejects.toThrow('Image deletion failed');
    expect(db.foodImage.deleteMany).not.toHaveBeenCalled();
  });
});

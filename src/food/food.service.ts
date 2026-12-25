import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  CatalogAccessService,
  CatalogActor,
} from '../catalog/catalog-access.service';
import { catalogWrite, requireChanges } from '../catalog/catalog-errors';
import {
  CreateFoodDto,
  FoodQueryDto,
  UpdateFoodDto,
} from '../catalog/dto/catalog.dto';
const include = {
  category: true,
  defaultUnit: true,
  images: {
    select: { id: true, storagePath: true, contentType: true, isPrimary: true },
    orderBy: { createdAt: 'asc' as const },
  },
};
@Injectable()
export class FoodService {
  constructor(
    private readonly db: PrismaService,
    private readonly access: CatalogAccessService,
  ) {}
  async list(actor: CatalogActor, q: FoodQueryDto) {
    const where = {
      ...(await this.access.scope(actor, q.groupId)),
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.isActive !== undefined ? { isActive: q.isActive } : {}),
      ...(q.search
        ? { name: { contains: q.search, mode: 'insensitive' as const } }
        : {}),
    };
    const [data, total] = await this.db.$transaction([
      this.db.food.findMany({
        where,
        include,
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        orderBy: [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }],
      }),
      this.db.food.count({ where }),
    ]);
    return {
      data,
      meta: {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.ceil(total / q.limit),
      },
    };
  }
  async get(actor: CatalogActor, id: string) {
    const row = await this.db.food.findUnique({ where: { id }, include });
    if (!row) throw new NotFoundException('Food not found');
    await this.access.read(actor, row.groupId);
    return row;
  }

  async getByBarcode(actor: CatalogActor, barcode: string) {
    const product = await this.db.packagedProduct.findUnique({
      where: { barcode },
      include: {
        food: {
          include: {
            category: true,
            defaultUnit: true,
          },
        },
        packageUnit: true,
      },
    });
    if (!product) throw new NotFoundException('Không tìm thấy sản phẩm');
    await this.access.read(actor, product.food.groupId);
    return product;
  }
  private async relations(
    categoryId: string,
    defaultUnitId: string | null | undefined,
    defaultCustomUnit: string | null | undefined,
    groupId: string | null,
  ) {
    const [category, unit] = await Promise.all([
      this.db.category.findUnique({ where: { id: categoryId } }),
      defaultUnitId
        ? this.db.unit.findUnique({ where: { id: defaultUnitId } })
        : Promise.resolve(null),
    ]);
    if (!category) throw new BadRequestException('Category does not exist');
    const hasCustomUnit = Boolean(defaultCustomUnit?.trim());
    if (
      (defaultCustomUnit != null && !hasCustomUnit) ||
      Boolean(defaultUnitId) === hasCustomUnit
    ) {
      throw new BadRequestException(
        'Provide exactly one catalog unit or custom default unit',
      );
    }
    if (defaultUnitId && !unit)
      throw new BadRequestException('Unit does not exist');
    if (category.groupId !== null && category.groupId !== groupId)
      throw new BadRequestException(
        'Category must be global or belong to the same group',
      );
  }
  async create(actor: CatalogActor, dto: CreateFoodDto) {
    await this.access.write(actor, dto.groupId ?? null);
    await this.relations(
      dto.categoryId,
      dto.defaultUnitId,
      dto.defaultCustomUnit,
      dto.groupId ?? null,
    );
    return catalogWrite(() =>
      this.db.food.create({
        data: { ...dto, createdByUserId: actor.id },
        include,
      }),
    );
  }
  async update(actor: CatalogActor, id: string, dto: UpdateFoodDto) {
    requireChanges(dto);
    const row = await this.get(actor, id);
    await this.access.write(actor, row.groupId);
    const unitChanged =
      dto.defaultUnitId !== undefined || dto.defaultCustomUnit !== undefined;
    await this.relations(
      dto.categoryId ?? row.categoryId,
      unitChanged
        ? dto.defaultUnitId === undefined
          ? row.defaultUnitId
          : dto.defaultUnitId
        : row.defaultUnitId,
      unitChanged
        ? dto.defaultCustomUnit === undefined
          ? row.defaultCustomUnit
          : dto.defaultCustomUnit
        : row.defaultCustomUnit,
      row.groupId,
    );
    return catalogWrite(() =>
      this.db.food.update({ where: { id }, data: dto, include }),
    );
  }
  async remove(actor: CatalogActor, id: string) {
    const row = await this.get(actor, id);
    await this.access.write(actor, row.groupId);
    // Explicitly require image cleanup before deleting; never leave remote storage orphans.
    if (row.images.length)
      throw new BadRequestException(
        'Delete food images before deleting the food',
      );
    return catalogWrite(() => this.db.food.delete({ where: { id } }));
  }
}

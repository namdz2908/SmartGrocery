import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  CatalogAccessService,
  CatalogActor,
} from '../catalog/catalog-access.service';
import { catalogWrite, requireChanges } from '../catalog/catalog-errors';
import {
  CatalogQueryDto,
  CreateCategoryDto,
  UpdateCategoryDto,
} from '../catalog/dto/catalog.dto';
@Injectable()
export class CategoryService {
  constructor(
    private readonly db: PrismaService,
    private readonly access: CatalogAccessService,
  ) {}
  async list(actor: CatalogActor, q: CatalogQueryDto) {
    const where = {
      ...(await this.access.scope(actor, q.groupId)),
      ...(q.search
        ? { name: { contains: q.search, mode: 'insensitive' as const } }
        : {}),
    };
    const [data, total] = await this.db.$transaction([
      this.db.category.findMany({
        where,
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        orderBy: [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }],
      }),
      this.db.category.count({ where }),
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
    const row = await this.db.category.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Category not found');
    await this.access.read(actor, row.groupId);
    return row;
  }
  async create(actor: CatalogActor, dto: CreateCategoryDto) {
    await this.access.write(actor, dto.groupId ?? null);
    return catalogWrite(() =>
      this.db.category.create({ data: { ...dto, createdByUserId: actor.id } }),
    );
  }
  async update(actor: CatalogActor, id: string, dto: UpdateCategoryDto) {
    requireChanges(dto);
    const row = await this.get(actor, id);
    await this.access.write(actor, row.groupId);
    return catalogWrite(() =>
      this.db.category.update({ where: { id }, data: dto }),
    );
  }
  async remove(actor: CatalogActor, id: string) {
    const row = await this.get(actor, id);
    await this.access.write(actor, row.groupId);
    return catalogWrite(() => this.db.category.delete({ where: { id } }));
  }
}

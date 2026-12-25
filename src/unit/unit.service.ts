import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  CatalogAccessService,
  CatalogActor,
} from '../catalog/catalog-access.service';
import { catalogWrite, requireChanges } from '../catalog/catalog-errors';
import {
  CreateUnitDto,
  PageQueryDto,
  UpdateUnitDto,
} from '../catalog/dto/catalog.dto';
@Injectable()
export class UnitService {
  constructor(
    private readonly db: PrismaService,
    private readonly access: CatalogAccessService,
  ) {}
  async list(q: PageQueryDto) {
    const where = q.search
      ? {
          OR: [
            { name: { contains: q.search, mode: 'insensitive' as const } },
            {
              abbreviation: {
                contains: q.search,
                mode: 'insensitive' as const,
              },
            },
          ],
        }
      : {};
    const [data, total] = await this.db.$transaction([
      this.db.unit.findMany({
        where,
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        orderBy: [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }],
      }),
      this.db.unit.count({ where }),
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
  async get(id: string) {
    const row = await this.db.unit.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Unit not found');
    return row;
  }
  async create(actor: CatalogActor, dto: CreateUnitDto) {
    this.access.admin(actor);
    return catalogWrite(() => this.db.unit.create({ data: dto }));
  }
  async update(actor: CatalogActor, id: string, dto: UpdateUnitDto) {
    this.access.admin(actor);
    requireChanges(dto);
    await this.get(id);
    return catalogWrite(() =>
      this.db.unit.update({ where: { id }, data: dto }),
    );
  }
  async remove(actor: CatalogActor, id: string) {
    this.access.admin(actor);
    await this.get(id);
    return catalogWrite(() => this.db.unit.delete({ where: { id } }));
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Post,
  Put,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Actor, CatalogAuthGuard } from './catalog-auth.guard';
import { CatalogAccessService } from './catalog-access.service';
import type { CatalogActor } from './catalog-access.service';
import { PrismaService } from '../database/prisma.service';
import { CategoryService } from '../category/category.service';
import { UnitService } from '../unit/unit.service';
import { FoodService } from '../food/food.service';
import { FoodImageService } from '../food/food-image.service';
import { CatalogQueryDto, FoodQueryDto, PageQueryDto } from './dto/catalog.dto';
import {
  NameDto,
  RenameDto,
  LegacyUnitDto,
  LegacyFoodDto,
  LegacyFoodUpdateDto,
  LegacyFoodDeleteDto,
} from './dto/legacy.dto';
const result = (code: string, data: unknown) => ({
  code,
  message: 'Thành công',
  data,
});
@ApiTags('Course API - Admin')
@ApiBearerAuth()
@Controller('admin')
@UseGuards(CatalogAuthGuard)
export class LegacyAdminController {
  constructor(
    private readonly db: PrismaService,
    private readonly access: CatalogAccessService,
    private readonly categories: CategoryService,
    private readonly units: UnitService,
  ) {}
  private async category(name: string) {
    const row = await this.db.category.findFirst({
      where: { groupId: null, name: { equals: name, mode: 'insensitive' } },
    });
    if (!row) throw new NotFoundException('Category not found');
    return row;
  }
  private async unit(name: string) {
    const row = await this.db.unit.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (!row) throw new NotFoundException('Unit not found');
    return row;
  }
  @Get('category') async listCategories(
    @Actor() a: CatalogActor,
    @Query() q: PageQueryDto,
  ) {
    this.access.admin(a);
    return result('00129', await this.categories.list(a, q));
  }
  @Post('category') async createCategory(
    @Actor() a: CatalogActor,
    @Body() d: NameDto,
  ) {
    this.access.admin(a);
    return result('00135', await this.categories.create(a, d));
  }
  @Put('category') async renameCategory(
    @Actor() a: CatalogActor,
    @Body() d: RenameDto,
  ) {
    this.access.admin(a);
    return result(
      '00141',
      await this.categories.update(a, (await this.category(d.oldName)).id, {
        name: d.newName,
      }),
    );
  }
  @Delete('category') async deleteCategory(
    @Actor() a: CatalogActor,
    @Body() d: NameDto,
  ) {
    this.access.admin(a);
    return result(
      '00146',
      await this.categories.remove(a, (await this.category(d.name)).id),
    );
  }
  @Get('unit') async listUnits(
    @Actor() a: CatalogActor,
    @Query() q: PageQueryDto,
  ) {
    this.access.admin(a);
    return result('00110', await this.units.list(q));
  }
  @Post('unit') async createUnit(
    @Actor() a: CatalogActor,
    @Body() d: LegacyUnitDto,
  ) {
    this.access.admin(a);
    return result(
      '00116',
      await this.units.create(a, {
        name: d.unitName,
        abbreviation: d.unitName.slice(0, 16),
      }),
    );
  }
  @Put('unit') async renameUnit(
    @Actor() a: CatalogActor,
    @Body() d: RenameDto,
  ) {
    this.access.admin(a);
    if (d.newName.length > 40)
      throw new BadRequestException('Unit name too long');
    return result(
      '00122',
      await this.units.update(a, (await this.unit(d.oldName)).id, {
        name: d.newName,
      }),
    );
  }
  @Delete('unit') async deleteUnit(
    @Actor() a: CatalogActor,
    @Body() d: LegacyUnitDto,
  ) {
    this.access.admin(a);
    return result(
      '00128',
      await this.units.remove(a, (await this.unit(d.unitName)).id),
    );
  }
  @Get('logs') async logs(@Actor() a: CatalogActor, @Query() q: PageQueryDto) {
    this.access.admin(a);
    return result(
      '00109',
      await this.db.systemLog.findMany({
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
    );
  }
}
@ApiTags('Course API - Food')
@ApiBearerAuth()
@Controller('food')
@UseGuards(CatalogAuthGuard)
export class LegacyFoodController {
  constructor(
    private readonly db: PrismaService,
    private readonly access: CatalogAccessService,
    private readonly foods: FoodService,
    private readonly categories: CategoryService,
    private readonly units: UnitService,
    private readonly images: FoodImageService,
  ) {}
  private async category(name: string, groupId: string) {
    const rows = await this.db.category.findMany({
      where: {
        name: { equals: name, mode: 'insensitive' },
        OR: [{ groupId: null }, { groupId }],
      },
    });
    const row = rows.find((r) => r.groupId === groupId) ?? rows[0];
    if (!row) throw new NotFoundException('Category not found');
    return row.id;
  }
  private async unit(name: string) {
    const row = await this.db.unit.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (!row) throw new NotFoundException('Unit not found');
    return row.id;
  }
  private async food(name: string, groupId: string) {
    const row = await this.db.food.findFirst({
      where: { groupId, name: { equals: name, mode: 'insensitive' } },
    });
    if (!row) throw new NotFoundException('Food not found');
    return row;
  }
  @Get('unit') listUnits(@Query() q: PageQueryDto) {
    return this.units.list(q);
  }
  @Get('category') listCategories(
    @Actor() a: CatalogActor,
    @Query() q: CatalogQueryDto,
  ) {
    return this.categories.list(a, q);
  }
  @Get() async list(@Actor() a: CatalogActor, @Query() q: FoodQueryDto) {
    q.groupId = await this.access.resolveGroup(a, q.groupId);
    return result('00188', await this.foods.list(a, q));
  }
  @Post()
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10 },
    }),
  )
  async create(
    @Actor() a: CatalogActor,
    @Body() d: LegacyFoodDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const groupId = await this.access.resolveGroup(a, d.groupId);
    if (file) this.images.validate(file);
    const row = await this.foods.create(a, {
      name: d.name,
      groupId,
      categoryId: await this.category(d.foodCategoryName, groupId),
      defaultUnitId: await this.unit(d.unitName),
    });
    try {
      if (file) await this.images.upload(a, row.id, file);
    } catch (error) {
      await this.foods.remove(a, row.id);
      throw error;
    }
    return result('00160', await this.foods.get(a, row.id));
  }
  @Put()
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10 },
    }),
  )
  async update(
    @Actor() a: CatalogActor,
    @Body() d: LegacyFoodUpdateDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const groupId = await this.access.resolveGroup(a, d.groupId);
    const row = await this.food(d.name, groupId);
    if (file) this.images.validate(file);
    const changes = {
      ...(d.newName ? { name: d.newName } : {}),
      ...(d.newCategory
        ? { categoryId: await this.category(d.newCategory, groupId) }
        : {}),
      ...(d.newUnit
        ? {
            defaultUnitId: await this.unit(d.newUnit),
            defaultCustomUnit: null,
          }
        : {}),
    };
    // Updating fields and replacing remote images are separate operations; use image endpoints for primary selection.
    if (Object.keys(changes).length)
      await this.foods.update(a, row.id, changes);
    else if (!file)
      throw new BadRequestException('Provide at least one change or image');
    if (file) await this.images.upload(a, row.id, file);
    return result('00178', await this.foods.get(a, row.id));
  }
  @Delete() async remove(
    @Actor() a: CatalogActor,
    @Body() d: LegacyFoodDeleteDto,
  ) {
    const groupId = await this.access.resolveGroup(a, d.groupId);
    return result(
      '00184',
      await this.foods.remove(a, (await this.food(d.name, groupId)).id),
    );
  }
}

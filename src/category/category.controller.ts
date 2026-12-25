import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Actor, CatalogAuthGuard } from '../catalog/catalog-auth.guard';
import type { CatalogActor } from '../catalog/catalog-access.service';
import {
  CreateCategoryDto,
  UpdateCategoryDto,
  CatalogQueryDto,
} from '../catalog/dto/catalog.dto';
import { CategoryService } from './category.service';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
@ApiTags('Category')
@ApiBearerAuth()
@Controller('categories')
@UseGuards(CatalogAuthGuard)
export class CategoryController {
  constructor(private readonly service: CategoryService) {}
  @Get() list(@Actor() actor: CatalogActor, @Query() query: CatalogQueryDto) {
    return this.service.list(actor, query);
  }
  @Get(':id') get(
    @Actor() actor: CatalogActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.get(actor, id);
  }
  @Post() create(@Actor() actor: CatalogActor, @Body() dto: CreateCategoryDto) {
    return this.service.create(actor, dto);
  }
  @Patch(':id') update(
    @Actor() actor: CatalogActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.service.update(actor, id, dto);
  }
  @Delete(':id') remove(
    @Actor() actor: CatalogActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.remove(actor, id);
  }
}

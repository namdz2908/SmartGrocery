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
  CreateUnitDto,
  UpdateUnitDto,
  PageQueryDto,
} from '../catalog/dto/catalog.dto';
import { UnitService } from './unit.service';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
@ApiTags('Unit')
@ApiBearerAuth()
@Controller('units')
@UseGuards(CatalogAuthGuard)
export class UnitController {
  constructor(private readonly service: UnitService) {}
  @Get() list(@Actor() actor: CatalogActor, @Query() query: PageQueryDto) {
    return this.service.list(query);
  }
  @Get(':id') get(
    @Actor() actor: CatalogActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.get(id);
  }
  @Post() create(@Actor() actor: CatalogActor, @Body() dto: CreateUnitDto) {
    return this.service.create(actor, dto);
  }
  @Patch(':id') update(
    @Actor() actor: CatalogActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUnitDto,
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

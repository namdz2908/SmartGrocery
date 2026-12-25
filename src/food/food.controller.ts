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
  CreateFoodDto,
  UpdateFoodDto,
  FoodQueryDto,
} from '../catalog/dto/catalog.dto';
import { FoodService } from './food.service';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
@ApiTags('Food')
@ApiBearerAuth()
@Controller('foods')
@UseGuards(CatalogAuthGuard)
export class FoodController {
  constructor(private readonly service: FoodService) {}
  @Get() list(@Actor() actor: CatalogActor, @Query() query: FoodQueryDto) {
    return this.service.list(actor, query);
  }
  @Get('barcode/:barcode') getByBarcode(
    @Actor() actor: CatalogActor,
    @Param('barcode') barcode: string,
  ) {
    return this.service.getByBarcode(actor, barcode);
  }
  @Get(':id') get(
    @Actor() actor: CatalogActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.get(actor, id);
  }
  @Post() create(@Actor() actor: CatalogActor, @Body() dto: CreateFoodDto) {
    return this.service.create(actor, dto);
  }
  @Patch(':id') update(
    @Actor() actor: CatalogActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFoodDto,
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

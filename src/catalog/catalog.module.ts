import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../database/prisma.module';
import { CatalogAccessService } from './catalog-access.service';
import { CatalogAuthGuard } from './catalog-auth.guard';
import { CategoryController } from '../category/category.controller';
import { CategoryService } from '../category/category.service';
import { UnitController } from '../unit/unit.controller';
import { UnitService } from '../unit/unit.service';
import { FoodController } from '../food/food.controller';
import { FoodService } from '../food/food.service';
import { FoodImageController } from '../food/food-image.controller';
import { FoodImageService } from '../food/food-image.service';
import {
  LegacyAdminController,
  LegacyFoodController,
} from './legacy-catalog.controller';
@Module({
  imports: [DatabaseModule, ConfigModule, JwtModule.register({})],
  controllers: [
    CategoryController,
    UnitController,
    FoodController,
    FoodImageController,
    LegacyAdminController,
    LegacyFoodController,
  ],
  providers: [
    CatalogAccessService,
    CatalogAuthGuard,
    CategoryService,
    UnitService,
    FoodService,
    FoodImageService,
  ],
  exports: [CategoryService, UnitService, FoodService, CatalogAccessService],
})
export class CatalogModule {}

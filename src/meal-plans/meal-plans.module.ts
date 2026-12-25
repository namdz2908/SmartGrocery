import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GroupDomainService } from '../common/domain/group-domain.service';
import { DatabaseModule } from '../database/prisma.module';
import { MealPlansController } from './meal-plans.controller';
import { MealPlanInventoryService } from './meal-plan-inventory.service';
import { MealPlansService } from './meal-plans.service';
import { MealSuggestionsService } from './meal-suggestions.service';
import { ShoppingSuggestionsService } from './shopping-suggestions.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [MealPlansController],
  providers: [
    MealPlansService,
    MealPlanInventoryService,
    MealSuggestionsService,
    ShoppingSuggestionsService,
    GroupDomainService,
  ],
  exports: [
    MealPlansService,
    MealPlanInventoryService,
    MealSuggestionsService,
    ShoppingSuggestionsService,
  ],
})
export class MealPlansModule {}

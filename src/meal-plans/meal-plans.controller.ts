import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GroupDomainService } from '../common/domain/group-domain.service';
import type { AuthenticatedRequest } from '../common/http/authenticated-request';
import {
  CreateMealPlanDto,
  MealPlanQueryDto,
  MealPlanTransitionDto,
  MealSuggestionDto,
  ShoppingSuggestionDto,
  UpdateMealPlanDto,
} from './dto/meal-plan.dto';
import { MealPlansService } from './meal-plans.service';
import { MealSuggestionsService } from './meal-suggestions.service';
import { ShoppingSuggestionsService } from './shopping-suggestions.service';

@Controller()
@UseGuards(JwtAuthGuard)
export class MealPlansController {
  constructor(
    private readonly plans: MealPlansService,
    private readonly suggestions: ShoppingSuggestionsService,
    private readonly mealSuggestions: MealSuggestionsService,
    private readonly domain: GroupDomainService,
  ) {}

  @Post('meal-plans')
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateMealPlanDto,
  ) {
    return this.plans.create(await this.domain.contextForRequest(request), dto);
  }

  @Get('meal-plans')
  async findAll(
    @Req() request: AuthenticatedRequest,
    @Query() query: MealPlanQueryDto,
  ) {
    return this.plans.findAll(
      await this.domain.contextForRequest(request),
      query,
    );
  }

  @Get('meal-plans/:id')
  async findOne(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.plans.findOne(await this.domain.contextForRequest(request), id);
  }

  @Patch('meal-plans/:id')
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateMealPlanDto,
  ) {
    return this.plans.update(
      await this.domain.contextForRequest(request),
      id,
      dto,
    );
  }

  @Patch('meal-plans/:id/status')
  async transition(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: MealPlanTransitionDto,
  ) {
    return this.plans.transition(
      await this.domain.contextForRequest(request),
      id,
      dto,
    );
  }

  @Post('shopping-suggestions/preview')
  async preview(
    @Req() request: AuthenticatedRequest,
    @Body() dto: ShoppingSuggestionDto,
  ) {
    return this.suggestions.preview(
      await this.domain.contextForRequest(request),
      dto,
    );
  }

  @Get('dietary-tags')
  dietaryTags() {
    return this.mealSuggestions.dietaryTags();
  }

  @Get('allergens')
  allergens() {
    return this.mealSuggestions.allergens();
  }

  @Post('meal-suggestions/preview')
  async previewMeals(
    @Req() request: AuthenticatedRequest,
    @Body() dto: MealSuggestionDto,
  ) {
    return this.mealSuggestions.preview(
      await this.domain.contextForRequest(request),
      dto,
    );
  }
}

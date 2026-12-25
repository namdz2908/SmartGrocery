import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { MealPlanStatus } from '../../generated/prisma/enums';
import { Decimal } from '@prisma/client/runtime/client';
import { GroupDomainService } from '../common/domain/group-domain.service';
import type { RequestContext } from '../common/dto/pagination.dto';
import { PrismaService } from '../database/prisma.service';
import {
  CreateMealPlanDto,
  MealPlanItemDto,
  MealPlanQueryDto,
  MealPlanTransitionDto,
  UpdateMealPlanDto,
} from './dto/meal-plan.dto';
import { MealPlanInventoryService } from './meal-plan-inventory.service';

const planInclude = {
  items: {
    include: {
      food: true,
      unit: true,
      recipe: {
        include: { ingredients: { include: { food: true, unit: true } } },
      },
    },
    orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }],
  },
} satisfies Prisma.MealPlanInclude;

@Injectable()
export class MealPlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly domain: GroupDomainService,
    private readonly inventory: MealPlanInventoryService,
  ) {}

  async create(context: RequestContext, dto: CreateMealPlanDto) {
    await this.domain.assertMember(context);
    await this.validateItems(context.groupId, dto.items);
    try {
      return await this.prisma.mealPlan.create({
        data: {
          groupId: context.groupId,
          createdByUserId: context.userId,
          plannedDate: this.date(dto.plannedDate),
          mealPeriod: dto.mealPeriod,
          note: dto.note,
          items: { create: dto.items.map((item) => this.itemData(item)) },
        },
        include: planInclude,
      });
    } catch (error: unknown) {
      if (this.isUniqueConflict(error)) {
        throw new ConflictException(
          'A meal plan already exists for this date and meal period',
        );
      }
      throw error;
    }
  }

  async findAll(context: RequestContext, query: MealPlanQueryDto) {
    await this.domain.assertMember(context);
    const from = this.date(query.from);
    const to = this.date(query.to);
    if (from > to) throw new BadRequestException('from must not be after to');
    const where: Prisma.MealPlanWhereInput = {
      groupId: context.groupId,
      plannedDate: { gte: from, lte: to },
      status: query.status,
    };
    const skip = (query.page - 1) * query.pageSize;
    const [data, total] = await this.prisma.$transaction([
      this.prisma.mealPlan.findMany({
        where,
        include: planInclude,
        orderBy: [{ plannedDate: 'asc' }, { mealPeriod: 'asc' }],
        skip,
        take: query.pageSize,
      }),
      this.prisma.mealPlan.count({ where }),
    ]);
    return {
      data,
      meta: { page: query.page, pageSize: query.pageSize, total },
    };
  }

  async findOne(context: RequestContext, id: string) {
    await this.domain.assertMember(context);
    const plan = await this.prisma.mealPlan.findFirst({
      where: { id, groupId: context.groupId },
      include: planInclude,
    });
    if (!plan) throw new NotFoundException('Meal plan not found');
    return plan;
  }

  async update(context: RequestContext, id: string, dto: UpdateMealPlanDto) {
    await this.requirePlanned(context, id);
    if (dto.items) await this.validateItems(context.groupId, dto.items);
    return this.prisma
      .$transaction(
        async (tx) => {
          if (dto.items)
            await tx.mealPlanItem.deleteMany({ where: { mealPlanId: id } });
          return tx.mealPlan.update({
            where: {
              id,
              groupId: context.groupId,
              status: MealPlanStatus.PLANNED,
            },
            data: {
              plannedDate: dto.plannedDate
                ? this.date(dto.plannedDate)
                : undefined,
              mealPeriod: dto.mealPeriod,
              note: dto.note,
              items: dto.items
                ? { create: dto.items.map((item) => this.itemData(item)) }
                : undefined,
            },
            include: planInclude,
          });
        },
        { isolationLevel: 'Serializable' },
      )
      .catch((error: unknown) => {
        if (this.isUniqueConflict(error)) {
          throw new ConflictException(
            'A meal plan already exists for this date and meal period',
          );
        }
        if (this.hasCode(error, 'P2034') || this.hasCode(error, 'P2025')) {
          throw new ConflictException(
            'Meal plan changed concurrently; retry the request',
          );
        }
        throw error;
      });
  }

  async transition(
    context: RequestContext,
    id: string,
    dto: MealPlanTransitionDto,
  ) {
    const plan = await this.findOne(context, id);
    const next = String(dto.status) as MealPlanStatus;
    if (plan.status === next) return plan;
    if (plan.status !== MealPlanStatus.PLANNED) {
      throw new ConflictException('Only planned meals can be changed');
    }
    if (
      next !== MealPlanStatus.COMPLETED &&
      next !== MealPlanStatus.CANCELLED
    ) {
      throw new ConflictException(
        `Cannot transition meal plan from ${plan.status} to ${next}`,
      );
    }
    if (next === MealPlanStatus.COMPLETED) {
      return this.inventory.complete(context, id);
    }
    try {
      return await this.prisma.mealPlan.update({
        where: { id, groupId: context.groupId, status: MealPlanStatus.PLANNED },
        data: { status: next, completedAt: null },
        include: planInclude,
      });
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2025'
      ) {
        throw new ConflictException('Meal plan was changed by another request');
      }
      throw error;
    }
  }

  private async requirePlanned(context: RequestContext, id: string) {
    const plan = await this.findOne(context, id);
    if (plan.status !== MealPlanStatus.PLANNED)
      throw new ConflictException('Only planned meals can be changed');
    return plan;
  }

  private async validateItems(groupId: string, items: MealPlanItemDto[]) {
    for (const item of items) {
      if (Boolean(item.foodId) === Boolean(item.recipeId)) {
        throw new BadRequestException(
          'Each meal item must contain exactly one food or recipe',
        );
      }
      if (item.foodId) {
        if (
          item.quantity == null ||
          (Boolean(item.unitId) === Boolean(item.customUnit))
        ) {
          throw new BadRequestException(
            'Direct-food meal items require quantity and exactly one unit',
          );
        }
        if (new Decimal(item.quantity).lte(0)) {
          throw new BadRequestException('Quantity must be positive');
        }
        if (item.servings != null) {
          throw new BadRequestException(
            'Direct-food meal items cannot specify servings',
          );
        }
      } else if (
        item.quantity != null ||
        item.unitId != null ||
        item.customUnit != null
      ) {
        throw new BadRequestException(
          'Recipe meal items cannot specify quantity or unit',
        );
      }
      if (item.servings != null && new Decimal(item.servings).lte(0)) {
        throw new BadRequestException('Servings must be positive');
      }
      if (item.foodId) {
        await this.domain.assertFood(groupId, item.foodId);
        await this.domain.assertUnitSelection(item.unitId, item.customUnit);
      }
      if (item.recipeId) {
        const recipe = await this.prisma.recipe.findFirst({
          where: { id: item.recipeId, OR: [{ groupId: null }, { groupId }] },
          select: { id: true },
        });
        if (!recipe)
          throw new NotFoundException('Recipe is not available to this group');
      }
    }
  }

  private itemData(item: MealPlanItemDto) {
    return {
      foodId: item.foodId,
      recipeId: item.recipeId,
      servings: item.servings,
      quantity: item.quantity,
      unitId: item.unitId,
      customUnit: item.customUnit ?? null,
      note: item.note,
      sortOrder: item.sortOrder ?? 0,
    };
  }

  private date(value: string) {
    return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  }

  private isUniqueConflict(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    );
  }

  private hasCode(error: unknown, code: string): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === code
    );
  }
}

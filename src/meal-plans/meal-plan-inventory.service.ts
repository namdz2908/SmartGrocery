import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/client';
import type { Prisma } from '../../generated/prisma/client';
import {
  InventoryEventType,
  MealPlanStatus,
} from '../../generated/prisma/enums';
import { GroupDomainService } from '../common/domain/group-domain.service';
import type { RequestContext } from '../common/dto/pagination.dto';
import { PrismaService } from '../database/prisma.service';

interface Demand {
  foodId: string;
  unitId: string | null;
  customUnit: string | null;
  quantity: Decimal;
}

const completedPlanInclude = {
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
export class MealPlanInventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly domain: GroupDomainService,
  ) {}

  async complete(context: RequestContext, mealPlanId: string) {
    await this.domain.assertMember(context);
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const plan = await tx.mealPlan.findFirst({
            where: { id: mealPlanId, groupId: context.groupId },
            include: completedPlanInclude,
          });
          if (!plan) throw new NotFoundException('Meal plan not found');
          if (plan.status === MealPlanStatus.COMPLETED) return plan;
          if (plan.status !== MealPlanStatus.PLANNED) {
            throw new ConflictException('Only planned meals can be completed');
          }

          const demands = this.aggregateDemands(plan.items);
          const usableFrom = this.startOfUtcDay(new Date());

          for (const demand of demands) {
            let remaining = demand.quantity;
            const lots = await tx.fridgeItem.findMany({
              where: {
                groupId: context.groupId,
                foodId: demand.foodId,
                unitId: demand.unitId,
                customUnit: demand.customUnit,
                quantity: { gt: 0 },
                OR: [{ expiryDate: null }, { expiryDate: { gte: usableFrom } }],
              },
              orderBy: [{ expiryDate: 'asc' }, { addedAt: 'asc' }],
              select: { id: true, quantity: true },
            });

            const available = lots.reduce(
              (sum, lot) => sum.add(lot.quantity),
              new Decimal(0),
            );
            if (available.lt(remaining)) {
              throw new ConflictException(
                `Insufficient usable inventory for food ${demand.foodId} in unit ${demand.unitId ?? demand.customUnit}`,
              );
            }

            for (const lot of lots) {
              if (remaining.lte(0)) break;
              const consumed = Decimal.min(lot.quantity, remaining);
              const updated = await tx.fridgeItem.updateMany({
                where: { id: lot.id, quantity: { gte: consumed } },
                data: { quantity: { decrement: consumed } },
              });
              if (updated.count !== 1) {
                throw new ConflictException(
                  'Inventory changed while completing the meal plan',
                );
              }
              await tx.inventoryEvent.create({
                data: {
                  groupId: context.groupId,
                  fridgeItemId: lot.id,
                  foodId: demand.foodId,
                  actorUserId: context.userId,
                  eventType: InventoryEventType.CONSUMED,
                  quantityDelta: consumed.negated(),
                  note: `Meal plan ${mealPlanId}`,
                },
              });
              remaining = remaining.sub(consumed);
            }
          }

          const changed = await tx.mealPlan.updateMany({
            where: {
              id: mealPlanId,
              groupId: context.groupId,
              status: MealPlanStatus.PLANNED,
            },
            data: { status: MealPlanStatus.COMPLETED, completedAt: new Date() },
          });
          if (changed.count !== 1) {
            throw new ConflictException(
              'Meal plan was changed by another request',
            );
          }
          return tx.mealPlan.findUniqueOrThrow({
            where: { id: mealPlanId },
            include: completedPlanInclude,
          });
        },
        { isolationLevel: 'Serializable' },
      );
    } catch (error: unknown) {
      if (this.hasCode(error, 'P2034')) {
        throw new ConflictException(
          'Concurrent inventory update detected; retry the request',
        );
      }
      throw error;
    }
  }

  private aggregateDemands(
    items: Array<{
      foodId: string | null;
      unitId: string | null;
      customUnit: string | null;
      quantity: Decimal | null;
      servings: Decimal | null;
      recipe: {
        name: string;
        servings: Decimal | null;
        ingredients: Array<{
          foodId: string;
          unitId: string | null;
          customUnit: string | null;
          quantity: Decimal;
        }>;
      } | null;
    }>,
  ): Demand[] {
    const result = new Map<string, Demand>();
    const add = (
      foodId: string,
      unitId: string | null,
      customUnit: string | null,
      quantity: Decimal,
    ) => {
      const key = `${foodId}:${unitId ?? ''}:${customUnit ?? ''}`;
      const current = result.get(key);
      result.set(key, {
        foodId,
        unitId,
        customUnit,
        quantity: current ? current.quantity.add(quantity) : quantity,
      });
    };

    for (const item of items) {
      if (item.foodId) {
        if ((!item.unitId && !item.customUnit) || !item.quantity) {
          throw new ConflictException(
            'Direct-food meal item is missing quantity or unit',
          );
        }
        add(item.foodId, item.unitId, item.customUnit, item.quantity);
        continue;
      }
      if (!item.recipe) continue;
      let factor = new Decimal(1);
      if (item.servings != null) {
        if (item.recipe.servings == null || item.recipe.servings.lte(0)) {
          throw new ConflictException(
            `Recipe ${item.recipe.name} needs base servings before it can be scaled`,
          );
        }
        factor = item.servings.div(item.recipe.servings);
      }
      for (const ingredient of item.recipe.ingredients) {
        add(
          ingredient.foodId,
          ingredient.unitId,
          ingredient.customUnit,
          ingredient.quantity.mul(factor),
        );
      }
    }
    return [...result.values()];
  }

  private startOfUtcDay(value: Date): Date {
    return new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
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

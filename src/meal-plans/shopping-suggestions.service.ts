import { BadRequestException, Injectable } from '@nestjs/common';
import { MealPlanStatus } from '../../generated/prisma/enums';
import { Decimal } from '@prisma/client/runtime/client';
import { GroupDomainService } from '../common/domain/group-domain.service';
import type { RequestContext } from '../common/dto/pagination.dto';
import { PrismaService } from '../database/prisma.service';
import { ShoppingSuggestionDto } from './dto/meal-plan.dto';

interface Demand {
  date: Date;
  foodId: string;
  foodName: string;
  unitId: string | null;
  customUnit: string | null;
  unitName: string;
  quantity: Decimal;
}

interface StockLot {
  expiryDate: Date | null;
  quantity: Decimal;
}

@Injectable()
export class ShoppingSuggestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly domain: GroupDomainService,
  ) {}

  async preview(context: RequestContext, dto: ShoppingSuggestionDto) {
    await this.domain.assertMember(context);
    const from = this.date(dto.from);
    const to = this.date(dto.to);
    if (from > to) throw new BadRequestException('from must not be after to');

    const plans = await this.prisma.mealPlan.findMany({
      where: {
        groupId: context.groupId,
        plannedDate: { gte: from, lte: to },
        status: MealPlanStatus.PLANNED,
      },
      include: {
        items: {
          include: {
            food: true,
            unit: true,
            recipe: {
              include: { ingredients: { include: { food: true, unit: true } } },
            },
          },
        },
      },
      orderBy: { plannedDate: 'asc' },
    });

    const warnings: string[] = [];
    const demands: Demand[] = [];
    for (const plan of plans) {
      for (const item of plan.items) {
        if (item.foodId) {
          if (
            !item.quantity ||
            (Boolean(item.unitId) === Boolean(item.customUnit)) ||
            (item.unitId !== null && !item.unit)
          ) {
            warnings.push(
              `Meal item ${item.id} (${item.food?.name ?? item.foodId}) is missing quantity/unit and was not included`,
            );
            continue;
          }
          demands.push({
            date: plan.plannedDate,
            foodId: item.foodId,
            foodName: item.food?.name ?? item.foodId,
            unitId: item.unitId,
            customUnit: item.customUnit,
            unitName: item.unit?.abbreviation ?? item.customUnit!,
            quantity: item.quantity,
          });
          continue;
        }
        if (!item.recipe) continue;
        let factor = new Decimal(1);
        if (item.servings != null) {
          if (item.recipe.servings == null) {
            warnings.push(
              `Recipe ${item.recipe.name} has no base servings; its ingredients were not included`,
            );
            continue;
          }
          factor = item.servings.div(item.recipe.servings);
        }
        for (const ingredient of item.recipe.ingredients) {
          demands.push({
            date: plan.plannedDate,
            foodId: ingredient.foodId,
            foodName: ingredient.food.name,
            unitId: ingredient.unitId,
            customUnit: ingredient.customUnit,
            unitName: ingredient.unit?.abbreviation ?? ingredient.customUnit!,
            quantity: ingredient.quantity.mul(factor),
          });
        }
      }
    }

    const fridge = await this.prisma.fridgeItem.findMany({
      where: {
        groupId: context.groupId,
        quantity: { gt: 0 },
        OR: [{ expiryDate: null }, { expiryDate: { gte: from } }],
      },
      select: {
        foodId: true,
        unitId: true,
        customUnit: true,
        quantity: true,
        expiryDate: true,
      },
      orderBy: [{ expiryDate: 'asc' }, { addedAt: 'asc' }],
    });
    const lots = new Map<string, StockLot[]>();
    for (const stock of fridge) {
      const key = this.key(stock.foodId, stock.unitId, stock.customUnit);
      const values = lots.get(key) ?? [];
      values.push({ expiryDate: stock.expiryDate, quantity: stock.quantity });
      lots.set(key, values);
    }

    demands.sort((a, b) => a.date.getTime() - b.date.getTime());
    const result = new Map<
      string,
      {
        foodId: string;
        foodName: string;
        unitId: string | null;
        customUnit: string | null;
        unit: string;
        required: Decimal;
        availableUsed: Decimal;
        missing: Decimal;
      }
    >();
    for (const demand of demands) {
      const key = this.key(demand.foodId, demand.unitId, demand.customUnit);
      const entry = result.get(key) ?? {
        foodId: demand.foodId,
        foodName: demand.foodName,
        unitId: demand.unitId,
        customUnit: demand.customUnit,
        unit: demand.unitName,
        required: new Decimal(0),
        availableUsed: new Decimal(0),
        missing: new Decimal(0),
      };
      entry.required = entry.required.add(demand.quantity);
      let remaining = demand.quantity;
      for (const lot of lots.get(key) ?? []) {
        if (remaining.lte(0)) break;
        if (
          lot.quantity.lte(0) ||
          (lot.expiryDate && lot.expiryDate < demand.date)
        )
          continue;
        const used = Decimal.min(lot.quantity, remaining);
        lot.quantity = lot.quantity.sub(used);
        remaining = remaining.sub(used);
        entry.availableUsed = entry.availableUsed.add(used);
      }
      entry.missing = entry.missing.add(remaining);
      result.set(key, entry);
    }

    return {
      period: { from: dto.from, to: dto.to },
      suggestions: [...result.values()]
        .filter((item) => item.missing.gt(0))
        .map((item) => ({
          ...item,
          required: item.required.toFixed(3),
          availableUsed: item.availableUsed.toFixed(3),
          missing: item.missing.toFixed(3),
        })),
      warnings,
      policy: {
        mutation:
          'preview-only; user confirmation is required before creating or updating a shopping list',
        units:
          'inventory is matched only by identical foodId and unit selection; no implicit conversion',
        expiry:
          'a stock lot is usable only when it has no expiry date or expires on/after the meal date',
      },
    };
  }

  private key(
    foodId: string,
    unitId: string | null,
    customUnit: string | null,
  ) {
    return `${foodId}:${unitId ?? ''}:${customUnit ?? ''}`;
  }

  private date(value: string) {
    return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  }
}

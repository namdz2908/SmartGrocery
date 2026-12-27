import { BadRequestException, Injectable } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/client';
import { GroupDomainService } from '../common/domain/group-domain.service';
import type { RequestContext } from '../common/dto/pagination.dto';
import { PrismaService } from '../database/prisma.service';
import { MealSuggestionDto } from './dto/meal-plan.dto';

interface Stock {
  total: Decimal;
  expiringSoon: Decimal;
}

interface CodedOption {
  code: string;
  displayName: string;
}

function normalizeCode(code: string): string {
  return code.trim().toLowerCase();
}

function uniqueOptionsByCode<T extends CodedOption>(options: T[]): T[] {
  const unique = new Map<string, T>();
  for (const option of options) {
    const key = normalizeCode(option.code);
    const current = unique.get(key);
    if (
      !current ||
      (current.code !== current.code.toUpperCase() &&
        option.code === option.code.toUpperCase())
    ) {
      unique.set(key, option);
    }
  }
  return [...unique.values()].sort((a, b) =>
    a.displayName.localeCompare(b.displayName),
  );
}

@Injectable()
export class MealSuggestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly domain: GroupDomainService,
  ) {}

  async dietaryTags() {
    const options = await this.prisma.dietaryTag.findMany({
      orderBy: { displayName: 'asc' },
      select: { id: true, code: true, displayName: true },
    });
    return uniqueOptionsByCode(options);
  }

  async allergens() {
    const options = await this.prisma.allergen.findMany({
      orderBy: { displayName: 'asc' },
      select: { id: true, code: true, displayName: true },
    });
    return uniqueOptionsByCode(options);
  }

  async preview(context: RequestContext, dto: MealSuggestionDto) {
    await this.domain.assertMember(context);
    const requestedServings = dto.servings
      ? new Decimal(dto.servings)
      : undefined;
    if (requestedServings?.lte(0)) {
      throw new BadRequestException('Servings must be positive');
    }

    let dietaryTagIds = dto.dietaryTagIds;
    let allergenIds = dto.allergenIds;
    if (!dietaryTagIds || !allergenIds) {
      const preferenceClient = this.prisma as typeof this.prisma & {
        userDietaryPreference?: {
          findMany: (args: unknown) => Promise<Array<{ dietaryTagId: string }>>;
        };
        userAllergenAvoidance?: {
          findMany: (args: unknown) => Promise<Array<{ allergenId: string }>>;
        };
      };
      const preferences = preferenceClient.userDietaryPreference
        ? await preferenceClient.userDietaryPreference.findMany({
            where: { userId: context.userId },
            select: { dietaryTagId: true },
          })
        : [];
      const avoidances = preferenceClient.userAllergenAvoidance
        ? await preferenceClient.userAllergenAvoidance.findMany({
            where: { userId: context.userId },
            select: { allergenId: true },
          })
        : [];
      dietaryTagIds ??= preferences.map((item) => item.dietaryTagId);
      allergenIds ??= avoidances.map((item) => item.allergenId);
    }
    dietaryTagIds ??= [];
    allergenIds ??= [];

    const [selectedTags, selectedAllergens] = await Promise.all([
      dietaryTagIds.length > 0
        ? this.prisma.dietaryTag.findMany({
            where: { id: { in: dietaryTagIds } },
            select: { id: true, code: true },
          })
        : [],
      allergenIds.length > 0
        ? this.prisma.allergen.findMany({
            where: { id: { in: allergenIds } },
            select: { id: true, code: true },
          })
        : [],
    ]);
    const selectedTagCodes = new Set(
      selectedTags.map((tag) => normalizeCode(tag.code)),
    );
    const selectedAllergenCodes = new Set(
      selectedAllergens.map((allergen) => normalizeCode(allergen.code)),
    );
    const hasUnknownTagIds =
      selectedTags.length !== new Set(dietaryTagIds).size;

    const today = this.startOfUtcDay(new Date());
    const soon = new Date(today);
    soon.setUTCDate(soon.getUTCDate() + 3);
    const [recipes, fridge] = await Promise.all([
      this.prisma.recipe.findMany({
        where: {
          OR: [{ groupId: null }, { groupId: context.groupId }],
          ingredients: { some: {} },
        },
        include: {
          ingredients: {
            include: {
              food: {
                include: {
                  allergens: { include: { allergen: true } },
                  dietaryTags: { include: { dietaryTag: true } },
                  nutrition: true,
                },
              },
              unit: true,
            },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          },
          dietaryTags: { include: { dietaryTag: true } },
        },
      }),
      this.prisma.fridgeItem.findMany({
        where: {
          groupId: context.groupId,
          quantity: { gt: 0 },
          OR: [{ expiryDate: null }, { expiryDate: { gte: today } }],
        },
        select: {
          foodId: true,
          unitId: true,
          customUnit: true,
          quantity: true,
          expiryDate: true,
        },
      }),
    ]);

    const stock = new Map<string, Stock>();
    for (const lot of fridge) {
      const key = this.key(lot.foodId, lot.unitId, lot.customUnit);
      const current = stock.get(key) ?? {
        total: new Decimal(0),
        expiringSoon: new Decimal(0),
      };
      current.total = current.total.add(lot.quantity);
      if (lot.expiryDate && lot.expiryDate <= soon) {
        current.expiringSoon = current.expiringSoon.add(lot.quantity);
      }
      stock.set(key, current);
    }

    const eligibleRecipes = recipes.filter((recipe) => {
      const recipeTags = new Set(
        (recipe.dietaryTags ?? []).map((item) =>
          normalizeCode(item.dietaryTag.code),
        ),
      );
      if (
        dietaryTagIds.length > 0 &&
        (hasUnknownTagIds ||
          ![...selectedTagCodes].every((tagCode) => recipeTags.has(tagCode)))
      ) {
        return false;
      }
      if (selectedAllergenCodes.size === 0) return true;
      return !recipe.ingredients.some((ingredient) =>
        (ingredient.food?.allergens ?? []).some((item) =>
          selectedAllergenCodes.has(normalizeCode(item.allergen.code)),
        ),
      );
    });

    const suggestions = eligibleRecipes.map((recipe) => {
      let factor = new Decimal(1);
      const warnings: string[] = [];
      if (requestedServings != null) {
        if (recipe.servings == null || recipe.servings.lte(0)) {
          warnings.push('Recipe has no base servings; quantities are unscaled');
        } else {
          factor = requestedServings.div(recipe.servings);
        }
      }

      let coverageSum = new Decimal(0);
      let expiringPriority = new Decimal(0);
      const ingredients = recipe.ingredients.map((ingredient) => {
        const required = ingredient.quantity.mul(factor);
        const available = stock.get(
          this.key(ingredient.foodId, ingredient.unitId, ingredient.customUnit),
        ) ?? { total: new Decimal(0), expiringSoon: new Decimal(0) };
        const usable = Decimal.min(available.total, required);
        const missing = required.sub(usable);
        coverageSum = coverageSum.add(usable.div(required));
        expiringPriority = expiringPriority.add(
          Decimal.min(available.expiringSoon, required).div(required),
        );
        return {
          foodId: ingredient.foodId,
          foodName: ingredient.food.name,
          unitId: ingredient.unitId,
          customUnit: ingredient.customUnit,
          unit: ingredient.unit?.abbreviation ?? ingredient.customUnit!,
          required: required.toFixed(3),
          available: available.total.toFixed(3),
          missing: missing.toFixed(3),
        };
      });
      const coverage = coverageSum.div(recipe.ingredients.length).mul(100);
      return {
        recipeId: recipe.id,
        recipeName: recipe.name,
        scope: recipe.groupId == null ? 'COMMON' : 'GROUP',
        requestedServings: requestedServings?.toFixed(2) ?? null,
        coveragePercent: coverage.toDecimalPlaces(1).toNumber(),
        canCookNow: ingredients.every((item) =>
          new Decimal(item.missing).eq(0),
        ),
        expiringSoonScore: expiringPriority.toDecimalPlaces(3).toNumber(),
        ingredients,
        warnings,
      };
    });

    suggestions.sort(
      (a, b) =>
        Number(b.canCookNow) - Number(a.canCookNow) ||
        b.coveragePercent - a.coveragePercent ||
        b.expiringSoonScore - a.expiringSoonScore ||
        a.recipeName.localeCompare(b.recipeName),
    );

    return {
      suggestions: suggestions.slice(0, dto.maxResults ?? 10),
      dietary: {
        appliedTagIds: dietaryTagIds,
        excludedAllergenIds: allergenIds,
        source:
          dto.dietaryTagIds || dto.allergenIds ? 'REQUEST' : 'USER_PREFERENCES',
        matchedRecipeCount: eligibleRecipes.length,
      },
      policy: {
        mutation: 'preview-only; inventory is not changed',
        units:
          'ingredients match inventory only when food and unit selection are identical',
        expiry:
          'expired lots are ignored; lots expiring within three days are used as a ranking signal',
        dietaryPreferences:
          'recipe dietary tags and ingredient allergens are filtered using request values or saved user preferences',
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

  private startOfUtcDay(value: Date): Date {
    return new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
    );
  }
}

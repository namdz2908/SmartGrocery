import { Decimal } from '@prisma/client/runtime/client';
import { MealSuggestionsService } from './meal-suggestions.service';

jest.mock('../database/prisma.service', () => ({ PrismaService: class {} }));

describe('MealSuggestionsService', () => {
  it('ranks recipes using only unexpired stock in the exact same unit', async () => {
    const prisma = {
      recipe: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'recipe-a',
            name: 'Carrot soup',
            groupId: null,
            servings: new Decimal(2),
            ingredients: [
              {
                id: 'ingredient-a',
                foodId: 'carrot',
                unitId: 'gram',
                quantity: new Decimal(100),
                food: { name: 'Carrot' },
                unit: { abbreviation: 'g' },
              },
            ],
          },
        ]),
      },
      fridgeItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            foodId: 'carrot',
            unitId: 'gram',
            quantity: new Decimal(100),
            expiryDate: null,
          },
          {
            foodId: 'carrot',
            unitId: 'kilogram',
            quantity: new Decimal(10),
            expiryDate: null,
          },
        ]),
      },
    };
    const service = new MealSuggestionsService(
      prisma as never,
      { assertMember: jest.fn() } as never,
    );

    const result = await service.preview(
      { userId: 'user-a', groupId: 'group-a' },
      { servings: '4', maxResults: 10 },
    );

    expect(result.suggestions[0]).toEqual(
      expect.objectContaining({
        recipeId: 'recipe-a',
        coveragePercent: 50,
        canCookNow: false,
      }),
    );
    expect(result.suggestions[0].ingredients[0]).toEqual(
      expect.objectContaining({
        required: '200.000',
        available: '100.000',
        missing: '100.000',
      }),
    );
  });

  it('filters recipes by dietary tags and excluded allergens', async () => {
    const prisma = {
      recipe: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'recipe-safe',
            name: 'Safe soup',
            groupId: null,
            servings: new Decimal(2),
            dietaryTags: [{ dietaryTagId: 'vegan' }],
            ingredients: [
              {
                foodId: 'carrot',
                unitId: 'gram',
                quantity: new Decimal(100),
                food: {
                  name: 'Carrot',
                  allergens: [],
                },
                unit: { abbreviation: 'g' },
              },
            ],
          },
          {
            id: 'recipe-risk',
            name: 'Peanut soup',
            groupId: null,
            servings: new Decimal(2),
            dietaryTags: [{ dietaryTagId: 'vegan' }],
            ingredients: [
              {
                foodId: 'peanut',
                unitId: 'gram',
                quantity: new Decimal(100),
                food: {
                  name: 'Peanut',
                  allergens: [{ allergenId: 'peanut' }],
                },
                unit: { abbreviation: 'g' },
              },
            ],
          },
        ]),
      },
      fridgeItem: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const service = new MealSuggestionsService(
      prisma as never,
      { assertMember: jest.fn() } as never,
    );

    const result = await service.preview(
      { userId: 'user-a', groupId: 'group-a' },
      {
        maxResults: 10,
        dietaryTagIds: ['vegan'],
        allergenIds: ['peanut'],
      },
    );

    expect(result.suggestions.map((item) => item.recipeId)).toEqual([
      'recipe-safe',
    ]);
    expect(result.dietary).toEqual(
      expect.objectContaining({
        appliedTagIds: ['vegan'],
        excludedAllergenIds: ['peanut'],
        matchedRecipeCount: 1,
      }),
    );
  });
});

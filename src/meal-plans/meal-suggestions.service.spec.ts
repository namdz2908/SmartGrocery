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
            dietaryTags: [
              { dietaryTagId: 'tag-upper', dietaryTag: { code: 'VEGAN' } },
            ],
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
            dietaryTags: [
              { dietaryTagId: 'tag-upper', dietaryTag: { code: 'VEGAN' } },
            ],
            ingredients: [
              {
                foodId: 'peanut',
                unitId: 'gram',
                quantity: new Decimal(100),
                food: {
                  name: 'Peanut',
                  allergens: [
                    {
                      allergenId: 'allergen-upper',
                      allergen: { code: 'PEANUT' },
                    },
                  ],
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
      dietaryTag: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'tag-lower', code: 'vegan' }]),
      },
      allergen: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'allergen-lower', code: 'peanut' }]),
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
        dietaryTagIds: ['tag-lower'],
        allergenIds: ['allergen-lower'],
      },
    );

    expect(result.suggestions.map((item) => item.recipeId)).toEqual([
      'recipe-safe',
    ]);
    expect(result.dietary).toEqual(
      expect.objectContaining({
        appliedTagIds: ['tag-lower'],
        excludedAllergenIds: ['allergen-lower'],
        matchedRecipeCount: 1,
      }),
    );
  });

  it('returns one option per case-insensitive code and prefers the uppercase record', async () => {
    const prisma = {
      dietaryTag: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'tag-lower', code: 'vegan', displayName: 'Thuần chay' },
          { id: 'tag-upper', code: 'VEGAN', displayName: 'Thu?n chay' },
          { id: 'balanced', code: 'BALANCED', displayName: 'C?n b?ng' },
        ]),
      },
      allergen: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'allergen-lower', code: 'peanut', displayName: 'Đậu phộng' },
          { id: 'allergen-upper', code: 'PEANUT', displayName: '??u ph?ng' },
        ]),
      },
    };
    const service = new MealSuggestionsService(
      prisma as never,
      { assertMember: jest.fn() } as never,
    );

    const [tags, allergens] = await Promise.all([
      service.dietaryTags(),
      service.allergens(),
    ]);

    expect(tags).toEqual([
      { id: 'balanced', code: 'BALANCED', displayName: 'C?n b?ng' },
      { id: 'tag-upper', code: 'VEGAN', displayName: 'Thu?n chay' },
    ]);
    expect(allergens).toEqual([
      {
        id: 'allergen-upper',
        code: 'PEANUT',
        displayName: '??u ph?ng',
      },
    ]);
  });
});

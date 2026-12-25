import { Decimal } from '@prisma/client/runtime/client';
import { ShoppingSuggestionsService } from './shopping-suggestions.service';

jest.mock('../database/prisma.service', () => ({ PrismaService: class {} }));

describe('ShoppingSuggestionsService', () => {
  it('scales ingredients, uses only same-unit unexpired stock, and returns the shortage', async () => {
    const prisma = {
      mealPlan: {
        findMany: jest.fn().mockResolvedValue([
          {
            plannedDate: new Date('2026-12-10T00:00:00.000Z'),
            items: [
              {
                id: 'item-a',
                foodId: null,
                servings: new Decimal(4),
                recipe: {
                  name: 'Soup',
                  servings: new Decimal(2),
                  ingredients: [
                    {
                      foodId: 'carrot',
                      unitId: 'gram',
                      quantity: new Decimal(100),
                      food: { name: 'Carrot' },
                      unit: { abbreviation: 'g' },
                    },
                  ],
                },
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
            quantity: new Decimal(50),
            expiryDate: new Date('2026-12-10T00:00:00.000Z'),
          },
          {
            foodId: 'carrot',
            unitId: 'kilogram',
            quantity: new Decimal(10),
            expiryDate: null,
          },
          {
            foodId: 'carrot',
            unitId: 'gram',
            quantity: new Decimal(80),
            expiryDate: new Date('2026-12-09T00:00:00.000Z'),
          },
        ]),
      },
    };
    const domain = { assertMember: jest.fn() };
    const service = new ShoppingSuggestionsService(
      prisma as never,
      domain as never,
    );

    const result = await service.preview(
      { userId: 'user-a', groupId: 'group-a' },
      { from: '2026-12-10', to: '2026-12-10' },
    );

    expect(result.suggestions).toEqual([
      expect.objectContaining({
        foodId: 'carrot',
        unitId: 'gram',
        required: '200.000',
        availableUsed: '50.000',
        missing: '150.000',
      }),
    ]);
  });

  it('includes an explicitly quantified direct-food meal item', async () => {
    const prisma = {
      mealPlan: {
        findMany: jest.fn().mockResolvedValue([
          {
            plannedDate: new Date(),
            items: [
              {
                id: 'direct',
                foodId: 'food-a',
                food: { name: 'Apple' },
                unitId: 'piece',
                unit: { abbreviation: 'pc' },
                quantity: new Decimal(2),
                recipe: null,
              },
            ],
          },
        ]),
      },
      fridgeItem: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new ShoppingSuggestionsService(
      prisma as never,
      { assertMember: jest.fn() } as never,
    );
    const result = await service.preview(
      { userId: 'u', groupId: 'g' },
      { from: '2026-12-10', to: '2026-12-10' },
    );
    expect(result.suggestions).toEqual([
      expect.objectContaining({
        foodId: 'food-a',
        unitId: 'piece',
        required: '2.000',
        missing: '2.000',
      }),
    ]);
    expect(result.warnings).toEqual([]);
  });
});

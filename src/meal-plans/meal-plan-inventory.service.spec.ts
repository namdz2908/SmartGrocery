import { ConflictException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/client';
import { MealPlanStatus } from '../../generated/prisma/enums';
import { MealPlanInventoryService } from './meal-plan-inventory.service';

jest.mock('../database/prisma.service', () => ({ PrismaService: class {} }));

describe('MealPlanInventoryService', () => {
  const context = { userId: 'user-a', groupId: 'group-a' };

  const plan = {
    id: 'plan-a',
    status: MealPlanStatus.PLANNED,
    items: [
      {
        foodId: null,
        unitId: null,
        quantity: null,
        servings: new Decimal(4),
        recipe: {
          name: 'Soup',
          servings: new Decimal(2),
          ingredients: [
            {
              foodId: 'carrot',
              unitId: 'gram',
              quantity: new Decimal(50),
            },
          ],
        },
      },
    ],
  };

  it('deducts earliest usable lots and writes inventory events atomically', async () => {
    const tx = {
      mealPlan: {
        findFirst: jest.fn().mockResolvedValue(plan),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          ...plan,
          status: MealPlanStatus.COMPLETED,
        }),
      },
      fridgeItem: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'lot-1', quantity: new Decimal(60) },
          { id: 'lot-2', quantity: new Decimal(50) },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      inventoryEvent: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((action: (client: typeof tx) => unknown) =>
        action(tx),
      ),
    };
    const service = new MealPlanInventoryService(
      prisma as never,
      { assertMember: jest.fn() } as never,
    );

    await expect(service.complete(context, 'plan-a')).resolves.toEqual(
      expect.objectContaining({ status: MealPlanStatus.COMPLETED }),
    );
    expect(tx.fridgeItem.updateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: { quantity: { decrement: new Decimal(60) } },
      }),
    );
    expect(tx.fridgeItem.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: { quantity: { decrement: new Decimal(40) } },
      }),
    );
    expect(tx.inventoryEvent.create).toHaveBeenCalledTimes(2);
    expect(tx.mealPlan.updateMany).toHaveBeenCalledTimes(1);
  });

  it('rejects insufficient stock before changing inventory or status', async () => {
    const tx = {
      mealPlan: {
        findFirst: jest.fn().mockResolvedValue(plan),
        updateMany: jest.fn(),
      },
      fridgeItem: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'lot-1', quantity: new Decimal(99) }]),
        updateMany: jest.fn(),
      },
      inventoryEvent: { create: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((action: (client: typeof tx) => unknown) =>
        action(tx),
      ),
    };
    const service = new MealPlanInventoryService(
      prisma as never,
      { assertMember: jest.fn() } as never,
    );

    await expect(service.complete(context, 'plan-a')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.fridgeItem.updateMany).not.toHaveBeenCalled();
    expect(tx.inventoryEvent.create).not.toHaveBeenCalled();
    expect(tx.mealPlan.updateMany).not.toHaveBeenCalled();
  });

  it('consumes only inventory with the same custom unit selection', async () => {
    const customPlan = {
      ...plan,
      items: [
        {
          foodId: 'carrot',
          unitId: null,
          customUnit: 'nắm',
          quantity: new Decimal(2),
          servings: null,
          recipe: null,
        },
      ],
    };
    const tx = {
      mealPlan: {
        findFirst: jest.fn().mockResolvedValue(customPlan),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue(customPlan),
      },
      fridgeItem: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'lot-custom', quantity: new Decimal(2) }]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      inventoryEvent: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((action: (client: typeof tx) => unknown) =>
        action(tx),
      ),
    };
    const service = new MealPlanInventoryService(
      prisma as never,
      { assertMember: jest.fn() } as never,
    );

    await service.complete(context, 'plan-a');

    expect(tx.fridgeItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          foodId: 'carrot',
          unitId: null,
          customUnit: 'nắm',
        }),
      }),
    );
  });
});

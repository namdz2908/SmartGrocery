import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/client';
import {
  ShoppingItemStatus,
  ShoppingListStatus,
} from '../../generated/prisma/enums';
import { ShoppingService } from './shopping.service';

jest.mock('../database/prisma.service', () => ({ PrismaService: class {} }));

describe('ShoppingService state transitions', () => {
  const context = { userId: 'user-a', groupId: 'group-a' };

  it('requires a leader to assign someone when creating a shopping list', async () => {
    const domain = {
      assertMember: jest.fn(),
      assertLeader: jest
        .fn()
        .mockRejectedValue(new ForbiddenException('Group leader required')),
      assertAssignee: jest.fn(),
    };
    const service = new ShoppingService({} as never, domain as never);

    await expect(
      service.create(context, {
        name: 'Weekly groceries',
        plannedDate: '2026-12-17',
        assignedToUserId: 'user-b',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(domain.assertLeader).toHaveBeenCalledWith(context);
    expect(domain.assertAssignee).not.toHaveBeenCalled();
  });

  it('allows a member to create a shopping list without assigning it', async () => {
    const created = { id: 'list-a', name: 'Weekly groceries' };
    const tx = {
      shoppingList: { create: jest.fn().mockResolvedValue(created) },
    };
    const prisma = {
      $transaction: jest.fn((action: (client: typeof tx) => unknown) =>
        action(tx),
      ),
    };
    const domain = {
      assertMember: jest.fn(),
      assertLeader: jest.fn(),
      assertAssignee: jest.fn(),
    };
    const service = new ShoppingService(prisma as never, domain as never);

    await expect(
      service.create(context, {
        name: 'Weekly groceries',
        plannedDate: '2026-12-17',
      }),
    ).resolves.toEqual(created);
    expect(domain.assertLeader).not.toHaveBeenCalled();
  });

  it('requires a leader to change a shopping list assignee', async () => {
    const domain = {
      assertLeader: jest
        .fn()
        .mockRejectedValue(new ForbiddenException('Group leader required')),
    };
    const service = new ShoppingService({} as never, domain as never);

    await expect(
      service.assign(context, 'list-a', { assignedToUserId: 'user-b' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(domain.assertLeader).toHaveBeenCalledWith(context);
  });

  it('does not complete a list with pending items', async () => {
    const tx = {
      shoppingList: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'list-a',
          status: ShoppingListStatus.OPEN,
          items: [{ status: ShoppingItemStatus.PENDING }],
        }),
        update: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn((action: (client: typeof tx) => unknown) =>
        action(tx),
      ),
    };
    const domain = { assertMember: jest.fn() };
    const service = new ShoppingService(prisma as never, domain as never);

    await expect(
      service.transition(context, 'list-a', {
        status: ShoppingListStatus.COMPLETED,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.shoppingList.update).not.toHaveBeenCalled();
  });

  it('allows completed lists to be archived', async () => {
    const updated = { id: 'list-a', status: ShoppingListStatus.ARCHIVED };
    const tx = {
      shoppingList: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'list-a',
          status: ShoppingListStatus.COMPLETED,
          items: [],
        }),
        update: jest.fn().mockResolvedValue(updated),
      },
    };
    const prisma = {
      $transaction: jest.fn((action: (client: typeof tx) => unknown) =>
        action(tx),
      ),
    };
    const service = new ShoppingService(
      prisma as never,
      { assertMember: jest.fn() } as never,
    );

    await expect(
      service.transition(context, 'list-a', {
        status: ShoppingListStatus.ARCHIVED,
      }),
    ).resolves.toEqual(updated);
  });

  it('rejects modifications to completed lists', async () => {
    const service = new ShoppingService({} as never, {} as never);
    jest
      .spyOn(service, 'findOne')
      .mockResolvedValue({ status: ShoppingListStatus.COMPLETED } as never);
    await expect(service.remove(context, 'list-a')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('does not allow a purchased item to be changed to zero quantity implicitly', async () => {
    const tx = {
      shoppingList: {
        findFirst: jest.fn().mockResolvedValue({ id: 'list-a' }),
      },
      shoppingListItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'item-a',
          foodId: 'food-a',
          productId: null,
          unitId: 'unit-a',
          quantityPlanned: new Decimal(2),
          quantityPurchased: new Decimal(2),
          status: ShoppingItemStatus.PURCHASED,
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((action: (client: typeof tx) => unknown) =>
        action(tx),
      ),
    };
    const domain = {
      assertFood: jest.fn(),
      assertUnit: jest.fn(),
      assertUnitSelection: jest.fn(),
      assertProduct: jest.fn(),
    };
    const service = new ShoppingService(prisma as never, domain as never);
    jest
      .spyOn(service, 'findOne')
      .mockResolvedValue({ status: ShoppingListStatus.OPEN } as never);

    await expect(
      service.updateItem(context, 'list-a', 'item-a', {
        quantityPurchased: '0',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('queues a notification when the whole list is assigned', async () => {
    const assigned = {
      id: 'list-a',
      name: 'Weekend market',
      status: ShoppingListStatus.OPEN,
      assignedToUserId: 'user-b',
      items: [],
    };
    const tx = {
      shoppingList: { update: jest.fn().mockResolvedValue(assigned) },
      notificationLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((action: (client: typeof tx) => unknown) =>
        action(tx),
      ),
    };
    const domain = {
      assertAssignee: jest.fn(),
      assertLeader: jest.fn(),
    };
    const service = new ShoppingService(prisma as never, domain as never);
    jest.spyOn(service, 'findOne').mockResolvedValue({
      ...assigned,
      assignedToUserId: null,
    } as never);

    await expect(
      service.assign(context, 'list-a', { assignedToUserId: 'user-b' }),
    ).resolves.toEqual(assigned);
    expect(domain.assertLeader).toHaveBeenCalledWith(context);
    expect(tx.notificationLog.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-b',
        groupId: 'group-a',
        notificationType: 'SHOPPING_LIST_ASSIGNED',
        title: 'Shopping list assigned',
        body: 'You were assigned to shopping list: Weekend market',
      },
    });
  });

  it('creates a budget preview and excludes items that exceed the remaining budget', async () => {
    const prisma = {
      shoppingList: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'list-a',
          currency: 'VND',
          items: [
            {
              id: 'item-a',
              foodId: 'food-a',
              food: { name: 'Rice' },
              productId: null,
              unitId: 'unit-a',
              unit: { abbreviation: 'kg' },
              quantityPlanned: new Decimal(2),
              estimatedUnitPrice: new Decimal(20),
            },
            {
              id: 'item-b',
              foodId: 'food-b',
              food: { name: 'Milk' },
              productId: null,
              unitId: 'unit-b',
              unit: { abbreviation: 'l' },
              quantityPlanned: new Decimal(2),
              estimatedUnitPrice: new Decimal(30),
            },
          ],
        }),
      },
      foodPriceObservation: {
        findFirst: jest.fn(),
      },
    };
    const service = new ShoppingService(prisma as never, {
      assertMember: jest.fn(),
    } as never);

    const result = await service.budgetPreview(context, 'list-a', {
      budgetAmount: '50',
      currency: 'VND',
    });

    expect(result.estimatedCost).toBe('40.00');
    expect(result.remaining).toBe('10.00');
    expect(result.included.map((item) => item.itemId)).toEqual(['item-a']);
    expect(result.excluded).toEqual([
      expect.objectContaining({
        itemId: 'item-b',
        reason: 'EXCEEDED_BUDGET',
      }),
    ]);
  });
});

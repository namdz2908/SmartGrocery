import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/client';
import {
  GroupMemberRole,
  InventoryEventType,
} from '../../generated/prisma/enums';
import { FridgeExpiryStatus } from './dto/fridge.dto';
import { FridgeService } from './fridge.service';

jest.mock('../database/prisma.service', () => ({ PrismaService: class {} }));

describe('FridgeService', () => {
  const context = { userId: 'user-1', groupId: 'group-1' };
  const domain = {
    assertMember: jest.fn(),
    assertFood: jest.fn(),
    assertUnit: jest.fn(),
    assertUnitSelection: jest.fn(),
    assertProduct: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('classifies expiryStatus accurately relative to today', () => {
    const service = new FridgeService({} as never, domain as never);
    const today = new Date('2026-12-12T00:00:00.000Z');

    expect(service.expiryStatus(null, today, 3)).toBe(
      FridgeExpiryStatus.NO_EXPIRY,
    );
    expect(
      service.expiryStatus(new Date('2026-12-11T00:00:00.000Z'), today, 3),
    ).toBe(FridgeExpiryStatus.EXPIRED);
    expect(
      service.expiryStatus(new Date('2026-12-12T00:00:00.000Z'), today, 3),
    ).toBe(FridgeExpiryStatus.EXPIRING);
    expect(
      service.expiryStatus(new Date('2026-12-15T00:00:00.000Z'), today, 3),
    ).toBe(FridgeExpiryStatus.EXPIRING);
    expect(
      service.expiryStatus(new Date('2026-12-16T00:00:00.000Z'), today, 3),
    ).toBe(FridgeExpiryStatus.FRESH);
  });

  it('rejects creating a lot with non-positive quantity', async () => {
    const service = new FridgeService({} as never, domain as never);

    await expect(
      service.create(context, {
        foodId: 'food-1',
        unitId: 'unit-1',
        quantity: '0',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('records ADJUSTED event with positive delta when quantity increases via update', async () => {
    const tx = {
      fridgeItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'lot-1',
          foodId: 'food-1',
          quantity: new Decimal('2'),
          expiryDate: null,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'lot-1',
          foodId: 'food-1',
          quantity: new Decimal('3.5'),
          expiryDate: null,
          food: {
            id: 'food-1',
            name: 'Sữa tươi',
            category: { id: 'c1', name: 'Sữa' },
          },
          unit: { id: 'u1', name: 'Hộp', abbreviation: 'hộp' },
          product: null,
          createdBy: { id: 'user-1', fullName: 'Minh' },
        }),
      },
      inventoryEvent: {
        create: jest.fn().mockResolvedValue({ id: 'evt-1' }),
      },
    };
    const prisma = {
      $transaction: jest.fn((action: (client: typeof tx) => unknown) =>
        action(tx),
      ),
    };

    const service = new FridgeService(prisma as never, domain as never);
    await service.update(context, 'lot-1', { quantity: '3.5' });

    const eventCalls = tx.inventoryEvent.create.mock.calls as Array<
      [{ data: Record<string, unknown> }]
    >;
    expect(eventCalls[0][0].data).toMatchObject({
      eventType: InventoryEventType.ADJUSTED,
      quantityDelta: new Decimal('1.5'),
      fridgeItemId: 'lot-1',
      foodId: 'food-1',
    });
  });

  it('records EXPIRED event when discarding an expired lot and DISCARDED for a fresh lot', async () => {
    const makeTx = (expiryDate: Date) => ({
      fridgeItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'lot-1',
          foodId: 'food-1',
          quantity: new Decimal('2'),
          expiryDate,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'lot-1',
          foodId: 'food-1',
          quantity: new Decimal('0'),
          expiryDate,
          food: {
            id: 'food-1',
            name: 'Sữa',
            category: { id: 'c1', name: 'Sữa' },
          },
          unit: { id: 'u1', name: 'Hộp', abbreviation: 'hộp' },
          product: null,
          createdBy: null,
        }),
      },
      inventoryEvent: { create: jest.fn() },
    });

    const expiredTx = makeTx(new Date('2020-01-01T00:00:00.000Z'));
    const expiredService = new FridgeService(
      {
        $transaction: jest.fn((fn: (client: typeof expiredTx) => unknown) =>
          fn(expiredTx),
        ),
      } as never,
      domain as never,
    );
    await expiredService.discard(context, 'lot-1', {});
    const expiredCalls = expiredTx.inventoryEvent.create.mock.calls as Array<
      [{ data: Record<string, unknown> }]
    >;
    expect(expiredCalls[0][0].data).toMatchObject({
      eventType: InventoryEventType.EXPIRED,
      quantityDelta: new Decimal('-2'),
    });

    const freshTx = makeTx(new Date('2099-01-01T00:00:00.000Z'));
    const freshService = new FridgeService(
      {
        $transaction: jest.fn((fn: (client: typeof freshTx) => unknown) =>
          fn(freshTx),
        ),
      } as never,
      domain as never,
    );
    await freshService.discard(context, 'lot-1', {
      quantity: '1',
      note: 'Hỏng',
    });
    const freshCalls = freshTx.inventoryEvent.create.mock.calls as Array<
      [{ data: Record<string, unknown> }]
    >;
    expect(freshCalls[0][0].data).toMatchObject({
      eventType: InventoryEventType.DISCARDED,
      quantityDelta: new Decimal('-1'),
      note: 'Hỏng',
    });
  });

  it('consumes multiple lots in FEFO order and records negative CONSUMED events', async () => {
    const tx = {
      fridgeItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'lot-soon',
            foodId: 'food-1',
            quantity: new Decimal('1.5'),
            expiryDate: new Date('2026-12-13T00:00:00.000Z'),
          },
          {
            id: 'lot-later',
            foodId: 'food-1',
            quantity: new Decimal('2'),
            expiryDate: new Date('2026-12-20T00:00:00.000Z'),
          },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      inventoryEvent: { create: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((action: (client: typeof tx) => unknown) =>
        action(tx),
      ),
    };

    const service = new FridgeService(prisma as never, domain as never);
    const result = await service.consumeByFood(context, {
      foodId: 'food-1',
      unitId: 'unit-1',
      quantity: '2.5',
      note: 'Nấu bữa tối',
    });

    expect(result.lots).toEqual([
      { fridgeItemId: 'lot-soon', quantity: new Decimal('1.5') },
      { fridgeItemId: 'lot-later', quantity: new Decimal('1') },
    ]);
    expect(tx.inventoryEvent.create).toHaveBeenCalledTimes(2);
    const calls = tx.inventoryEvent.create.mock.calls as Array<
      [{ data: Record<string, unknown> }]
    >;
    expect(calls[0][0].data).toMatchObject({
      fridgeItemId: 'lot-soon',
      eventType: InventoryEventType.CONSUMED,
      quantityDelta: new Decimal('-1.5'),
    });
    expect(calls[1][0].data).toMatchObject({
      fridgeItemId: 'lot-later',
      eventType: InventoryEventType.CONSUMED,
      quantityDelta: new Decimal('-1'),
    });
  });

  it('rejects consumeByFood with ConflictException if total usable stock is insufficient', async () => {
    const tx = {
      fridgeItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'lot-1',
            foodId: 'food-1',
            quantity: new Decimal('1'),
            expiryDate: null,
          },
        ]),
        updateMany: jest.fn(),
      },
      inventoryEvent: { create: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((action: (client: typeof tx) => unknown) =>
        action(tx),
      ),
    };

    const service = new FridgeService(prisma as never, domain as never);
    await expect(
      service.consumeByFood(context, {
        foodId: 'food-1',
        unitId: 'unit-1',
        quantity: '3',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.fridgeItem.updateMany).not.toHaveBeenCalled();
  });

  it('prevents non-creator MEMBER from deleting a lot, but allows LEADER', async () => {
    const prisma = {
      fridgeItem: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'lot-1', createdByUserId: 'other-user' }),
        delete: jest.fn(),
      },
      groupMember: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ role: GroupMemberRole.MEMBER }),
      },
    };
    const service = new FridgeService(prisma as never, domain as never);

    await expect(service.remove(context, 'lot-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.fridgeItem.delete).not.toHaveBeenCalled();

    prisma.groupMember.findUnique.mockResolvedValue({
      role: GroupMemberRole.LEADER,
    });
    await service.remove(context, 'lot-1');
    expect(prisma.fridgeItem.delete).toHaveBeenCalledWith({
      where: { id: 'lot-1' },
    });
  });
});

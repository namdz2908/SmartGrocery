import { BadRequestException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/client';
import { InventoryEventType } from '../../generated/prisma/enums';
import { InventoryEventsService } from './inventory-events.service';

jest.mock('../database/prisma.service', () => ({ PrismaService: class {} }));

describe('InventoryEventsService', () => {
  const context = { userId: 'user-1', groupId: 'group-1' };
  const domain = { assertMember: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('aggregates consumption and waste totals per food and event type', async () => {
    const prisma = {
      inventoryEvent: {
        groupBy: jest.fn().mockResolvedValue([
          {
            foodId: 'food-1',
            eventType: InventoryEventType.CONSUMED,
            _sum: { quantityDelta: new Decimal('-4.5') },
            _count: { _all: 3 },
          },
          {
            foodId: 'food-1',
            eventType: InventoryEventType.EXPIRED,
            _sum: { quantityDelta: new Decimal('-1') },
            _count: { _all: 1 },
          },
          {
            foodId: 'food-2',
            eventType: InventoryEventType.DISCARDED,
            _sum: { quantityDelta: new Decimal('-2') },
            _count: { _all: 1 },
          },
        ]),
      },
      food: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'food-1', name: 'Sữa tươi', defaultUnit: null, category: null },
          { id: 'food-2', name: 'Rau cải', defaultUnit: null, category: null },
        ]),
      },
    };

    const service = new InventoryEventsService(
      prisma as never,
      domain as never,
    );
    const result = await service.stats(context, {});

    expect(result.summary.consumed.totalQuantity).toEqual(new Decimal('4.5'));
    expect(result.summary.expired.totalQuantity).toEqual(new Decimal('1'));
    expect(result.summary.discarded.totalQuantity).toEqual(new Decimal('2'));
    expect(result.byFood).toHaveLength(2);
    expect(result.byFood[0].consumed).toEqual(new Decimal('4.5'));
    expect(result.byFood[0].expired).toEqual(new Decimal('1'));
  });

  it('rejects inverted date range (from > to)', async () => {
    const service = new InventoryEventsService({} as never, domain as never);

    await expect(
      service.stats(context, {
        from: '2026-12-20T00:00:00.000Z',
        to: '2026-12-10T00:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

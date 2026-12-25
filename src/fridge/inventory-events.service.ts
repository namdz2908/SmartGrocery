import { BadRequestException, Injectable } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/client';
import type { Prisma } from '../../generated/prisma/client';
import { InventoryEventType } from '../../generated/prisma/enums';
import { GroupDomainService } from '../common/domain/group-domain.service';
import type { RequestContext } from '../common/dto/pagination.dto';
import { PrismaService } from '../database/prisma.service';
import {
  InventoryEventQueryDto,
  InventoryStatsQueryDto,
} from './dto/fridge.dto';

const inventoryEventInclude = {
  food: {
    select: {
      id: true,
      name: true,
      category: { select: { id: true, name: true } },
    },
  },
  fridgeItem: {
    select: {
      id: true,
      expiryDate: true,
      storageLocation: true,
      customUnit: true,
      unit: { select: { id: true, name: true, abbreviation: true } },
    },
  },
  actor: { select: { id: true, fullName: true } },
} satisfies Prisma.InventoryEventInclude;

@Injectable()
export class InventoryEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly domain: GroupDomainService,
  ) {}

  async findAll(context: RequestContext, query: InventoryEventQueryDto) {
    await this.domain.assertMember(context);
    const occurredAt = this.buildTimeRange(query.from, query.to);

    const where: Prisma.InventoryEventWhereInput = {
      groupId: context.groupId,
      foodId: query.foodId,
      fridgeItemId: query.fridgeItemId,
      eventType: query.eventType,
      occurredAt,
    };

    const skip = (query.page - 1) * query.pageSize;
    const [data, total] = await this.prisma.$transaction([
      this.prisma.inventoryEvent.findMany({
        where,
        include: inventoryEventInclude,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize,
      }),
      this.prisma.inventoryEvent.count({ where }),
    ]);

    return {
      data,
      meta: { page: query.page, pageSize: query.pageSize, total },
    };
  }

  /**
   * Thống kê tổng lượng đã dùng / bỏ / hết hạn / điều chỉnh theo từng món
   * trong khoảng thời gian, phục vụ màn hình báo cáo tiêu thụ & lãng phí.
   */
  async stats(context: RequestContext, query: InventoryStatsQueryDto) {
    await this.domain.assertMember(context);
    const occurredAt = this.buildTimeRange(query.from, query.to);

    const where: Prisma.InventoryEventWhereInput = {
      groupId: context.groupId,
      occurredAt,
    };

    const grouped = await this.prisma.inventoryEvent.groupBy({
      by: ['foodId', 'eventType'],
      where,
      _sum: { quantityDelta: true },
      _count: { _all: true },
    });

    const foodIds = [...new Set(grouped.map((row) => row.foodId))];
    const foods =
      foodIds.length > 0
        ? await this.prisma.food.findMany({
            where: { id: { in: foodIds } },
            select: {
              id: true,
              name: true,
              defaultUnit: {
                select: { id: true, name: true, abbreviation: true },
              },
              category: { select: { id: true, name: true } },
            },
          })
        : [];
    const foodById = new Map(foods.map((food) => [food.id, food]));

    const totalsByType: Record<
      InventoryEventType,
      { eventCount: number; totalQuantity: Decimal }
    > = {
      [InventoryEventType.CONSUMED]: {
        eventCount: 0,
        totalQuantity: new Decimal(0),
      },
      [InventoryEventType.DISCARDED]: {
        eventCount: 0,
        totalQuantity: new Decimal(0),
      },
      [InventoryEventType.EXPIRED]: {
        eventCount: 0,
        totalQuantity: new Decimal(0),
      },
      [InventoryEventType.ADJUSTED]: {
        eventCount: 0,
        totalQuantity: new Decimal(0),
      },
    };

    const byFoodMap = new Map<
      string,
      {
        food: ReturnType<typeof foodById.get> | { id: string };
        consumed: Decimal;
        discarded: Decimal;
        expired: Decimal;
        adjustedNet: Decimal;
        eventCount: number;
      }
    >();

    for (const row of grouped) {
      const rawSum = row._sum.quantityDelta ?? new Decimal(0);
      const absOrNet =
        row.eventType === InventoryEventType.ADJUSTED ? rawSum : rawSum.abs();

      totalsByType[row.eventType].eventCount += row._count._all;
      totalsByType[row.eventType].totalQuantity =
        totalsByType[row.eventType].totalQuantity.add(absOrNet);

      let entry = byFoodMap.get(row.foodId);
      if (!entry) {
        entry = {
          food: foodById.get(row.foodId) ?? { id: row.foodId },
          consumed: new Decimal(0),
          discarded: new Decimal(0),
          expired: new Decimal(0),
          adjustedNet: new Decimal(0),
          eventCount: 0,
        };
        byFoodMap.set(row.foodId, entry);
      }

      entry.eventCount += row._count._all;
      switch (row.eventType) {
        case InventoryEventType.CONSUMED:
          entry.consumed = entry.consumed.add(absOrNet);
          break;
        case InventoryEventType.DISCARDED:
          entry.discarded = entry.discarded.add(absOrNet);
          break;
        case InventoryEventType.EXPIRED:
          entry.expired = entry.expired.add(absOrNet);
          break;
        case InventoryEventType.ADJUSTED:
          entry.adjustedNet = entry.adjustedNet.add(rawSum);
          break;
      }
    }

    return {
      range: {
        from: query.from ?? null,
        to: query.to ?? null,
      },
      summary: {
        consumed: totalsByType[InventoryEventType.CONSUMED],
        discarded: totalsByType[InventoryEventType.DISCARDED],
        expired: totalsByType[InventoryEventType.EXPIRED],
        adjusted: totalsByType[InventoryEventType.ADJUSTED],
      },
      byFood: [...byFoodMap.values()].sort(
        (a, b) => b.eventCount - a.eventCount,
      ),
    };
  }

  private buildTimeRange(
    from?: string,
    to?: string,
  ): Prisma.DateTimeFilter | undefined {
    if (!from && !to) return undefined;
    const fromDate = from ? new Date(from) : undefined;
    const toDate = to ? new Date(to) : undefined;
    if (fromDate && Number.isNaN(fromDate.getTime())) {
      throw new BadRequestException('Giá trị from không hợp lệ');
    }
    if (toDate && Number.isNaN(toDate.getTime())) {
      throw new BadRequestException('Giá trị to không hợp lệ');
    }
    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException('from phải nhỏ hơn hoặc bằng to');
    }
    return {
      gte: fromDate,
      lte: toDate,
    };
  }
}

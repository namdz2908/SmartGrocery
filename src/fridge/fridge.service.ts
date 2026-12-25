import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/client';
import type { Prisma } from '../../generated/prisma/client';
import {
  GroupMemberRole,
  InventoryEventType,
} from '../../generated/prisma/enums';
import { GroupDomainService } from '../common/domain/group-domain.service';
import type { RequestContext } from '../common/dto/pagination.dto';
import {
  addDays,
  diffInDays,
  parseDateOnly,
  todayInTimeZone,
} from '../common/utils/date.util';
import { PrismaService } from '../database/prisma.service';
import {
  BulkCreateFridgeItemsDto,
  ConsumeByFoodDto,
  ConsumeFridgeItemDto,
  CreateFridgeItemDto,
  DiscardFridgeItemDto,
  FridgeExpiryStatus,
  FridgeItemQueryDto,
  UpdateFridgeItemDto,
} from './dto/fridge.dto';

export const DEFAULT_EXPIRING_DAYS = 3;

export const fridgeItemInclude = {
  food: {
    select: {
      id: true,
      name: true,
      category: { select: { id: true, name: true } },
    },
  },
  unit: { select: { id: true, name: true, abbreviation: true } },
  product: {
    select: { id: true, barcode: true, brand: true, packageQuantity: true },
  },
  createdBy: { select: { id: true, fullName: true } },
} satisfies Prisma.FridgeItemInclude;

type FridgeItemWithRelations = Prisma.FridgeItemGetPayload<{
  include: typeof fridgeItemInclude;
}>;

type LotSnapshot = { id: string; quantity: Decimal; expiryDate: Date | null };

@Injectable()
export class FridgeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly domain: GroupDomainService,
  ) {}

  // ---------------------------------------------------------------- queries

  async findAll(context: RequestContext, query: FridgeItemQueryDto) {
    await this.domain.assertMember(context);
    const today = this.today();
    const expiringDays = query.expiringWithinDays ?? DEFAULT_EXPIRING_DAYS;

    const where: Prisma.FridgeItemWhereInput = {
      groupId: context.groupId,
      foodId: query.foodId,
      storageLocation: query.storageLocation
        ? { equals: query.storageLocation, mode: 'insensitive' }
        : undefined,
      quantity: query.includeEmpty ? undefined : { gt: 0 },
      food:
        query.categoryId || query.search
          ? {
              categoryId: query.categoryId,
              name: query.search
                ? { contains: query.search, mode: 'insensitive' }
                : undefined,
            }
          : undefined,
      ...this.expiryFilter(query.status, today, expiringDays),
    };

    const sortBy = query.sortBy ?? 'expiryDate';
    const sortOrder = query.sortOrder ?? 'asc';
    const orderBy: Prisma.FridgeItemOrderByWithRelationInput[] =
      sortBy === 'expiryDate'
        ? [
            { expiryDate: { sort: sortOrder, nulls: 'last' } },
            { addedAt: 'asc' },
            { id: 'asc' },
          ]
        : [{ addedAt: sortOrder }, { id: 'asc' }];

    const skip = (query.page - 1) * query.pageSize;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.fridgeItem.findMany({
        where,
        include: fridgeItemInclude,
        orderBy,
        skip,
        take: query.pageSize,
      }),
      this.prisma.fridgeItem.count({ where }),
    ]);

    return {
      data: items.map((item) => this.present(item, today, expiringDays)),
      meta: { page: query.page, pageSize: query.pageSize, total },
    };
  }

  async findExpiring(context: RequestContext, days = DEFAULT_EXPIRING_DAYS) {
    await this.domain.assertMember(context);
    const today = this.today();
    const items = await this.prisma.fridgeItem.findMany({
      where: {
        groupId: context.groupId,
        quantity: { gt: 0 },
        expiryDate: { not: null, lte: addDays(today, days) },
      },
      include: fridgeItemInclude,
      orderBy: [{ expiryDate: 'asc' }, { addedAt: 'asc' }],
    });
    return {
      days,
      data: items.map((item) => this.present(item, today, days)),
    };
  }

  /** Gom các lô còn hàng theo (món, đơn vị). */
  async summary(context: RequestContext) {
    await this.domain.assertMember(context);
    const today = this.today();
    const groups = await this.prisma.fridgeItem.groupBy({
      by: ['foodId', 'unitId', 'customUnit'],
      where: { groupId: context.groupId, quantity: { gt: 0 } },
      _sum: { quantity: true },
      _count: { _all: true },
      _min: { expiryDate: true },
    });

    const [foods, units] = await Promise.all([
      this.prisma.food.findMany({
        where: { id: { in: [...new Set(groups.map((g) => g.foodId))] } },
        select: {
          id: true,
          name: true,
          category: { select: { id: true, name: true } },
        },
      }),
      this.prisma.unit.findMany({
        where: {
          id: {
            in: [
              ...new Set(
                groups.flatMap((group) => (group.unitId ? [group.unitId] : [])),
              ),
            ],
          },
        },
        select: { id: true, name: true, abbreviation: true },
      }),
    ]);
    const foodById = new Map(foods.map((food) => [food.id, food]));
    const unitById = new Map(units.map((unit) => [unit.id, unit]));

    return groups
      .map((group) => {
        const nearest = group._min.expiryDate;
        return {
          food: foodById.get(group.foodId) ?? { id: group.foodId },
          unit: group.unitId
            ? (unitById.get(group.unitId) ?? { id: group.unitId })
            : null,
          customUnit: group.customUnit,
          totalQuantity: group._sum.quantity ?? new Decimal(0),
          lotCount: group._count._all,
          nearestExpiryDate: nearest,
          daysUntilNearestExpiry: nearest ? diffInDays(today, nearest) : null,
          expiryStatus: this.expiryStatus(
            nearest,
            today,
            DEFAULT_EXPIRING_DAYS,
          ),
        };
      })
      .sort((a, b) => {
        const ax = a.nearestExpiryDate?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const bx = b.nearestExpiryDate?.getTime() ?? Number.MAX_SAFE_INTEGER;
        return ax - bx;
      });
  }

  async findOne(context: RequestContext, id: string) {
    await this.domain.assertMember(context);
    const item = await this.prisma.fridgeItem.findFirst({
      where: { id, groupId: context.groupId },
      include: {
        ...fridgeItemInclude,
        inventoryEvents: {
          orderBy: { occurredAt: 'desc' },
          take: 20,
          include: { actor: { select: { id: true, fullName: true } } },
        },
      },
    });
    if (!item) throw new NotFoundException('Không tìm thấy lô thực phẩm');
    const { inventoryEvents, ...lot } = item;
    return {
      ...this.present(lot, this.today(), DEFAULT_EXPIRING_DAYS),
      recentEvents: inventoryEvents,
    };
  }

  // -------------------------------------------------------------- mutations

  async create(context: RequestContext, dto: CreateFridgeItemDto) {
    await this.domain.assertMember(context);
    const data = await this.prepareCreate(context, dto);
    const item = await this.prisma.fridgeItem.create({
      data,
      include: fridgeItemInclude,
    });
    return this.present(item, this.today(), DEFAULT_EXPIRING_DAYS);
  }

  /** Nhập nhiều lô một lần, ví dụ sau khi đi chợ về. Tất cả hoặc không lô nào. */
  async createMany(context: RequestContext, dto: BulkCreateFridgeItemsDto) {
    await this.domain.assertMember(context);
    const rows: Prisma.FridgeItemUncheckedCreateInput[] = [];
    for (const item of dto.items) {
      rows.push(await this.prepareCreate(context, item));
    }
    const created = await this.prisma.$transaction(
      rows.map((data) =>
        this.prisma.fridgeItem.create({ data, include: fridgeItemInclude }),
      ),
    );
    const today = this.today();
    return {
      data: created.map((item) =>
        this.present(item, today, DEFAULT_EXPIRING_DAYS),
      ),
    };
  }

  async update(context: RequestContext, id: string, dto: UpdateFridgeItemDto) {
    await this.domain.assertMember(context);
    const hasChange = [
      dto.unitId,
      dto.customUnit,
      dto.quantity,
      dto.expiryDate,
      dto.storageLocation,
      dto.note,
    ].some((value) => value !== undefined);
    if (!hasChange) {
      throw new BadRequestException('Cần ít nhất một trường để cập nhật');
    }

    const item = await this.prisma.$transaction(async (tx) => {
      const lot = await this.requireLot(tx, context, id);
      const data: Prisma.FridgeItemUncheckedUpdateManyInput = {};
      if (dto.unitId !== undefined || dto.customUnit !== undefined) {
        const unitId = dto.unitId === undefined ? lot.unitId : dto.unitId;
        const customUnit =
          dto.customUnit === undefined ? lot.customUnit : dto.customUnit;
        await this.domain.assertUnitSelection(unitId, customUnit);
        data.unitId = unitId;
        data.customUnit = customUnit;
      }
      if (dto.expiryDate !== undefined) {
        data.expiryDate =
          dto.expiryDate === null ? null : this.parseDate(dto.expiryDate);
      }
      if (dto.storageLocation !== undefined) {
        data.storageLocation = dto.storageLocation || null;
      }
      if (dto.note !== undefined) data.note = dto.note || null;

      let delta = new Decimal(0);
      if (dto.quantity !== undefined) {
        const next = new Decimal(dto.quantity);
        delta = next.sub(lot.quantity);
        data.quantity = next;
      }

      // Điều kiện theo số lượng cũ để không ghi đè thay đổi đồng thời.
      const updated = await tx.fridgeItem.updateMany({
        where: { id, groupId: context.groupId, quantity: lot.quantity },
        data,
      });
      if (updated.count !== 1) {
        throw new ConflictException(
          'Lô thực phẩm vừa được cập nhật bởi người khác; vui lòng tải lại',
        );
      }
      if (!delta.isZero()) {
        await this.recordEvent(
          tx,
          context,
          lot,
          InventoryEventType.ADJUSTED,
          delta,
          'Điều chỉnh số lượng',
        );
      }
      return tx.fridgeItem.findUniqueOrThrow({
        where: { id },
        include: fridgeItemInclude,
      });
    });
    return this.present(item, this.today(), DEFAULT_EXPIRING_DAYS);
  }

  async consume(
    context: RequestContext,
    id: string,
    dto: ConsumeFridgeItemDto,
  ) {
    await this.domain.assertMember(context);
    const quantity = this.positive(dto.quantity);
    const item = await this.prisma.$transaction(async (tx) => {
      const lot = await this.requireLot(tx, context, id);
      await this.decrementLot(
        tx,
        context,
        lot,
        quantity,
        InventoryEventType.CONSUMED,
        dto.note,
      );
      return tx.fridgeItem.findUniqueOrThrow({
        where: { id },
        include: fridgeItemInclude,
      });
    });
    return this.present(item, this.today(), DEFAULT_EXPIRING_DAYS);
  }

  /**
   * Bỏ thực phẩm. Lô đã quá hạn được ghi là EXPIRED, ngược lại là DISCARDED,
   * để thống kê phân biệt "hỏng vì để quá hạn" với "bỏ vì lý do khác".
   */
  async discard(
    context: RequestContext,
    id: string,
    dto: DiscardFridgeItemDto,
  ) {
    await this.domain.assertMember(context);
    const today = this.today();
    const item = await this.prisma.$transaction(async (tx) => {
      const lot = await this.requireLot(tx, context, id);
      if (lot.quantity.lte(0)) {
        throw new BadRequestException('Lô thực phẩm đã hết');
      }
      const quantity =
        dto.quantity !== undefined ? this.positive(dto.quantity) : lot.quantity;
      const type =
        lot.expiryDate && lot.expiryDate < today
          ? InventoryEventType.EXPIRED
          : InventoryEventType.DISCARDED;
      await this.decrementLot(tx, context, lot, quantity, type, dto.note);
      return tx.fridgeItem.findUniqueOrThrow({
        where: { id },
        include: fridgeItemInclude,
      });
    });
    return this.present(item, today, DEFAULT_EXPIRING_DAYS);
  }

  /**
   * Dùng một lượng thực phẩm theo món, trừ dần theo FEFO (hết hạn trước dùng trước).
   * Bỏ qua lô đã quá hạn, khớp chính xác (foodId, unitId) - cùng quy tắc với
   * MealPlanInventoryService. Thiếu hàng thì không trừ gì (rollback toàn bộ).
   */
  async consumeByFood(context: RequestContext, dto: ConsumeByFoodDto) {
    await this.domain.assertMember(context);
    await this.domain.assertUnitSelection(dto.unitId, dto.customUnit);
    const demand = this.positive(dto.quantity);
    const today = this.today();

    const consumed = await this.runSerializable(async (tx) => {
      const lots = await tx.fridgeItem.findMany({
        where: {
          groupId: context.groupId,
          foodId: dto.foodId,
          unitId: dto.unitId,
          customUnit: dto.customUnit ?? null,
          quantity: { gt: 0 },
          OR: [{ expiryDate: null }, { expiryDate: { gte: today } }],
        },
        orderBy: [
          { expiryDate: { sort: 'asc', nulls: 'last' } },
          { addedAt: 'asc' },
        ],
        select: { id: true, foodId: true, quantity: true, expiryDate: true },
      });

      const available = lots.reduce(
        (sum, lot) => sum.add(lot.quantity),
        new Decimal(0),
      );
      if (available.lt(demand)) {
        throw new ConflictException(
          `Không đủ thực phẩm còn hạn: cần ${demand.toString()}, hiện có ${available.toString()}`,
        );
      }

      const result: Array<{ fridgeItemId: string; quantity: Decimal }> = [];
      let remaining = demand;
      for (const lot of lots) {
        if (remaining.lte(0)) break;
        const take = Decimal.min(lot.quantity, remaining);
        await this.decrementLot(
          tx,
          context,
          lot,
          take,
          InventoryEventType.CONSUMED,
          dto.note,
        );
        result.push({ fridgeItemId: lot.id, quantity: take });
        remaining = remaining.sub(take);
      }
      return result;
    });

    return {
      foodId: dto.foodId,
      unitId: dto.unitId,
      customUnit: dto.customUnit,
      consumedQuantity: demand,
      lots: consumed,
    };
  }

  /** Xóa lô nhập sai. Chỉ người tạo lô hoặc trưởng nhóm. Lịch sử vẫn được giữ. */
  async remove(context: RequestContext, id: string) {
    await this.domain.assertMember(context);
    const lot = await this.prisma.fridgeItem.findFirst({
      where: { id, groupId: context.groupId },
      select: { id: true, createdByUserId: true },
    });
    if (!lot) throw new NotFoundException('Không tìm thấy lô thực phẩm');

    if (lot.createdByUserId !== context.userId) {
      const membership = await this.prisma.groupMember.findUnique({
        where: {
          groupId_userId: { groupId: context.groupId, userId: context.userId },
        },
        select: { role: true },
      });
      if (membership?.role !== GroupMemberRole.LEADER) {
        throw new ForbiddenException(
          'Chỉ người thêm lô hoặc trưởng nhóm mới được xóa',
        );
      }
    }

    await this.prisma.fridgeItem.delete({ where: { id } });
    return { message: 'Đã xóa lô thực phẩm' };
  }

  // ---------------------------------------------------------------- helpers

  private async prepareCreate(
    context: RequestContext,
    dto: CreateFridgeItemDto,
  ): Promise<Prisma.FridgeItemUncheckedCreateInput> {
    const quantity = this.positive(dto.quantity);
    await this.domain.assertFood(context.groupId, dto.foodId);
    await this.domain.assertUnitSelection(dto.unitId, dto.customUnit);
    await this.domain.assertProduct(dto.foodId, dto.productId);
    return {
      groupId: context.groupId,
      foodId: dto.foodId,
      unitId: dto.unitId,
      customUnit: dto.customUnit ?? null,
      productId: dto.productId ?? null,
      createdByUserId: context.userId,
      quantity,
      expiryDate: dto.expiryDate ? this.parseDate(dto.expiryDate) : null,
      storageLocation: dto.storageLocation || null,
      note: dto.note || null,
    };
  }

  private async requireLot(
    tx: Prisma.TransactionClient,
    context: RequestContext,
    id: string,
  ) {
    const lot = await tx.fridgeItem.findFirst({
      where: { id, groupId: context.groupId },
      select: {
        id: true,
        foodId: true,
        unitId: true,
        customUnit: true,
        quantity: true,
        expiryDate: true,
      },
    });
    if (!lot) throw new NotFoundException('Không tìm thấy lô thực phẩm');
    return lot;
  }

  /** Trừ số lượng có điều kiện (chống race) và ghi InventoryEvent delta âm. */
  private async decrementLot(
    tx: Prisma.TransactionClient,
    context: RequestContext,
    lot: LotSnapshot & { foodId: string },
    quantity: Decimal,
    type: InventoryEventType,
    note?: string,
  ) {
    if (lot.quantity.lt(quantity)) {
      throw new ConflictException(
        `Lô chỉ còn ${lot.quantity.toString()}, không đủ ${quantity.toString()}`,
      );
    }
    const updated = await tx.fridgeItem.updateMany({
      where: {
        id: lot.id,
        groupId: context.groupId,
        quantity: { gte: quantity },
      },
      data: { quantity: { decrement: quantity } },
    });
    if (updated.count !== 1) {
      throw new ConflictException(
        'Số lượng trong tủ vừa thay đổi; vui lòng tải lại và thử lại',
      );
    }
    await this.recordEvent(tx, context, lot, type, quantity.negated(), note);
  }

  private recordEvent(
    tx: Prisma.TransactionClient,
    context: RequestContext,
    lot: { id: string; foodId: string },
    type: InventoryEventType,
    delta: Decimal,
    note?: string | null,
  ) {
    return tx.inventoryEvent.create({
      data: {
        groupId: context.groupId,
        fridgeItemId: lot.id,
        foodId: lot.foodId,
        actorUserId: context.userId,
        eventType: type,
        quantityDelta: delta,
        note: note || null,
      },
    });
  }

  private expiryFilter(
    status: FridgeExpiryStatus | undefined,
    today: Date,
    days: number,
  ): Prisma.FridgeItemWhereInput {
    switch (status) {
      case FridgeExpiryStatus.EXPIRED:
        return { expiryDate: { not: null, lt: today } };
      case FridgeExpiryStatus.EXPIRING:
        return { expiryDate: { gte: today, lte: addDays(today, days) } };
      case FridgeExpiryStatus.FRESH:
        return { expiryDate: { gt: addDays(today, days) } };
      case FridgeExpiryStatus.NO_EXPIRY:
        return { expiryDate: null };
      default:
        return {};
    }
  }

  expiryStatus(
    expiryDate: Date | null,
    today: Date,
    days: number,
  ): FridgeExpiryStatus {
    if (!expiryDate) return FridgeExpiryStatus.NO_EXPIRY;
    if (expiryDate < today) return FridgeExpiryStatus.EXPIRED;
    if (expiryDate <= addDays(today, days)) return FridgeExpiryStatus.EXPIRING;
    return FridgeExpiryStatus.FRESH;
  }

  private present(item: FridgeItemWithRelations, today: Date, days: number) {
    return {
      ...item,
      daysUntilExpiry: item.expiryDate
        ? diffInDays(today, item.expiryDate)
        : null,
      expiryStatus: this.expiryStatus(item.expiryDate, today, days),
    };
  }

  private positive(value: string): Decimal {
    const quantity = new Decimal(value);
    if (quantity.lte(0)) {
      throw new BadRequestException('quantity phải lớn hơn 0');
    }
    return quantity;
  }

  private parseDate(value: string): Date {
    try {
      return parseDateOnly(value);
    } catch {
      throw new BadRequestException(`Ngày không hợp lệ: ${value}`);
    }
  }

  private today(): Date {
    return todayInTimeZone(process.env.APP_TIME_ZONE);
  }

  private async runSerializable<T>(
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(action, {
        isolationLevel: 'Serializable',
      });
    } catch (error) {
      if (this.hasPrismaErrorCode(error, 'P2034')) {
        throw new ConflictException(
          'Tủ lạnh vừa được cập nhật đồng thời; vui lòng thử lại',
        );
      }
      throw error;
    }
  }

  private hasPrismaErrorCode(
    error: unknown,
    code: string,
  ): error is { code: string } {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === code
    );
  }
}

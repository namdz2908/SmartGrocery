import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import {
  ShoppingItemStatus,
  ShoppingListStatus,
} from '../../generated/prisma/enums';
import { Decimal } from '@prisma/client/runtime/client';
import { PrismaService } from '../database/prisma.service';
import { GroupDomainService } from '../common/domain/group-domain.service';
import type { RequestContext } from '../common/dto/pagination.dto';
import {
  AssignShoppingListDto,
  CreateShoppingItemDto,
  CreateShoppingListDto,
  ShoppingListQueryDto,
  TransitionShoppingListDto,
  UpdateShoppingItemDto,
  UpdateShoppingListDto,
  BudgetOptimizationDto,
} from './dto/shopping.dto';

const listInclude = {
  items: {
    include: { food: true, unit: true, product: true },
    orderBy: { createdAt: 'asc' as const },
  },
} satisfies Prisma.ShoppingListInclude;

@Injectable()
export class ShoppingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly domain: GroupDomainService,
  ) {}

  async create(context: RequestContext, dto: CreateShoppingListDto) {
    await this.domain.assertMember(context);
    this.validateListAmounts(dto.budgetAmount);
    if (dto.assignedToUserId) await this.domain.assertLeader(context);
    await this.domain.assertAssignee(context.groupId, dto.assignedToUserId);
    for (const item of dto.items ?? [])
      await this.validateItem(context.groupId, item);
    this.assertNoDuplicateItems(dto.items ?? []);

    return this.prisma.$transaction(async (tx) => {
      const list = await tx.shoppingList.create({
        data: {
          groupId: context.groupId,
          createdByUserId: context.userId,
          name: dto.name,
          note: dto.note,
          plannedDate: this.date(dto.plannedDate),
          budgetAmount: dto.budgetAmount,
          currency: dto.currency ?? 'VND',
          assignedToUserId: dto.assignedToUserId,
          items: dto.items?.length
            ? {
                create: dto.items.map((item) =>
                  this.itemCreateData(
                    context.groupId,
                    item,
                    dto.assignedToUserId,
                  ),
                ),
              }
            : undefined,
        },
        include: listInclude,
      });
      if (dto.assignedToUserId) {
        await this.queueAssignmentNotification(
          tx,
          context.groupId,
          dto.assignedToUserId,
          list.name,
        );
      }
      return list;
    });
  }

  async findAll(context: RequestContext, query: ShoppingListQueryDto) {
    await this.domain.assertMember(context);
    const where: Prisma.ShoppingListWhereInput = {
      groupId: context.groupId,
      status: query.status,
      plannedDate:
        query.from || query.to
          ? {
              gte: query.from ? this.date(query.from) : undefined,
              lte: query.to ? this.date(query.to) : undefined,
            }
          : undefined,
    };
    const skip = (query.page - 1) * query.pageSize;
    const [data, total] = await this.prisma.$transaction([
      this.prisma.shoppingList.findMany({
        where,
        include: listInclude,
        orderBy: [{ plannedDate: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: query.pageSize,
      }),
      this.prisma.shoppingList.count({ where }),
    ]);
    return {
      data,
      meta: { page: query.page, pageSize: query.pageSize, total },
    };
  }

  async findOne(context: RequestContext, id: string) {
    await this.domain.assertMember(context);
    const list = await this.prisma.shoppingList.findFirst({
      where: { id, groupId: context.groupId },
      include: listInclude,
    });
    if (!list) throw new NotFoundException('Shopping list not found');
    return list;
  }

  async budgetPreview(
    context: RequestContext,
    id: string,
    dto: BudgetOptimizationDto,
  ) {
    await this.domain.assertMember(context);
    const budget = new Decimal(dto.budgetAmount);
    if (budget.lt(0)) throw new BadRequestException('Budget cannot be negative');

    const list = await this.prisma.shoppingList.findFirst({
      where: { id, groupId: context.groupId },
      include: listInclude,
    });
    if (!list) throw new NotFoundException('Shopping list not found');

    const currency = dto.currency ?? list.currency;
    const included: Array<{
      itemId: string;
      foodId: string;
      foodName: string;
      productId: string | null;
      unitId: string | null;
      customUnit: string | null;
      unitName: string;
      quantity: string;
      estimatedUnitPrice: string;
      estimatedCost: string;
      source: 'ITEM' | 'PRODUCT' | 'FOOD';
    }> = [];
    const excluded: Array<{
      itemId: string;
      foodId: string;
      foodName: string;
      quantity: string;
      reason: 'EXCEEDED_BUDGET' | 'NO_PRICE';
    }> = [];
    let estimatedCost = new Decimal(0);

    for (const item of list.items) {
      let unitPrice: Decimal | null = item.estimatedUnitPrice
        ? new Decimal(item.estimatedUnitPrice)
        : null;
      let source: 'ITEM' | 'PRODUCT' | 'FOOD' = 'ITEM';

      if (!unitPrice && item.productId) {
        const productPrice = await this.prisma.foodPriceObservation.findFirst({
          where: { productId: item.productId, currency },
          orderBy: { observedAt: 'desc' },
          select: { price: true },
        });
        if (productPrice) {
          unitPrice = new Decimal(productPrice.price);
          source = 'PRODUCT';
        }
      }

      if (!unitPrice) {
        const foodPrice = await this.prisma.foodPriceObservation.findFirst({
          where: { foodId: item.foodId, currency },
          orderBy: { observedAt: 'desc' },
          select: { price: true },
        });
        if (foodPrice) {
          unitPrice = new Decimal(foodPrice.price);
          source = 'FOOD';
        }
      }

      if (!unitPrice) {
        excluded.push({
          itemId: item.id,
          foodId: item.foodId,
          foodName: item.food.name,
          quantity: item.quantityPlanned.toFixed(3),
          reason: 'NO_PRICE',
        });
        continue;
      }

      const itemCost = unitPrice.mul(item.quantityPlanned);
      if (estimatedCost.add(itemCost).lte(budget)) {
        estimatedCost = estimatedCost.add(itemCost);
        included.push({
          itemId: item.id,
          foodId: item.foodId,
          foodName: item.food.name,
          productId: item.productId,
          unitId: item.unitId,
          customUnit: item.customUnit,
          unitName: this.unitName(item.unit, item.customUnit),
          quantity: item.quantityPlanned.toFixed(3),
          estimatedUnitPrice: unitPrice.toFixed(2),
          estimatedCost: itemCost.toFixed(2),
          source,
        });
      } else {
        excluded.push({
          itemId: item.id,
          foodId: item.foodId,
          foodName: item.food.name,
          quantity: item.quantityPlanned.toFixed(3),
          reason: 'EXCEEDED_BUDGET',
        });
      }
    }

    return {
      shoppingListId: list.id,
      budget: budget.toFixed(2),
      currency,
      estimatedCost: estimatedCost.toFixed(2),
      remaining: budget.sub(estimatedCost).toFixed(2),
      withinBudget: excluded.every((item) => item.reason !== 'EXCEEDED_BUDGET'),
      included,
      excluded,
      policy: {
        mutation: 'preview-only',
        priceSource:
          'item estimated price, then latest product price, then latest food price',
        unpricedItems:
          'excluded from estimated cost and require user confirmation',
      },
    };
  }

  async update(
    context: RequestContext,
    id: string,
    dto: UpdateShoppingListDto,
  ) {
    await this.requireOpen(context, id);
    this.validateListAmounts(dto.budgetAmount);
    if (dto.items) {
      for (const item of dto.items)
        await this.validateItem(context.groupId, item);
      this.assertNoDuplicateItems(dto.items);
    }
    return this.prisma
      .$transaction(
        async (tx) => {
          const current = await tx.shoppingList.findFirst({
            where: {
              id,
              groupId: context.groupId,
              status: ShoppingListStatus.OPEN,
            },
            select: { assignedToUserId: true },
          });
          if (!current)
            throw new ConflictException(
              'Only open shopping lists can be modified',
            );
          if (dto.items) {
            await tx.shoppingListItem.deleteMany({
              where: { listId: id, groupId: context.groupId },
            });
          }
          return tx.shoppingList.update({
            where: {
              id,
              groupId: context.groupId,
              status: ShoppingListStatus.OPEN,
            },
            data: {
              name: dto.name,
              note: dto.note,
              plannedDate: dto.plannedDate
                ? this.date(dto.plannedDate)
                : undefined,
              budgetAmount: dto.budgetAmount,
              currency: dto.currency,
              items: dto.items?.length
                ? {
                    create: dto.items.map((item) =>
                      this.itemCreateData(
                        context.groupId,
                        item,
                        current.assignedToUserId,
                      ),
                    ),
                  }
                : undefined,
            },
            include: listInclude,
          });
        },
        { isolationLevel: 'Serializable' },
      )
      .catch((error: unknown) => this.handleConcurrentWrite(error));
  }

  async remove(context: RequestContext, id: string) {
    await this.requireOpen(context, id);
    await this.prisma.shoppingList
      .delete({
        where: {
          id,
          groupId: context.groupId,
          status: ShoppingListStatus.OPEN,
        },
      })
      .catch((error: unknown) => this.handleConcurrentWrite(error));
    return { deleted: true };
  }

  async assign(
    context: RequestContext,
    id: string,
    dto: AssignShoppingListDto,
  ) {
    await this.domain.assertLeader(context);
    const current = await this.requireOpen(context, id);
    await this.domain.assertAssignee(context.groupId, dto.assignedToUserId);
    if (current.assignedToUserId === dto.assignedToUserId) return current;
    return this.prisma
      .$transaction(
        async (tx) => {
          const list = await tx.shoppingList.update({
            where: {
              id,
              groupId: context.groupId,
              status: ShoppingListStatus.OPEN,
            },
            data: {
              assignedToUserId: dto.assignedToUserId,
              items: {
                updateMany: {
                  where: {},
                  data: { assignedToUserId: dto.assignedToUserId },
                },
              },
            },
            include: listInclude,
          });
          if (dto.assignedToUserId) {
            await this.queueAssignmentNotification(
              tx,
              context.groupId,
              dto.assignedToUserId,
              list.name,
            );
          }
          return list;
        },
        { isolationLevel: 'Serializable' },
      )
      .catch((error: unknown) => this.handleConcurrentWrite(error));
  }

  async transition(
    context: RequestContext,
    id: string,
    dto: TransitionShoppingListDto,
  ) {
    await this.domain.assertMember(context);
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const list = await tx.shoppingList.findFirst({
            where: { id, groupId: context.groupId },
            include: listInclude,
          });
          if (!list) throw new NotFoundException('Shopping list not found');
          const next = dto.status as ShoppingListStatus;
          if (list.status === next) return list;
          const allowed: Record<ShoppingListStatus, ShoppingListStatus[]> = {
            OPEN: [ShoppingListStatus.COMPLETED, ShoppingListStatus.ARCHIVED],
            COMPLETED: [ShoppingListStatus.ARCHIVED],
            ARCHIVED: [],
          };
          if (!allowed[list.status].includes(next)) {
            throw new ConflictException(
              `Cannot transition shopping list from ${list.status} to ${next}`,
            );
          }
          if (
            next === ShoppingListStatus.COMPLETED &&
            list.items.some(
              (item) => item.status === ShoppingItemStatus.PENDING,
            )
          ) {
            throw new ConflictException(
              'Resolve all pending items before completing the list',
            );
          }
          return tx.shoppingList.update({
            where: { id, groupId: context.groupId, status: list.status },
            data: { status: next },
            include: listInclude,
          });
        },
        { isolationLevel: 'Serializable' },
      );
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2025'
      ) {
        throw new ConflictException(
          'Shopping list was changed by another request',
        );
      }
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'Concurrent shopping-list update detected; retry the request',
        );
      }
      throw error;
    }
  }

  async addItem(
    context: RequestContext,
    listId: string,
    dto: CreateShoppingItemDto,
  ) {
    await this.requireOpen(context, listId);
    await this.validateItem(context.groupId, dto);
    return this.prisma
      .$transaction(
        async (tx) => {
          const list = await tx.shoppingList.findFirst({
            where: {
              id: listId,
              groupId: context.groupId,
              status: ShoppingListStatus.OPEN,
            },
            select: { assignedToUserId: true },
          });
          if (!list)
            throw new ConflictException(
              'Only open shopping lists can be modified',
            );
          const duplicate = await tx.shoppingListItem.findFirst({
            where: {
              listId,
              foodId: dto.foodId,
              unitId: dto.unitId,
              productId: dto.productId ?? null,
            },
            select: { id: true },
          });
          if (duplicate) {
            throw new ConflictException(
              'An identical food, product and unit already exists in this list',
            );
          }
          return tx.shoppingListItem.create({
            data: {
              listId,
              ...this.itemCreateData(
                context.groupId,
                dto,
                list.assignedToUserId,
              ),
            },
            include: { food: true, unit: true, product: true },
          });
        },
        { isolationLevel: 'Serializable' },
      )
      .catch((error: unknown) => this.handleConcurrentWrite(error));
  }

  async updateItem(
    context: RequestContext,
    listId: string,
    itemId: string,
    dto: UpdateShoppingItemDto,
  ) {
    await this.requireOpen(context, listId);
    const status = dto.status as ShoppingItemStatus | undefined;
    if (
      dto.quantityPurchased != null &&
      new Decimal(dto.quantityPurchased).lt(0)
    ) {
      throw new BadRequestException('Purchased quantity cannot be negative');
    }
    if (dto.actualUnitPrice != null && new Decimal(dto.actualUnitPrice).lt(0)) {
      throw new BadRequestException('Actual price cannot be negative');
    }
    const clearsPurchase =
      status === ShoppingItemStatus.PENDING ||
      status === ShoppingItemStatus.CANCELLED;
    return this.prisma
      .$transaction(
        async (tx) => {
          const list = await tx.shoppingList.findFirst({
            where: {
              id: listId,
              groupId: context.groupId,
              status: ShoppingListStatus.OPEN,
            },
            select: { id: true },
          });
          if (!list)
            throw new ConflictException(
              'Only open shopping lists can be modified',
            );
          // Read the item in the same Serializable transaction as its write.
          // PostgreSQL's updated_at trigger stores microseconds, whereas a JS
          // Date has millisecond precision; equality on a round-tripped Date
          // falsely rejects a second, sequential update. Serializable detects
          // competing writes without losing that database precision.
          const current = await tx.shoppingListItem.findFirst({
            where: { id: itemId, listId, groupId: context.groupId },
          });
          if (!current) throw new NotFoundException('Shopping item not found');
          const foodId = dto.foodId ?? current.foodId;
          const unitChanged =
            dto.unitId !== undefined || dto.customUnit !== undefined;
          const unitId = unitChanged
            ? dto.unitId === undefined
              ? current.unitId
              : dto.unitId
            : current.unitId;
          const customUnit = unitChanged
            ? dto.customUnit === undefined
              ? current.customUnit
              : dto.customUnit
            : current.customUnit;
          await this.validateItem(context.groupId, {
            foodId,
            unitId,
            customUnit,
            productId:
              dto.productId === undefined ? current.productId : dto.productId,
            quantityPlanned:
              dto.quantityPlanned ?? current.quantityPlanned.toString(),
          });
          const effectiveStatus = status ?? current.status;
          const purchasedQuantity =
            dto.quantityPurchased ?? current.quantityPurchased?.toString();
          if (
            effectiveStatus === ShoppingItemStatus.PURCHASED &&
            (!purchasedQuantity || new Decimal(purchasedQuantity).lte(0))
          ) {
            throw new BadRequestException(
              'Purchased items require a positive purchased quantity',
            );
          }
          const duplicate = await tx.shoppingListItem.findFirst({
            where: {
              listId,
              id: { not: itemId },
              foodId,
              unitId,
              customUnit,
              productId:
                dto.productId === undefined ? current.productId : dto.productId,
            },
            select: { id: true },
          });
          if (duplicate) {
            throw new ConflictException(
              'An identical food, product and unit already exists in this list',
            );
          }
          return tx.shoppingListItem.update({
            where: {
              id: itemId,
              listId,
              groupId: context.groupId,
            },
            data: {
              foodId: dto.foodId,
              productId: dto.productId,
              unitId,
              customUnit,
              quantityPlanned: dto.quantityPlanned,
              estimatedUnitPrice: dto.estimatedUnitPrice,
              quantityPurchased: clearsPurchase ? null : dto.quantityPurchased,
              actualUnitPrice: clearsPurchase ? null : dto.actualUnitPrice,
              status,
              note: dto.note,
            },
            include: { food: true, unit: true, product: true },
          });
        },
        { isolationLevel: 'Serializable' },
      )
      .catch((error: unknown) => this.handleConcurrentWrite(error));
  }

  async removeItem(context: RequestContext, listId: string, itemId: string) {
    await this.requireOpen(context, listId);
    const result = await this.prisma.$transaction(
      async (tx) => {
        const list = await tx.shoppingList.findFirst({
          where: {
            id: listId,
            groupId: context.groupId,
            status: ShoppingListStatus.OPEN,
          },
          select: { id: true },
        });
        if (!list)
          throw new ConflictException(
            'Only open shopping lists can be modified',
          );
        return tx.shoppingListItem.deleteMany({
          where: { id: itemId, listId, groupId: context.groupId },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    if (result.count !== 1)
      throw new NotFoundException('Shopping item not found');
    return { deleted: true };
  }

  private async requireOpen(context: RequestContext, id: string) {
    const list = await this.findOne(context, id);
    if (list.status !== ShoppingListStatus.OPEN) {
      throw new ConflictException('Only open shopping lists can be modified');
    }
    return list;
  }

  private async validateItem(groupId: string, dto: CreateShoppingItemDto) {
    if (new Decimal(dto.quantityPlanned).lte(0))
      throw new BadRequestException('Planned quantity must be positive');
    if (
      dto.estimatedUnitPrice != null &&
      new Decimal(dto.estimatedUnitPrice).lt(0)
    )
      throw new BadRequestException('Estimated price cannot be negative');
    await this.domain.assertFood(groupId, dto.foodId);
    await this.domain.assertUnitSelection(dto.unitId, dto.customUnit);
    await this.domain.assertProduct(dto.foodId, dto.productId);
  }

  private itemCreateData(
    groupId: string,
    dto: CreateShoppingItemDto,
    assignedToUserId?: string | null,
  ) {
    return {
      groupId,
      foodId: dto.foodId,
      productId: dto.productId,
      unitId: dto.unitId,
      customUnit: dto.customUnit ?? null,
      assignedToUserId,
      quantityPlanned: dto.quantityPlanned,
      estimatedUnitPrice: dto.estimatedUnitPrice,
      note: dto.note,
    };
  }

  private validateListAmounts(budget?: string | null) {
    if (budget != null && new Decimal(budget).lt(0)) {
      throw new BadRequestException('Budget cannot be negative');
    }
  }

  private date(value: string): Date {
    return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  }

  private assertNoDuplicateItems(items: CreateShoppingItemDto[]) {
    const keys = new Set<string>();
    for (const item of items) {
      const key = `${item.foodId}:${item.productId ?? ''}:${item.unitId ?? ''}:${item.customUnit ?? ''}`;
      if (keys.has(key)) {
        throw new BadRequestException(
          'A shopping list cannot contain duplicate food, product and unit combinations',
        );
      }
      keys.add(key);
    }
  }

  private unitName(
    unit: { abbreviation: string } | null,
    customUnit: string | null,
  ) {
    if (unit) return unit.abbreviation;
    if (customUnit) return customUnit;
    throw new ConflictException('Shopping item is missing its unit');
  }

  private async queueAssignmentNotification(
    tx: Prisma.TransactionClient,
    groupId: string,
    userId: string,
    listName: string,
  ) {
    await tx.notificationLog.create({
      data: {
        groupId,
        userId,
        notificationType: 'SHOPPING_LIST_ASSIGNED',
        title: 'Shopping list assigned',
        body: `You were assigned to shopping list: ${listName}`,
      },
    });
  }

  private handleConcurrentWrite(error: unknown): never {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error.code === 'P2034' || error.code === 'P2025')
    ) {
      throw new ConflictException(
        'Concurrent shopping-list update detected; retry the request',
      );
    }
    throw error;
  }
}

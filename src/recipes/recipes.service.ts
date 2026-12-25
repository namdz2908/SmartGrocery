import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { Decimal } from '@prisma/client/runtime/client';
import { PrismaService } from '../database/prisma.service';
import { GroupDomainService } from '../common/domain/group-domain.service';
import type { RequestContext } from '../common/dto/pagination.dto';
import type {
  CreateRecipeDto,
  RecipeIngredientDto,
  RecipeQueryDto,
  UpdateRecipeDto,
} from './dto/recipe.dto';

const recipeInclude = {
  ingredients: {
    include: { food: true, unit: true },
    orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }],
  },
  dietaryTags: { include: { dietaryTag: true } },
} satisfies Prisma.RecipeInclude;

@Injectable()
export class RecipesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly domain: GroupDomainService,
  ) {}

  async create(context: RequestContext, dto: CreateRecipeDto) {
    await this.domain.assertMember(context);
    const common = String(dto.scope) === 'COMMON';
    if (common) await this.assertSystemAdmin(context.userId);
    await this.validateIngredients(context.groupId, dto.ingredients, common);
    this.assertServings(dto.servings);
    return this.prisma.recipe.create({
      data: {
        groupId: common ? null : context.groupId,
        createdByUserId: context.userId,
        name: dto.name,
        description: dto.description,
        instructionsHtml: dto.instructionsHtml,
        servings: dto.servings,
        imageStoragePath: dto.imageStoragePath,
        ingredients: {
          create: dto.ingredients.map((item) => this.ingredientData(item)),
        },
      },
      include: recipeInclude,
    });
  }

  async findAll(context: RequestContext, query: RecipeQueryDto) {
    await this.domain.assertMember(context);
    const scope = query.scope ? String(query.scope) : undefined;
    const scopeWhere: Prisma.RecipeWhereInput =
      scope === 'COMMON'
        ? { groupId: null }
        : scope === 'GROUP'
          ? { groupId: context.groupId }
          : { OR: [{ groupId: null }, { groupId: context.groupId }] };
    const where: Prisma.RecipeWhereInput = {
      ...scopeWhere,
      name: query.search
        ? { contains: query.search, mode: 'insensitive' }
        : undefined,
    };
    const skip = (query.page - 1) * query.pageSize;
    const [data, total] = await this.prisma.$transaction([
      this.prisma.recipe.findMany({
        where,
        include: recipeInclude,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip,
        take: query.pageSize,
      }),
      this.prisma.recipe.count({ where }),
    ]);
    return {
      data,
      meta: { page: query.page, pageSize: query.pageSize, total },
    };
  }

  async findOne(context: RequestContext, id: string) {
    await this.domain.assertMember(context);
    const recipe = await this.prisma.recipe.findFirst({
      where: { id, OR: [{ groupId: null }, { groupId: context.groupId }] },
      include: recipeInclude,
    });
    if (!recipe) throw new NotFoundException('Recipe not found');
    return recipe;
  }

  async update(context: RequestContext, id: string, dto: UpdateRecipeDto) {
    const recipe = await this.findOne(context, id);
    if (recipe.groupId === null) await this.assertSystemAdmin(context.userId);
    if (
      dto.scope &&
      String(dto.scope) !== (recipe.groupId === null ? 'COMMON' : 'GROUP')
    ) {
      throw new BadRequestException('Recipe scope cannot be changed');
    }
    if (dto.ingredients)
      await this.validateIngredients(
        context.groupId,
        dto.ingredients,
        recipe.groupId === null,
      );
    this.assertServings(dto.servings);
    return this.prisma.$transaction(async (tx) => {
      if (dto.ingredients)
        await tx.recipeIngredient.deleteMany({ where: { recipeId: id } });
      return tx.recipe.update({
        where: { id },
        data: {
          name: dto.name,
          description: dto.description,
          instructionsHtml: dto.instructionsHtml,
          servings: dto.servings,
          imageStoragePath: dto.imageStoragePath,
          ingredients: dto.ingredients
            ? {
                create: dto.ingredients.map((item) =>
                  this.ingredientData(item),
                ),
              }
            : undefined,
        },
        include: recipeInclude,
      });
    });
  }

  async remove(context: RequestContext, id: string) {
    const recipe = await this.findOne(context, id);
    if (recipe.groupId === null) await this.assertSystemAdmin(context.userId);
    const used = await this.prisma.mealPlanItem.count({
      where: { recipeId: id },
    });
    if (used > 0)
      throw new BadRequestException(
        'Recipe is used by meal plans and cannot be deleted',
      );
    await this.prisma.recipe.delete({ where: { id } });
    return { deleted: true };
  }

  private async validateIngredients(
    groupId: string,
    ingredients: RecipeIngredientDto[],
    globalOnly: boolean,
  ) {
    const seen = new Set<string>();
    for (const item of ingredients) {
      if (seen.has(item.foodId))
        throw new BadRequestException(
          'A food can appear only once in a recipe',
        );
      seen.add(item.foodId);
      if (new Decimal(item.quantity).lte(0))
        throw new BadRequestException('Ingredient quantity must be positive');
      await this.domain.assertFood(groupId, item.foodId, globalOnly);
      await this.domain.assertUnitSelection(item.unitId, item.customUnit);
    }
  }

  private ingredientData(item: RecipeIngredientDto) {
    return {
      foodId: item.foodId,
      unitId: item.unitId,
      customUnit: item.customUnit ?? null,
      quantity: item.quantity,
      note: item.note,
      sortOrder: item.sortOrder ?? 0,
    };
  }

  private assertServings(servings?: string | null) {
    if (servings != null && new Decimal(servings).lte(0))
      throw new BadRequestException('Servings must be positive');
  }

  private async assertSystemAdmin(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isSystemAdmin: true },
      select: { id: true },
    });
    if (!user)
      throw new ForbiddenException(
        'Only a system administrator can modify common recipes',
      );
  }
}

import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const dietaryTags = [
  { code: 'LOW_CARB', displayName: 'Ít tinh bột' },
  { code: 'BALANCED', displayName: 'Cân bằng' },
  { code: 'HIGH_PROTEIN', displayName: 'Giàu protein' },
  { code: 'VEGAN', displayName: 'Thuần chay' },
];

const allergens = [
  { code: 'PEANUT', displayName: 'Đậu phộng' },
  { code: 'GLUTEN', displayName: 'Gluten' },
  { code: 'DAIRY', displayName: 'Sữa' },
  { code: 'EGG', displayName: 'Trứng' },
];

const units = [
  { name: 'Gam', abbreviation: 'g' },
  { name: 'Kilôgam', abbreviation: 'kg' },
  { name: 'Mililít', abbreviation: 'ml' },
  { name: 'Lít', abbreviation: 'l' },
  { name: 'Quả', abbreviation: 'quả' },
];

const foods = [
  {
    key: 'chicken',
    name: 'Ức gà',
    category: 'Thịt và trứng',
    baseUnit: 'g',
    dietaryTags: ['HIGH_PROTEIN'],
    allergens: [],
  },
  {
    key: 'tofu',
    name: 'Đậu hũ',
    category: 'Đậu và hạt',
    baseUnit: 'g',
    dietaryTags: ['VEGAN', 'HIGH_PROTEIN'],
    allergens: [],
  },
  {
    key: 'broccoli',
    name: 'Bông cải xanh',
    category: 'Rau củ',
    baseUnit: 'g',
    dietaryTags: ['VEGAN', 'LOW_CARB'],
    allergens: [],
  },
  {
    key: 'cucumber',
    name: 'Dưa leo',
    category: 'Rau củ',
    baseUnit: 'g',
    dietaryTags: ['VEGAN', 'LOW_CARB'],
    allergens: [],
  },
  {
    key: 'peanut',
    name: 'Đậu phộng',
    category: 'Đậu và hạt',
    baseUnit: 'g',
    dietaryTags: ['VEGAN', 'HIGH_PROTEIN'],
    allergens: ['PEANUT'],
  },
  {
    key: 'noodles',
    name: 'Mì lúa mì',
    category: 'Ngũ cốc',
    baseUnit: 'g',
    dietaryTags: [],
    allergens: ['GLUTEN'],
  },
  {
    key: 'rice',
    name: 'Gạo',
    category: 'Ngũ cốc',
    baseUnit: 'g',
    dietaryTags: ['BALANCED'],
    allergens: [],
  },
  {
    key: 'egg',
    name: 'Trứng gà',
    category: 'Thịt và trứng',
    baseUnit: 'quả',
    dietaryTags: ['HIGH_PROTEIN'],
    allergens: ['EGG'],
  },
  {
    key: 'milk',
    name: 'Sữa tươi',
    category: 'Sữa',
    baseUnit: 'ml',
    dietaryTags: [],
    allergens: ['DAIRY'],
  },
  {
    key: 'carrot',
    name: 'Cà rốt',
    category: 'Rau củ',
    baseUnit: 'g',
    dietaryTags: ['VEGAN'],
    allergens: [],
  },
];

const recipes = [
  {
    name: 'DEMO - Đậu hũ rau củ',
    description: 'Món thuần chay, ít tinh bột để thử bộ lọc ăn kiêng.',
    tags: ['VEGAN', 'LOW_CARB'],
    ingredients: [
      { food: 'tofu', quantity: 150 },
      { food: 'broccoli', quantity: 100 },
      { food: 'cucumber', quantity: 50 },
    ],
  },
  {
    name: 'DEMO - Gà áp chảo rau xanh',
    description: 'Món giàu protein, ít tinh bột.',
    tags: ['HIGH_PROTEIN', 'LOW_CARB'],
    ingredients: [
      { food: 'chicken', quantity: 180 },
      { food: 'broccoli', quantity: 120 },
    ],
  },
  {
    name: 'DEMO - Cơm gà cân bằng',
    description: 'Cơm gà và rau củ cho chế độ ăn cân bằng.',
    tags: ['BALANCED', 'HIGH_PROTEIN'],
    ingredients: [
      { food: 'chicken', quantity: 120 },
      { food: 'rice', quantity: 150 },
      { food: 'carrot', quantity: 50 },
    ],
  },
  {
    name: 'DEMO - Mì trứng phô mai',
    description: 'Món mẫu có gluten, trứng và sữa để thử bộ lọc dị ứng.',
    tags: ['BALANCED'],
    ingredients: [
      { food: 'noodles', quantity: 80 },
      { food: 'egg', quantity: 2 },
      { food: 'milk', quantity: 50 },
    ],
  },
  {
    name: 'DEMO - Gỏi rau củ đậu phộng',
    description: 'Món thuần chay có đậu phộng để thử bộ lọc dị ứng.',
    tags: ['VEGAN', 'LOW_CARB'],
    ingredients: [
      { food: 'cucumber', quantity: 100 },
      { food: 'carrot', quantity: 50 },
      { food: 'peanut', quantity: 20 },
    ],
  },
];

function quantityInUnit(
  amount: number,
  baseUnit: string,
  targetUnit: string,
): string {
  const normalizedTarget = targetUnit.toLowerCase();
  let quantity = amount;
  if (baseUnit === 'g') {
    if (normalizedTarget === 'kg') quantity /= 1000;
    else if (normalizedTarget !== 'g')
      throw new Error(`Cannot convert demo quantity from g to ${targetUnit}`);
  } else if (baseUnit === 'ml') {
    if (normalizedTarget === 'l') quantity /= 1000;
    else if (normalizedTarget !== 'ml')
      throw new Error(`Cannot convert demo quantity from ml to ${targetUnit}`);
  } else if (normalizedTarget !== baseUnit) {
    throw new Error(
      `Cannot convert demo quantity from ${baseUnit} to ${targetUnit}`,
    );
  }
  return quantity.toFixed(3);
}

async function seedMealDemo() {
  const counts = await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(4788006)::text`;

      const unitIds = new Map<string, string>();
      for (const seedUnit of units) {
        const [byName, byAbbreviation] = await Promise.all([
          tx.unit.findFirst({
            where: { name: { equals: seedUnit.name, mode: 'insensitive' } },
            select: { id: true },
          }),
          tx.unit.findFirst({
            where: {
              abbreviation: {
                equals: seedUnit.abbreviation,
                mode: 'insensitive',
              },
            },
            select: { id: true },
          }),
        ]);
        if (byName && byAbbreviation && byName.id !== byAbbreviation.id) {
          throw new Error(
            `Demo seed unit "${seedUnit.name}" (${seedUnit.abbreviation}) matches conflicting records`,
          );
        }
        const unit =
          byAbbreviation ??
          byName ??
          (await tx.unit.create({ data: seedUnit, select: { id: true } }));
        unitIds.set(seedUnit.abbreviation, unit.id);
      }

      const tagIds = new Map<string, string>();
      for (const tag of dietaryTags) {
        const saved = await tx.dietaryTag.upsert({
          where: { code: tag.code },
          update: { displayName: tag.displayName },
          create: tag,
          select: { id: true },
        });
        tagIds.set(tag.code, saved.id);
      }

      const allergenIds = new Map<string, string>();
      for (const allergen of allergens) {
        const saved = await tx.allergen.upsert({
          where: { code: allergen.code },
          update: { displayName: allergen.displayName },
          create: allergen,
          select: { id: true },
        });
        allergenIds.set(allergen.code, saved.id);
      }

      const categoryIds = new Map<string, string>();
      const foodIds = new Map<string, string>();
      const foodUnitIds = new Map<string, string>();
      for (const food of foods) {
        let categoryId = categoryIds.get(food.category);
        if (!categoryId) {
          const category =
            (await tx.category.findFirst({
              where: {
                groupId: null,
                name: { equals: food.category, mode: 'insensitive' },
              },
              select: { id: true },
            })) ??
            (await tx.category.create({
              data: { name: food.category },
              select: { id: true },
            }));
          categoryId = category.id;
          categoryIds.set(food.category, categoryId);
        }

        const preferredUnitId = unitIds.get(food.baseUnit);
        if (!preferredUnitId) {
          throw new Error(`Demo seed unit "${food.baseUnit}" was not prepared`);
        }
        const existing = await tx.food.findFirst({
          where: {
            groupId: null,
            name: { equals: food.name, mode: 'insensitive' },
          },
          select: { id: true, defaultUnitId: true },
        });
        const saved =
          existing ??
          (await tx.food.create({
            data: {
              name: food.name,
              categoryId,
              defaultUnitId: preferredUnitId,
            },
            select: { id: true, defaultUnitId: true },
          }));

        foodIds.set(food.key, saved.id);
        const savedUnit = saved.defaultUnitId
          ? await tx.unit.findUnique({
              where: { id: saved.defaultUnitId },
              select: { abbreviation: true },
            })
          : null;
        const savedUnitAbbreviation = savedUnit?.abbreviation.toLowerCase();
        const compatibleUnit =
          (food.baseUnit === 'g' &&
            (savedUnitAbbreviation === 'g' ||
              savedUnitAbbreviation === 'kg')) ||
          (food.baseUnit === 'ml' &&
            (savedUnitAbbreviation === 'ml' ||
              savedUnitAbbreviation === 'l')) ||
          savedUnitAbbreviation === food.baseUnit;
        foodUnitIds.set(
          food.key,
          compatibleUnit && saved.defaultUnitId
            ? saved.defaultUnitId
            : preferredUnitId,
        );

        for (const code of food.dietaryTags) {
          const dietaryTagId = tagIds.get(code);
          if (!dietaryTagId)
            throw new Error(`Unknown demo dietary tag "${code}"`);
          await tx.foodDietaryTag.upsert({
            where: {
              foodId_dietaryTagId: { foodId: saved.id, dietaryTagId },
            },
            update: {},
            create: { foodId: saved.id, dietaryTagId },
          });
        }
        for (const code of food.allergens) {
          const allergenId = allergenIds.get(code);
          if (!allergenId) throw new Error(`Unknown demo allergen "${code}"`);
          await tx.foodAllergen.upsert({
            where: { foodId_allergenId: { foodId: saved.id, allergenId } },
            update: {},
            create: { foodId: saved.id, allergenId },
          });
        }
      }

      for (const seedRecipe of recipes) {
        const existing = await tx.recipe.findFirst({
          where: {
            groupId: null,
            name: { equals: seedRecipe.name, mode: 'insensitive' },
          },
          select: { id: true },
        });
        const saved = existing
          ? await tx.recipe.update({
              where: { id: existing.id },
              data: {
                description: seedRecipe.description,
                servings: '2',
              },
              select: { id: true },
            })
          : await tx.recipe.create({
              data: {
                name: seedRecipe.name,
                description: seedRecipe.description,
                servings: '2',
              },
              select: { id: true },
            });

        for (const code of seedRecipe.tags) {
          const dietaryTagId = tagIds.get(code);
          if (!dietaryTagId)
            throw new Error(`Unknown demo dietary tag "${code}"`);
          await tx.recipeDietaryTag.upsert({
            where: {
              recipeId_dietaryTagId: {
                recipeId: saved.id,
                dietaryTagId,
              },
            },
            update: {},
            create: { recipeId: saved.id, dietaryTagId },
          });
        }

        for (const [
          sortOrder,
          ingredient,
        ] of seedRecipe.ingredients.entries()) {
          const foodId = foodIds.get(ingredient.food);
          const unitId = foodUnitIds.get(ingredient.food);
          const food = foods.find((item) => item.key === ingredient.food);
          if (!foodId || !unitId || !food) {
            throw new Error(
              `Demo recipe references unknown food "${ingredient.food}"`,
            );
          }
          const unit = await tx.unit.findUnique({
            where: { id: unitId },
            select: { abbreviation: true },
          });
          if (!unit)
            throw new Error(`Demo recipe unit for "${food.name}" is missing`);

          await tx.recipeIngredient.upsert({
            where: { recipeId_foodId: { recipeId: saved.id, foodId } },
            update: {
              unitId,
              quantity: quantityInUnit(
                ingredient.quantity,
                food.baseUnit,
                unit.abbreviation,
              ),
              sortOrder,
            },
            create: {
              recipeId: saved.id,
              foodId,
              unitId,
              quantity: quantityInUnit(
                ingredient.quantity,
                food.baseUnit,
                unit.abbreviation,
              ),
              sortOrder,
            },
          });
        }
      }

      return {
        dietaryTags: tagIds.size,
        allergens: allergenIds.size,
        recipes: recipes.length,
        foods: foodIds.size,
      };
    },
    { timeout: 60000 },
  );

  console.log('Meal suggestion demo data seed completed.', counts);
}

seedMealDemo()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

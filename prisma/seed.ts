import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import * as bcrypt from 'bcrypt';
import {
  GroupMemberRole,
  MealPlanStatus,
  MealType,
  ShoppingListStatus,
} from '../generated/prisma/enums';

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const units = [
  ['Kilôgam', 'kg'],
  ['Gam', 'g'],
  ['Lít', 'l'],
  ['Mililít', 'ml'],
  ['Hộp', 'hộp'],
  ['Chai', 'chai'],
  ['Gói', 'gói'],
  ['Quả', 'quả'],
];
const foods = [
  ['Thịt và trứng', 'Thịt gà', 'kg'],
  ['Thịt và trứng', 'Trứng gà', 'quả'],
  ['Rau củ', 'Cà rốt', 'kg'],
  ['Rau củ', 'Cải xanh', 'kg'],
  ['Trái cây', 'Chuối', 'kg'],
  ['Ngũ cốc', 'Gạo', 'kg'],
  ['Sữa', 'Sữa tươi', 'ml'],
];
async function seed() {
  await db.$transaction(
    async (tx) => {
      // Serialize seed runs; preserve existing records and reset only test accounts.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(4788006)::text`;
      const unitIdsByAbbreviation = new Map<string, string>();
      for (const [name, abbreviation] of units) {
        const [byName, byAbbreviation] = await Promise.all([
          tx.unit.findFirst({
            where: { name: { equals: name, mode: 'insensitive' } },
          }),
          tx.unit.findFirst({
            where: {
              abbreviation: { equals: abbreviation, mode: 'insensitive' },
            },
          }),
        ]);
        if (byName && byAbbreviation && byName.id !== byAbbreviation.id) {
          throw new Error(
            `Seed unit "${name}" (${abbreviation}) matches conflicting existing units`,
          );
        }
        const unit =
          byAbbreviation ??
          byName ??
          (await tx.unit.create({ data: { name, abbreviation } }));
        unitIdsByAbbreviation.set(abbreviation, unit.id);
      }
      for (const [categoryName, name, abbreviation] of foods) {
        const category =
          (await tx.category.findFirst({
            where: {
              groupId: null,
              name: { equals: categoryName, mode: 'insensitive' },
            },
          })) ?? (await tx.category.create({ data: { name: categoryName } }));
        const unitId = unitIdsByAbbreviation.get(abbreviation);
        if (!unitId) throw new Error(`Seed unit "${abbreviation}" not found`);
        const existing = await tx.food.findFirst({
          where: { groupId: null, name: { equals: name, mode: 'insensitive' } },
        });
        if (!existing)
          await tx.food.create({
            data: { name, categoryId: category.id, defaultUnitId: unitId },
          });
      }

      const passwordHash = await bcrypt.hash('123456', 10);
      const verifiedAt = new Date();
      const testUsers = [
        {
          email: 'admin@smartgrocery.test',
          username: 'admin',
          fullName: 'Quản trị viên kiểm thử',
          isSystemAdmin: true,
        },
        {
          email: 'leader@smartgrocery.test',
          username: 'leader',
          fullName: 'Trưởng nhóm kiểm thử',
          isSystemAdmin: false,
        },
        {
          email: 'member@smartgrocery.test',
          username: 'member',
          fullName: 'Thành viên kiểm thử',
          isSystemAdmin: false,
        },
        {
          email: 'member2@smartgrocery.test',
          username: 'member2',
          fullName: 'Thành viên kiểm thử 2',
          isSystemAdmin: false,
        },
      ];
      const seededUsers = new Map<string, { id: string; email: string }>();
      for (const testUser of testUsers) {
        const existingUser = await tx.user.findFirst({
          where: {
            email: { equals: testUser.email, mode: 'insensitive' },
          },
          select: { id: true, email: true },
        });
        const user = existingUser
          ? await tx.user.update({
              where: { id: existingUser.id },
              data: {
                username: testUser.username,
                fullName: testUser.fullName,
                passwordHash,
                isActive: true,
                isSystemAdmin: testUser.isSystemAdmin,
                emailVerifiedAt: verifiedAt,
              },
              select: { id: true, email: true },
            })
          : await tx.user.create({
              data: {
                email: testUser.email,
                username: testUser.username,
                fullName: testUser.fullName,
                passwordHash,
                isActive: true,
                isSystemAdmin: testUser.isSystemAdmin,
                emailVerifiedAt: verifiedAt,
              },
              select: { id: true, email: true },
            });
        seededUsers.set(testUser.username, user);
      }

      const leader = seededUsers.get('leader');
      const member = seededUsers.get('member');
      const member2 = seededUsers.get('member2');
      if (!leader || !member || !member2)
        throw new Error('Failed to prepare test users');

      let group = await tx.familyGroup.findFirst({
        where: { name: 'Gia đình kiểm thử' },
        select: { id: true },
      });
      if (!group) {
        group = await tx.familyGroup.create({
          data: {
            name: 'Gia đình kiểm thử',
            createdByUserId: leader.id,
          },
          select: { id: true },
        });
      }

      await tx.groupMember.upsert({
        where: {
          groupId_userId: { groupId: group.id, userId: leader.id },
        },
        create: {
          groupId: group.id,
          userId: leader.id,
          role: GroupMemberRole.LEADER,
        },
        update: { role: GroupMemberRole.LEADER },
      });
      await tx.groupMember.upsert({
        where: {
          groupId_userId: { groupId: group.id, userId: member.id },
        },
        create: {
          groupId: group.id,
          userId: member.id,
          role: GroupMemberRole.MEMBER,
        },
        update: { role: GroupMemberRole.MEMBER },
      });
      await tx.groupMember.upsert({
        where: {
          groupId_userId: { groupId: group.id, userId: member2.id },
        },
        create: {
          groupId: group.id,
          userId: member2.id,
          role: GroupMemberRole.MEMBER,
        },
        update: { role: GroupMemberRole.MEMBER },
      });

      let roommateGroup = await tx.familyGroup.findFirst({
        where: { name: 'Nhóm phòng trọ kiểm thử' },
        select: { id: true },
      });
      if (!roommateGroup) {
        roommateGroup = await tx.familyGroup.create({
          data: {
            name: 'Nhóm phòng trọ kiểm thử',
            createdByUserId: member.id,
          },
          select: { id: true },
        });
      }
      await tx.groupMember.upsert({
        where: {
          groupId_userId: { groupId: roommateGroup.id, userId: member.id },
        },
        create: {
          groupId: roommateGroup.id,
          userId: member.id,
          role: GroupMemberRole.LEADER,
        },
        update: { role: GroupMemberRole.LEADER },
      });
      await tx.groupMember.upsert({
        where: {
          groupId_userId: { groupId: roommateGroup.id, userId: member2.id },
        },
        create: {
          groupId: roommateGroup.id,
          userId: member2.id,
          role: GroupMemberRole.MEMBER,
        },
        update: { role: GroupMemberRole.MEMBER },
      });

      const carrot = await tx.food.findFirst({
        where: { name: { equals: 'Cà rốt', mode: 'insensitive' } },
      });
      const rice = await tx.food.findFirst({
        where: { name: { equals: 'Gạo', mode: 'insensitive' } },
      });
      const egg = await tx.food.findFirst({
        where: { name: { equals: 'Trứng gà', mode: 'insensitive' } },
      });
      const milk = await tx.food.findFirst({
        where: { name: { equals: 'Sữa tươi', mode: 'insensitive' } },
      });
      if (!carrot || !rice || !egg || !milk)
        throw new Error('Test catalog data is missing');

      let packagedMilk = await tx.packagedProduct.findUnique({
        where: { barcode: '8938501234567' },
        select: { id: true },
      });
      if (!packagedMilk) {
        packagedMilk = await tx.packagedProduct.create({
          data: {
            foodId: milk.id,
            barcode: '8938501234567',
            brand: 'SmartGrocery',
            packageQuantity: '1000',
            packageUnitId: milk.defaultUnitId,
            imageStoragePath: null,
          },
          select: { id: true },
        });
      } else {
        await tx.packagedProduct.update({
          where: { id: packagedMilk.id },
          data: {
            foodId: milk.id,
            brand: 'SmartGrocery',
            packageQuantity: '1000',
            packageUnitId: milk.defaultUnitId,
          },
        });
      }

      const expiry = new Date();
      expiry.setUTCDate(expiry.getUTCDate() + 3);
      const expiryDate = new Date(
        Date.UTC(
          expiry.getUTCFullYear(),
          expiry.getUTCMonth(),
          expiry.getUTCDate(),
        ),
      );

      await tx.fridgeItem.upsert({
        where: { id: '00000000-0000-4000-8000-000000000001' },
        update: {
          quantity: '2',
          expiryDate,
          storageLocation: 'Ngăn rau',
        },
        create: {
          id: '00000000-0000-4000-8000-000000000001',
          groupId: group.id,
          foodId: carrot.id,
          unitId: carrot.defaultUnitId,
          createdByUserId: leader.id,
          quantity: '2',
          expiryDate,
          storageLocation: 'Ngăn rau',
          note: 'Dữ liệu mẫu kiểm thử',
        },
      });
      await tx.fridgeItem.upsert({
        where: { id: '00000000-0000-4000-8000-000000000002' },
        update: {
          quantity: '5',
          storageLocation: 'Ngăn khô',
        },
        create: {
          id: '00000000-0000-4000-8000-000000000002',
          groupId: group.id,
          foodId: rice.id,
          unitId: rice.defaultUnitId,
          createdByUserId: leader.id,
          quantity: '5',
          storageLocation: 'Ngăn khô',
        },
      });

      const shoppingName = 'Danh sách mua sắm kiểm thử';
      let shoppingList = await tx.shoppingList.findFirst({
        where: { groupId: group.id, name: shoppingName },
        select: { id: true },
      });
      if (!shoppingList) {
        shoppingList = await tx.shoppingList.create({
          data: {
            groupId: group.id,
            createdByUserId: leader.id,
            assignedToUserId: member.id,
            name: shoppingName,
            note: 'Dữ liệu mẫu để kiểm thử phân công mua sắm',
            plannedDate: new Date(),
            budgetAmount: '500000',
            currency: 'VND',
            status: ShoppingListStatus.OPEN,
            items: {
              create: [
                {
                  foodId: carrot.id,
                  unitId: carrot.defaultUnitId,
                  assignedToUserId: member.id,
                  quantityPlanned: '2',
                  estimatedUnitPrice: '25000',
                },
                {
                  foodId: egg.id,
                  unitId: egg.defaultUnitId,
                  assignedToUserId: member.id,
                  quantityPlanned: '10',
                  estimatedUnitPrice: '3500',
                },
              ],
            },
          },
          select: { id: true },
        });
      }

      const recipeName = 'Cơm trứng cà rốt';
      let recipe = await tx.recipe.findFirst({
        where: { groupId: group.id, name: recipeName },
        select: { id: true },
      });
      if (!recipe) {
        recipe = await tx.recipe.create({
          data: {
            groupId: group.id,
            createdByUserId: leader.id,
            name: recipeName,
            description: 'Công thức kiểm thử',
            servings: '2',
            ingredients: {
              create: [
                {
                  foodId: rice.id,
                  unitId: rice.defaultUnitId,
                  quantity: '0.3',
                  sortOrder: 0,
                },
                {
                  foodId: egg.id,
                  unitId: egg.defaultUnitId,
                  quantity: '2',
                  sortOrder: 1,
                },
                {
                  foodId: carrot.id,
                  unitId: carrot.defaultUnitId,
                  quantity: '0.2',
                  sortOrder: 2,
                },
              ],
            },
          },
          select: { id: true },
        });
      }

      const plannedDate = new Date();
      plannedDate.setUTCDate(plannedDate.getUTCDate() + 1);
      const plannedDateOnly = new Date(
        Date.UTC(
          plannedDate.getUTCFullYear(),
          plannedDate.getUTCMonth(),
          plannedDate.getUTCDate(),
        ),
      );
      const existingPlan = await tx.mealPlan.findFirst({
        where: {
          groupId: group.id,
          plannedDate: plannedDateOnly,
          mealPeriod: MealType.DINNER,
        },
        select: { id: true },
      });
      if (!existingPlan) {
        await tx.mealPlan.create({
          data: {
            groupId: group.id,
            createdByUserId: leader.id,
            plannedDate: plannedDateOnly,
            mealPeriod: MealType.DINNER,
            status: MealPlanStatus.PLANNED,
            note: 'Bữa tối kiểm thử',
            items: {
              create: [
                {
                  recipeId: recipe.id,
                  servings: '2',
                  sortOrder: 0,
                },
              ],
            },
          },
        });
      }
    },
    { timeout: 30000 },
  );
  console.log('Catalog and test data seed completed.');
  console.log('Test passwords: 123456');
  console.log('Admin: admin@smartgrocery.test');
  console.log('Leader: leader@smartgrocery.test');
  console.log('Member: member@smartgrocery.test');
  console.log('Member 2: member2@smartgrocery.test');
}
seed()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

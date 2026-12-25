import { RecipesService } from './recipes.service';

jest.mock('../database/prisma.service', () => ({ PrismaService: class {} }));

describe('RecipesService transactions', () => {
  it('replaces ingredients and recipe fields in one transaction', async () => {
    const tx = {
      recipeIngredient: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      recipe: { update: jest.fn().mockResolvedValue({ id: 'recipe-a' }) },
    };
    const transaction = jest.fn(
      async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx),
    );
    const prisma = { $transaction: transaction };
    const domain = {
      assertFood: jest.fn(),
      assertUnit: jest.fn(),
      assertUnitSelection: jest.fn(),
      assertMember: jest.fn(),
    };
    const service = new RecipesService(prisma as never, domain as never);
    jest
      .spyOn(service, 'findOne')
      .mockResolvedValue({ id: 'recipe-a', groupId: 'group-a' } as never);

    await service.update({ userId: 'user-a', groupId: 'group-a' }, 'recipe-a', {
      scope: 'GROUP' as never,
      ingredients: [{ foodId: 'food-a', unitId: 'unit-a', quantity: '2' }],
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.recipeIngredient.deleteMany).toHaveBeenCalledWith({
      where: { recipeId: 'recipe-a' },
    });
    expect(tx.recipe.update).toHaveBeenCalledTimes(1);
  });
});

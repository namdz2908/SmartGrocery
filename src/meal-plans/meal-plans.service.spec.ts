import { ConflictException } from '@nestjs/common';
import { MealPlanStatus } from '../../generated/prisma/enums';
import { MealPlansService } from './meal-plans.service';

jest.mock('../database/prisma.service', () => ({ PrismaService: class {} }));

describe('MealPlansService state transitions', () => {
  const context = { userId: 'user-a', groupId: 'group-a' };

  it('treats a repeated completion request as idempotent', async () => {
    const prisma = { mealPlan: { update: jest.fn() } };
    const service = new MealPlansService(
      prisma as never,
      {} as never,
      {} as never,
    );
    const completed = {
      id: 'plan-a',
      status: MealPlanStatus.COMPLETED,
      items: [],
    };
    jest.spyOn(service, 'findOne').mockResolvedValue(completed as never);

    await expect(
      service.transition(context, 'plan-a', {
        status: MealPlanStatus.COMPLETED,
      }),
    ).resolves.toBe(completed);
    expect(prisma.mealPlan.update).not.toHaveBeenCalled();
  });

  it('does not allow a completed plan to be cancelled', async () => {
    const service = new MealPlansService({} as never, {} as never, {} as never);
    jest.spyOn(service, 'findOne').mockResolvedValue({
      id: 'plan-a',
      status: MealPlanStatus.COMPLETED,
      items: [],
    } as never);

    await expect(
      service.transition(context, 'plan-a', {
        status: MealPlanStatus.CANCELLED,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

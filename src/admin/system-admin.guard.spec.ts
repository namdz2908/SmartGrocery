import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { SystemAdminGuard } from './system-admin.guard';

describe('SystemAdminGuard', () => {
  const guard = new SystemAdminGuard();

  const contextFor = (user?: { isSystemAdmin: boolean }) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as ExecutionContext;

  it('allows a verified system admin attached by the JWT guard', () => {
    expect(guard.canActivate(contextFor({ isSystemAdmin: true }))).toBe(true);
  });

  it('rejects ordinary users and requests without an authenticated user', () => {
    expect(() =>
      guard.canActivate(contextFor({ isSystemAdmin: false })),
    ).toThrow(ForbiddenException);
    expect(() => guard.canActivate(contextFor())).toThrow(ForbiddenException);
  });
});

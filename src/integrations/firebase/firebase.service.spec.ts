jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));

import { FirebaseService } from './firebase.service';

describe('FirebaseService', () => {
  it('runs in dry-run mode when Firebase credentials are not configured', async () => {
    const configService = { get: jest.fn().mockReturnValue(undefined) };
    const service = new FirebaseService(configService as never);
    service.onModuleInit();

    expect(service.isConfigured()).toBe(false);

    const result = await service.sendMulticast(['token-1', 'token-2'], {
      title: 'Test',
      body: 'Body',
    });

    expect(result.dryRun).toBe(true);
    expect(result.successCount).toBe(2);
    expect(result.failureCount).toBe(0);
    expect(result.providerMessageId).toMatch(/^dry-run-/);
  });

  it('returns empty result cleanly when token list is empty', async () => {
    const configService = { get: jest.fn().mockReturnValue(undefined) };
    const service = new FirebaseService(configService as never);
    service.onModuleInit();

    const result = await service.sendMulticast([], {
      title: 'Test',
      body: 'Body',
    });

    expect(result.successCount).toBe(0);
    expect(result.errorMessage).toBeTruthy();
  });
});

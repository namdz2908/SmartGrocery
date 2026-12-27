/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-assignment -- Prisma mocks in this spec use dynamic query shapes. */
jest.mock('@nestjs/jwt', () => ({
  JwtService: class JwtService {},
}));
jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));
jest.mock('../database/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));
jest.mock('../mail/mail.service', () => ({
  MailService: class MailService {},
}));

import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../database/prisma.service';
import { MailService } from '../mail/mail.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ForbiddenException,
  HttpStatus,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import {
  comparePasswordHelper,
  hashPasswordHelper,
} from '../common/utils/hashPassword';
import { createHash } from 'node:crypto';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: {
      create: jest.Mock;
      findFirst: jest.Mock;
      updateMany: jest.Mock;
    };
    authRefreshToken: {
      create: jest.Mock;
      findUnique: jest.Mock;
      updateMany: jest.Mock;
    };
    emailVerificationToken: {
      count: jest.Mock;
      create: jest.Mock;
      findFirst: jest.Mock;
      updateMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let mailService: {
    sendVerificationEmail: jest.Mock;
  };
  let jwtService: {
    signAsync: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      user: {
        create: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      authRefreshToken: {
        create: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      emailVerificationToken: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({}),
        findFirst: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn((callback) =>
        callback({
          emailVerificationToken: {
            updateMany: prisma.emailVerificationToken.updateMany,
          },
          authRefreshToken: {
            create: prisma.authRefreshToken.create,
            updateMany: prisma.authRefreshToken.updateMany,
          },
          user: { updateMany: prisma.user.updateMany },
        }),
      ),
    };
    mailService = {
      sendVerificationEmail: jest.fn().mockResolvedValue(undefined),
    };
    jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed-access-token'),
    };
    const configService = {
      getOrThrow: jest.fn().mockReturnValue('2592000'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: MailService, useValue: mailService },
        { provide: JwtService, useValue: jwtService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('registers an inactive account and emails a six-digit verification code', async () => {
    prisma.user.create.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      fullName: 'Test User',
      emailVerifiedAt: null,
    });

    await expect(
      service.register({
        email: ' Person@Example.com ',
        password: 'correct-password',
        name: ' Test User ',
      }),
    ).resolves.toEqual({
      id: 'user-id',
      email: 'person@example.com',
      fullName: 'Test User',
      emailVerifiedAt: null,
      verificationEmailStatus: 'PENDING',
    });

    const [createUserCall] = prisma.user.create.mock.calls;
    expect(createUserCall[0].data).toEqual(
      expect.objectContaining({
        email: 'person@example.com',
        fullName: 'Test User',
        isActive: false,
        passwordHash: expect.any(String),
        verificationTokens: {
          create: {
            tokenHash: expect.any(String),
            expiresAt: expect.any(Date),
          },
        },
      }),
    );

    const [email, name, verificationCode] =
      mailService.sendVerificationEmail.mock.calls[0];
    expect([email, name]).toEqual(['person@example.com', 'Test User']);
    expect(verificationCode).toMatch(/^\d{6}$/);
    await expect(
      comparePasswordHelper(
        verificationCode,
        createUserCall[0].data.verificationTokens.create.tokenHash,
      ),
    ).resolves.toBe(true);
  });

  it('returns registration while email delivery is pending and logs failures', async () => {
    prisma.user.create.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      fullName: 'Test User',
      emailVerifiedAt: null,
    });
    mailService.sendVerificationEmail.mockRejectedValue(
      new Error('SMTP authentication failed'),
    );
    const logError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});

    try {
      await expect(
        service.register({
          email: 'person@example.com',
          password: 'correct-password',
          name: 'Test User',
        }),
      ).resolves.toMatchObject({
        id: 'user-id',
        verificationEmailStatus: 'PENDING',
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(logError).toHaveBeenCalledWith(
        'Không gửi được email xác minh tài khoản',
        expect.stringContaining('SMTP authentication failed'),
      );
    } finally {
      logError.mockRestore();
    }
  });

  it('does not wait for a stalled SMTP server before returning registration', async () => {
    prisma.user.create.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      fullName: 'Test User',
      emailVerifiedAt: null,
    });
    mailService.sendVerificationEmail.mockImplementation(
      () => new Promise(() => {}),
    );

    await expect(
      service.register({
        email: 'person@example.com',
        password: 'correct-password',
        name: 'Test User',
      }),
    ).resolves.toMatchObject({ verificationEmailStatus: 'PENDING' });
  });

  it('resends a hashed verification code to an unverified account', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      fullName: 'Test User',
      emailVerifiedAt: null,
    });

    await expect(
      service.sendVerificationCode({ email: ' Person@Example.com ' }),
    ).resolves.toEqual({
      message: 'Yêu cầu gửi mã xác minh đã được tiếp nhận',
      deliveryStatus: 'PENDING',
    });

    expect(prisma.emailVerificationToken.count).toHaveBeenCalledWith({
      where: {
        userId: 'user-id',
        createdAt: { gte: expect.any(Date) },
      },
    });
    const [email, name, verificationCode] =
      mailService.sendVerificationEmail.mock.calls[0];
    const [createCall] = prisma.emailVerificationToken.create.mock.calls;
    expect([email, name]).toEqual(['person@example.com', 'Test User']);
    expect(verificationCode).toMatch(/^\d{6}$/);
    await expect(
      comparePasswordHelper(verificationCode, createCall[0].data.tokenHash),
    ).resolves.toBe(true);
  });

  it('rate limits repeated verification email requests', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      fullName: 'Test User',
      emailVerifiedAt: null,
    });
    prisma.emailVerificationToken.count.mockResolvedValue(2);

    await expect(
      service.sendVerificationCode({ email: 'person@example.com' }),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
    expect(prisma.emailVerificationToken.create).not.toHaveBeenCalled();
    expect(mailService.sendVerificationEmail).not.toHaveBeenCalled();
  });

  it('authenticates a verified active user and returns a signed access token', async () => {
    const passwordHash = await hashPasswordHelper('correct-password');
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      fullName: 'Test User',
      passwordHash,
      emailVerifiedAt: new Date(),
      isActive: true,
      isSystemAdmin: false,
    });

    const result = await service.login({
      email: ' Person@Example.com ',
      password: 'correct-password',
    });

    expect(result).toEqual({
      accessToken: 'signed-access-token',
      refreshToken: expect.any(String),
      tokenType: 'Bearer',
      user: {
        id: 'user-id',
        email: 'person@example.com',
        fullName: 'Test User',
        isSystemAdmin: false,
      },
    });
    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: 'user-id',
      email: 'person@example.com',
    });
    const [createRefreshTokenCall] = prisma.authRefreshToken.create.mock.calls;
    expect(createRefreshTokenCall[0].data.userId).toBe('user-id');
    expect(createRefreshTokenCall[0].data.tokenHash).toBe(
      createHash('sha256').update(result.refreshToken).digest('hex'),
    );
  });

  it('rejects invalid credentials without distinguishing an unknown email', async () => {
    prisma.user.findFirst.mockResolvedValue(null);

    await expect(
      service.login({
        email: 'missing@example.com',
        password: 'wrong-password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });

  it('rejects a wrong password', async () => {
    const passwordHash = await hashPasswordHelper('correct-password');
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      fullName: 'Test User',
      passwordHash,
      emailVerifiedAt: new Date(),
      isActive: true,
      isSystemAdmin: false,
    });

    await expect(
      service.login({
        email: 'person@example.com',
        password: 'wrong-password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });

  it('allows an active account even when email verification is pending', async () => {
    const passwordHash = await hashPasswordHelper('correct-password');
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      fullName: 'Test User',
      passwordHash,
      emailVerifiedAt: null,
      isActive: true,
      isSystemAdmin: false,
    });

    await expect(
      service.login({
        email: 'person@example.com',
        password: 'correct-password',
      }),
    ).resolves.toMatchObject({
      tokenType: 'Bearer',
      user: {
        id: 'user-id',
        email: 'person@example.com',
        fullName: 'Test User',
        isSystemAdmin: false,
      },
    });
    expect(jwtService.signAsync).toHaveBeenCalled();
  });

  it('rejects an inactive account', async () => {
    const passwordHash = await hashPasswordHelper('correct-password');
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      fullName: 'Test User',
      passwordHash,
      emailVerifiedAt: new Date(),
      isActive: false,
    });

    await expect(
      service.login({
        email: 'person@example.com',
        password: 'correct-password',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });

  it('rotates a valid refresh token and persists only its hash', async () => {
    const currentRefreshToken = 'current-refresh-token';
    const now = new Date();
    prisma.authRefreshToken.findUnique.mockResolvedValue({
      id: 'stored-token-id',
      revokedAt: null,
      expiresAt: new Date(now.getTime() + 60_000),
      user: {
        id: 'user-id',
        email: 'person@example.com',
        emailVerifiedAt: new Date(),
        isActive: true,
      },
    });

    const result = await service.refreshToken({
      refreshToken: currentRefreshToken,
    });

    expect(result).toEqual({
      accessToken: 'signed-access-token',
      refreshToken: expect.any(String),
      tokenType: 'Bearer',
    });
    expect(result.refreshToken).not.toBe(currentRefreshToken);
    expect(prisma.authRefreshToken.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tokenHash: createHash('sha256')
            .update(currentRefreshToken)
            .digest('hex'),
        },
      }),
    );
    expect(prisma.authRefreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'stored-token-id',
          revokedAt: null,
        }),
      }),
    );
    const [createNextTokenCall] = prisma.authRefreshToken.create.mock.calls;
    expect(createNextTokenCall[0].data.userId).toBe('user-id');
    expect(createNextTokenCall[0].data.tokenHash).toBe(
      createHash('sha256').update(result.refreshToken).digest('hex'),
    );
    expect(createNextTokenCall[0].data.tokenHash).not.toBe(result.refreshToken);
  });

  it('rejects an expired refresh token', async () => {
    prisma.authRefreshToken.findUnique.mockResolvedValue({
      id: 'expired-token-id',
      revokedAt: null,
      expiresAt: new Date(Date.now() - 1_000),
      user: {
        id: 'user-id',
        email: 'person@example.com',
        emailVerifiedAt: new Date(),
        isActive: true,
      },
    });

    await expect(
      service.refreshToken({ refreshToken: 'expired-refresh-token' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a revoked refresh token', async () => {
    prisma.authRefreshToken.findUnique.mockResolvedValue({
      id: 'revoked-token-id',
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'user-id',
        email: 'person@example.com',
        emailVerifiedAt: new Date(),
        isActive: true,
      },
    });
    await expect(
      service.refreshToken({ refreshToken: 'revoked-refresh-token' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('verifies an email by consuming the code and activating the account atomically', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-id',
      emailVerifiedAt: null,
    });
    prisma.emailVerificationToken.findFirst.mockResolvedValue({
      id: 'verification-token-id',
      tokenHash: await hashPasswordHelper('042731'),
    });

    await expect(
      service.verifyEmail({
        email: ' Person@Example.com ',
        code: '042731',
      }),
    ).resolves.toEqual({ message: 'Email xác thực thành công' });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.emailVerificationToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'verification-token-id',
          consumedAt: null,
        }),
        data: { consumedAt: expect.any(Date) },
      }),
    );
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-id', emailVerifiedAt: null },
      data: {
        emailVerifiedAt: expect.any(Date),
        isActive: true,
      },
    });
  });

  it('does not consume a verification code when it is incorrect', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-id',
      emailVerifiedAt: null,
    });
    prisma.emailVerificationToken.findFirst.mockResolvedValue({
      id: 'verification-token-id',
      tokenHash: await hashPasswordHelper('042731'),
    });

    await expect(
      service.verifyEmail({ email: 'person@example.com', code: '111111' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('revokes an active refresh token on logout', async () => {
    const refreshToken = 'logout-refresh-token';

    await expect(service.logout({ refreshToken })).resolves.toEqual({
      message: 'Logout successful',
    });
    expect(prisma.authRefreshToken.updateMany).toHaveBeenCalledWith({
      where: {
        tokenHash: createHash('sha256').update(refreshToken).digest('hex'),
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });
  });
});

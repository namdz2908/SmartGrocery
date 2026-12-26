import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../database/prisma.service';
import {
  LoginDto,
  LogoutDto,
  RefreshTokenDto,
  RegisterDto,
  SendVerificationCodeDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import {
  comparePasswordHelper,
  hashPasswordHelper,
} from '../common/utils/hashPassword';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { MailService } from '../mail/mail.service';

const VERIFICATION_CODE_TTL_MS = 5 * 60 * 1000;
const VERIFICATION_EMAIL_RESEND_WINDOW_MS = 60 * 1000;
const MAX_VERIFICATION_EMAILS_PER_WINDOW = 2;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async register(registerDto: RegisterDto) {
    const { email, password, name } = registerDto;

    // check email
    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await this.prisma.user.findFirst({
      where: {
        email: {
          equals: normalizedEmail,
          mode: 'insensitive',
        },
      },
    });

    if (existingUser) {
      throw new BadRequestException(
        `Email: ${email} đã tồn tại. Vui lòng sử dụng email khác.`,
      );
    }

    // hash password
    const hashedPassword = await hashPasswordHelper(password);
    if (!hashedPassword) {
      // Ném lỗi nếu việc mã hóa gặp sự cố
      throw new InternalServerErrorException('Lỗi mã hóa mật khẩu.');
    }

    // Sinh mã xác nhận đăng ký (verification token) để gửi email xác thực
    const verificationToken = randomInt(0, 1000000).toString().padStart(6, '0'); // Sinh mã 6 chữ số
    const tokenHash = await hashPasswordHelper(verificationToken); // Mã hóa mã xác nhận trước khi lưu vào cơ sở dữ liệu
    if (!tokenHash) {
      throw new InternalServerErrorException('Lỗi mã hóa mã xác nhận.');
    }

    // create user
    const newUser = await this.prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash: hashedPassword,
        fullName: name.trim(),
        isActive: false,
        verificationTokens: {
          create: {
            tokenHash: tokenHash,
            expiresAt: new Date(Date.now() + VERIFICATION_CODE_TTL_MS),
          },
        },
      },
      // select chỉ định các trường được trả về sau khi tạo người dùng mới, tránh trả về thông tin nhạy cảm như mật khẩu
      select: {
        id: true,
        email: true,
        fullName: true,
        emailVerifiedAt: true,
      },
    });

    this.dispatchVerificationEmail(
      newUser.email,
      newUser.fullName,
      verificationToken,
    );

    return { ...newUser, verificationEmailStatus: 'PENDING' };
  }

  async login(loginDto: LoginDto) {
    const normalizedEmail = loginDto.email.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: {
        email: {
          equals: normalizedEmail,
          mode: 'insensitive',
        },
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        passwordHash: true,
        emailVerifiedAt: true,
        isActive: true,
        isSystemAdmin: true,
      },
    });

    if (
      !user ||
      !(await comparePasswordHelper(loginDto.password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Email hoặc mật khẩu không chính xác');
    }

    if (!user.emailVerifiedAt) {
      throw new ForbiddenException({
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Vui lòng xác minh email trước khi đăng nhập',
      });
    }

    if (!user.isActive) {
      throw new ForbiddenException('Tài khoản hiện không hoạt động');
    }

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
    });
    const refreshToken = await this.createRefreshToken(user.id);

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        isSystemAdmin: user.isSystemAdmin,
      },
    };
  }

  async logout(logoutDto: LogoutDto) {
    await this.prisma.authRefreshToken.updateMany({
      where: {
        tokenHash: this.hashRefreshToken(logoutDto.refreshToken),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    return { message: 'Logout successful' };
  }

  async refreshToken(refreshTokenDto: RefreshTokenDto) {
    const now = new Date();
    const storedToken = await this.prisma.authRefreshToken.findUnique({
      where: { tokenHash: this.hashRefreshToken(refreshTokenDto.refreshToken) },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            emailVerifiedAt: true,
            isActive: true,
          },
        },
      },
    });

    if (
      !storedToken ||
      storedToken.revokedAt ||
      storedToken.expiresAt <= now ||
      !storedToken.user.emailVerifiedAt ||
      !storedToken.user.isActive
    ) {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ hoặc đã hết hạn',
      );
    }

    const accessToken = await this.jwtService.signAsync({
      sub: storedToken.user.id,
      email: storedToken.user.email,
    });
    const nextRefreshToken = this.generateRefreshToken();
    const nextTokenHash = this.hashRefreshToken(nextRefreshToken);
    const nextExpiresAt = this.getRefreshTokenExpiry(now);

    await this.prisma.$transaction(async (transaction) => {
      const revokedToken = await transaction.authRefreshToken.updateMany({
        where: {
          id: storedToken.id,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { revokedAt: now },
      });

      if (revokedToken.count !== 1) {
        throw new UnauthorizedException(
          'Refresh token không hợp lệ hoặc đã hết hạn',
        );
      }

      await transaction.authRefreshToken.create({
        data: {
          userId: storedToken.user.id,
          tokenHash: nextTokenHash,
          expiresAt: nextExpiresAt,
        },
      });
    });

    return {
      accessToken,
      refreshToken: nextRefreshToken,
      tokenType: 'Bearer',
    };
  }

  async sendVerificationCode(dto: SendVerificationCodeDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: normalizedEmail, mode: 'insensitive' },
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        emailVerifiedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Không tìm thấy tài khoản với email này');
    }
    if (user.emailVerifiedAt) {
      throw new ConflictException('Tài khoản này đã được xác minh email');
    }

    const now = new Date();
    const recentRequestCount = await this.prisma.emailVerificationToken.count({
      where: {
        userId: user.id,
        createdAt: {
          gte: new Date(now.getTime() - VERIFICATION_EMAIL_RESEND_WINDOW_MS),
        },
      },
    });

    if (recentRequestCount >= MAX_VERIFICATION_EMAILS_PER_WINDOW) {
      throw new HttpException(
        'Bạn đã yêu cầu gửi mã quá nhiều lần. Vui lòng đợi một phút rồi thử lại.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const verificationCode = randomInt(0, 1000000).toString().padStart(6, '0');
    const tokenHash = await hashPasswordHelper(verificationCode);
    if (!tokenHash) {
      throw new InternalServerErrorException('Lỗi mã hóa mã xác nhận.');
    }

    await this.prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt: new Date(now.getTime() + VERIFICATION_CODE_TTL_MS),
      },
    });

    this.dispatchVerificationEmail(user.email, user.fullName, verificationCode);

    return {
      message: 'Yêu cầu gửi mã xác minh đã được tiếp nhận',
      deliveryStatus: 'PENDING',
    };
  }

  async verifyEmail(verifyEmailDto: VerifyEmailDto) {
    const normalizedEmail = verifyEmailDto.email.trim().toLowerCase();
    const now = new Date();
    const user = await this.prisma.user.findFirst({
      where: {
        email: {
          equals: normalizedEmail,
          mode: 'insensitive',
        },
      },
      select: {
        id: true,
        emailVerifiedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.emailVerifiedAt) {
      return { message: 'Email already verified' };
    }

    const latestToken = await this.prisma.emailVerificationToken.findFirst({
      where: {
        userId: user.id,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    if (!latestToken) {
      throw new BadRequestException(
        'Mã xác minh không tồn tại hoặc đã hết hạn',
      );
    }

    const isCodeValid = await comparePasswordHelper(
      verifyEmailDto.code,
      latestToken.tokenHash,
    );
    if (!isCodeValid) {
      throw new BadRequestException('Mã xác minh không chính xác');
    }

    await this.prisma.$transaction(async (transaction) => {
      const consumedToken = await transaction.emailVerificationToken.updateMany(
        {
          where: {
            id: latestToken.id,
            consumedAt: null,
            expiresAt: { gt: now },
          },
          data: { consumedAt: now },
        },
      );

      if (consumedToken.count !== 1) {
        throw new BadRequestException(
          'Mã xác minh không tồn tại hoặc đã hết hạn',
        );
      }

      const verifiedUser = await transaction.user.updateMany({
        where: {
          id: user.id,
          emailVerifiedAt: null,
        },
        data: {
          emailVerifiedAt: now,
          isActive: true,
        },
      });

      if (verifiedUser.count !== 1) {
        throw new BadRequestException('Email đã được xác minh');
      }
    });

    return { message: 'Email xác thực thành công' };
  }

  private async createRefreshToken(userId: string): Promise<string> {
    const refreshToken = this.generateRefreshToken();
    await this.prisma.authRefreshToken.create({
      data: {
        userId,
        tokenHash: this.hashRefreshToken(refreshToken),
        expiresAt: this.getRefreshTokenExpiry(),
      },
    });
    return refreshToken;
  }

  private dispatchVerificationEmail(
    email: string,
    name: string,
    verificationCode: string,
  ): void {
    const reportFailure = (error: unknown) => {
      this.logger.error(
        'Không gửi được email xác minh tài khoản',
        error instanceof Error ? (error.stack ?? error.message) : String(error),
      );
    };

    try {
      void this.mailService
        .sendVerificationEmail(email, name, verificationCode)
        .catch(reportFailure);
    } catch (error) {
      reportFailure(error);
    }
  }

  private generateRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  private hashRefreshToken(refreshToken: string): string {
    return createHash('sha256').update(refreshToken).digest('hex');
  }

  private getRefreshTokenExpiry(now = new Date()): Date {
    const expiresIn = Number(
      this.configService.getOrThrow<string>('JWT_REFRESH_TOKEN_EXPIRATION'),
    );
    if (!Number.isSafeInteger(expiresIn) || expiresIn <= 0) {
      throw new Error(
        'JWT_REFRESH_TOKEN_EXPIRATION must be a positive number of seconds',
      );
    }

    return new Date(now.getTime() + expiresIn * 1000);
  }
}

import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { MailModule } from '../mail/mail.module';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { JwtStrategy } from './strategies/jwt.strategy';
import { DatabaseModule } from '../database/prisma.module';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    DatabaseModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => {
        const expiresIn = Number(
          configService.getOrThrow<string>('JWT_ACCESS_TOKEN_EXPIRATION'),
        );

        if (!Number.isInteger(expiresIn) || expiresIn <= 0) {
          throw new Error(
            'JWT_ACCESS_TOKEN_EXPIRATION must be a positive number of seconds',
          );
        }
        const refreshTokenExpiration = Number(
          configService.getOrThrow<string>('JWT_REFRESH_TOKEN_EXPIRATION'),
        );
        if (
          !Number.isSafeInteger(refreshTokenExpiration) ||
          refreshTokenExpiration <= 0
        ) {
          throw new Error(
            'JWT_REFRESH_TOKEN_EXPIRATION must be a positive number of seconds',
          );
        }
        return {
          secret: configService.getOrThrow<string>('JWT_ACCESS_TOKEN_SECRET'),
          signOptions: { expiresIn },
        };
      },
      inject: [ConfigService],
    }),
    MailModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, JwtAuthGuard],
  exports: [JwtModule, JwtAuthGuard],
})
export class AuthModule {}

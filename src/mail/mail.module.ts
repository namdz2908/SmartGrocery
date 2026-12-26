import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MailerModule } from '@nestjs-modules/mailer';
import { HandlebarsAdapter } from '@nestjs-modules/mailer/dist/adapters/handlebars.adapter';
import { MailService } from './mail.service';

export function normalizeSmtpPassword(host: string, password: string): string {
  const trimmedPassword = password.trim();
  return host.trim().toLowerCase() === 'smtp.gmail.com'
    ? trimmedPassword.replace(/\s/g, '')
    : trimmedPassword;
}

@Module({
  imports: [
    MailerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const host = configService.getOrThrow<string>('MAIL_HOST').trim();
        const port = Number(
          configService.getOrThrow<string>('MAIL_PORT').trim(),
        );
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
          throw new Error('MAIL_PORT must be a valid TCP port');
        }

        const password = normalizeSmtpPassword(
          host,
          configService.getOrThrow<string>('MAIL_PASS'),
        );

        return {
          transport: {
            host,
            port,
            secure: port === 465,
            requireTLS: port === 587,
            connectionTimeout: 10_000,
            greetingTimeout: 10_000,
            socketTimeout: 15_000,
            auth: {
              user: configService.getOrThrow<string>('MAIL_USER').trim(),
              pass: password,
            },
          },
          defaults: {
            from: configService.getOrThrow<string>('MAIL_FROM').trim(),
          },
          template: {
            dir: join(__dirname, 'templates'),
            adapter: new HandlebarsAdapter(),
            options: {
              strict: true,
            },
          },
        };
      },
    }),
  ],
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}

import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MailerModule } from '@nestjs-modules/mailer';
import { HandlebarsAdapter } from '@nestjs-modules/mailer/dist/adapters/handlebars.adapter';
import { MailService } from './mail.service';

@Module({
    imports: [
        MailerModule.forRootAsync({
            imports: [ConfigModule],
            inject: [ConfigService],
            useFactory: (configService: ConfigService) => {
                const port = Number(configService.getOrThrow<string>('MAIL_PORT'));

                return {
                    transport: {
                        host: configService.getOrThrow<string>('MAIL_HOST'),
                        port,
                        secure: true,
                        auth: {
                            user: configService.getOrThrow<string>('MAIL_USER'),
                            pass: configService.getOrThrow<string>('MAIL_PASS'),
                        },
                    },
                    defaults: {
                        from: configService.getOrThrow<string>('MAIL_FROM'),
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
export class MailModule { }
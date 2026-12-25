import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/prisma.module';
import { DevicesModule } from '../devices/devices.module';
import { FirebaseModule } from '../integrations/firebase/firebase.module';
import { ExpiryReminderJob } from './jobs/expiry-reminder.job';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    AuthModule,
    DevicesModule,
    FirebaseModule,
  ],
  controllers: [NotificationsController],
  providers: [NotificationsService, ExpiryReminderJob],
  exports: [NotificationsService, ExpiryReminderJob],
})
export class NotificationsModule {}

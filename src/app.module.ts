import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AdminModule } from './admin/admin.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/prisma.module';
import { CatalogModule } from './catalog/catalog.module';
import { DevicesModule } from './devices/devices.module';
import { FridgeModule } from './fridge/fridge.module';
import { GroupsModule } from './groups/groups.module';
import { MailModule } from './mail/mail.module';
import { MealPlansModule } from './meal-plans/meal-plans.module';
import { NotificationsModule } from './notifications/notifications.module';
import { RecipesModule } from './recipes/recipes.module';
import { ShoppingModule } from './shopping/shopping.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    CatalogModule,
    AdminModule,
    AuthModule,
    UsersModule,
    GroupsModule,
    MailModule,
    ShoppingModule,
    RecipesModule,
    MealPlansModule,
    DevicesModule,
    FridgeModule,
    NotificationsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

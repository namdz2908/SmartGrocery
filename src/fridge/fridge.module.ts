import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GroupDomainService } from '../common/domain/group-domain.service';
import { DatabaseModule } from '../database/prisma.module';
import { FridgeController } from './fridge.controller';
import { FridgeService } from './fridge.service';
import { InventoryEventsController } from './inventory-events.controller';
import { InventoryEventsService } from './inventory-events.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [FridgeController, InventoryEventsController],
  providers: [FridgeService, InventoryEventsService, GroupDomainService],
  exports: [FridgeService, InventoryEventsService],
})
export class FridgeModule {}

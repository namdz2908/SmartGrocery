import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { GroupDomainService } from '../common/domain/group-domain.service';
import { ShoppingController } from './shopping.controller';
import { ShoppingService } from './shopping.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [ShoppingController],
  providers: [ShoppingService, GroupDomainService],
  exports: [ShoppingService],
})
export class ShoppingModule {}

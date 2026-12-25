import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GroupDomainService } from '../common/domain/group-domain.service';
import { DatabaseModule } from '../database/prisma.module';
import { RecipesController } from './recipes.controller';
import { RecipesService } from './recipes.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [RecipesController],
  providers: [RecipesService, GroupDomainService],
  exports: [RecipesService],
})
export class RecipesModule {}

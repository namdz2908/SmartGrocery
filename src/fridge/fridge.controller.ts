import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GroupDomainService } from '../common/domain/group-domain.service';
import type { AuthenticatedRequest } from '../common/http/authenticated-request';
import {
  BulkCreateFridgeItemsDto,
  ConsumeByFoodDto,
  ConsumeFridgeItemDto,
  CreateFridgeItemDto,
  DiscardFridgeItemDto,
  ExpiringQueryDto,
  FridgeItemQueryDto,
  UpdateFridgeItemDto,
} from './dto/fridge.dto';
import { FridgeService } from './fridge.service';

@Controller('fridge-items')
@UseGuards(JwtAuthGuard)
export class FridgeController {
  constructor(
    private readonly fridge: FridgeService,
    private readonly domain: GroupDomainService,
  ) {}

  @Get()
  async findAll(
    @Req() request: AuthenticatedRequest,
    @Query() query: FridgeItemQueryDto,
  ) {
    return this.fridge.findAll(
      await this.domain.contextForRequest(request),
      query,
    );
  }

  @Get('summary')
  async summary(@Req() request: AuthenticatedRequest) {
    return this.fridge.summary(
      await this.domain.contextForRequest(request),
    );
  }

  @Get('expiring')
  async findExpiring(
    @Req() request: AuthenticatedRequest,
    @Query() query: ExpiringQueryDto,
  ) {
    return this.fridge.findExpiring(
      await this.domain.contextForRequest(request),
      query.days,
    );
  }

  @Get(':id')
  async findOne(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.fridge.findOne(
      await this.domain.contextForRequest(request),
      id,
    );
  }

  @Post()
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateFridgeItemDto,
  ) {
    return this.fridge.create(
      await this.domain.contextForRequest(request),
      dto,
    );
  }

  @Post('bulk')
  async createMany(
    @Req() request: AuthenticatedRequest,
    @Body() dto: BulkCreateFridgeItemsDto,
  ) {
    return this.fridge.createMany(
      await this.domain.contextForRequest(request),
      dto,
    );
  }

  @Post('consume-by-food')
  async consumeByFood(
    @Req() request: AuthenticatedRequest,
    @Body() dto: ConsumeByFoodDto,
  ) {
    return this.fridge.consumeByFood(
      await this.domain.contextForRequest(request),
      dto,
    );
  }

  @Patch(':id')
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFridgeItemDto,
  ) {
    return this.fridge.update(
      await this.domain.contextForRequest(request),
      id,
      dto,
    );
  }

  @Post(':id/consume')
  async consume(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConsumeFridgeItemDto,
  ) {
    return this.fridge.consume(
      await this.domain.contextForRequest(request),
      id,
      dto,
    );
  }

  @Post(':id/discard')
  async discard(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DiscardFridgeItemDto,
  ) {
    return this.fridge.discard(
      await this.domain.contextForRequest(request),
      id,
      dto,
    );
  }

  @Delete(':id')
  async remove(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.fridge.remove(
      await this.domain.contextForRequest(request),
      id,
    );
  }
}

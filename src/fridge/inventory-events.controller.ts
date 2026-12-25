import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GroupDomainService } from '../common/domain/group-domain.service';
import type { AuthenticatedRequest } from '../common/http/authenticated-request';
import {
  InventoryEventQueryDto,
  InventoryStatsQueryDto,
} from './dto/fridge.dto';
import { InventoryEventsService } from './inventory-events.service';

@Controller('inventory-events')
@UseGuards(JwtAuthGuard)
export class InventoryEventsController {
  constructor(
    private readonly events: InventoryEventsService,
    private readonly domain: GroupDomainService,
  ) {}

  @Get()
  async findAll(
    @Req() request: AuthenticatedRequest,
    @Query() query: InventoryEventQueryDto,
  ) {
    return this.events.findAll(
      await this.domain.contextForRequest(request),
      query,
    );
  }

  @Get('stats')
  async stats(
    @Req() request: AuthenticatedRequest,
    @Query() query: InventoryStatsQueryDto,
  ) {
    return this.events.stats(
      await this.domain.contextForRequest(request),
      query,
    );
  }
}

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
  AssignShoppingListDto,
  CreateShoppingItemDto,
  CreateShoppingListDto,
  ShoppingListQueryDto,
  TransitionShoppingListDto,
  UpdateShoppingItemDto,
  UpdateShoppingListDto,
  BudgetOptimizationDto,
} from './dto/shopping.dto';
import { ShoppingService } from './shopping.service';

@Controller('shopping-lists')
@UseGuards(JwtAuthGuard)
export class ShoppingController {
  constructor(
    private readonly shopping: ShoppingService,
    private readonly domain: GroupDomainService,
  ) {}

  @Post()
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateShoppingListDto,
  ) {
    return this.shopping.create(
      await this.domain.contextForRequest(request),
      dto,
    );
  }

  @Get()
  async findAll(
    @Req() request: AuthenticatedRequest,
    @Query() query: ShoppingListQueryDto,
  ) {
    return this.shopping.findAll(
      await this.domain.contextForRequest(request),
      query,
    );
  }

  @Get(':id')
  async findOne(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.shopping.findOne(
      await this.domain.contextForRequest(request),
      id,
    );
  }

  @Patch(':id')
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateShoppingListDto,
  ) {
    return this.shopping.update(
      await this.domain.contextForRequest(request),
      id,
      dto,
    );
  }

  @Delete(':id')
  async remove(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.shopping.remove(
      await this.domain.contextForRequest(request),
      id,
    );
  }

  @Patch(':id/assignee')
  async assign(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: AssignShoppingListDto,
  ) {
    return this.shopping.assign(
      await this.domain.contextForRequest(request),
      id,
      dto,
    );
  }

  @Post(':id/budget-preview')
  async budgetPreview(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: BudgetOptimizationDto,
  ) {
    return this.shopping.budgetPreview(
      await this.domain.contextForRequest(request),
      id,
      dto,
    );
  }

  @Patch(':id/status')
  async transition(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: TransitionShoppingListDto,
  ) {
    return this.shopping.transition(
      await this.domain.contextForRequest(request),
      id,
      dto,
    );
  }

  @Post(':id/items')
  async addItem(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CreateShoppingItemDto,
  ) {
    return this.shopping.addItem(
      await this.domain.contextForRequest(request),
      id,
      dto,
    );
  }

  @Patch(':id/items/:itemId')
  async updateItem(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: UpdateShoppingItemDto,
  ) {
    return this.shopping.updateItem(
      await this.domain.contextForRequest(request),
      id,
      itemId,
      dto,
    );
  }

  @Delete(':id/items/:itemId')
  async removeItem(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
  ) {
    return this.shopping.removeItem(
      await this.domain.contextForRequest(request),
      id,
      itemId,
    );
  }
}

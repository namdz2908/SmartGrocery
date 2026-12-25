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
  CreateRecipeDto,
  RecipeQueryDto,
  UpdateRecipeDto,
} from './dto/recipe.dto';
import { RecipesService } from './recipes.service';

@Controller('recipes')
@UseGuards(JwtAuthGuard)
export class RecipesController {
  constructor(
    private readonly recipes: RecipesService,
    private readonly domain: GroupDomainService,
  ) {}

  @Post()
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateRecipeDto,
  ) {
    return this.recipes.create(
      await this.domain.contextForRequest(request),
      dto,
    );
  }

  @Get()
  async findAll(
    @Req() request: AuthenticatedRequest,
    @Query() query: RecipeQueryDto,
  ) {
    return this.recipes.findAll(
      await this.domain.contextForRequest(request),
      query,
    );
  }

  @Get(':id')
  async findOne(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.recipes.findOne(
      await this.domain.contextForRequest(request),
      id,
    );
  }

  @Patch(':id')
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateRecipeDto,
  ) {
    return this.recipes.update(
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
    return this.recipes.remove(
      await this.domain.contextForRequest(request),
      id,
    );
  }
}

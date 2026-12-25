import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export enum ShoppingListStatusInput {
  OPEN = 'OPEN',
  COMPLETED = 'COMPLETED',
  ARCHIVED = 'ARCHIVED',
}

export enum ShoppingItemStatusInput {
  PENDING = 'PENDING',
  PURCHASED = 'PURCHASED',
  CANCELLED = 'CANCELLED',
}

export class CreateShoppingItemDto {
  @IsUUID()
  foodId!: string;

  @IsOptional()
  @IsUUID()
  productId?: string | null;

  @IsOptional()
  @IsUUID()
  unitId?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  customUnit?: string | null;

  @IsNumberString()
  quantityPlanned!: string;

  @IsOptional()
  @IsNumberString()
  estimatedUnitPrice?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}

export class CreateShoppingListDto {
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  name!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  note?: string | null;

  @IsDateString({ strict: true })
  plannedDate!: string;

  @IsOptional()
  @IsNumberString()
  budgetAmount?: string | null;

  @IsOptional()
  @Transform(upper)
  @IsString()
  @Length(3, 3)
  @Matches(/^[A-Z]{3}$/)
  currency?: string;

  @IsOptional()
  @IsUUID()
  assignedToUserId?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateShoppingItemDto)
  items?: CreateShoppingItemDto[];
}

export class UpdateShoppingListDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  note?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  plannedDate?: string;

  @IsOptional()
  @IsNumberString()
  budgetAmount?: string | null;

  @IsOptional()
  @Transform(upper)
  @IsString()
  @Length(3, 3)
  @Matches(/^[A-Z]{3}$/)
  currency?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateShoppingItemDto)
  items?: CreateShoppingItemDto[];
}

export class UpdateShoppingItemDto {
  @IsOptional()
  @IsUUID()
  foodId?: string;

  @IsOptional()
  @IsUUID()
  productId?: string | null;

  @IsOptional()
  @IsUUID()
  unitId?: string | null;

  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  customUnit?: string | null;

  @IsOptional()
  @IsNumberString()
  quantityPlanned?: string;

  @IsOptional()
  @IsNumberString()
  estimatedUnitPrice?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string | null;

  @IsOptional()
  @IsNumberString()
  quantityPurchased?: string | null;

  @IsOptional()
  @IsNumberString()
  actualUnitPrice?: string | null;

  @IsOptional()
  @IsEnum(ShoppingItemStatusInput)
  status?: ShoppingItemStatusInput;
}

export class AssignShoppingListDto {
  @IsOptional()
  @IsUUID()
  assignedToUserId!: string | null;
}

export class TransitionShoppingListDto {
  @IsEnum(ShoppingListStatusInput)
  status!: ShoppingListStatusInput;
}

export class ShoppingListQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(ShoppingListStatusInput)
  status?: ShoppingListStatusInput;

  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}

export class BudgetOptimizationDto {
  @IsNumberString()
  budgetAmount!: string;

  @IsOptional()
  @Transform(upper)
  @IsString()
  @Length(3, 3)
  @Matches(/^[A-Z]{3}$/)
  currency?: string;
}

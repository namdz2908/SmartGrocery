import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsInt,
  Max,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export enum MealTypeInput {
  BREAKFAST = 'BREAKFAST',
  LUNCH = 'LUNCH',
  DINNER = 'DINNER',
}

export enum MealPlanStatusInput {
  PLANNED = 'PLANNED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export class MealPlanItemDto {
  @IsOptional()
  @IsUUID()
  foodId?: string;

  @IsOptional()
  @IsUUID()
  recipeId?: string;

  @IsOptional()
  @IsNumberString()
  quantity?: string | null;

  @IsOptional()
  @IsUUID()
  unitId?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  customUnit?: string | null;

  @IsOptional()
  @IsNumberString()
  servings?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class CreateMealPlanDto {
  @IsDateString({ strict: true })
  plannedDate!: string;

  @IsEnum(MealTypeInput)
  mealPeriod!: MealTypeInput;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  note?: string | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MealPlanItemDto)
  items!: MealPlanItemDto[];
}

export class UpdateMealPlanDto {
  @IsOptional()
  @IsDateString({ strict: true })
  plannedDate?: string;

  @IsOptional()
  @IsEnum(MealTypeInput)
  mealPeriod?: MealTypeInput;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  note?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MealPlanItemDto)
  items?: MealPlanItemDto[];
}

export class MealPlanQueryDto extends PaginationDto {
  @IsDateString({ strict: true })
  from!: string;

  @IsDateString({ strict: true })
  to!: string;

  @IsOptional()
  @IsEnum(MealPlanStatusInput)
  status?: MealPlanStatusInput;
}

export class MealPlanTransitionDto {
  @IsEnum(MealPlanStatusInput)
  status!: MealPlanStatusInput;
}

export class ShoppingSuggestionDto {
  @IsDateString({ strict: true })
  from!: string;

  @IsDateString({ strict: true })
  to!: string;
}

export class MealSuggestionDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  maxResults = 10;

  @IsOptional()
  @IsNumberString()
  servings?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID(undefined, { each: true })
  dietaryTagIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID(undefined, { each: true })
  allergenIds?: string[];
}

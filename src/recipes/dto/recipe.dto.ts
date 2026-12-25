import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export enum RecipeScopeInput {
  GROUP = 'GROUP',
  COMMON = 'COMMON',
}

export class RecipeIngredientDto {
  @IsUUID()
  foodId!: string;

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
  quantity!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  note?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class CreateRecipeDto {
  @IsOptional()
  @IsEnum(RecipeScopeInput)
  scope: RecipeScopeInput = RecipeScopeInput.GROUP;

  @Transform(trim)
  @IsString()
  @Length(1, 160)
  name!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(4000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50000)
  instructionsHtml?: string | null;

  @IsOptional()
  @IsNumberString()
  servings?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  imageStoragePath?: string | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecipeIngredientDto)
  ingredients!: RecipeIngredientDto[];
}

export class UpdateRecipeDto {
  @IsOptional()
  @IsEnum(RecipeScopeInput)
  scope?: RecipeScopeInput;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 160)
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(4000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50000)
  instructionsHtml?: string | null;

  @IsOptional()
  @IsNumberString()
  servings?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  imageStoragePath?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecipeIngredientDto)
  ingredients?: RecipeIngredientDto[];
}

export class RecipeQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(RecipeScopeInput)
  scope?: RecipeScopeInput;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(160)
  search?: string;
}

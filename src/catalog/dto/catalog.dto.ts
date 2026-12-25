import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PartialType } from '@nestjs/swagger';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
export class PageQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) search?: string;
  @IsOptional() @IsIn(['name', 'createdAt']) sortBy: 'name' | 'createdAt' =
    'name';
  @IsOptional() @IsIn(['asc', 'desc']) sortOrder: 'asc' | 'desc' = 'asc';
}
export class CatalogQueryDto extends PageQueryDto {
  @IsOptional() @IsUUID() groupId?: string;
}
export class FoodQueryDto extends CatalogQueryDto {
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  isActive?: boolean;
}
export class CreateCategoryDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(80) name!: string;
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description?: string;
  @ValidateIf((_o, v) => v !== undefined) @IsUUID() groupId?: string;
}
// Scope/owner are immutable. Updates never accept groupId or createdByUserId.
export class UpdateCategoryDto {
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description?: string;
}
export class CreateUnitDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(40) name!: string;
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  abbreviation!: string;
}
export class UpdateUnitDto extends PartialType(CreateUnitDto, {
  skipNullProperties: false,
}) {}
export class CreateFoodDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description?: string;
  @IsUUID() categoryId!: string;
  @IsOptional()
  @IsUUID()
  defaultUnitId?: string | null;
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  defaultCustomUnit?: string | null;
  @ValidateIf((_o, v) => v !== undefined) @IsUUID() groupId?: string;
}
export class UpdateFoodDto {
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description?: string;
  @ValidateIf((_o, v) => v !== undefined) @IsUUID() categoryId?: string;
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsUUID()
  defaultUnitId?: string | null;
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  defaultCustomUnit?: string | null;
  @ValidateIf((_o, v) => v !== undefined) @IsBoolean() isActive?: boolean;
}

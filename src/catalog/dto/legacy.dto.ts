import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
export class NameDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(80) name!: string;
}
export class RenameDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(80) oldName!: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(80) newName!: string;
}
export class LegacyUnitDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(40) unitName!: string;
}
export class LegacyFoodDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  foodCategoryName!: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(40) unitName!: string;
  @IsOptional() @IsUUID() groupId?: string;
}
export class LegacyFoodUpdateDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  newName?: string;
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  newCategory?: string;
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  newUnit?: string;
  @IsOptional() @IsUUID() groupId?: string;
}
export class LegacyFoodDeleteDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @IsOptional() @IsUUID() groupId?: string;
}

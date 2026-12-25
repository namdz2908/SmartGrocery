import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
  ArrayMaxSize,
  ArrayMinSize,
} from 'class-validator';
import { InventoryEventType } from '../../../generated/prisma/enums';
import { PaginationDto } from '../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const toBoolean = ({ value }: { value: unknown }) => {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return value;
};

/** Số dương tối đa 9 chữ số phần nguyên và 3 chữ số thập phân, khớp Decimal(12,3). */
export const QUANTITY_PATTERN = /^\d{1,9}(\.\d{1,3})?$/;
const QUANTITY_MESSAGE =
  'phải là số không âm dạng chuỗi, tối đa 3 chữ số thập phân (ví dụ "1.5")';
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export enum FridgeExpiryStatus {
  EXPIRED = 'EXPIRED',
  EXPIRING = 'EXPIRING',
  FRESH = 'FRESH',
  NO_EXPIRY = 'NO_EXPIRY',
}

export class CreateFridgeItemDto {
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

  @IsOptional()
  @IsUUID()
  productId?: string;

  @Matches(QUANTITY_PATTERN, { message: `quantity ${QUANTITY_MESSAGE}` })
  quantity!: string;

  @IsOptional()
  @Matches(DATE_ONLY_PATTERN, { message: 'expiryDate phải có dạng YYYY-MM-DD' })
  expiryDate?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  storageLocation?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class BulkCreateFridgeItemsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateFridgeItemDto)
  items!: CreateFridgeItemDto[];
}

export class UpdateFridgeItemDto {
  @IsOptional()
  @IsUUID()
  unitId?: string | null;

  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  customUnit?: string | null;

  /** Đặt lại số lượng (kiểm kê). Chênh lệch được ghi thành sự kiện ADJUSTED. */
  @IsOptional()
  @Matches(QUANTITY_PATTERN, { message: `quantity ${QUANTITY_MESSAGE}` })
  quantity?: string;

  /** Gửi null để xóa hạn sử dụng. */
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @Matches(DATE_ONLY_PATTERN, { message: 'expiryDate phải có dạng YYYY-MM-DD' })
  expiryDate?: string | null;

  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  storageLocation?: string | null;

  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}

export class ConsumeFridgeItemDto {
  @Matches(QUANTITY_PATTERN, { message: `quantity ${QUANTITY_MESSAGE}` })
  quantity!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class DiscardFridgeItemDto {
  /** Bỏ trống để bỏ toàn bộ số lượng còn lại của lô. */
  @IsOptional()
  @Matches(QUANTITY_PATTERN, { message: `quantity ${QUANTITY_MESSAGE}` })
  quantity?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class ConsumeByFoodDto {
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

  @Matches(QUANTITY_PATTERN, { message: `quantity ${QUANTITY_MESSAGE}` })
  quantity!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class FridgeItemQueryDto extends PaginationDto {
  @IsOptional()
  @IsUUID()
  foodId?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  storageLocation?: string;

  @IsOptional()
  @Transform(upper)
  @IsEnum(FridgeExpiryStatus)
  status?: FridgeExpiryStatus;

  /** Ngưỡng "sắp hết hạn" (ngày), mặc định 3. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(60)
  expiringWithinDays?: number;

  /** Mặc định chỉ trả các lô còn hàng (quantity > 0). */
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  includeEmpty?: boolean;

  @IsOptional()
  @IsIn(['expiryDate', 'addedAt'])
  sortBy?: 'expiryDate' | 'addedAt';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
}

export class ExpiringQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(60)
  days?: number;
}

export class InventoryEventQueryDto extends PaginationDto {
  @IsOptional()
  @IsUUID()
  foodId?: string;

  @IsOptional()
  @IsUUID()
  fridgeItemId?: string;

  @IsOptional()
  @Transform(upper)
  @IsEnum(InventoryEventType)
  eventType?: InventoryEventType;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}

export class InventoryStatsQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}

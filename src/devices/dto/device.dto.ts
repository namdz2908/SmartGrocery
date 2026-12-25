import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { DevicePlatform } from '../../../generated/prisma/enums';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class RegisterDeviceDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'fcmToken không được để trống' })
  @MaxLength(4096)
  fcmToken!: string;

  @Transform(upper)
  @IsEnum(DevicePlatform, { message: 'platform phải là IOS hoặc ANDROID' })
  platform!: DevicePlatform;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  deviceName?: string;
}

export class RemoveDeviceDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'fcmToken không được để trống' })
  @MaxLength(4096)
  fcmToken!: string;
}

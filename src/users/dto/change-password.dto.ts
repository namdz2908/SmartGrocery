import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'oldPassword không được để trống' })
  @MaxLength(72, { message: 'oldPassword không được vượt quá 72 ký tự' })
  oldPassword!: string;

  @IsString()
  @IsNotEmpty({ message: 'newPassword không được để trống' })
  @MinLength(8, { message: 'newPassword phải có ít nhất 8 ký tự' })
  @MaxLength(72, { message: 'newPassword không được vượt quá 72 ký tự' })
  newPassword!: string;
}

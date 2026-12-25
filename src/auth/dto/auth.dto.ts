import { Transform } from "class-transformer";
import {
    IsEmail,
    IsNotEmpty,
    IsString,
    Matches,
    MaxLength,
    MinLength,
} from "class-validator";

export class RegisterDto {
    @IsString()
    @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
    @IsEmail({}, { message: 'email không đúng định dạng' })
    @IsNotEmpty({ message: 'email không được để trống' })
    email!: string;

    @IsString()
    @IsNotEmpty({ message: 'password không được để trống' })
    @MinLength(8, { message: 'password phải có ít nhất 8 ký tự' })
    @MaxLength(72, { message: 'password không được vượt quá 72 ký tự' })
    password!: string;

    @IsString()
    // Loại bỏ khoảng trắng đầu/cuối trước khi validate để tên chỉ gồm khoảng trắng bị từ chối.
    @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
    @IsNotEmpty({ message: 'name không được để trống' })
    @MinLength(4, { message: 'name phải có ít nhất 4 ký tự' })
    @MaxLength(29, { message: 'name không được vượt quá 29 ký tự' })
    name!: string;
}

export class LoginDto {
    @IsString()
    @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
    @IsEmail({}, { message: 'email không đúng định dạng' })
    @IsNotEmpty({ message: 'email không được để trống' })
    email!: string;

    @IsString()
    @IsNotEmpty({ message: 'password không được để trống' })
    password!: string;
}

export class LogoutDto {
    @IsString()
    @IsNotEmpty({ message: 'refreshToken không được để trống' })
    @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'refreshToken không hợp lệ' })
    refreshToken!: string;
}

export class RefreshTokenDto {
    @IsString()
    @IsNotEmpty({ message: 'refreshToken không được để trống' })
    @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'refreshToken không hợp lệ' })
    refreshToken!: string;
}

export class SendVerificationCodeDto {
    @IsString()
    @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
    @IsEmail({}, { message: 'email không đúng định dạng' })
    @IsNotEmpty({ message: 'email không được để trống' })
    email!: string;
}

export class VerifyEmailDto {
    @IsString()
    @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
    @IsEmail({}, { message: 'email không đúng định dạng' })
    @IsNotEmpty({ message: 'email không được để trống' })
    email!: string;

    @IsString()
    @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
    @Matches(/^\d{6}$/, { message: 'code phải gồm đúng 6 chữ số' })
    code!: string;
}

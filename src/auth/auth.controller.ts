import { Body, Controller, Post } from '@nestjs/common';
import { AuthService } from './auth.service';
import {
  LoginDto,
  LogoutDto,
  RefreshTokenDto,
  RegisterDto,
  SendVerificationCodeDto,
  VerifyEmailDto,
} from './dto/auth.dto';

@Controller('user')
export class AuthController {
  constructor(private readonly authService: AuthService) { }

  @Post('')
  handleRegister(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @Post('login')
  handleLogin(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @Post('logout')
  handleLogout(@Body() logoutDto: LogoutDto) {
    return this.authService.logout(logoutDto);
  }

  @Post('refresh-token')
  handleRefreshToken(@Body() refreshTokenDto: RefreshTokenDto) {
    return this.authService.refreshToken(refreshTokenDto);
  }

  @Post('send-verification-code')
  handleSendVerificationCode(@Body() verificationCodeDto: SendVerificationCodeDto) {
    return this.authService.sendVerificationCode(verificationCodeDto);
  }

  @Post('verify-email')
  handleVerifyEmail(@Body() verifyEmailDto: VerifyEmailDto) {
    return this.authService.verifyEmail(verifyEmailDto);
  }
}

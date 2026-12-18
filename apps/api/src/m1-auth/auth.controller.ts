import {
  Body,
  Controller,
  Get,
  Ip,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from '../common/auth.guard';

@ApiTags('M1 Auth & Device Trust')
@Controller('v1/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('otp')
  requestOtp(
    @Body() body: { mobile: string; isMinor?: boolean },
    @Ip() ip: string,
  ) {
    return this.authService.requestOtp({ mobile: body.mobile, ip, isMinor: body.isMinor });
  }

  @Post('verify')
  verifyOtp(
    @Body()
    body: {
      mobile: string;
      otp: string;
      verifiedName?: string;
      email?: string;
      securityPhrase?: string;
      deviceFingerprint?: string;
      deviceLabel?: string;
    },
    @Ip() ip: string,
  ) {
    return this.authService.verifyOtp({ ...body, ip });
  }

  @Post('passkey')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  bindPasskey(
    @Req() req: { user: { userId: string; deviceId: string } },
    @Body() body: { passkeyId: string },
  ) {
    return this.authService.registerOrVerifyPasskey({
      userId: req.user.userId,
      deviceId: req.user.deviceId,
      passkeyId: body.passkeyId,
    });
  }

  @Post('refresh')
  refresh(@Body() body: { refreshToken: string }, @Ip() ip: string) {
    return this.authService.refreshSession(body.refreshToken, ip);
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  logout(@Req() req: { user: { userId: string; sessionId: string } }) {
    return this.authService.logout(req.user.sessionId, req.user.userId);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  me(@Req() req: { user: { userId: string } }) {
    return this.authService.getProfile(req.user.userId);
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type {
  AuthSessionResponse,
  AuthUserSummary,
  GenericAuthMessageResponse,
  SessionInfo,
} from '@lft-strava/shared';
import { AuthService, type RequestClientMeta } from './auth.service';
import { CurrentUser, type AuthenticatedUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { Roles } from './decorators/roles.decorator';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  OAuthLoginDto,
  RefreshTokenDto,
  RegisterDto,
  ResendVerificationDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';

function extractClientMeta(request: Request): RequestClientMeta {
  const userAgentHeader = request.headers['user-agent'];
  return {
    userAgent: typeof userAgentHeader === 'string' ? userAgentHeader.slice(0, 300) : null,
  };
}

@Controller('auth')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Get('providers')
  @Header('Cache-Control', 'no-store')
  getProviders(): { googleConfigured: boolean; appleConfigured: boolean } {
    return this.authService.getOAuthProviderStatus();
  }

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  register(@Body() dto: RegisterDto, @Req() request: Request): Promise<AuthSessionResponse> {
    return this.authService.register(dto, extractClientMeta(request));
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  login(@Body() dto: LoginDto, @Req() request: Request): Promise<AuthSessionResponse> {
    return this.authService.login(dto, extractClientMeta(request));
  }

  @Public()
  @Post('oauth')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  oauthLogin(@Body() dto: OAuthLoginDto, @Req() request: Request): Promise<AuthSessionResponse> {
    return this.authService.oauthLogin(dto, extractClientMeta(request));
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  refresh(@Body() dto: RefreshTokenDto, @Req() request: Request): Promise<AuthSessionResponse> {
    return this.authService.refresh(dto, extractClientMeta(request));
  }

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  verifyEmail(@Body() dto: VerifyEmailDto): Promise<GenericAuthMessageResponse> {
    return this.authService.verifyEmail(dto);
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  resendVerification(@Body() dto: ResendVerificationDto): Promise<GenericAuthMessageResponse> {
    return this.authService.resendVerification(dto);
  }

  @Post('resend-verification/me')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  resendMyVerification(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GenericAuthMessageResponse> {
    return this.authService.resendVerification({}, user.id);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  forgotPassword(@Body() dto: ForgotPasswordDto): Promise<GenericAuthMessageResponse> {
    return this.authService.forgotPassword(dto);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  resetPassword(@Body() dto: ResetPasswordDto): Promise<GenericAuthMessageResponse> {
    return this.authService.resetPassword(dto);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<GenericAuthMessageResponse> {
    return this.authService.changePassword(user.id, dto);
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  getMe(@CurrentUser() user: AuthenticatedUser): Promise<AuthUserSummary> {
    return this.authService.getMe(user.id);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  logout(@CurrentUser() user: AuthenticatedUser): Promise<GenericAuthMessageResponse> {
    return this.authService.logout(user.id, user.sessionId);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  logoutAll(@CurrentUser() user: AuthenticatedUser): Promise<GenericAuthMessageResponse> {
    return this.authService.logoutAll(user.id);
  }

  @Get('sessions')
  @Header('Cache-Control', 'no-store')
  listSessions(@CurrentUser() user: AuthenticatedUser): Promise<SessionInfo[]> {
    return this.authService.listSessions(user.id, user.sessionId);
  }

  @Delete('sessions/:sessionId')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ParseUUIDPipe({ version: '4' })) sessionId: string,
  ): Promise<GenericAuthMessageResponse> {
    return this.authService.revokeSession(user.id, sessionId);
  }

  @Post('admin/cleanup-sessions')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  cleanupExpiredSessions(): Promise<{ deletedSessions: number; deletedActionTokens: number }> {
    return this.authService.cleanupExpiredArtifacts(7);
  }
}

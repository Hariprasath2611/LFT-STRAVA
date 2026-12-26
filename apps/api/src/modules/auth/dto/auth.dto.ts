import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { ClientPlatform, OAuthProvider } from '@lft-strava/shared';

const PLATFORMS: readonly ClientPlatform[] = ['ios', 'android', 'web', 'unknown'];
const OAUTH_PROVIDERS: readonly OAuthProvider[] = ['google', 'apple'];
const PASSWORD_POLICY_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/;
const PASSWORD_POLICY_MESSAGE =
  'Password must contain at least one uppercase letter, one lowercase letter, and one digit.';

export class RegisterDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(PASSWORD_POLICY_REGEX, { message: PASSWORD_POLICY_MESSAGE })
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;

  @IsOptional()
  @IsIn(PLATFORMS)
  platform?: ClientPlatform;
}

export class LoginDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;

  @IsOptional()
  @IsIn(PLATFORMS)
  platform?: ClientPlatform;
}

export class OAuthLoginDto {
  @IsIn(OAUTH_PROVIDERS)
  provider!: OAuthProvider;

  @IsOptional()
  @IsString()
  @MaxLength(8192)
  idToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  authorizationCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  codeVerifier?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  redirectUri?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  nonce?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;

  @IsOptional()
  @IsIn(PLATFORMS)
  platform?: ClientPlatform;
}

export class RefreshTokenDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  refreshToken!: string;
}

export class ForgotPasswordDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class ResendVerificationDto {
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;
}

export class VerifyEmailDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  token!: string;
}

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  token!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(PASSWORD_POLICY_REGEX, { message: PASSWORD_POLICY_MESSAGE })
  newPassword!: string;
}

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(PASSWORD_POLICY_REGEX, { message: PASSWORD_POLICY_MESSAGE })
  newPassword!: string;
}

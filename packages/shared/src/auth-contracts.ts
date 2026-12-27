import type { ExperienceLevel, IamRole } from './domain';

export type OAuthProvider = 'google' | 'apple';

export type ClientPlatform = 'ios' | 'android' | 'web' | 'unknown';

export type AccountStatus = 'active' | 'pending_deletion' | 'suspended';

export interface AuthUserSummary {
  id: string;
  firebaseUid?: string | null;
  email: string;
  emailVerified: boolean;
  role: Exclude<IamRole, 'guest'>;
  status: AccountStatus;
  displayName: string;
  username: string;
  experienceLevel: ExperienceLevel;
}

export interface AuthProviderStatusResponse {
  provider: 'firebase';
  firebaseConfigured: boolean;
  emailPasswordEnabled: boolean;
  googleConfigured: boolean;
  appleConfigured: boolean;
}

export interface FirebaseProfileSyncRequest {
  displayName?: string;
}

export interface FirebaseAccountLinkResponse {
  user: AuthUserSummary;
  isNewUser: boolean;
}

export interface AuthTokenPair {
  accessToken: string;
  accessTokenExpiresInSeconds: number;
  refreshToken: string;
  refreshTokenExpiresAt: string;
  tokenType: 'Bearer';
}

export interface AuthSessionResponse {
  user: AuthUserSummary;
  tokens: AuthTokenPair;
  sessionId: string;
  isNewUser: boolean;
}

export interface SessionInfo {
  id: string;
  deviceLabel: string | null;
  platform: ClientPlatform | null;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  isCurrent: boolean;
}

export interface GenericAuthMessageResponse {
  message: string;
}

export interface RegisterRequest {
  fullName: string;
  email: string;
  password: string;
  deviceLabel?: string;
  platform?: ClientPlatform;
}

export interface LoginRequest {
  email: string;
  password: string;
  deviceLabel?: string;
  platform?: ClientPlatform;
}

export interface OAuthLoginRequest {
  provider: OAuthProvider;
  idToken?: string;
  authorizationCode?: string;
  codeVerifier?: string;
  redirectUri?: string;
  nonce?: string;
  fullName?: string;
  deviceLabel?: string;
  platform?: ClientPlatform;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface VerifyEmailRequest {
  token: string;
}

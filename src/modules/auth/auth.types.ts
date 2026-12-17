export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
}

export interface SanitizedUser {
  id: string;
  email: string | null;
  phone: string | null;
  role: 'STUDENT';
  isActive: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  googleLinked: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthResult {
  user: SanitizedUser;
  tokens: TokenPair;
  isNewUser: boolean;
}

export interface OtpSendResult {
  channel: 'EMAIL' | 'PHONE';
  target: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

export interface RequestMetadata {
  ipAddress?: string;
  userAgent?: string;
}

export interface GoogleVerifiedProfile {
  googleId: string;
  email?: string;
  emailVerified: boolean;
}

export interface EmailOtpSender {
  sendOtp(email: string, otp: string, expiresInMinutes: number): Promise<void>;
}

export interface SmsOtpSender {
  sendOtp(phone: string, otp: string, expiresInMinutes: number): Promise<void>;
}

export interface GoogleTokenVerifier {
  verifyIdToken(idToken: string): Promise<GoogleVerifiedProfile>;
}

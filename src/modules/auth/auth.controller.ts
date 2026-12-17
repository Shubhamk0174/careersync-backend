import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/response.js';
import { type AuthService, authService as defaultAuthService } from './auth.service.js';
import type { RequestMetadata } from './auth.types.js';

function extractRequestMetadata(req: Request): RequestMetadata {
  const userAgent = req.get('user-agent');
  return {
    ipAddress: req.ip ?? req.socket.remoteAddress ?? undefined,
    userAgent: userAgent ? userAgent.slice(0, 512) : undefined,
  };
}

export class AuthController {
  constructor(private readonly service: AuthService = defaultAuthService) {}

  sendEmailOtp = async (req: Request, res: Response): Promise<void> => {
    const { email } = req.body as { email: string };
    const result = await this.service.sendEmailOtp(email, req.user?.userId);
    sendSuccess(res, 200, 'OTP sent to email address', result);
  };

  verifyEmailOtp = async (req: Request, res: Response): Promise<void> => {
    const { email, otp } = req.body as { email: string; otp: string };
    const result = await this.service.verifyEmailOtp(
      email,
      otp,
      extractRequestMetadata(req),
      req.user?.userId,
    );
    const message = req.user
      ? 'Email verified and linked to account'
      : result.isNewUser
        ? 'Account created and authenticated successfully'
        : 'Authenticated successfully';
    sendSuccess(res, result.isNewUser ? 201 : 200, message, result);
  };

  sendPhoneOtp = async (req: Request, res: Response): Promise<void> => {
    const { phone } = req.body as { phone: string };
    const result = await this.service.sendPhoneOtp(phone, req.user?.userId);
    sendSuccess(res, 200, 'OTP sent to phone number', result);
  };

  verifyPhoneOtp = async (req: Request, res: Response): Promise<void> => {
    const { phone, otp } = req.body as { phone: string; otp: string };
    const result = await this.service.verifyPhoneOtp(
      phone,
      otp,
      extractRequestMetadata(req),
      req.user?.userId,
    );
    const message = req.user
      ? 'Phone verified and linked to account'
      : result.isNewUser
        ? 'Account created and authenticated successfully'
        : 'Authenticated successfully';
    sendSuccess(res, result.isNewUser ? 201 : 200, message, result);
  };

  googleAuth = async (req: Request, res: Response): Promise<void> => {
    const { idToken } = req.body as { idToken: string };
    const result = await this.service.authenticateWithGoogle(
      idToken,
      extractRequestMetadata(req),
      req.user?.userId,
    );
    const message = req.user
      ? 'Google account linked successfully'
      : result.isNewUser
        ? 'Account created and authenticated with Google'
        : 'Authenticated with Google successfully';
    sendSuccess(res, result.isNewUser ? 201 : 200, message, result);
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    const { refreshToken } = req.body as { refreshToken: string };
    const result = await this.service.refreshTokens(refreshToken, extractRequestMetadata(req));
    sendSuccess(res, 200, 'Tokens refreshed successfully', result);
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    const { refreshToken, allSessions } = req.body as {
      refreshToken: string;
      allSessions?: boolean;
    };
    const result = await this.service.logout(refreshToken, allSessions);
    sendSuccess(res, 200, 'Logged out successfully', result);
  };
}

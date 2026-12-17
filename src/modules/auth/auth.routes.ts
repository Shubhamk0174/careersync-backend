import { Router, type RequestHandler } from 'express';
import { optionalAuthenticate as defaultOptionalAuthenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AuthController } from './auth.controller.js';
import { authService, type AuthService } from './auth.service.js';
import {
  googleAuthSchema,
  logoutSchema,
  refreshTokenSchema,
  sendEmailOtpSchema,
  sendPhoneOtpSchema,
  verifyEmailOtpSchema,
  verifyPhoneOtpSchema,
} from './auth.validator.js';

export interface AuthRouterOptions {
  service?: AuthService;
  optionalAuthenticateMiddleware?: RequestHandler;
}

// Detached for Vercel serverless compatibility: in-memory authRateLimiter, otpSendRateLimiter, and
// otpVerifyRateLimiter from src/middlewares/rateLimit.middleware.ts are not invoked here.
// Database-backed OTP cooldown and sliding-window limits in AuthService remain active.
export function createAuthRouter(options: AuthRouterOptions = {}): Router {
  const router = Router();
  const controller = new AuthController(options.service ?? authService);
  const optionalAuth = options.optionalAuthenticateMiddleware ?? defaultOptionalAuthenticate;

  router.post(
    '/email/send-otp',
    optionalAuth,
    validate(sendEmailOtpSchema),
    asyncHandler(controller.sendEmailOtp),
  );

  router.post(
    '/email/verify-otp',
    optionalAuth,
    validate(verifyEmailOtpSchema),
    asyncHandler(controller.verifyEmailOtp),
  );

  router.post(
    '/phone/send-otp',
    optionalAuth,
    validate(sendPhoneOtpSchema),
    asyncHandler(controller.sendPhoneOtp),
  );

  router.post(
    '/phone/verify-otp',
    optionalAuth,
    validate(verifyPhoneOtpSchema),
    asyncHandler(controller.verifyPhoneOtp),
  );

  router.post(
    '/google',
    optionalAuth,
    validate(googleAuthSchema),
    asyncHandler(controller.googleAuth),
  );

  router.post('/refresh', validate(refreshTokenSchema), asyncHandler(controller.refresh));

  router.post('/logout', validate(logoutSchema), asyncHandler(controller.logout));

  return router;
}

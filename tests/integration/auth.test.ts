import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createAuthMiddlewares } from '../../src/middlewares/auth.middleware.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import { HealthService } from '../../src/modules/health/health.service.js';
import {
  FakeEmailOtpSender,
  FakeGoogleTokenVerifier,
  FakeSmsOtpSender,
  InMemoryAuthRepository,
} from '../helpers/inMemoryRepositories.js';

describe('Authentication API (/api/v1/auth)', () => {
  let authRepo: InMemoryAuthRepository;
  let emailSender: FakeEmailOtpSender;
  let smsSender: FakeSmsOtpSender;
  let googleVerifier: FakeGoogleTokenVerifier;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    authRepo = new InMemoryAuthRepository();
    emailSender = new FakeEmailOtpSender();
    smsSender = new FakeSmsOtpSender();
    googleVerifier = new FakeGoogleTokenVerifier();

    const authService = new AuthService({
      repository: authRepo,
      emailProvider: emailSender,
      smsProvider: smsSender,
      googleProvider: googleVerifier,
    });

    const { authenticate, optionalAuthenticate } = createAuthMiddlewares((userId) =>
      authRepo.findUserAuthStatusById(userId),
    );

    app = createApp({
      healthService: new HealthService(async () => true),
      authService,
      authenticateMiddleware: authenticate,
      optionalAuthenticateMiddleware: optionalAuthenticate,
    });
  });

  it('registers and logs in a student via Email OTP without exposing hashes', async () => {
    const sendRes = await request(app)
      .post('/api/v1/auth/email/send-otp')
      .send({ email: '  Student.One@Example.COM ' });

    expect(sendRes.status).toBe(200);
    expect(sendRes.body.data.channel).toBe('EMAIL');
    expect(sendRes.body.data.target).toBe('st***@example.com');
    expect(emailSender.sentOtps).toHaveLength(1);

    const otp = emailSender.sentOtps[0]!.otp;
    expect(otp).toMatch(/^\d{6}$/);

    // Stored OTP must be hashed, never plaintext
    const storedOtp = [...authRepo.otps.values()][0]!;
    expect(storedOtp.codeHash).not.toBe(otp);

    const verifyRes = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'student.one@example.com', otp });

    expect(verifyRes.status).toBe(201);
    expect(verifyRes.body.success).toBe(true);
    expect(verifyRes.body.data.isNewUser).toBe(true);
    expect(verifyRes.body.data.user.email).toBe('student.one@example.com');
    expect(verifyRes.body.data.user.emailVerified).toBe(true);
    expect(verifyRes.body.data.user.role).toBe('STUDENT');
    expect(verifyRes.body.data.user.googleId).toBeUndefined();
    expect(verifyRes.body.data.tokens.accessToken).toBeTruthy();
    expect(verifyRes.body.data.tokens.refreshToken).toBeTruthy();

    // OTP cannot be reused
    const reuseRes = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'student.one@example.com', otp });

    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('INVALID_OTP');
  });

  it('enforces OTP resend cooldown and invalidation after max failed attempts', async () => {
    const firstSend = await request(app)
      .post('/api/v1/auth/email/send-otp')
      .send({ email: 'cooldown@example.com' });
    expect(firstSend.status).toBe(200);

    const immediateResend = await request(app)
      .post('/api/v1/auth/email/send-otp')
      .send({ email: 'cooldown@example.com' });
    expect(immediateResend.status).toBe(429);
    expect(immediateResend.headers['retry-after']).toBeTruthy();

    const realOtp = emailSender.sentOtps[0]!.otp;
    const wrongOtp = realOtp === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i += 1) {
      const badVerify = await request(app)
        .post('/api/v1/auth/email/verify-otp')
        .send({ email: 'cooldown@example.com', otp: wrongOtp });
      expect(badVerify.status).toBe(401);
    }

    // 6th attempt even with real OTP fails because max attempts invalidated it
    const lockedVerify = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'cooldown@example.com', otp: realOtp });
    expect(lockedVerify.status).toBe(401);
  });

  it('authenticates via Phone OTP and rejects invalid E.164 phone numbers', async () => {
    const invalidPhoneRes = await request(app)
      .post('/api/v1/auth/phone/send-otp')
      .send({ phone: '9876543210' });
    expect(invalidPhoneRes.status).toBe(400);
    expect(invalidPhoneRes.body.error.code).toBe('VALIDATION_ERROR');

    const sendRes = await request(app)
      .post('/api/v1/auth/phone/send-otp')
      .send({ phone: '+91 98765-43210' });
    expect(sendRes.status).toBe(200);
    expect(sendRes.body.data.channel).toBe('PHONE');

    const otp = smsSender.sentOtps[0]!.otp;
    const verifyRes = await request(app)
      .post('/api/v1/auth/phone/verify-otp')
      .send({ phone: '+919876543210', otp });

    expect(verifyRes.status).toBe(201);
    expect(verifyRes.body.data.user.phone).toBe('+919876543210');
    expect(verifyRes.body.data.user.phoneVerified).toBe(true);
    expect(verifyRes.body.data.user.emailVerified).toBe(false);
  });

  it('authenticates via Google ID token and links to verified-email accounts', async () => {
    googleVerifier.tokens.set('valid-google-token', {
      googleId: 'google-sub-123',
      email: 'google.student@gmail.com',
      emailVerified: true,
    });

    const googleRes = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'valid-google-token' });

    expect(googleRes.status).toBe(201);
    expect(googleRes.body.data.user.email).toBe('google.student@gmail.com');
    expect(googleRes.body.data.user.googleLinked).toBe(true);
    expect(googleRes.body.data.user.emailVerified).toBe(true);

    const badGoogleRes = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'forged-token' });
    expect(badGoogleRes.status).toBe(401);
  });

  it('supports linking Email, Phone, and Google to the same authenticated student account', async () => {
    // 1. Create account via Phone OTP
    await request(app).post('/api/v1/auth/phone/send-otp').send({ phone: '+919811122233' });
    const phoneOtp = smsSender.sentOtps[0]!.otp;
    const phoneLogin = await request(app)
      .post('/api/v1/auth/phone/verify-otp')
      .send({ phone: '+919811122233', otp: phoneOtp });

    const userId = phoneLogin.body.data.user.id as string;
    const accessToken = phoneLogin.body.data.tokens.accessToken as string;

    // 2. Link Email via authenticated Email OTP
    const linkEmailSend = await request(app)
      .post('/api/v1/auth/email/send-otp')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ email: 'linked@example.com' });
    expect(linkEmailSend.status).toBe(200);

    const emailOtp = emailSender.sentOtps[0]!.otp;
    const linkEmailVerify = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ email: 'linked@example.com', otp: emailOtp });

    expect(linkEmailVerify.status).toBe(200);
    expect(linkEmailVerify.body.data.user.id).toBe(userId);
    expect(linkEmailVerify.body.data.user.phone).toBe('+919811122233');
    expect(linkEmailVerify.body.data.user.email).toBe('linked@example.com');
    expect(linkEmailVerify.body.data.user.emailVerified).toBe(true);
    expect(linkEmailVerify.body.data.user.phoneVerified).toBe(true);

    // 3. Link Google to the same account
    googleVerifier.tokens.set('link-google-token', {
      googleId: 'google-sub-linked-999',
      email: 'linked@example.com',
      emailVerified: true,
    });

    const linkGoogleRes = await request(app)
      .post('/api/v1/auth/google')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ idToken: 'link-google-token' });

    expect(linkGoogleRes.status).toBe(200);
    expect(linkGoogleRes.body.data.user.id).toBe(userId);
    expect(linkGoogleRes.body.data.user.googleLinked).toBe(true);

    // Invalid Authorization header on optional-auth endpoint must fail with 401
    const badAuthLink = await request(app)
      .post('/api/v1/auth/google')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .send({ idToken: 'link-google-token' });
    expect(badAuthLink.status).toBe(401);
  });

  it('rotates refresh tokens, detects token reuse, and revokes on logout', async () => {
    await request(app).post('/api/v1/auth/email/send-otp').send({ email: 'tokens@example.com' });
    const otp = emailSender.sentOtps[0]!.otp;
    const loginRes = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'tokens@example.com', otp });

    const refreshToken1 = loginRes.body.data.tokens.refreshToken as string;

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshToken1 });

    expect(refreshRes.status).toBe(200);
    const refreshToken2 = refreshRes.body.data.tokens.refreshToken as string;
    expect(refreshToken2).not.toBe(refreshToken1);

    // Reusing rotated refreshToken1 revokes the entire token family
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshToken1 });
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('TOKEN_REVOKED');

    // Because family was revoked, refreshToken2 must also fail now
    const compromisedRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshToken2 });
    expect(compromisedRes.status).toBe(401);

    // New login + logout flow
    googleVerifier.tokens.set('logout-google-token', {
      googleId: 'google-sub-logout',
      email: 'tokens@example.com',
      emailVerified: true,
    });
    const secondLogin = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'logout-google-token' });

    const refreshToken3 = secondLogin.body.data.tokens.refreshToken as string;
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: refreshToken3 });
    expect(logoutRes.status).toBe(200);

    const postLogoutRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshToken3 });
    expect(postLogoutRefresh.status).toBe(401);
  });

  it('prevents linking credentials already owned by another account and blocks inactive users', async () => {
    // Account A via email
    await request(app).post('/api/v1/auth/email/send-otp').send({ email: 'owner-a@example.com' });
    const otpA = emailSender.sentOtps[0]!.otp;
    const loginA = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'owner-a@example.com', otp: otpA });
    expect(loginA.status).toBe(201);

    // Account B via phone
    await request(app).post('/api/v1/auth/phone/send-otp').send({ phone: '+919900112233' });
    const otpB = smsSender.sentOtps[0]!.otp;
    const loginB = await request(app)
      .post('/api/v1/auth/phone/verify-otp')
      .send({ phone: '+919900112233', otp: otpB });
    const tokenB = loginB.body.data.tokens.accessToken as string;

    // Account B trying to send OTP to Account A's email must conflict (409)
    const conflictEmailLink = await request(app)
      .post('/api/v1/auth/email/send-otp')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ email: 'owner-a@example.com' });
    expect(conflictEmailLink.status).toBe(409);
    expect(conflictEmailLink.body.error.code).toBe('EMAIL_ALREADY_LINKED');

    // Account A links phone +919900112244 and we verify deactivation blocks access
    await request(app)
      .post('/api/v1/auth/phone/send-otp')
      .set('Authorization', `Bearer ${loginA.body.data.tokens.accessToken as string}`)
      .send({ phone: '+919900112244' });
    const linkPhoneOtp = smsSender.sentOtps[1]!.otp;
    const linkPhoneRes = await request(app)
      .post('/api/v1/auth/phone/verify-otp')
      .set('Authorization', `Bearer ${loginA.body.data.tokens.accessToken as string}`)
      .send({ phone: '+919900112244', otp: linkPhoneOtp });
    expect(linkPhoneRes.status).toBe(200);
    expect(linkPhoneRes.body.data.user.phone).toBe('+919900112244');

    // Deactivate Account B and check protected / linking rejection
    const userB = authRepo.users.get(loginB.body.data.user.id as string)!;
    authRepo.users.set(userB.id, { ...userB, isActive: false });

    const deactivatedRes = await request(app)
      .post('/api/v1/auth/google')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ idToken: 'any-token' });
    expect(deactivatedRes.status).toBe(403);
  });

  it('rejects expired OTPs', async () => {
    await request(app).post('/api/v1/auth/email/send-otp').send({ email: 'expired@example.com' });
    const otp = emailSender.sentOtps[0]!.otp;

    // Force expiry in repository
    const record = [...authRepo.otps.values()][0]!;
    authRepo.otps.set(record.id, { ...record, expiresAt: new Date(Date.now() - 1000) });

    const res = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'expired@example.com', otp });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_OTP');
  });
});

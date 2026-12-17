import { describe, expect, it } from 'vitest';
import { TokenService } from '../../src/modules/auth/token.service.js';

describe('TokenService', () => {
  const tokenService = new TokenService();
  const userId = '550e8400-e29b-41d4-a716-446655440000';

  it('issues and verifies access tokens', () => {
    const accessToken = tokenService.issueAccessToken(userId);
    const verified = tokenService.verifyAccessToken(accessToken);

    expect(verified.userId).toBe(userId);
    expect(verified.role).toBe('STUDENT');
    expect(verified.tokenId).toBeTruthy();
  });

  it('issues and verifies refresh tokens with familyId', () => {
    const refresh = tokenService.issueRefreshToken(userId);
    const verified = tokenService.verifyRefreshToken(refresh.token);

    expect(verified.userId).toBe(userId);
    expect(verified.familyId).toBe(refresh.familyId);
    expect(verified.tokenId).toBe(refresh.tokenId);
  });

  it('prevents access and refresh token type confusion', () => {
    const accessToken = tokenService.issueAccessToken(userId);
    const refresh = tokenService.issueRefreshToken(userId);

    expect(() => tokenService.verifyRefreshToken(accessToken)).toThrow(/Invalid refresh token/);
    expect(() => tokenService.verifyAccessToken(refresh.token)).toThrow(/Invalid access token/);
  });
});

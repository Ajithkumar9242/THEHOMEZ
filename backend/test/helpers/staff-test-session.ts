import type { IUserDocument } from '../../src/models/user.model.js';
import { AdminSessionModel } from '../../src/models/admin-session.model.js';
import { RefreshTokenModel } from '../../src/models/refresh-token.model.js';
import { registerTestFixture } from '../../src/database/test-guard.js';
import type { TokenService } from '../../src/services/token/token.service.js';

/** Issues real staff auth credentials, including the persisted Admin session required by auth middleware. */
export async function createStaffTestSession(
  tokenService: TokenService,
  user: IUserDocument,
): Promise<{ accessToken: string; sessionId: string }> {
  const tokens = await tokenService.generateTokenPair(user);
  const [sessionId] = tokens.refreshToken.split('.', 1);
  if (!sessionId) throw new Error('Generated staff refresh token has no session family ID');
  return { accessToken: tokens.accessToken, sessionId };
}

/** Removes only session and refresh-token records positively owned by this test run. */
export async function cleanupStaffTestSessions(sessionIds: readonly string[]): Promise<void> {
  if (sessionIds.length === 0) return;

  const sessions = await AdminSessionModel.find({ _id: { $in: [...sessionIds] } }, { _id: 1 }).lean();
  for (const session of sessions) registerTestFixture('AdminSession', session._id);
  if (sessions.length > 0) {
    await AdminSessionModel.deleteMany({ _id: { $in: sessions.map((session) => session._id) } });
  }

  const refreshTokens = await RefreshTokenModel.find(
    { familyId: { $in: [...sessionIds] } },
    { _id: 1 },
  ).lean();
  for (const token of refreshTokens) registerTestFixture('RefreshToken', token._id);
  if (refreshTokens.length > 0) {
    await RefreshTokenModel.deleteMany({ _id: { $in: refreshTokens.map((token) => token._id) } });
  }
}

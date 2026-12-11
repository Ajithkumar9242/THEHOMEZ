import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  UserStatus,
  UserType,
  type IAuthUser,
  type IOtpRequestResponse,
} from '@thehomez/shared-types';
import {
  ApiError,
  clearAccessToken,
  partnerAuthApi,
  setUnauthorizedHandler,
} from '../services/api-client.ts';

interface AuthContextValue {
  user: IAuthUser | null;
  status: 'loading' | 'signed-out' | 'signed-in';
  sessionExpiredMessage: string | null;
  clearSessionExpiredMessage: () => void;
  requestOtp: (phone: string) => Promise<IOtpRequestResponse>;
  verifyOtp: (phone: string, otp: string) => Promise<IAuthUser>;
  signOut: () => Promise<void>;
  signOutAll: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}

export function assertActivePartner(user: IAuthUser): void {
  if (user.userType !== UserType.PARTNER) {
    clearAccessToken();
    throw new ApiError(
      'This portal is restricted to Partner accounts.',
      403,
      'PARTNER_REQUIRED',
    );
  }
  if (user.status !== UserStatus.ACTIVE) {
    clearAccessToken();
    throw new ApiError(
      `Partner account is ${user.status.toLowerCase()}. Please contact TheHomez support.`,
      403,
      'ACCOUNT_NOT_ACTIVE',
    );
  }
  if (!user.partnerId) {
    clearAccessToken();
    throw new ApiError(
      'Partner tenant context is missing on this account.',
      403,
      'PARTNER_CONTEXT_REQUIRED',
    );
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<IAuthUser | null>(null);
  const [status, setStatus] = useState<AuthContextValue['status']>('loading');
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);
  const statusRef = useRef<AuthContextValue['status']>('loading');
  statusRef.current = status;

  const clearSessionExpiredMessage = useCallback(() => {
    setSessionExpiredMessage(null);
  }, []);

  const expire = useCallback((message?: string) => {
    clearAccessToken();
    setUser(null);
    setStatus('signed-out');
    if (message) {
      setSessionExpiredMessage(message);
    }
  }, []);

  const handleUnauthorized = useCallback(() => {
    const wasSignedIn = statusRef.current === 'signed-in';
    expire(
      wasSignedIn
        ? 'Your partner session has expired or been revoked. Please sign in again.'
        : undefined,
    );
  }, [expire]);

  useEffect(() => {
    setUnauthorizedHandler(handleUnauthorized);
    let active = true;
    void (async () => {
      const token = await partnerAuthApi.refresh();
      if (!token) {
        if (active) setStatus('signed-out');
        return;
      }
      try {
        const identity = await partnerAuthApi.me();
        assertActivePartner(identity);
        if (active) {
          setSessionExpiredMessage(null);
          setUser(identity);
          setStatus('signed-in');
        }
      } catch {
        if (active) expire();
      }
    })();

    return () => {
      active = false;
      setUnauthorizedHandler(undefined);
    };
  }, [expire, handleUnauthorized]);

  const requestOtp = useCallback(async (phone: string) => {
    setSessionExpiredMessage(null);
    return partnerAuthApi.requestOtp(phone);
  }, []);

  const verifyOtp = useCallback(async (phone: string, otp: string) => {
    const verifiedUser = await partnerAuthApi.verifyOtp(phone, otp);
    assertActivePartner(verifiedUser);
    const identity = await partnerAuthApi.me();
    assertActivePartner(identity);
    setSessionExpiredMessage(null);
    setUser(identity);
    setStatus('signed-in');
    return identity;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await partnerAuthApi.logout();
    } finally {
      setSessionExpiredMessage(null);
      expire();
    }
  }, [expire]);

  const signOutAll = useCallback(async () => {
    await partnerAuthApi.logoutAll();
    setSessionExpiredMessage(null);
    expire();
  }, [expire]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      sessionExpiredMessage,
      clearSessionExpiredMessage,
      requestOtp,
      verifyOtp,
      signOut,
      signOutAll,
    }),
    [
      user,
      status,
      sessionExpiredMessage,
      clearSessionExpiredMessage,
      requestOtp,
      verifyOtp,
      signOut,
      signOutAll,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

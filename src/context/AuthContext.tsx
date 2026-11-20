import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  getCurrentIdToken,
  getVerifiedTokenClaims,
  isFirebaseClientConfigured,
  loginWithEmail,
  logoutUser,
  mapFirebaseAuthError,
  registerWithEmail,
  subscribeToAuthState,
} from '@/src/services/firebase/authService';
import {
  ApiClientError,
  fetchAuthMe,
  submitOrganizationRegistration,
} from '@/src/services/api/authApi';
import type {
  AuthUserProfile,
  AuthorizationStatus,
  OrganizationRegistrationFormPayload,
  VeilOpsRole,
} from '@/src/types/auth';

const DEMO_SESSION_KEY = 'veilops_demo_preview';

interface AuthContextValue {
  firebaseConfigured: boolean;
  firebaseUser: User | null;
  profile: AuthUserProfile | null;
  role: VeilOpsRole | null;
  authorizationStatus: AuthorizationStatus;
  isInitializing: boolean;
  isAuthenticated: boolean;
  demoMode: boolean;
  authSyncError: string | null;
  login: (email: string, password: string, rememberMe: boolean) => Promise<AuthUserProfile>;
  registerOrganizationAccount: (
    payload: OrganizationRegistrationFormPayload
  ) => Promise<void>;
  logout: () => Promise<void>;
  refreshAuthState: (forceTokenRefresh?: boolean) => Promise<AuthUserProfile | null>;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readInitialDemoFlag(): boolean {
  try {
    return window.sessionStorage.getItem(DEMO_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AuthUserProfile | null>(null);
  const [authorizationStatus, setAuthorizationStatus] =
    useState<AuthorizationStatus>('loading');
  const [demoMode, setDemoMode] = useState<boolean>(readInitialDemoFlag);
  const [authSyncError, setAuthSyncError] = useState<string | null>(null);

  const firebaseConfigured = isFirebaseClientConfigured();

  const resolveAuthenticatedContext = useCallback(
    async (user: User, forceTokenRefresh: boolean): Promise<AuthUserProfile> => {
      setAuthSyncError(null);

      // Verify Firebase ID token & custom claims from Firebase Auth SDK
      const idToken = await user.getIdToken(forceTokenRefresh);
      const tokenClaims = await getVerifiedTokenClaims(false);

      // Verify identity and organization authorization with trusted backend API
      const response = await fetchAuthMe(idToken);
      const serverProfile = response.user;

      // Platform admin requires cryptographic claim in Firebase ID token AND backend confirmation
      const verifiedPlatformAdmin =
        tokenClaims.platformAdmin === true && serverProfile.platformAdmin === true;

      const resolvedProfile: AuthUserProfile = {
        ...serverProfile,
        platformAdmin: verifiedPlatformAdmin,
        role: verifiedPlatformAdmin ? 'platformAdmin' : serverProfile.role,
        authorizationStatus: verifiedPlatformAdmin
          ? 'active'
          : serverProfile.authorizationStatus,
      };

      // Real authenticated sessions never coexist with Demo Mode
      setDemoMode(false);
      try {
        window.sessionStorage.removeItem(DEMO_SESSION_KEY);
      } catch {
        // Ignore storage restrictions
      }

      setProfile(resolvedProfile);
      setAuthorizationStatus(resolvedProfile.authorizationStatus);
      return resolvedProfile;
    },
    []
  );

  useEffect(() => {
    if (!firebaseConfigured) {
      setFirebaseUser(null);
      setProfile(null);
      setAuthorizationStatus('unauthenticated');
      return;
    }

    let cancelled = false;

    const unsubscribe = subscribeToAuthState(async (user) => {
      if (cancelled) return;

      setFirebaseUser(user);

      if (!user) {
        setProfile(null);
        setAuthSyncError(null);
        setAuthorizationStatus('unauthenticated');
        return;
      }

      setAuthorizationStatus('loading');
      try {
        await resolveAuthenticatedContext(user, false);
      } catch (error) {
        if (cancelled) return;
        const message =
          error instanceof ApiClientError
            ? error.message
            : 'Unable to verify your session with the VEILOPS server.';
        setAuthSyncError(message);
        setProfile(null);
        setAuthorizationStatus('unauthenticated');
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [firebaseConfigured, resolveAuthenticatedContext]);

  const refreshAuthState = useCallback(
    async (forceTokenRefresh = true): Promise<AuthUserProfile | null> => {
      if (!firebaseUser) {
        setProfile(null);
        setAuthorizationStatus('unauthenticated');
        return null;
      }

      try {
        // Force refresh Firebase ID token when checking for updated claims (e.g., Super Admin / org approval)
        await getCurrentIdToken(forceTokenRefresh);
        return await resolveAuthenticatedContext(firebaseUser, forceTokenRefresh);
      } catch (error) {
        const message =
          error instanceof ApiClientError
            ? error.message
            : 'Unable to refresh authorization status.';
        setAuthSyncError(message);
        return null;
      }
    },
    [firebaseUser, resolveAuthenticatedContext]
  );

  const login = useCallback(
    async (email: string, password: string, rememberMe: boolean) => {
      setAuthSyncError(null);
      try {
        const credential = await loginWithEmail(email, password, rememberMe);
        setFirebaseUser(credential.user);
        return await resolveAuthenticatedContext(credential.user, true);
      } catch (error) {
        if (error instanceof ApiClientError) {
          throw error;
        }
        throw new Error(mapFirebaseAuthError(error));
      }
    },
    [resolveAuthenticatedContext]
  );

  const registerOrganizationAccount = useCallback(
    async (payload: OrganizationRegistrationFormPayload) => {
      setAuthSyncError(null);
      let createdCredentialUser: User | null = null;

      try {
        const normalizedEmail = payload.adminEmail.trim().toLowerCase();
        const activeUser =
          firebaseUser && firebaseUser.email?.toLowerCase() === normalizedEmail
            ? firebaseUser
            : (
                await registerWithEmail(
                  normalizedEmail,
                  payload.password,
                  payload.adminFullName
                )
              ).user;

        createdCredentialUser = activeUser;
        const idToken = await activeUser.getIdToken(true);

        await submitOrganizationRegistration(
          {
            companyLegalName: payload.companyLegalName,
            companyEmail: payload.companyEmail,
            website: payload.website?.trim() || undefined,
            industry: payload.industry,
            companySize: payload.companySize,
            country: payload.country,
            adminFullName: payload.adminFullName,
            termsAccepted: payload.termsAccepted,
          },
          idToken
        );

        setFirebaseUser(activeUser);
        await resolveAuthenticatedContext(activeUser, true);
      } catch (error) {
        if (error instanceof ApiClientError) {
          // If backend rejected validation or is unavailable in preview, do NOT fake active/pending success
          if (createdCredentialUser) {
            setFirebaseUser(createdCredentialUser);
            try {
              await resolveAuthenticatedContext(createdCredentialUser, false);
            } catch {
              // Keep honest error propagation
            }
          }
          throw error;
        }
        throw new Error(mapFirebaseAuthError(error));
      }
    },
    [resolveAuthenticatedContext]
  );

  const logout = useCallback(async () => {
    setAuthSyncError(null);
    await logoutUser();
    setFirebaseUser(null);
    setProfile(null);
    setDemoMode(false);
    try {
      window.sessionStorage.removeItem(DEMO_SESSION_KEY);
    } catch {
      // Ignore
    }
    setAuthorizationStatus('unauthenticated');
  }, []);

  const enterDemoMode = useCallback(() => {
    setDemoMode(true);
    try {
      window.sessionStorage.setItem(DEMO_SESSION_KEY, 'true');
    } catch {
      // Ignore
    }
  }, []);

  const exitDemoMode = useCallback(() => {
    setDemoMode(false);
    try {
      window.sessionStorage.removeItem(DEMO_SESSION_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const value: AuthContextValue = {
    firebaseConfigured,
    firebaseUser,
    profile,
    role: profile?.role ?? null,
    authorizationStatus,
    isInitializing: authorizationStatus === 'loading',
    isAuthenticated: Boolean(firebaseUser && profile),
    demoMode: demoMode && !firebaseUser,
    authSyncError,
    login,
    registerOrganizationAccount,
    logout,
    refreshAuthState,
    enterDemoMode,
    exitDemoMode,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

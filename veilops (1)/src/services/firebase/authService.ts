import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type IdTokenResult,
  type Unsubscribe,
  type User,
  type UserCredential,
} from 'firebase/auth';
import { getClientAuth, isFirebaseClientConfigured } from '../../config/firebase';

export interface VerifiedTokenClaims {
  platformAdmin: boolean;
  organizationId: string | null;
  organizationRole: 'organizationAdmin' | 'organizationMember' | null;
}

function requireClientAuth() {
  const auth = getClientAuth();
  if (!auth) {
    throw new Error(
      'Firebase authentication is not configured yet. Please check your environment settings.'
    );
  }
  return auth;
}

export { isFirebaseClientConfigured };

export async function applyAuthPersistence(rememberMe: boolean): Promise<void> {
  const auth = requireClientAuth();
  await setPersistence(
    auth,
    rememberMe ? browserLocalPersistence : browserSessionPersistence
  );
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<UserCredential> {
  const auth = requireClientAuth();
  await setPersistence(auth, browserLocalPersistence);
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName?.trim()) {
    await updateProfile(credential.user, { displayName: displayName.trim() });
  }
  return credential;
}

export async function loginWithEmail(
  email: string,
  password: string,
  rememberMe = true
): Promise<UserCredential> {
  const auth = requireClientAuth();
  await applyAuthPersistence(rememberMe);
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function sendPasswordReset(email: string): Promise<void> {
  const auth = requireClientAuth();
  await sendPasswordResetEmail(auth, email.trim());
}

export async function logoutUser(): Promise<void> {
  const auth = getClientAuth();
  if (!auth) {
    return;
  }
  await signOut(auth);
}

export async function getCurrentIdToken(forceRefresh = false): Promise<string | null> {
  const auth = getClientAuth();
  if (!auth || !auth.currentUser) {
    return null;
  }
  return auth.currentUser.getIdToken(forceRefresh);
}

export async function getVerifiedTokenClaims(
  forceRefresh = false
): Promise<VerifiedTokenClaims> {
  const auth = getClientAuth();
  if (!auth || !auth.currentUser) {
    return {
      platformAdmin: false,
      organizationId: null,
      organizationRole: null,
    };
  }

  const tokenResult: IdTokenResult = await auth.currentUser.getIdTokenResult(forceRefresh);
  const claims = tokenResult.claims;

  const orgRole =
    claims.organizationRole === 'organizationAdmin' ||
    claims.organizationRole === 'organizationMember'
      ? claims.organizationRole
      : null;

  return {
    platformAdmin: claims.platformAdmin === true,
    organizationId:
      typeof claims.organizationId === 'string' && claims.organizationId.trim()
        ? claims.organizationId.trim()
        : null,
    organizationRole: orgRole,
  };
}

export function subscribeToAuthState(
  callback: (user: User | null) => void
): Unsubscribe {
  const auth = getClientAuth();
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export function mapFirebaseAuthError(error: unknown): string {
  const err = error as { code?: string; message?: string };
  const code = err?.code || '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact your administrator.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this administrator email already exists. Please sign in or use another email.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 10 characters with uppercase, lowercase, numbers, and symbols.';
    case 'auth/too-many-requests':
      return 'Too many attempts detected. Please wait a few minutes before trying again.';
    case 'auth/network-request-failed':
      return 'Network connection error. Please check your internet connection and retry.';
    case 'auth/requires-recent-login':
      return 'For security, please sign in again before performing this action.';
    default:
      return err?.message || 'Unable to complete authentication. Please try again.';
  }
}

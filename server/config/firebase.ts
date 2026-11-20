import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { env } from './env.ts';

export interface FirestoreConnectionCheckResult {
  connected: boolean;
  projectId: string;
  databaseId: string;
  reason?: string;
  errorCode?: string;
}

let cachedApp: App | null = null;
let initializationError: string | null = null;

function ensureAdminApp(): App | null {
  if (cachedApp) {
    return cachedApp;
  }

  try {
    if (getApps().length > 0) {
      cachedApp = getApp();
      return cachedApp;
    }

    // Uses Application Default Credentials (GOOGLE_APPLICATION_CREDENTIALS locally,
    // or managed GCP service identity in Cloud Run) without embedding any keys.
    cachedApp = initializeApp({
      projectId: env.firebaseProjectId,
    });
    initializationError = null;
    return cachedApp;
  } catch (error) {
    initializationError =
      error instanceof Error ? error.message : 'Failed to initialize Firebase Admin SDK.';
    return null;
  }
}

export function isFirebaseAdminInitialized(): boolean {
  return ensureAdminApp() !== null;
}

export function getFirebaseAdminInitError(): string | null {
  ensureAdminApp();
  return initializationError;
}

export function getFirebaseAdminApp(): App {
  const app = ensureAdminApp();
  if (!app) {
    throw new Error(initializationError || 'Firebase Admin SDK is not initialized.');
  }
  return app;
}

export function getAdminAuth(): Auth {
  return getAuth(getFirebaseAdminApp());
}

export function getAdminDb(): Firestore {
  const app = getFirebaseAdminApp();
  if (env.firebaseDatabaseId && env.firebaseDatabaseId !== '(default)') {
    return getFirestore(app, env.firebaseDatabaseId);
  }
  return getFirestore(app);
}

/**
 * Performs a non-mutating Firestore connectivity test against the configured project.
 * Reading a non-existent health probe collection does NOT create any collections or documents.
 */
export async function checkFirestoreConnection(): Promise<FirestoreConnectionCheckResult> {
  const databaseId = env.firebaseDatabaseId || '(default)';

  try {
    const db = getAdminDb();
    await db.collection('_veilops_connection_probe').limit(1).get();

    return {
      connected: true,
      projectId: env.firebaseProjectId,
      databaseId,
    };
  } catch (error) {
    const err = error as { code?: string | number; message?: string };
    const rawMessage = err?.message || 'Unknown Firestore connection error';
    const errorCode = err?.code !== undefined ? String(err.code) : 'UNKNOWN';

    let reason = rawMessage;
    if (
      rawMessage.includes('Could not load the default credentials') ||
      rawMessage.includes('GOOGLE_APPLICATION_CREDENTIALS')
    ) {
      reason =
        'No Google Application Default Credentials found. Set GOOGLE_APPLICATION_CREDENTIALS to a service account JSON file locally.';
    } else if (errorCode === '7' || rawMessage.includes('PERMISSION_DENIED')) {
      reason =
        'Firestore access denied (PERMISSION_DENIED). Ensure the active service account has Cloud Datastore / Firestore access on project ' +
        env.firebaseProjectId +
        '.';
    }

    return {
      connected: false,
      projectId: env.firebaseProjectId,
      databaseId,
      reason,
      errorCode,
    };
  }
}

export class ServiceHttpError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ServiceHttpError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function isFirestoreUnavailableError(error: unknown): boolean {
  const err = error as { code?: string | number; message?: string };
  const code = err?.code !== undefined ? String(err.code) : '';
  const msg = err?.message || '';

  return (
    code === '7' ||
    code === '16' ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('UNAUTHENTICATED') ||
    msg.includes('Could not load the default credentials') ||
    msg.includes('GOOGLE_APPLICATION_CREDENTIALS')
  );
}

export function toFirestoreUnavailableError(): ServiceHttpError {
  return new ServiceHttpError(
    503,
    'FIRESTORE_UNAVAILABLE',
    'Firestore Admin access is not configured in this environment. Attach a dedicated veilops-4c278 backend service account via GOOGLE_APPLICATION_CREDENTIALS (locally) or a dedicated Cloud Run runtime identity.'
  );
}

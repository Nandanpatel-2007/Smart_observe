import 'dotenv/config';

export interface ServerEnv {
  port: number;
  nodeEnv: 'development' | 'production' | 'test';
  apiBodyLimit: string;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  firebaseProjectId: string;
  firebaseDatabaseId: string;
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseNodeEnv(value: string | undefined): ServerEnv['nodeEnv'] {
  if (value === 'production' || value === 'test') return value;
  return 'development';
}

export const env: ServerEnv = {
  port: parsePositiveInt(process.env.PORT, 3000),
  nodeEnv: parseNodeEnv(process.env.NODE_ENV),
  apiBodyLimit: process.env.API_BODY_LIMIT || '100kb',
  rateLimitWindowMs: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 60_000),
  rateLimitMax: parsePositiveInt(process.env.RATE_LIMIT_MAX, 120),
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID?.trim() || 'veilops-4c278',
  firebaseDatabaseId: process.env.FIREBASE_DATABASE_ID?.trim() || '',
};


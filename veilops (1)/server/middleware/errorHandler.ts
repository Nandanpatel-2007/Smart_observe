import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.ts';

interface HttpError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

export function notFoundApiHandler(req: Request, res: Response) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    },
  });
}

export function errorHandler(
  err: HttpError,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err.type === 'entity.too.large') {
    res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: `Request body exceeds maximum allowed size (${env.apiBodyLimit}).`,
      },
    });
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON in request body.',
      },
    });
    return;
  }

  const statusCode = err.statusCode ?? err.status ?? 500;
  const safeMessage =
    statusCode >= 500 && env.nodeEnv === 'production'
      ? 'An unexpected internal server error occurred.'
      : err.message || 'Internal server error.';

  res.status(statusCode).json({
    error: {
      code: statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
      message: safeMessage,
    },
  });
}

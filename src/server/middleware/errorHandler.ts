import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = 'BAD_REQUEST', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void> | void
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: err.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    });
    return;
  }

  if (
    err instanceof SyntaxError &&
    ((err as { type?: string }).type === 'entity.parse.failed' ||
      (err as { status?: number }).status === 400)
  ) {
    res.status(400).json({
      error: 'Malformed JSON request body.',
      code: 'INVALID_JSON',
    });
    return;
  }

  if (err instanceof Error && err.name === 'MulterError') {
    const multerCode = (err as { code?: string }).code;
    if (multerCode === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        error: 'Uploaded file exceeds the maximum allowed size.',
        code: 'FILE_TOO_LARGE',
      });
      return;
    }
    res.status(400).json({
      error: err.message || 'File upload validation failed.',
      code: 'UPLOAD_ERROR',
    });
    return;
  }

  const msg = err instanceof Error ? err.message : 'Unexpected server error';
  if (msg.includes('UNIQUE constraint failed')) {
    res.status(409).json({ error: 'A record with this unique identifier already exists.', code: 'CONFLICT' });
    return;
  }
  if (msg.includes('FOREIGN KEY constraint failed')) {
    res.status(400).json({ error: 'Referenced record does not exist or cannot be modified.', code: 'REFERENCE_ERROR' });
    return;
  }

  console.error('[QPSTEMPC LINK ERROR]', err);
  res.status(500).json({
    error: 'Internal server error',
    code: 'INTERNAL_ERROR',
  });
}

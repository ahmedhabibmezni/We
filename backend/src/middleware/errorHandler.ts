import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
    this.name = 'HttpError';
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Données invalides',
      issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }

  const errType = (err as { type?: string }).type;
  if (errType === 'entity.too.large') {
    res.status(413).json({ error: 'Corps de requête trop volumineux (max 1 MB)' });
    return;
  }

  const message = err instanceof Error ? err.message : 'Erreur inconnue';
  if (process.env.NODE_ENV !== 'production') {
    console.error('[errorHandler]', err);
  }
  res.status(500).json({
    error: 'Erreur interne du serveur',
    message: process.env.NODE_ENV === 'production' ? undefined : message,
  });
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: 'Route non trouvée', path: req.path });
}

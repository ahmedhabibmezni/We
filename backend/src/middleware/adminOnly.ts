import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth.js';

export function adminOnly(req: AuthRequest, res: Response, next: NextFunction): void {
  const role = req.user?.role;
  if (role !== 'admin' && role !== 'bank_agent') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs' });
    return;
  }
  next();
}

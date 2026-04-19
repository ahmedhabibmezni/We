import rateLimit from 'express-rate-limit';
import type { Request } from 'express';

function phoneOrIp(req: Request): string {
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  if (phone) return `phone:${phone}`;
  return `ip:${req.ip ?? 'unknown'}`;
}

export const defaultLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de requêtes, réessayez plus tard.' },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives de connexion.' },
});

// OTP : 5 envois par téléphone par heure
export const otpRequestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: phoneOrIp,
  message: {
    error: "Trop d'OTP demandés pour ce numéro. Réessayez dans 1 heure.",
  },
});

// OTP verify : 10 tentatives / 15 min pour limiter le bruteforce
export const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: phoneOrIp,
  message: { error: 'Trop de tentatives de vérification OTP.' },
});

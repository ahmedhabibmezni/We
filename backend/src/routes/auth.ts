import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { supabaseAdmin } from '../services/supabase.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/jwt.js';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { otpRequestLimiter, otpVerifyLimiter, authLimiter } from '../middleware/rateLimiter.js';
import { HttpError } from '../middleware/errorHandler.js';
import type { User, UserRole } from '../types/index.js';

const router = Router();

const OTP_TTL_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const REFRESH_TTL_DAYS = 30;

// Format tunisien : +216 XX XXX XXX (8 chiffres locaux avec indicatif optionnel)
const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?216?\d{8}$|^\+216\d{8}$|^\d{8}$/, 'Numéro de téléphone tunisien invalide')
  .transform((val) => {
    const digits = val.replace(/\s|-/g, '');
    if (digits.startsWith('+216')) return digits;
    if (digits.startsWith('216')) return `+${digits}`;
    return `+216${digits}`;
  });

const cinSchema = z
  .string()
  .trim()
  .regex(/^\d{8}$/, 'CIN doit contenir exactement 8 chiffres');

const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Nom complet trop court')
  .max(100, 'Nom complet trop long');

const registerSchema = z.object({
  phone: phoneSchema,
  full_name: fullNameSchema,
  cin: cinSchema,
});

const sendOtpSchema = z.object({
  phone: phoneSchema,
});

const verifyOtpSchema = z.object({
  phone: phoneSchema,
  code: z.string().regex(/^\d{6}$/, 'OTP doit contenir 6 chiffres'),
});

const refreshSchema = z.object({
  refresh_token: z.string().min(10),
});

function generateOtp(): string {
  // crypto-secure 6-digit code
  return (crypto.randomInt(0, 1_000_000)).toString().padStart(6, '0');
}

async function issueTokens(user: Pick<User, 'id' | 'role' | 'phone'>): Promise<{
  access_token: string;
  refresh_token: string;
  refresh_jti: string;
  refresh_expires_at: Date;
}> {
  const access_token = signAccessToken({
    userId: user.id,
    role: user.role,
    phone: user.phone,
  });
  const refresh_jti = crypto.randomUUID();
  const refresh_token = signRefreshToken({ userId: user.id, jti: refresh_jti });
  const refresh_expires_at = new Date(
    Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
  );

  const refresh_token_hash = await bcrypt.hash(refresh_token, 10);
  const { error } = await supabaseAdmin.from('auth_sessions').insert({
    user_id: user.id,
    jti: refresh_jti,
    refresh_token_hash,
    expires_at: refresh_expires_at.toISOString(),
  });
  if (error) throw new HttpError(500, 'Impossible de créer la session', error.message);

  return { access_token, refresh_token, refresh_jti, refresh_expires_at };
}

// ============================================================
// POST /register
// ============================================================
router.post('/register', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { phone, full_name, cin } = registerSchema.parse(req.body);

    const { data: existing, error: existingErr } = await supabaseAdmin
      .from('users')
      .select('id')
      .or(`phone.eq.${phone},cin.eq.${cin}`)
      .maybeSingle();
    if (existingErr) throw new HttpError(500, 'Erreur de recherche utilisateur', existingErr.message);
    if (existing) throw new HttpError(409, 'Téléphone ou CIN déjà utilisé');

    const role: UserRole = 'member';
    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from('users')
      .insert({ phone, full_name, cin, role })
      .select('id, phone, role')
      .single();
    if (insertErr || !inserted) {
      throw new HttpError(500, "Échec de création de l'utilisateur", insertErr?.message);
    }

    const tokens = await issueTokens({
      id: inserted.id,
      role: inserted.role as UserRole,
      phone: inserted.phone,
    });

    res.status(201).json({
      success: true,
      user: { id: inserted.id, phone, full_name, cin, role },
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: tokens.refresh_expires_at.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// POST /send-otp
// ============================================================
router.post(
  '/send-otp',
  otpRequestLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { phone } = sendOtpSchema.parse(req.body);
      const code = generateOtp();
      const code_hash = await bcrypt.hash(code, 10);
      const expires_at = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString();

      // Invalider les OTP existants non-consommés pour ce téléphone
      const { error: deleteErr } = await supabaseAdmin
        .from('otps')
        .delete()
        .eq('phone', phone)
        .is('consumed_at', null);
      if (deleteErr) throw new HttpError(500, 'Erreur nettoyage OTP', deleteErr.message);

      const { error: insertErr } = await supabaseAdmin
        .from('otps')
        .insert({ phone, code_hash, expires_at, attempts: 0 });
      if (insertErr) throw new HttpError(500, 'Erreur création OTP', insertErr.message);

      // Mock SMS — ne jamais logger en production
      if (process.env.NODE_ENV !== 'production') {
        console.log(`[MOCK SMS] OTP pour ${phone}: ${code} (expire dans ${OTP_TTL_MINUTES}min)`);
      }

      res.json({
        success: true,
        message: 'OTP envoyé',
        expires_in_seconds: OTP_TTL_MINUTES * 60,
        // DEV ONLY — expose le code en dev pour faciliter les tests mobiles/admin
        ...(process.env.NODE_ENV !== 'production' ? { debug_code: code } : {}),
      });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// Vérif OTP partagée — utilisée par /verify-otp et /login
// ============================================================
async function consumeOtpOrThrow(phone: string, code: string): Promise<void> {
  const { data: otp, error } = await supabaseAdmin
    .from('otps')
    .select('id, code_hash, expires_at, attempts, consumed_at')
    .eq('phone', phone)
    .is('consumed_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new HttpError(500, 'Erreur de lecture OTP', error.message);
  if (!otp) throw new HttpError(400, 'Aucun OTP actif pour ce numéro');

  if (new Date(otp.expires_at).getTime() < Date.now()) {
    await supabaseAdmin.from('otps').delete().eq('id', otp.id);
    throw new HttpError(400, 'OTP expiré');
  }

  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    await supabaseAdmin.from('otps').delete().eq('id', otp.id);
    throw new HttpError(429, "Nombre maximal d'essais atteint");
  }

  const match = await bcrypt.compare(code, otp.code_hash);
  if (!match) {
    await supabaseAdmin
      .from('otps')
      .update({ attempts: otp.attempts + 1 })
      .eq('id', otp.id);
    throw new HttpError(400, 'OTP incorrect');
  }

  const { error: consumeErr } = await supabaseAdmin
    .from('otps')
    .update({ consumed_at: new Date().toISOString() })
    .eq('id', otp.id);
  if (consumeErr) throw new HttpError(500, 'Erreur consommation OTP', consumeErr.message);
}

async function findUserByPhone(phone: string): Promise<User | null> {
  const { data, error } = await supabaseAdmin
    .from('users')
    .select('*')
    .eq('phone', phone)
    .maybeSingle();
  if (error) throw new HttpError(500, 'Erreur de lecture utilisateur', error.message);
  return (data as User | null) ?? null;
}

// ============================================================
// POST /verify-otp
// ============================================================
router.post(
  '/verify-otp',
  otpVerifyLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { phone, code } = verifyOtpSchema.parse(req.body);
      await consumeOtpOrThrow(phone, code);

      const user = await findUserByPhone(phone);
      if (!user) {
        throw new HttpError(
          404,
          'Utilisateur non trouvé — veuillez vous inscrire d\'abord',
        );
      }
      if (!user.is_active) throw new HttpError(403, 'Compte désactivé');

      const tokens = await issueTokens({
        id: user.id,
        role: user.role,
        phone: user.phone,
      });

      res.json({
        success: true,
        user: { id: user.id, phone: user.phone, full_name: user.full_name, role: user.role },
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// POST /login — alias / même flux que verify-otp
// ============================================================
router.post(
  '/login',
  otpVerifyLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { phone, code } = verifyOtpSchema.parse(req.body);
      await consumeOtpOrThrow(phone, code);

      const user = await findUserByPhone(phone);
      if (!user) throw new HttpError(404, 'Utilisateur non trouvé');
      if (!user.is_active) throw new HttpError(403, 'Compte désactivé');

      const tokens = await issueTokens({
        id: user.id,
        role: user.role,
        phone: user.phone,
      });

      res.json({
        success: true,
        user: { id: user.id, phone: user.phone, full_name: user.full_name, role: user.role },
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// POST /refresh
// ============================================================
router.post('/refresh', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { refresh_token } = refreshSchema.parse(req.body);

    let payload;
    try {
      payload = verifyRefreshToken(refresh_token);
    } catch {
      throw new HttpError(401, 'Refresh token invalide ou expiré');
    }

    const { data: session, error } = await supabaseAdmin
      .from('auth_sessions')
      .select('id, user_id, refresh_token_hash, expires_at, revoked_at')
      .eq('jti', payload.jti)
      .eq('user_id', payload.userId)
      .maybeSingle();
    if (error) throw new HttpError(500, 'Erreur de lecture session', error.message);
    if (!session) throw new HttpError(401, 'Session introuvable');
    if (session.revoked_at) throw new HttpError(401, 'Session révoquée');
    if (new Date(session.expires_at).getTime() < Date.now()) {
      throw new HttpError(401, 'Session expirée');
    }

    const match = await bcrypt.compare(refresh_token, session.refresh_token_hash);
    if (!match) throw new HttpError(401, 'Refresh token invalide');

    const { data: user, error: userErr } = await supabaseAdmin
      .from('users')
      .select('id, phone, role, is_active')
      .eq('id', payload.userId)
      .maybeSingle();
    if (userErr) throw new HttpError(500, 'Erreur de lecture utilisateur', userErr.message);
    if (!user || !user.is_active) throw new HttpError(403, 'Compte inaccessible');

    // Rotation : révoquer l'ancienne session et en créer une nouvelle
    await supabaseAdmin
      .from('auth_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', session.id);

    const tokens = await issueTokens({
      id: user.id,
      role: user.role as UserRole,
      phone: user.phone,
    });

    res.json({
      success: true,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// POST /logout — révoque la session courante
// ============================================================
router.post(
  '/logout',
  authMiddleware,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const providedRefresh =
        typeof req.body?.refresh_token === 'string' ? req.body.refresh_token : null;

      if (providedRefresh) {
        try {
          const payload = verifyRefreshToken(providedRefresh);
          await supabaseAdmin
            .from('auth_sessions')
            .update({ revoked_at: new Date().toISOString() })
            .eq('jti', payload.jti)
            .eq('user_id', userId);
        } catch {
          // Token invalide — on répond OK quand même, logout idempotent
        }
      } else {
        // Pas de refresh token fourni → révoquer toutes les sessions actives
        await supabaseAdmin
          .from('auth_sessions')
          .update({ revoked_at: new Date().toISOString() })
          .eq('user_id', userId)
          .is('revoked_at', null);
      }

      res.json({ success: true, message: 'Déconnexion effectuée' });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// POST /login/password  — password-based login for members (OTP fallback)
// ============================================================
const memberPasswordLoginSchema = z.object({
  phone: z.string().min(1, 'Téléphone requis'),
  password: z.string().min(1, 'Mot de passe requis'),
});

router.post('/login/password', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { phone, password } = memberPasswordLoginSchema.parse(req.body);

    let normalizedPhone = phone.replace(/[\s\-().]/g, '');
    if (normalizedPhone.startsWith('00216')) normalizedPhone = '+' + normalizedPhone.slice(2);
    else if (normalizedPhone.startsWith('216') && normalizedPhone.length === 11) normalizedPhone = '+' + normalizedPhone;
    else if (/^\d{8}$/.test(normalizedPhone)) normalizedPhone = '+216' + normalizedPhone;

    const { data: user, error: fetchErr } = await supabaseAdmin
      .from('users')
      .select('id, phone, full_name, role, is_active, password_hash')
      .eq('phone', normalizedPhone)
      .maybeSingle();

    if (fetchErr) throw new HttpError(500, 'Erreur de recherche utilisateur', fetchErr.message);
    if (!user) throw new HttpError(401, 'Identifiants incorrects');
    if (!user.is_active) throw new HttpError(403, 'Compte désactivé');
    if (!user.password_hash) throw new HttpError(400, 'Ce compte utilise la connexion OTP, pas de mot de passe défini');

    const passwordValid = await bcrypt.compare(password, user.password_hash);
    if (!passwordValid) throw new HttpError(401, 'Identifiants incorrects');

    const tokens = await issueTokens({
      id: user.id,
      role: user.role as UserRole,
      phone: user.phone,
    });

    res.json({
      success: true,
      user: { id: user.id, phone: user.phone, full_name: user.full_name, role: user.role },
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// POST /admin/login  — password-based login for admin dashboard
// ============================================================
const adminLoginSchema = z.object({
  phone: z.string().min(1, 'Téléphone requis'),
  password: z.string().min(1, 'Mot de passe requis'),
});

router.post('/admin/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { phone, password } = adminLoginSchema.parse(req.body);

    // Normalize phone
    let normalizedPhone = phone.replace(/[\s\-().]/g, '');
    if (normalizedPhone.startsWith('00216')) normalizedPhone = '+' + normalizedPhone.slice(2);
    else if (normalizedPhone.startsWith('216') && normalizedPhone.length === 11) normalizedPhone = '+' + normalizedPhone;
    else if (/^\d{8}$/.test(normalizedPhone)) normalizedPhone = '+216' + normalizedPhone;

    // Find user with admin or bank_agent role
    const { data: user, error: fetchErr } = await supabaseAdmin
      .from('users')
      .select('id, phone, full_name, role, password_hash')
      .eq('phone', normalizedPhone)
      .maybeSingle();

    if (fetchErr) throw new HttpError(500, 'Erreur de recherche utilisateur', fetchErr.message);
    if (!user) throw new HttpError(401, 'Identifiants incorrects');

    // Verify admin role
    if (user.role !== 'admin' && user.role !== 'bank_agent') {
      throw new HttpError(403, 'Accès réservé aux administrateurs');
    }

    // Verify password — if password_hash exists use it, otherwise use demo fallback
    const DEMO_ADMIN_PASSWORD = process.env.ADMIN_DEFAULT_PASSWORD ?? 'admin123';
    let passwordValid = false;

    if (user.password_hash) {
      passwordValid = await bcrypt.compare(password, user.password_hash);
    } else {
      // Hackathon fallback: accept demo password for admin accounts without password_hash
      passwordValid = password === DEMO_ADMIN_PASSWORD;
    }

    if (!passwordValid) {
      throw new HttpError(401, 'Identifiants incorrects');
    }

    // Issue tokens
    const tokens = await issueTokens({
      id: user.id,
      role: user.role as UserRole,
      phone: user.phone,
    });

    res.json({
      success: true,
      token: tokens.access_token,
      user: {
        id: user.id,
        full_name: user.full_name ?? 'Administrateur',
        phone: user.phone,
        role: user.role,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;


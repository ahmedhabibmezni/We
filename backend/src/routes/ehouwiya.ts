import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { supabaseAdmin } from '../services/supabase.js';
import {
  authorizeSession,
  consumeCode,
  createSession,
  denySession,
  findCitizen,
  getSession,
} from '../services/ehouwiyaStore.js';

const router = Router();

const PORTAL_URL = process.env.EHOUWIYA_MOCK_PORTAL_URL ?? 'http://localhost:4000';
const APP_NAME = 'Tontine Digitale';
const SCOPES = ['identity:read', 'cin:read', 'phone:read'];

function userIdOrThrow(req: AuthRequest): string {
  if (!req.user?.userId) throw new HttpError(401, 'Non authentifié');
  return req.user.userId;
}

// ============================================================
// AUTH-PROTECTED ENDPOINTS (mobile app)
// ============================================================

const authorizeSchema = z.object({
  redirect_uri: z.string().url().optional(),
});

// GET /authorize — start OAuth flow, returns portal URL the mobile WebView opens
router.get(
  '/authorize',
  authMiddleware,
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const parsed = authorizeSchema.parse({
        redirect_uri: (req.query.redirect_uri as string | undefined) ?? undefined,
      });

      const redirectUri =
        parsed.redirect_uri ??
        process.env.EHOUWIYA_REDIRECT_URI ??
        'tontine://ehouwiya/callback';

      const session = createSession({
        user_id: userId,
        redirect_uri: redirectUri,
        app_name: APP_NAME,
        scopes: SCOPES,
      });

      const portalUrl = `${PORTAL_URL}/authorize?state=${encodeURIComponent(session.state)}`;

      res.json({
        authorize_url: portalUrl,
        state: session.state,
        expires_in: 15 * 60,
      });
    } catch (err) {
      next(err);
    }
  },
);

const callbackSchema = z.object({
  code: z.string().min(8).max(200),
  state: z.string().min(8).max(200).optional(),
});

// POST /callback — mobile exchanges OAuth code for verification
router.post(
  '/callback',
  authMiddleware,
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const { code } = callbackSchema.parse(req.body);

      const session = consumeCode(code);
      if (!session) throw new HttpError(400, 'Code invalide ou expiré');
      if (session.user_id !== userId) throw new HttpError(403, 'Code émis pour un autre utilisateur');
      if (!session.citizen) throw new HttpError(400, 'Session sans citoyen autorisé');

      const citizen = session.citizen;

      const { error } = await supabaseAdmin
        .from('users')
        .update({
          ehouwiya_id: citizen.digital_id,
          ehouwiya_verified: true,
          full_name: citizen.full_name,
          cin: citizen.cin,
        })
        .eq('id', userId);

      if (error) throw new HttpError(500, 'Erreur mise à jour vérification', error.message);

      const now = new Date();
      const expiresAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

      res.json({
        success: true,
        message: 'Identité vérifiée avec succès via e-Houwiya',
        ehouwiya_id: citizen.digital_id,
        citizen: {
          full_name: citizen.full_name,
          cin: citizen.cin,
          phone: citizen.phone,
          operator: citizen.operator,
        },
        certificate: {
          ehouwiya_id: citizen.digital_id,
          citizen_name: citizen.full_name,
          cin: citizen.cin,
          issued_at: now.toISOString(),
          expires_at: expiresAt.toISOString(),
          authority: 'TUNTRUST - Agence Nationale de Certification Électronique',
          status: 'VALID',
          certificate_serial: `TN-CERT-${Date.now().toString(16).toUpperCase()}`,
          verification_level: 'LEVEL_3',
          legal_reference: 'Décret n° 2007-3086 du 3 décembre 2007',
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// GET /status — current user's verification status
router.get(
  '/status',
  authMiddleware,
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);

      const { data, error } = await supabaseAdmin
        .from('users')
        .select('ehouwiya_verified, ehouwiya_id, full_name, cin')
        .eq('id', userId)
        .maybeSingle();

      if (error) throw new HttpError(500, 'Erreur lecture statut', error.message);
      if (!data) throw new HttpError(404, 'Utilisateur introuvable');

      const row = data as {
        ehouwiya_verified: boolean;
        ehouwiya_id: string | null;
        full_name: string | null;
        cin: string | null;
      };

      res.json({
        ehouwiya_verified: row.ehouwiya_verified,
        ehouwiya_id: row.ehouwiya_id,
        full_name: row.full_name,
        cin: row.cin,
      });
    } catch (err) {
      next(err);
    }
  },
);

// POST /mock-verify — kept for backward-compat / instant demo button
const mockVerifySchema = z.object({
  full_name: z.string().min(2).max(100).optional(),
  cin: z.string().min(7).max(20).optional(),
});

router.post(
  '/mock-verify',
  authMiddleware,
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const body = mockVerifySchema.parse(req.body);

      const mockEhouwiyaId = `EH-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;

      const { error } = await supabaseAdmin
        .from('users')
        .update({
          ehouwiya_id: mockEhouwiyaId,
          ehouwiya_verified: true,
          ...(body.full_name ? { full_name: body.full_name } : {}),
          ...(body.cin ? { cin: body.cin } : {}),
        })
        .eq('id', userId);

      if (error) throw new HttpError(500, 'Erreur mise à jour e-Houwiya', error.message);

      res.json({
        success: true,
        message: 'Identité vérifiée avec succès via e-Houwiya',
        ehouwiya_id: mockEhouwiyaId,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// MOCK PORTAL ENDPOINTS (no JWT — public, used by the mock-ehouwiya web app)
// ============================================================

// GET /portal/session?state= — portal fetches session info to render consent screen
router.get(
  '/portal/session',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const state = (req.query.state as string | undefined)?.trim();
      if (!state) throw new HttpError(400, 'state manquant');

      const session = getSession(state);
      if (!session) throw new HttpError(404, 'Session introuvable ou expirée');

      res.json({
        state: session.state,
        app_name: session.app_name,
        scopes: session.scopes,
        status: session.status,
        redirect_uri: session.redirect_uri,
      });
    } catch (err) {
      next(err);
    }
  },
);

const portalAuthorizeSchema = z.object({
  state: z.string().min(8),
  digital_id: z.string().min(4).max(40),
  pin: z.string().regex(/^\d{4}$/, 'PIN doit être 4 chiffres'),
});

// POST /portal/authorize — citizen submits credentials + consent on portal
router.post(
  '/portal/authorize',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = portalAuthorizeSchema.parse(req.body);
      const session = getSession(body.state);
      if (!session) throw new HttpError(404, 'Session introuvable ou expirée');
      if (session.status !== 'pending') {
        throw new HttpError(409, 'Session déjà traitée');
      }

      const citizen = findCitizen(body.digital_id, body.pin);
      if (!citizen) throw new HttpError(401, 'Identifiant numérique ou PIN invalide');

      const result = authorizeSession(body.state, citizen);
      if (!result) throw new HttpError(500, 'Impossible d\'autoriser la session');

      res.json({
        success: true,
        redirect_url: result.redirect_url,
        citizen: {
          full_name: citizen.full_name,
          digital_id: citizen.digital_id,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

const portalDenySchema = z.object({
  state: z.string().min(8),
});

// POST /portal/deny — citizen refuses consent
router.post(
  '/portal/deny',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { state } = portalDenySchema.parse(req.body);
      const result = denySession(state);
      if (!result) throw new HttpError(404, 'Session introuvable');
      res.json({ success: true, redirect_url: result.redirect_url });
    } catch (err) {
      next(err);
    }
  },
);

export default router;

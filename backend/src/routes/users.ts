import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { supabaseAdmin } from '../services/supabase.js';
import { HttpError } from '../middleware/errorHandler.js';

const router = Router();

// All user routes require authentication
router.use(authMiddleware);

// ============================================================
// GET /api/users/me — current user profile
// ============================================================
router.get('/me', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.userId;

    const { data: user, error } = await supabaseAdmin
      .from('users')
      .select('id, phone, full_name, cin, ehouwiya_id, ehouwiya_verified, role, reliability_score, total_cycles_completed, total_cycles_defaulted, profile_picture_url, is_active, created_at, updated_at')
      .eq('id', userId)
      .single();

    if (error) throw new HttpError(500, 'Erreur lecture profil', error.message);
    if (!user) throw new HttpError(404, 'Utilisateur introuvable');

    // Fetch wallet balance
    const { data: wallet } = await supabaseAdmin
      .from('wallets')
      .select('id, balance, frozen_balance')
      .eq('user_id', userId)
      .single();

    // Fetch active tontine count
    const { count: activeTontines } = await supabaseAdmin
      .from('tontine_members')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('status', 'active');

    res.json({
      ...user,
      wallet: wallet ?? null,
      active_tontine_count: activeTontines ?? 0,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// PUT /api/users/me — update own profile
// ============================================================
const updateProfileSchema = z.object({
  full_name: z.string().min(2).max(100).optional(),
  profile_picture_url: z.string().url().optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'Au moins un champ modifiable requis',
});

router.put('/me', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.userId;
    const updates = updateProfileSchema.parse(req.body);

    const { data: updated, error } = await supabaseAdmin
      .from('users')
      .update(updates)
      .eq('id', userId)
      .select('id, phone, full_name, profile_picture_url, updated_at')
      .single();

    if (error) throw new HttpError(500, 'Erreur modification profil', error.message);
    if (!updated) throw new HttpError(404, 'Utilisateur introuvable');

    res.json({ success: true, user: updated });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// GET /api/users/me/score — current user AI score + history
// ============================================================
router.get('/me/score', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.userId;

    // Get user reliability score
    const { data: user, error: userErr } = await supabaseAdmin
      .from('users')
      .select('reliability_score, total_cycles_completed, total_cycles_defaulted')
      .eq('id', userId)
      .single();

    if (userErr) throw new HttpError(500, 'Erreur lecture score', userErr.message);

    // Get AI score history (last 10)
    const { data: scores, error: scoresErr } = await supabaseAdmin
      .from('ai_scores')
      .select('score, score_components, model_version, calculated_at')
      .eq('user_id', userId)
      .order('calculated_at', { ascending: false })
      .limit(10);

    if (scoresErr) throw new HttpError(500, 'Erreur lecture historique scores', scoresErr.message);

    res.json({
      reliability_score: user?.reliability_score ?? 50,
      total_cycles_completed: user?.total_cycles_completed ?? 0,
      total_cycles_defaulted: user?.total_cycles_defaulted ?? 0,
      score_history: scores ?? [],
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// GET /api/users/:id — public profile of another user
// ============================================================
router.get('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    // Validate UUID format
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(id)) {
      throw new HttpError(400, 'ID utilisateur invalide');
    }

    const { data: user, error } = await supabaseAdmin
      .from('users')
      .select('id, full_name, reliability_score, total_cycles_completed, ehouwiya_verified, profile_picture_url, created_at')
      .eq('id', id)
      .single();

    if (error) throw new HttpError(500, 'Erreur lecture utilisateur', error.message);
    if (!user) throw new HttpError(404, 'Utilisateur introuvable');

    res.json(user);
  } catch (err) {
    next(err);
  }
});

export default router;
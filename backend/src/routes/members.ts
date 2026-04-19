import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { supabaseAdmin } from '../services/supabase.js';
import * as tontineService from '../services/tontineService.js';

const router = Router();
router.use(authMiddleware);

function userIdOrThrow(req: AuthRequest): string {
  if (!req.user?.userId) throw new HttpError(401, 'Non authentifié');
  return req.user.userId;
}

const assignOrderSchema = z.object({
  pass_order: z.number().int().positive(),
});

const updateMemberSchema = z.object({
  desired_pass_month: z.number().int().positive().nullable().optional(),
  urgency_level: z.number().int().min(1).max(5).optional(),
});

// ============================================================
// GET /me — All tontine memberships for current user
// ============================================================
router.get(
  '/me',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);

      const { data, error } = await supabaseAdmin
        .from('tontine_members')
        .select('*, tontines(*)')
        .eq('user_id', userId)
        .order('joined_at', { ascending: false });

      if (error) throw new HttpError(500, 'Erreur lecture memberships', error.message);

      res.json({ items: data ?? [], total: data?.length ?? 0 });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// GET /:tontineId/:userId — Get a specific member's info in a tontine
// ============================================================
router.get(
  '/:tontineId/:userId',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const requesterId = userIdOrThrow(req);
      const { tontineId, userId } = req.params;
      const requesterRole = req.user?.role;

      // Authorization: requester must be admin/bank_agent OR a member of the same tontine
      if (requesterRole !== 'admin' && requesterRole !== 'bank_agent' && requesterId !== userId) {
        const { data: requesterMembership, error: membershipErr } = await supabaseAdmin
          .from('tontine_members')
          .select('id')
          .eq('tontine_id', tontineId)
          .eq('user_id', requesterId)
          .maybeSingle();
        if (membershipErr) throw new HttpError(500, 'Erreur vérification accès', membershipErr.message);
        if (!requesterMembership) {
          throw new HttpError(403, 'Accès refusé : vous n\'êtes pas membre de cette tontine');
        }
      }

      const { data, error } = await supabaseAdmin
        .from('tontine_members')
        .select('*')
        .eq('tontine_id', tontineId)
        .eq('user_id', userId)
        .maybeSingle();

      if (error) throw new HttpError(500, 'Erreur lecture membre', error.message);
      if (!data) throw new HttpError(404, 'Membre introuvable dans cette tontine');

      res.json(data);
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// PUT /:tontineId/me — Update own member profile in a tontine
// ============================================================
router.put(
  '/:tontineId/me',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const { tontineId } = req.params;
      const updates = updateMemberSchema.parse(req.body);

      const { data: member, error: findError } = await supabaseAdmin
        .from('tontine_members')
        .select('id')
        .eq('tontine_id', tontineId)
        .eq('user_id', userId)
        .maybeSingle();

      if (findError) throw new HttpError(500, 'Erreur lecture membre', findError.message);
      if (!member) throw new HttpError(404, 'Vous n\'êtes pas membre de cette tontine');

      const { data, error } = await supabaseAdmin
        .from('tontine_members')
        .update(updates)
        .eq('id', member.id)
        .select()
        .single();

      if (error) throw new HttpError(500, 'Erreur mise à jour membre', error.message);
      res.json(data);
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// POST /:tontineId/me/order — Assign own pass order
// ============================================================
router.post(
  '/:tontineId/me/order',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const { tontineId } = req.params;
      const { pass_order } = assignOrderSchema.parse(req.body);

      const member = await tontineService.assignPassOrder(tontineId, userId, pass_order);
      res.json(member);
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// DELETE /:tontineId/me — Leave a tontine (recruiting only)
// ============================================================
router.delete(
  '/:tontineId/me',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const { tontineId } = req.params;

      // Check tontine is still recruiting
      const { data: tontine, error: tontineError } = await supabaseAdmin
        .from('tontines')
        .select('status, current_members, creator_id')
        .eq('id', tontineId)
        .maybeSingle();

      if (tontineError) throw new HttpError(500, 'Erreur lecture tontine', tontineError.message);
      if (!tontine) throw new HttpError(404, 'Tontine introuvable');

      if (tontine.status !== 'recruiting') {
        throw new HttpError(400, 'Impossible de quitter une tontine déjà démarrée');
      }

      if (tontine.creator_id === userId) {
        throw new HttpError(400, 'Le créateur ne peut pas quitter sa propre tontine — annulez-la plutôt');
      }

      const { error: deleteError } = await supabaseAdmin
        .from('tontine_members')
        .delete()
        .eq('tontine_id', tontineId)
        .eq('user_id', userId);

      if (deleteError) throw new HttpError(500, 'Erreur suppression membre', deleteError.message);

      // Decrement current_members
      await supabaseAdmin
        .from('tontines')
        .update({ current_members: Math.max(0, tontine.current_members - 1) })
        .eq('id', tontineId);

      res.json({ success: true, message: 'Vous avez quitté la tontine' });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// GET /:tontineId/me/payments — Own payment schedule in a tontine
// ============================================================
router.get(
  '/:tontineId/me/payments',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const { tontineId } = req.params;

      // Get member id
      const { data: member, error: memberError } = await supabaseAdmin
        .from('tontine_members')
        .select('id')
        .eq('tontine_id', tontineId)
        .eq('user_id', userId)
        .maybeSingle();

      if (memberError) throw new HttpError(500, 'Erreur lecture membre', memberError.message);
      if (!member) throw new HttpError(404, 'Vous n\'êtes pas membre de cette tontine');

      const { data, error } = await supabaseAdmin
        .from('payment_schedule')
        .select('*')
        .eq('tontine_member_id', member.id)
        .order('cycle_number', { ascending: true });

      if (error) throw new HttpError(500, 'Erreur lecture planning', error.message);

      res.json({ items: data ?? [], total: data?.length ?? 0 });
    } catch (err) {
      next(err);
    }
  },
);

export default router;

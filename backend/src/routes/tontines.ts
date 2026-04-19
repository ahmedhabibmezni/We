import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { supabaseAdmin } from '../services/supabase.js';
import * as tontineService from '../services/tontineService.js';
import * as aiService from '../services/aiService.js';

const router = Router();
router.use(authMiddleware);

// ============================================================
// HELPERS
// ============================================================

function userIdOrThrow(req: AuthRequest): string {
  if (!req.user?.userId) throw new HttpError(401, 'Non authentifié');
  return req.user.userId;
}

// ============================================================
// ZOD SCHEMAS
// ============================================================

const createSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(500).nullable().optional(),
  amount_per_cycle: z.number().positive(),
  total_members: z.number().int().min(2).max(20),
  cycle_duration_days: z.number().int().positive().default(30),
  late_fee_percent: z.number().min(0).max(100).default(5.0),
  mutual_fund_percent: z.number().min(0).max(100).default(2.0),
  is_sharia_compliant: z.boolean().default(true),
});

const updateSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
  cycle_duration_days: z.number().int().positive().optional(),
  late_fee_percent: z.number().min(0).max(100).optional(),
  mutual_fund_percent: z.number().min(0).max(100).optional(),
  is_sharia_compliant: z.boolean().optional(),
});

const joinSchema = z.object({
  desired_pass_month: z.number().int().positive().nullable().optional(),
  urgency_level: z.number().int().min(1).max(5).default(3),
});

const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.string().optional(),
  my: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .transform((v) => v === true || v === 'true'),
});

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function ensureUuid(id: string, label = 'identifiant'): void {
  if (!UUID_REGEX.test(id)) throw new HttpError(400, `${label} invalide`);
}

const optimizeSchema = z.object({
  desired_amount: z.number().positive().optional(),
  desired_month: z.number().int().positive().optional(),
  urgency_level: z.number().int().min(1).max(5).optional(),
  max_cycle_months: z.number().int().positive().optional(),
  reliability_score: z.number().int().min(0).max(100).optional(),
});

// ============================================================
// GET / — List available tontines
// ============================================================
router.get(
  '/',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = paginationSchema.parse(req.query);
      const userId = query.my ? userIdOrThrow(req) : undefined;
      const result = await tontineService.listTontines({
        status: query.status,
        page: query.page,
        limit: query.limit,
        memberUserId: userId,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// POST / — Create a tontine
// ============================================================
router.post(
  '/',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const input = createSchema.parse(req.body);
      const tontine = await tontineService.create(userId, input);
      res.status(201).json(tontine);
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// GET /:id — Get tontine detail
// ============================================================
router.get(
  '/:id',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      ensureUuid(req.params.id, 'ID tontine');
      const tontine = await tontineService.getById(req.params.id);
      res.json(tontine);
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// PUT /:id — Update tontine (creator only, recruiting status)
// ============================================================
router.put(
  '/:id',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const updates = updateSchema.parse(req.body);
      const tontine = await tontineService.updateTontine(req.params.id, userId, updates);
      res.json(tontine);
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// DELETE /:id — Cancel tontine (creator only, recruiting status)
// ============================================================
router.delete(
  '/:id',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const tontine = await tontineService.cancelTontine(req.params.id, userId);
      res.json({ success: true, tontine });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// POST /:id/join — Join a tontine
// ============================================================
router.post(
  '/:id/join',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const body = joinSchema.parse(req.body);
      const member = await tontineService.join(
        userId,
        req.params.id,
        body.desired_pass_month ?? null,
        body.urgency_level,
      );
      res.status(201).json(member);
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// GET /:id/members — List members
// ============================================================
router.get(
  '/:id/members',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const members = await tontineService.getMembers(req.params.id);
      res.json({ items: members, total: members.length });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// GET /:id/cycles — List cycles
// ============================================================
router.get(
  '/:id/cycles',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const cycles = await tontineService.getCycles(req.params.id);
      res.json({ items: cycles, total: cycles.length });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// POST /:id/start — Start tontine (creator only)
// ============================================================
router.post(
  '/:id/start',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const tontine = await tontineService.start(req.params.id, userId);
      res.json(tontine);
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// POST /:id/optimize — Ask AI to optimize pass order
// ============================================================
router.post(
  '/:id/optimize',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      ensureUuid(req.params.id, 'ID tontine');
      const tontine = await tontineService.getById(req.params.id);
      const members = await tontineService.getMembers(req.params.id);

      if (tontine.creator_id !== userId) {
        throw new HttpError(403, 'Seul le créateur peut déclencher l\'optimisation');
      }
      if (tontine.status !== 'recruiting') {
        throw new HttpError(400, 'Optimisation uniquement possible en phase de recrutement');
      }

      const payload = optimizeSchema.parse(req.body);

      let aiResult: Record<string, unknown> = {};
      try {
        aiResult = await aiService.getMatchRecommendations({
          tontine_id: tontine.id,
          tontine_name: tontine.name,
          amount_per_cycle: tontine.amount_per_cycle,
          total_members: tontine.total_members,
          current_members: members.length,
          members: members.map((m) => ({
            user_id: m.user_id,
            desired_pass_month: m.desired_pass_month,
            urgency_level: m.urgency_level,
          })),
          ...payload,
        });
      } catch {
        // AI service unavailable — return best-effort ordering by urgency
        const sorted = [...members].sort((a, b) => a.urgency_level - b.urgency_level);
        aiResult = {
          optimized_order: sorted.map((m, i) => ({
            user_id: m.user_id,
            suggested_order: i + 1,
            reason: 'Ordre par niveau d\'urgence (IA indisponible)',
          })),
          ai_available: false,
        };
      }

      // Update ai_suggested_order for each member if suggestions returned
      const suggestions = aiResult.optimized_order as Array<{ user_id: string; suggested_order: number }> | undefined;
      if (Array.isArray(suggestions)) {
        for (const s of suggestions) {
          await supabaseAdmin_update_ai_order(req.params.id, s.user_id, s.suggested_order);
        }
        await supabaseAdmin
          .from('tontines')
          .update({ ai_optimized: true })
          .eq('id', req.params.id);
      }

      res.json({ success: true, result: aiResult });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// GET /:id/recommendations — AI recommendations for a tontine slot
// ============================================================
router.get(
  '/:id/recommendations',
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const tontine = await tontineService.getById(req.params.id);

      const { data: userRow } = await supabaseAdmin
        .from('users')
        .select('reliability_score')
        .eq('id', userId)
        .single();

      let recommendations: unknown = [];
      try {
        const result = await aiService.getMatchRecommendations({
          user_id: userId,
          desired_amount: tontine.amount_per_cycle,
          reliability_score: userRow?.reliability_score ?? 50,
        });
        recommendations = result?.recommendations ?? [];
      } catch {
        recommendations = [
          {
            tontine_id: tontine.id,
            tontine_name: tontine.name,
            match_score: 70,
            reasons: ['Tontine disponible', 'Montant compatible'],
            ai_available: false,
          },
        ];
      }

      res.json({ recommendations });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// Internal helper — update ai_suggested_order
// ============================================================
async function supabaseAdmin_update_ai_order(
  tontineId: string,
  userId: string,
  order: number,
): Promise<void> {
  await supabaseAdmin
    .from('tontine_members')
    .update({ ai_suggested_order: order })
    .eq('tontine_id', tontineId)
    .eq('user_id', userId);
}

export default router;

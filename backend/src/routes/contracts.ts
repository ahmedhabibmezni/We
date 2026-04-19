import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { supabaseAdmin } from '../services/supabase.js';
import * as contractService from '../services/contractService.js';

const router = Router();

// /:id/verify is public — no auth. All other routes require JWT.
// Apply authMiddleware selectively per route (not via router.use).

function userIdOrThrow(req: AuthRequest): string {
  if (!req.user?.userId) throw new HttpError(401, 'Non authentifié');
  return req.user.userId;
}

const generateSchema = z.object({
  tontine_id: z.string().uuid(),
});

const signSchema = z.object({
  signature_token: z.string().min(1).optional(),
});

// ============================================================
// GET / — My contracts
// ============================================================
router.get(
  '/',
  authMiddleware,
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const contracts = await contractService.listByUser(userId);
      res.json({ items: contracts, total: contracts.length });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// POST /generate — Generate PDF contract for current user in a tontine
// ============================================================
router.post(
  '/generate',
  authMiddleware,
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const { tontine_id } = generateSchema.parse(req.body);
      const contract = await contractService.generate(tontine_id, userId);
      res.status(201).json(contract);
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// POST /:id/sign — Sign contract via e-Houwiya (or mock token)
// ============================================================
router.post(
  '/:id/sign',
  authMiddleware,
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);
      const { signature_token } = signSchema.parse(req.body);

      // Generate a mock e-Houwiya signature token if none provided
      const token =
        signature_token ??
        `EHSIG-${Date.now()}-${Math.random().toString(36).substring(2, 11).toUpperCase()}`;

      const contract = await contractService.sign(req.params.id, userId, token);
      res.json({
        success: true,
        contract,
        signature_token: token,
        message: 'Contrat signé avec succès via e-Houwiya',
      });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// GET /:id/download — Download PDF (stream from Storage)
// ============================================================
router.get(
  '/:id/download',
  authMiddleware,
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = userIdOrThrow(req);

      const { data: contractData, error: contractError } = await supabaseAdmin
        .from('contracts')
        .select('*')
        .eq('id', req.params.id)
        .maybeSingle();

      if (contractError) throw new HttpError(500, 'Erreur lecture contrat', contractError.message);
      if (!contractData) throw new HttpError(404, 'Contrat introuvable');

      if (contractData.member_id !== userId) {
        throw new HttpError(403, 'Accès refusé — ce contrat ne vous appartient pas');
      }

      const storagePath = `${contractData.tontine_id}/${contractData.member_id}.pdf`;

      const { data: fileData, error: downloadError } = await supabaseAdmin.storage
        .from('contracts')
        .download(storagePath);

      if (downloadError) throw new HttpError(500, 'Erreur téléchargement PDF', downloadError.message);
      if (!fileData) throw new HttpError(404, 'Fichier PDF introuvable');

      const arrayBuffer = await fileData.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="contrat-${req.params.id.slice(0, 8)}.pdf"`,
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// GET /:id/verify — Verify contract authenticity (PUBLIC — no auth)
// ============================================================
router.get(
  '/:id/verify',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await contractService.verify(req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

export default router;

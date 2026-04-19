import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import * as walletService from '../services/walletService.js';
import type { TransactionType } from '../types/index.js';

const router = Router();

// All wallet routes require authentication.
router.use(authMiddleware);

// ----------------------------------------------------------------
// Validation schemas
// ----------------------------------------------------------------
const amountSchema = z
  .number({ invalid_type_error: 'amount doit être un nombre' })
  .positive('amount doit être > 0')
  .max(5000, 'Montant max par opération : 5000 TND');

const topupMockSchema = z.object({
  amount: amountSchema,
  source: z.enum(['D17', 'BANK', 'CASH']).optional().default('D17'),
});

const topupD17Schema = z.object({
  amount: amountSchema,
  phone: z.string().trim().optional(),
});

const topupBankSchema = z.object({
  amount: amountSchema,
  iban: z.string().trim().optional(),
});

const withdrawSchema = z.object({
  amount: amountSchema,
  bank_account: z.string().trim().optional(),
});

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

function userIdOrThrow(req: AuthRequest): string {
  if (!req.user?.userId) {
    throw new HttpError(401, 'Authentification requise');
  }
  return req.user.userId;
}

// ----------------------------------------------------------------
// GET /balance — solde courant + disponible + gelé
// ----------------------------------------------------------------
router.get('/balance', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = userIdOrThrow(req);
    const balance = await walletService.getBalance(userId);
    res.json(balance);
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------
// GET /transactions?page=1&limit=20
// ----------------------------------------------------------------
router.get('/transactions', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = userIdOrThrow(req);
    const { page, limit } = paginationSchema.parse(req.query);
    const result = await walletService.listTransactions(userId, page, limit);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------
// POST /topup/mock — recharge instantanée (démo hackathon)
// Simule un délai D17/BANK/CASH puis crédite le wallet.
// ----------------------------------------------------------------
router.post('/topup/mock', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = userIdOrThrow(req);
    const { amount, source } = topupMockSchema.parse(req.body);

    // Délai réaliste (1.5s) pour la démo
    await new Promise((r) => setTimeout(r, 1500));

    const reference = `${source}-${Date.now()}`;
    const type: TransactionType =
      source === 'D17' ? 'topup_d17' : source === 'BANK' ? 'topup_bank' : 'topup_cash';

    const balance = await walletService.credit({
      userId,
      amount,
      type,
      reference,
      description: `Recharge mock via ${source}`,
      metadata: { simulated: true, source },
      activityEventType: 'topup_mock',
    });

    res.json({
      success: true,
      message: `Recharge de ${amount} TND effectuée via ${source}`,
      reference,
      simulated: true,
      balance,
    });
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------
// POST /topup/d17 — recharge via D17 (mock appel externe)
// ----------------------------------------------------------------
router.post('/topup/d17', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = userIdOrThrow(req);
    const { amount, phone } = topupD17Schema.parse(req.body);

    // Simulation d'un appel D17
    await new Promise((r) => setTimeout(r, 1500));
    const d17Reference = `D17-${Date.now()}`;

    const balance = await walletService.credit({
      userId,
      amount,
      type: 'topup_d17',
      reference: d17Reference,
      description: 'Recharge via D17',
      metadata: { d17_phone: phone ?? null, simulated: true },
      activityEventType: 'topup_d17',
    });

    res.json({
      success: true,
      message: `Recharge de ${amount} TND via D17 confirmée`,
      reference: d17Reference,
      balance,
    });
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------
// POST /topup/bank — virement bancaire (pending, puis confirmé)
// ----------------------------------------------------------------
router.post('/topup/bank', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = userIdOrThrow(req);
    const { amount, iban } = topupBankSchema.parse(req.body);

    // Simulation délai virement bancaire (plus long que D17)
    await new Promise((r) => setTimeout(r, 2500));

    const bankReference = `BANK-${Date.now()}`;

    const balance = await walletService.credit({
      userId,
      amount,
      type: 'topup_bank',
      reference: bankReference,
      description: 'Recharge par virement bancaire',
      metadata: { iban: iban ?? null, simulated: true, initial_status: 'pending' },
      activityEventType: 'topup_bank',
    });

    res.json({
      success: true,
      message: `Virement bancaire de ${amount} TND confirmé`,
      reference: bankReference,
      status: 'completed',
      balance,
    });
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------
// POST /withdraw — retrait vers un compte bancaire
// ----------------------------------------------------------------
router.post('/withdraw', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = userIdOrThrow(req);
    const { amount, bank_account } = withdrawSchema.parse(req.body);

    const reference = `WDRL-${Date.now()}`;

    const balance = await walletService.debit({
      userId,
      amount,
      type: 'withdrawal',
      reference,
      description: 'Retrait vers compte bancaire',
      metadata: { bank_account: bank_account ?? null, simulated: true },
      activityEventType: 'withdrawal',
    });

    res.json({
      success: true,
      message: `Retrait de ${amount} TND initié`,
      reference,
      balance,
    });
  } catch (err) {
    next(err);
  }
});

export default router;

import { supabaseAdmin } from './supabase.js';
import { HttpError } from '../middleware/errorHandler.js';
import type {
  Wallet,
  WalletBalance,
  WalletActivityEventType,
  TransactionType,
} from '../types/index.js';

// ============================================================
// WALLET SERVICE
// ----------------------------------------------------------------
// RULE (CLAUDE.md §18.3 + §18.10): every wallet operation MUST use
// supabaseAdmin (service role) and MUST be atomic at the SQL layer.
// Credit/debit go through SQL functions `wallet_credit` / `wallet_debit`
// (SELECT ... FOR UPDATE) which also insert the corresponding
// transaction row. Freeze/unfreeze use `wallet_freeze` / `wallet_unfreeze`
// which only move funds into/out of frozen_balance.
//
// RULE (CLAUDE.md §18.12): every operation is additionally logged to
// public.user_wallet_activity (audit trail, separate from transactions).
// ============================================================

const MAX_AMOUNT_TND = 100_000;

function assertPositiveAmount(amount: number): void {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new HttpError(400, 'Montant invalide (doit être > 0)');
  }
  if (amount > MAX_AMOUNT_TND) {
    throw new HttpError(400, `Montant trop élevé (max ${MAX_AMOUNT_TND} TND)`);
  }
}

async function getWalletByUserId(userId: string): Promise<Wallet> {
  const { data, error } = await supabaseAdmin
    .from('wallets')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new HttpError(500, 'Erreur lecture wallet', error.message);
  }
  if (!data) {
    throw new HttpError(404, 'Wallet introuvable pour cet utilisateur');
  }
  return data as Wallet;
}

async function logActivity(params: {
  userId: string;
  walletId: string;
  eventType: WalletActivityEventType;
  amount: number;
  balanceAfter?: number | null;
  frozenAfter?: number | null;
  reference?: string | null;
  metadata?: Record<string, unknown> | null;
}): Promise<void> {
  const { error } = await supabaseAdmin.from('user_wallet_activity').insert({
    user_id: params.userId,
    wallet_id: params.walletId,
    event_type: params.eventType,
    amount: params.amount,
    balance_after: params.balanceAfter ?? null,
    frozen_after: params.frozenAfter ?? null,
    reference: params.reference ?? null,
    metadata: params.metadata ?? null,
  });

  if (error) {
    console.error('[walletService] activity log failed:', error.message);
  }
}

export async function getBalance(userId: string): Promise<WalletBalance> {
  const wallet = await getWalletByUserId(userId);
  const available = Number(wallet.balance) - Number(wallet.frozen_balance);
  return {
    wallet_id: wallet.id,
    user_id: wallet.user_id,
    balance: Number(wallet.balance),
    frozen_balance: Number(wallet.frozen_balance),
    available: available < 0 ? 0 : available,
    total_deposited: Number(wallet.total_deposited),
    total_withdrawn: Number(wallet.total_withdrawn),
    is_active: wallet.is_active,
    updated_at: wallet.updated_at,
  };
}

export interface CreditArgs {
  userId: string;
  amount: number;
  type: TransactionType;
  reference: string;
  description?: string;
  tontineId?: string | null;
  metadata?: Record<string, unknown> | null;
  activityEventType?: WalletActivityEventType;
}

export async function credit(args: CreditArgs): Promise<WalletBalance> {
  assertPositiveAmount(args.amount);
  const wallet = await getWalletByUserId(args.userId);

  if (!wallet.is_active) {
    throw new HttpError(403, 'Wallet inactif');
  }

  const { data, error } = await supabaseAdmin.rpc('wallet_credit', {
    p_wallet_id: wallet.id,
    p_amount: args.amount,
    p_type: args.type,
    p_reference: args.reference,
    p_description: args.description ?? null,
    p_tontine_id: args.tontineId ?? null,
    p_metadata: args.metadata ?? null,
  });

  if (error) {
    throw new HttpError(500, 'Échec crédit wallet', error.message);
  }

  const newBalance = typeof data === 'number' ? data : Number(data);

  await logActivity({
    userId: args.userId,
    walletId: wallet.id,
    eventType: args.activityEventType ?? 'credit',
    amount: args.amount,
    balanceAfter: newBalance,
    frozenAfter: Number(wallet.frozen_balance),
    reference: args.reference,
    metadata: { ...(args.metadata ?? {}), transaction_type: args.type },
  });

  return getBalance(args.userId);
}

export interface DebitArgs {
  userId: string;
  amount: number;
  type: TransactionType;
  reference: string;
  description?: string;
  tontineId?: string | null;
  metadata?: Record<string, unknown> | null;
  activityEventType?: WalletActivityEventType;
}

export async function debit(args: DebitArgs): Promise<WalletBalance> {
  assertPositiveAmount(args.amount);
  const wallet = await getWalletByUserId(args.userId);

  if (!wallet.is_active) {
    throw new HttpError(403, 'Wallet inactif');
  }

  // wallet_debit locks the row and checks balance >= amount, but does not
  // know about frozen_balance. Pre-check enforces: never debit below the
  // available portion.
  const available = Number(wallet.balance) - Number(wallet.frozen_balance);
  if (available < args.amount) {
    throw new HttpError(400, 'Solde disponible insuffisant', {
      balance: Number(wallet.balance),
      frozen: Number(wallet.frozen_balance),
      available,
      requested: args.amount,
    });
  }

  const { data, error } = await supabaseAdmin.rpc('wallet_debit', {
    p_wallet_id: wallet.id,
    p_amount: args.amount,
    p_type: args.type,
    p_reference: args.reference,
    p_description: args.description ?? null,
    p_tontine_id: args.tontineId ?? null,
    p_metadata: args.metadata ?? null,
  });

  if (error) {
    throw new HttpError(500, 'Échec débit wallet', error.message);
  }

  const newBalance = typeof data === 'number' ? data : Number(data);

  await logActivity({
    userId: args.userId,
    walletId: wallet.id,
    eventType: args.activityEventType ?? 'debit',
    amount: args.amount,
    balanceAfter: newBalance,
    frozenAfter: Number(wallet.frozen_balance),
    reference: args.reference,
    metadata: { ...(args.metadata ?? {}), transaction_type: args.type },
  });

  return getBalance(args.userId);
}

export async function freeze(
  userId: string,
  amount: number,
  reference?: string,
  metadata?: Record<string, unknown> | null,
): Promise<WalletBalance> {
  assertPositiveAmount(amount);
  const wallet = await getWalletByUserId(userId);

  if (!wallet.is_active) {
    throw new HttpError(403, 'Wallet inactif');
  }

  const { data, error } = await supabaseAdmin.rpc('wallet_freeze', {
    p_wallet_id: wallet.id,
    p_amount: amount,
  });

  if (error) {
    if (/Insufficient available funds/i.test(error.message)) {
      throw new HttpError(400, 'Solde disponible insuffisant pour geler', {
        requested: amount,
      });
    }
    throw new HttpError(500, 'Échec gel des fonds', error.message);
  }

  const newFrozen = typeof data === 'number' ? data : Number(data);

  await logActivity({
    userId,
    walletId: wallet.id,
    eventType: 'freeze',
    amount,
    balanceAfter: Number(wallet.balance),
    frozenAfter: newFrozen,
    reference: reference ?? null,
    metadata: metadata ?? null,
  });

  return getBalance(userId);
}

export async function unfreeze(
  userId: string,
  amount: number,
  reference?: string,
  metadata?: Record<string, unknown> | null,
): Promise<WalletBalance> {
  assertPositiveAmount(amount);
  const wallet = await getWalletByUserId(userId);

  const { data, error } = await supabaseAdmin.rpc('wallet_unfreeze', {
    p_wallet_id: wallet.id,
    p_amount: amount,
  });

  if (error) {
    if (/Cannot unfreeze more than frozen/i.test(error.message)) {
      throw new HttpError(400, 'Montant à libérer supérieur au gelé', {
        requested: amount,
      });
    }
    throw new HttpError(500, 'Échec libération des fonds', error.message);
  }

  const newFrozen = typeof data === 'number' ? data : Number(data);

  await logActivity({
    userId,
    walletId: wallet.id,
    eventType: 'unfreeze',
    amount,
    balanceAfter: Number(wallet.balance),
    frozenAfter: newFrozen,
    reference: reference ?? null,
    metadata: metadata ?? null,
  });

  return getBalance(userId);
}

export async function listTransactions(
  userId: string,
  page = 1,
  limit = 20,
): Promise<{
  items: unknown[];
  page: number;
  limit: number;
  total: number;
}> {
  const safePage = Math.max(1, Math.floor(page));
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const from = (safePage - 1) * safeLimit;
  const to = from + safeLimit - 1;

  const wallet = await getWalletByUserId(userId);

  const { data, error, count } = await supabaseAdmin
    .from('transactions')
    .select('*', { count: 'exact' })
    .eq('wallet_id', wallet.id)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    throw new HttpError(500, 'Erreur lecture transactions', error.message);
  }

  return {
    items: data ?? [],
    page: safePage,
    limit: safeLimit,
    total: count ?? 0,
  };
}

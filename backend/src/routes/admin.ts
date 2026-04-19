import { Router, Response } from 'express';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { adminOnly } from '../middleware/adminOnly.js';
import { supabaseAdmin } from '../services/supabase.js';
import { processCurrentCycle } from '../services/tontineService.js';
import { HttpError } from '../middleware/errorHandler.js';
import type {
  UserRole,
  TontineStatus,
  TransactionType,
} from '../types/index.js';

const router = Router();

router.use(authMiddleware, adminOnly);

// ============================================================
// GET /api/admin/dashboard
// ============================================================
router.get('/dashboard', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [
      usersResult,
      verifiedResult,
      activeTontinesResult,
      recruitingTontinesResult,
      completedTontinesResult,
      creditSumResult,
      txTodayResult,
      txWeekResult,
      recentTxResult,
      latePaymentsResult,
      suspendedTontinesResult,
    ] = await Promise.all([
      supabaseAdmin.from('users').select('id', { count: 'exact', head: true }),
      supabaseAdmin
        .from('users')
        .select('id', { count: 'exact', head: true })
        .eq('ehouwiya_verified', true),
      supabaseAdmin
        .from('tontines')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'active'),
      supabaseAdmin
        .from('tontines')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'recruiting'),
      supabaseAdmin
        .from('tontines')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'completed'),
      supabaseAdmin
        .from('transactions')
        .select('amount')
        .eq('direction', 'credit')
        .eq('status', 'completed'),
      supabaseAdmin
        .from('transactions')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', todayStart),
      supabaseAdmin
        .from('transactions')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', weekStart),
      supabaseAdmin
        .from('transactions')
        .select('id, type, amount, direction, created_at, wallet_id, description')
        .order('created_at', { ascending: false })
        .limit(10),
      supabaseAdmin
        .from('payment_schedule')
        .select('id, tontine_id')
        .eq('status', 'late'),
      supabaseAdmin
        .from('tontines')
        .select('id, name')
        .eq('status', 'suspended'),
    ]);

    const totalCashCaptured = (creditSumResult.data ?? []).reduce(
      (sum: number, row: { amount: number }) => sum + Number(row.amount),
      0,
    );

    // Enrich recent transactions with user full_name via wallet → user
    const recentTx = recentTxResult.data ?? [];
    const walletIds = [...new Set(recentTx.map((t: { wallet_id: string }) => t.wallet_id))];
    let walletUserMap: Record<string, string> = {};
    if (walletIds.length > 0) {
      const { data: wallets } = await supabaseAdmin
        .from('wallets')
        .select('id, user_id')
        .in('id', walletIds);
      const userIds = [...new Set((wallets ?? []).map((w: { user_id: string }) => w.user_id))];
      const walletToUser: Record<string, string> = {};
      (wallets ?? []).forEach((w: { id: string; user_id: string }) => {
        walletToUser[w.id] = w.user_id;
      });
      if (userIds.length > 0) {
        const { data: users } = await supabaseAdmin
          .from('users')
          .select('id, full_name')
          .in('id', userIds);
        const userMap: Record<string, string> = {};
        (users ?? []).forEach((u: { id: string; full_name: string | null }) => {
          userMap[u.id] = u.full_name ?? 'Inconnu';
        });
        walletIds.forEach((wid) => {
          walletUserMap[wid] = userMap[walletToUser[wid]] ?? 'Inconnu';
        });
      }
    }

    const recentTransactions = recentTx.map(
      (t: { id: string; type: string; amount: number; direction: string; created_at: string; wallet_id: string; description: string | null }) => ({
        id: t.id,
        type: t.type,
        amount: Number(t.amount),
        direction: t.direction,
        user_name: walletUserMap[t.wallet_id] ?? 'Inconnu',
        description: t.description,
        created_at: t.created_at,
      }),
    );

    // Build alerts
    const alerts: Array<{ type: string; message: string; tontine_id?: string }> = [];

    const lateByTontine = new Map<string, number>();
    for (const row of (latePaymentsResult.data ?? []) as Array<{ tontine_id: string }>) {
      lateByTontine.set(row.tontine_id, (lateByTontine.get(row.tontine_id) ?? 0) + 1);
    }
    for (const [tontineId, count] of lateByTontine) {
      alerts.push({
        type: 'late_payment',
        message: `${count} paiement(s) en retard`,
        tontine_id: tontineId,
      });
    }

    for (const t of (suspendedTontinesResult.data ?? []) as Array<{ id: string; name: string }>) {
      alerts.push({
        type: 'tontine_suspended',
        message: `Tontine "${t.name}" suspendue — intervention requise`,
        tontine_id: t.id,
      });
    }

    res.json({
      total_members: usersResult.count ?? 0,
      verified_members: verifiedResult.count ?? 0,
      active_tontines: activeTontinesResult.count ?? 0,
      recruiting_tontines: recruitingTontinesResult.count ?? 0,
      completed_tontines: completedTontinesResult.count ?? 0,
      total_cash_captured: totalCashCaptured,
      transactions_today: txTodayResult.count ?? 0,
      transactions_week: txWeekResult.count ?? 0,
      recent_transactions: recentTransactions,
      alerts,
    });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur dashboard' });
  }
});

// ============================================================
// GET /api/admin/users
// ============================================================
router.get('/users', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10));
    const limit = Math.max(1, Math.min(100, parseInt(String(req.query.limit ?? '20'), 10)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const search = req.query.search ? String(req.query.search).trim() : null;
    const verifiedOnly = req.query.verified_only === 'true';
    const scoreMin = req.query.score_min ? parseInt(String(req.query.score_min), 10) : null;
    const scoreMax = req.query.score_max ? parseInt(String(req.query.score_max), 10) : null;
    const dateFrom = req.query.date_from ? String(req.query.date_from) : null;
    const dateTo = req.query.date_to ? String(req.query.date_to) : null;

    let query = supabaseAdmin
      .from('users')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (search) {
      query = query.or(`full_name.ilike.%${search}%,phone.ilike.%${search}%`);
    }
    if (verifiedOnly) {
      query = query.eq('ehouwiya_verified', true);
    }
    if (scoreMin !== null && !isNaN(scoreMin)) {
      query = query.gte('reliability_score', scoreMin);
    }
    if (scoreMax !== null && !isNaN(scoreMax)) {
      query = query.lte('reliability_score', scoreMax);
    }
    if (dateFrom) {
      query = query.gte('created_at', dateFrom);
    }
    if (dateTo) {
      query = query.lte('created_at', dateTo);
    }

    const { data: users, error, count } = await query;
    if (error) throw new HttpError(500, 'Erreur liste utilisateurs', error.message);

    if (!users || users.length === 0) {
      res.json({ items: [], total: 0, page, limit });
      return;
    }

    const userIds = users.map((u: { id: string }) => u.id);

    // Fetch wallets, latest ai_scores, and tontine member counts in parallel
    const [walletsResult, scoresResult, tontineMembersResult] = await Promise.all([
      supabaseAdmin.from('wallets').select('user_id, balance').in('user_id', userIds),
      supabaseAdmin
        .from('ai_scores')
        .select('user_id, score, calculated_at')
        .in('user_id', userIds)
        .order('calculated_at', { ascending: false }),
      supabaseAdmin
        .from('tontine_members')
        .select('user_id')
        .in('user_id', userIds)
        .eq('status', 'active'),
    ]);

    const walletMap: Record<string, number> = {};
    for (const w of (walletsResult.data ?? []) as Array<{ user_id: string; balance: number }>) {
      walletMap[w.user_id] = Number(w.balance);
    }

    const latestScoreMap: Record<string, number> = {};
    const seenScore = new Set<string>();
    for (const s of (scoresResult.data ?? []) as Array<{ user_id: string; score: number }>) {
      if (!seenScore.has(s.user_id)) {
        latestScoreMap[s.user_id] = s.score;
        seenScore.add(s.user_id);
      }
    }

    const tontineCountMap: Record<string, number> = {};
    for (const tm of (tontineMembersResult.data ?? []) as Array<{ user_id: string }>) {
      tontineCountMap[tm.user_id] = (tontineCountMap[tm.user_id] ?? 0) + 1;
    }

    const items = users.map((u: Record<string, unknown>) => ({
      ...u,
      wallet_balance: walletMap[u.id as string] ?? 0,
      latest_ai_score: latestScoreMap[u.id as string] ?? null,
      active_tontine_count: tontineCountMap[u.id as string] ?? 0,
    }));

    res.json({ items, total: count ?? 0, page, limit });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur utilisateurs' });
  }
});

// ============================================================
// PUT /api/admin/users/:id
// ============================================================
router.put('/users/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { role, is_active } = req.body as { role?: UserRole; is_active?: boolean };

    if (role === undefined && is_active === undefined) {
      throw new HttpError(400, 'Aucun champ modifiable fourni (role, is_active)');
    }

    const { data: target, error: fetchError } = await supabaseAdmin
      .from('users')
      .select('id, role')
      .eq('id', id)
      .maybeSingle();

    if (fetchError) throw new HttpError(500, 'Erreur lecture utilisateur', fetchError.message);
    if (!target) throw new HttpError(404, 'Utilisateur introuvable');

    // Admin cannot demote another admin
    if ((target as { role: UserRole }).role === 'admin' && role && role !== 'admin') {
      throw new HttpError(403, 'Impossible de rétrograder un autre administrateur');
    }

    const validRoles: UserRole[] = ['member', 'admin', 'bank_agent'];
    if (role !== undefined && !validRoles.includes(role)) {
      throw new HttpError(400, `Rôle invalide. Valeurs acceptées : ${validRoles.join(', ')}`);
    }

    const updates: Partial<{ role: UserRole; is_active: boolean }> = {};
    if (role !== undefined) updates.role = role;
    if (is_active !== undefined) updates.is_active = is_active;

    const { data: updated, error: updateError } = await supabaseAdmin
      .from('users')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (updateError) throw new HttpError(500, 'Erreur modification utilisateur', updateError.message);
    res.json({ success: true, user: updated });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur modification utilisateur' });
  }
});

// ============================================================
// GET /api/admin/tontines
// ============================================================
router.get('/tontines', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { data: tontines, error } = await supabaseAdmin
      .from('tontines')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw new HttpError(500, 'Erreur liste tontines', error.message);

    const items = (tontines ?? []).map((t: Record<string, unknown>) => ({
      ...t,
      total_circulation:
        Number(t.amount_per_cycle) * Number(t.current_members),
      total_cycles: Number(t.total_members),
    }));

    res.json({ items, total: items.length });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur tontines' });
  }
});

// ============================================================
// PUT /api/admin/tontines/:id
// ============================================================
router.put('/tontines/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { action } = req.body as {
      action: 'suspend' | 'activate' | 'cancel' | 'force_next_cycle';
    };

    const validActions = ['suspend', 'activate', 'cancel', 'force_next_cycle'] as const;
    if (!validActions.includes(action)) {
      throw new HttpError(400, `Action invalide. Valeurs acceptées : ${validActions.join(', ')}`);
    }

    const { data: tontine, error: fetchError } = await supabaseAdmin
      .from('tontines')
      .select('id, status, name')
      .eq('id', id)
      .maybeSingle();

    if (fetchError) throw new HttpError(500, 'Erreur lecture tontine', fetchError.message);
    if (!tontine) throw new HttpError(404, 'Tontine introuvable');

    if (action === 'force_next_cycle') {
      const result = await processCurrentCycle(id);
      res.json({ success: true, message: `Cycle ${result.cycle} traité`, paidOut: result.paidOut });
      return;
    }

    const statusMap: Record<'suspend' | 'activate' | 'cancel', TontineStatus> = {
      suspend: 'suspended',
      activate: 'active',
      cancel: 'cancelled',
    };
    const newStatus = statusMap[action];

    const { data: updated, error: updateError } = await supabaseAdmin
      .from('tontines')
      .update({ status: newStatus })
      .eq('id', id)
      .select()
      .single();

    if (updateError) throw new HttpError(500, 'Erreur modification tontine', updateError.message);
    res.json({ success: true, tontine: updated });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur modification tontine' });
  }
});

// ============================================================
// GET /api/admin/transactions
// ============================================================
router.get('/transactions', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10));
    const limit = Math.max(1, Math.min(100, parseInt(String(req.query.limit ?? '20'), 10)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const typeFilter = req.query.type ? String(req.query.type) as TransactionType : null;
    const dateFrom = req.query.date_from ? String(req.query.date_from) : null;
    const dateTo = req.query.date_to ? String(req.query.date_to) : null;
    const minAmount = req.query.min_amount ? parseFloat(String(req.query.min_amount)) : null;
    const maxAmount = req.query.max_amount ? parseFloat(String(req.query.max_amount)) : null;

    let query = supabaseAdmin
      .from('transactions')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (typeFilter) query = query.eq('type', typeFilter);
    if (dateFrom) query = query.gte('created_at', dateFrom);
    if (dateTo) query = query.lte('created_at', dateTo);
    if (minAmount !== null && !isNaN(minAmount)) query = query.gte('amount', minAmount);
    if (maxAmount !== null && !isNaN(maxAmount)) query = query.lte('amount', maxAmount);

    const { data, error, count } = await query;
    if (error) throw new HttpError(500, 'Erreur liste transactions', error.message);

    res.json({ items: data ?? [], transactions: data ?? [], total: count ?? 0, page, limit });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur transactions' });
  }
});

// ============================================================
// GET /api/admin/contracts
// ============================================================
router.get('/contracts', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { data: contracts, error } = await supabaseAdmin
      .from('contracts')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw new HttpError(500, 'Erreur liste contrats', error.message);

    if (!contracts || contracts.length === 0) {
      res.json({ items: [], total: 0 });
      return;
    }

    const memberIds = [...new Set(contracts.map((c: { member_id: string }) => c.member_id))];
    const tontineIds = [...new Set(contracts.map((c: { tontine_id: string }) => c.tontine_id))];

    const [usersResult, tontinesResult] = await Promise.all([
      supabaseAdmin.from('users').select('id, full_name').in('id', memberIds),
      supabaseAdmin.from('tontines').select('id, name').in('id', tontineIds),
    ]);

    const userMap: Record<string, string> = {};
    for (const u of (usersResult.data ?? []) as Array<{ id: string; full_name: string | null }>) {
      userMap[u.id] = u.full_name ?? 'Inconnu';
    }
    const tontineMap: Record<string, string> = {};
    for (const t of (tontinesResult.data ?? []) as Array<{ id: string; name: string }>) {
      tontineMap[t.id] = t.name;
    }

    const items = contracts.map((c: Record<string, unknown>) => ({
      ...c,
      member_name: userMap[c.member_id as string] ?? 'Inconnu',
      tontine_name: tontineMap[c.tontine_id as string] ?? 'Inconnue',
      is_signed: c.signed_at !== null,
    }));

    res.json({ items, total: items.length });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur contrats' });
  }
});

// ============================================================
// GET /api/admin/analytics
// ============================================================
router.get('/analytics', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const [
      usersLast30Result,
      transactionsLast30Result,
      tontineStatusResult,
      allUsersResult,
      tontineMembersResult,
      completedCyclesResult,
      paymentScheduleResult,
    ] = await Promise.all([
      supabaseAdmin
        .from('users')
        .select('created_at')
        .gte('created_at', thirtyDaysAgo)
        .order('created_at', { ascending: true }),
      supabaseAdmin
        .from('transactions')
        .select('amount, direction, created_at')
        .gte('created_at', thirtyDaysAgo)
        .eq('status', 'completed'),
      supabaseAdmin
        .from('tontines')
        .select('status'),
      supabaseAdmin
        .from('users')
        .select('id, ehouwiya_verified'),
      supabaseAdmin
        .from('tontine_members')
        .select('user_id')
        .eq('status', 'active'),
      supabaseAdmin
        .from('tontine_members')
        .select('user_id')
        .eq('status', 'completed'),
      supabaseAdmin
        .from('payment_schedule')
        .select('status')
        .gte('created_at', thirtyDaysAgo),
    ]);

    // User growth: cumulative by day
    const userGrowthMap: Record<string, number> = {};
    for (const u of (usersLast30Result.data ?? []) as Array<{ created_at: string }>) {
      const day = u.created_at.slice(0, 10);
      userGrowthMap[day] = (userGrowthMap[day] ?? 0) + 1;
    }
    // Build cumulative series for last 30 days
    const userGrowth: Array<{ date: string; count: number }> = [];
    let runningTotal = 0;
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dayStr = d.toISOString().slice(0, 10);
      runningTotal += userGrowthMap[dayStr] ?? 0;
      userGrowth.push({ date: dayStr, count: runningTotal });
    }

    // Cash flow by day
    const cashFlowMap: Record<string, { deposits: number; withdrawals: number }> = {};
    for (const t of (transactionsLast30Result.data ?? []) as Array<{
      amount: number;
      direction: string;
      created_at: string;
    }>) {
      const day = t.created_at.slice(0, 10);
      if (!cashFlowMap[day]) cashFlowMap[day] = { deposits: 0, withdrawals: 0 };
      if (t.direction === 'credit') {
        cashFlowMap[day].deposits += Number(t.amount);
      } else {
        cashFlowMap[day].withdrawals += Number(t.amount);
      }
    }
    const cashFlow: Array<{ date: string; deposits: number; withdrawals: number }> = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dayStr = d.toISOString().slice(0, 10);
      cashFlow.push({
        date: dayStr,
        deposits: cashFlowMap[dayStr]?.deposits ?? 0,
        withdrawals: cashFlowMap[dayStr]?.withdrawals ?? 0,
      });
    }

    // Tontine status breakdown
    const statusBreakdown: Record<string, number> = {
      recruiting: 0,
      active: 0,
      completed: 0,
      cancelled: 0,
      suspended: 0,
    };
    for (const t of (tontineStatusResult.data ?? []) as Array<{ status: string }>) {
      if (t.status in statusBreakdown) statusBreakdown[t.status]++;
    }

    // Conversion funnel
    const allUsers = (allUsersResult.data ?? []) as Array<{ id: string; ehouwiya_verified: boolean }>;
    const verifiedCount = allUsers.filter((u) => u.ehouwiya_verified).length;
    const joinedTontineUserIds = new Set(
      (tontineMembersResult.data ?? []).map((tm: { user_id: string }) => tm.user_id),
    );
    const completedCycleUserIds = new Set(
      (completedCyclesResult.data ?? []).map((tm: { user_id: string }) => tm.user_id),
    );

    const conversionFunnel = {
      registered: allUsers.length,
      verified: verifiedCount,
      joined_tontine: joinedTontineUserIds.size,
      completed_cycle: completedCycleUserIds.size,
    };

    // Payment default rate (last 30 days)
    const schedules = (paymentScheduleResult.data ?? []) as Array<{ status: string }>;
    const totalPaymentEvents = schedules.length;
    const defaultedPayments = schedules.filter((s) => s.status === 'defaulted').length;
    const paymentDefaultRate =
      totalPaymentEvents > 0
        ? Math.round((defaultedPayments / totalPaymentEvents) * 10000) / 100
        : 0;

    res.json({
      user_growth: userGrowth,
      cash_flow: cashFlow,
      tontine_status_breakdown: statusBreakdown,
      conversion_funnel: conversionFunnel,
      payment_default_rate: paymentDefaultRate,
    });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur analytics' });
  }
});

// ============================================================
// POST /api/admin/broadcast
// ============================================================
router.post('/broadcast', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { title, body, type, segment = 'all' } = req.body as {
      title: string;
      body: string;
      type: string;
      segment?: 'all' | 'verified' | 'active_members';
    };

    if (!title || !body || !type) {
      throw new HttpError(400, 'Les champs title, body et type sont requis');
    }

    const validSegments = ['all', 'verified', 'active_members'] as const;
    if (!validSegments.includes(segment)) {
      throw new HttpError(400, `Segment invalide. Valeurs acceptées : ${validSegments.join(', ')}`);
    }

    let userIds: string[] = [];

    if (segment === 'all') {
      const { data } = await supabaseAdmin
        .from('users')
        .select('id')
        .eq('is_active', true);
      userIds = (data ?? []).map((u: { id: string }) => u.id);
    } else if (segment === 'verified') {
      const { data } = await supabaseAdmin
        .from('users')
        .select('id')
        .eq('is_active', true)
        .eq('ehouwiya_verified', true);
      userIds = (data ?? []).map((u: { id: string }) => u.id);
    } else if (segment === 'active_members') {
      const { data } = await supabaseAdmin
        .from('tontine_members')
        .select('user_id')
        .eq('status', 'active');
      userIds = [...new Set((data ?? []).map((tm: { user_id: string }) => tm.user_id))];
    }

    if (userIds.length === 0) {
      res.json({ success: true, sent_to: 0, message: 'Aucun utilisateur dans ce segment' });
      return;
    }

    const notifications = userIds.map((userId) => ({
      user_id: userId,
      type,
      title,
      body,
      is_read: false,
    }));

    // Insert in batches of 500 to avoid hitting Supabase row limits
    const BATCH_SIZE = 500;
    for (let i = 0; i < notifications.length; i += BATCH_SIZE) {
      const batch = notifications.slice(i, i + BATCH_SIZE);
      const { error } = await supabaseAdmin.from('notifications').insert(batch);
      if (error) throw new HttpError(500, 'Erreur envoi notifications', error.message);
    }

    res.json({
      success: true,
      sent_to: userIds.length,
      message: `Notification envoyée à ${userIds.length} utilisateur(s)`,
    });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur broadcast' });
  }
});

// ============================================================
// GET /api/admin/alerts
// ============================================================
router.get('/alerts', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const [
      latePaymentsResult,
      suspendedTontinesResult,
    ] = await Promise.all([
      supabaseAdmin
        .from('payment_schedule')
        .select('id, tontine_id, tontine_member_id, due_date')
        .eq('status', 'late')
        .order('due_date', { ascending: true })
        .limit(20),
      supabaseAdmin
        .from('tontines')
        .select('id, name')
        .eq('status', 'suspended'),
    ]);

    const alerts: Array<{ id: string; type: string; message: string; severity: 'warning' | 'error'; created_at: string }> = [];

    for (const row of (latePaymentsResult.data ?? []) as Array<{ id: string; tontine_id: string; due_date: string }>) {
      const daysLate = Math.floor((Date.now() - new Date(row.due_date).getTime()) / (1000 * 60 * 60 * 24));
      alerts.push({
        id: row.id,
        type: 'late_payment',
        message: `Paiement en retard de ${daysLate} jours`,
        severity: daysLate > 7 ? 'error' : 'warning',
        created_at: row.due_date,
      });
    }

    for (const t of (suspendedTontinesResult.data ?? []) as Array<{ id: string; name: string }>) {
      alerts.push({
        id: t.id,
        type: 'blocked_tontine',
        message: `Tontine "${t.name}" suspendue — intervention requise`,
        severity: 'error',
        created_at: new Date().toISOString(),
      });
    }

    res.json({ alerts });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur alertes' });
  }
});

// ============================================================
// GET /api/admin/analytics/user-growth
// ============================================================
router.get('/analytics/user-growth', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const days = Math.min(90, Math.max(7, parseInt(String(req.query.days ?? '30'), 10)));
    const now = new Date();
    const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

    const [usersResult, verifiedResult] = await Promise.all([
      supabaseAdmin
        .from('users')
        .select('created_at')
        .gte('created_at', since)
        .order('created_at', { ascending: true }),
      supabaseAdmin
        .from('users')
        .select('created_at')
        .eq('ehouwiya_verified', true)
        .gte('created_at', since)
        .order('created_at', { ascending: true }),
    ]);

    const totalByDay: Record<string, number> = {};
    const verifiedByDay: Record<string, number> = {};
    for (const u of (usersResult.data ?? []) as Array<{ created_at: string }>) {
      const day = u.created_at.slice(0, 10);
      totalByDay[day] = (totalByDay[day] ?? 0) + 1;
    }
    for (const u of (verifiedResult.data ?? []) as Array<{ created_at: string }>) {
      const day = u.created_at.slice(0, 10);
      verifiedByDay[day] = (verifiedByDay[day] ?? 0) + 1;
    }

    let runTotal = 0, runVerified = 0;
    const data: Array<{ date: string; total: number; verified: number }> = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dayStr = d.toISOString().slice(0, 10);
      runTotal += totalByDay[dayStr] ?? 0;
      runVerified += verifiedByDay[dayStr] ?? 0;
      data.push({ date: dayStr, total: runTotal, verified: runVerified });
    }

    res.json({ data });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur user-growth' });
  }
});

// ============================================================
// GET /api/admin/analytics/cash-flow
// ============================================================
router.get('/analytics/cash-flow', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const days = Math.min(90, Math.max(7, parseInt(String(req.query.days ?? '14'), 10)));
    const now = new Date();
    const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

    const { data: txData } = await supabaseAdmin
      .from('transactions')
      .select('amount, direction, created_at')
      .gte('created_at', since)
      .eq('status', 'completed');

    const byDay: Record<string, { deposits: number; withdrawals: number }> = {};
    for (const t of (txData ?? []) as Array<{ amount: number; direction: string; created_at: string }>) {
      const day = t.created_at.slice(0, 10);
      if (!byDay[day]) byDay[day] = { deposits: 0, withdrawals: 0 };
      if (t.direction === 'credit') byDay[day].deposits += Number(t.amount);
      else byDay[day].withdrawals += Number(t.amount);
    }

    const data: Array<{ date: string; deposits: number; withdrawals: number }> = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dayStr = d.toISOString().slice(0, 10);
      data.push({
        date: dayStr,
        deposits: byDay[dayStr]?.deposits ?? 0,
        withdrawals: byDay[dayStr]?.withdrawals ?? 0,
      });
    }

    res.json({ data });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur cash-flow' });
  }
});

// ============================================================
// GET /api/admin/analytics/tontine-breakdown
// ============================================================
router.get('/analytics/tontine-breakdown', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { data: tontines } = await supabaseAdmin
      .from('tontines')
      .select('status');

    const counts: Record<string, number> = { Active: 0, Recrutement: 0, Terminée: 0 };
    const statusMap: Record<string, string> = {
      active: 'Active',
      recruiting: 'Recrutement',
      completed: 'Terminée',
    };
    for (const t of (tontines ?? []) as Array<{ status: string }>) {
      const label = statusMap[t.status];
      if (label) counts[label]++;
    }

    const data = Object.entries(counts).map(([status, count]) => ({ status, count }));
    res.json({ data });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur tontine-breakdown' });
  }
});

// ============================================================
// GET /api/admin/analytics/conversion-funnel
// ============================================================
router.get('/analytics/conversion-funnel', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const [
      allUsersResult,
      verifiedUsersResult,
      membersResult,
      completedResult,
    ] = await Promise.all([
      supabaseAdmin.from('users').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('users').select('id', { count: 'exact', head: true }).eq('ehouwiya_verified', true),
      supabaseAdmin.from('tontine_members').select('user_id').eq('status', 'active'),
      supabaseAdmin.from('tontine_members').select('user_id').eq('status', 'completed'),
    ]);

    const joinedCount = new Set((membersResult.data ?? []).map((m: { user_id: string }) => m.user_id)).size;
    const completedCount = new Set((completedResult.data ?? []).map((m: { user_id: string }) => m.user_id)).size;

    const data = [
      { name: 'Inscrits', value: allUsersResult.count ?? 0 },
      { name: 'Vérifiés e-Houwiya', value: verifiedUsersResult.count ?? 0 },
      { name: 'Dans une tontine', value: joinedCount },
      { name: 'Cycle complet', value: completedCount },
    ];

    res.json({ data });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur conversion-funnel' });
  }
});

// ============================================================
// GET /api/admin/wallets
// ============================================================
router.get('/wallets', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10));
    const limit = Math.max(1, Math.min(100, parseInt(String(req.query.limit ?? '20'), 10)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { data: wallets, error, count } = await supabaseAdmin
      .from('wallets')
      .select('*, user:users!user_id(id, full_name, phone)', { count: 'exact' })
      .order('updated_at', { ascending: false })
      .range(from, to);

    if (error) throw new HttpError(500, 'Erreur liste wallets', error.message);

    // Aggregate stats
    const { data: allWallets } = await supabaseAdmin
      .from('wallets')
      .select('balance, frozen_balance');

    const totalBalance = (allWallets ?? []).reduce((s: number, w: { balance: number }) => s + Number(w.balance), 0);
    const totalFrozen = (allWallets ?? []).reduce((s: number, w: { frozen_balance: number }) => s + Number(w.frozen_balance), 0);

    res.json({
      items: wallets ?? [],
      total: count ?? 0,
      page,
      limit,
      aggregate: {
        total_balance: totalBalance,
        total_frozen: totalFrozen,
        total_available: totalBalance - totalFrozen,
      },
    });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erreur serveur wallets' });
  }
});

export default router;

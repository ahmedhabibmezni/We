import { supabaseAdmin } from './supabase.js';
import * as walletService from './walletService.js';
import { HttpError } from '../middleware/errorHandler.js';
import type {
  Tontine,
  TontineStatus,
  TontineMember,
  TontineCycle,
  PaymentSchedule,
} from '../types/index.js';

// ============================================================
// HELPERS
// ============================================================

async function getTontineOrThrow(tontineId: string): Promise<Tontine> {
  const { data, error } = await supabaseAdmin
    .from('tontines')
    .select('*')
    .eq('id', tontineId)
    .maybeSingle();

  if (error) throw new HttpError(500, 'Erreur lecture tontine', error.message);
  if (!data) throw new HttpError(404, 'Tontine introuvable');
  return data as Tontine;
}

async function getMemberOrThrow(tontineId: string, userId: string): Promise<TontineMember> {
  const { data, error } = await supabaseAdmin
    .from('tontine_members')
    .select('*')
    .eq('tontine_id', tontineId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new HttpError(500, 'Erreur lecture membre', error.message);
  if (!data) throw new HttpError(404, 'Membre introuvable dans cette tontine');
  return data as TontineMember;
}

// ============================================================
// CREATE
// ============================================================

export interface CreateTontineInput {
  name: string;
  description?: string | null;
  amount_per_cycle: number;
  total_members: number;
  cycle_duration_days?: number;
  late_fee_percent?: number;
  mutual_fund_percent?: number;
  is_sharia_compliant?: boolean;
}

export async function create(
  creatorId: string,
  input: CreateTontineInput,
): Promise<Tontine> {
  if (input.amount_per_cycle <= 0) {
    throw new HttpError(400, 'Le montant par cycle doit être > 0');
  }
  if (input.total_members < 2 || input.total_members > 20) {
    throw new HttpError(400, 'Le nombre de membres doit être entre 2 et 20');
  }

  const { data, error } = await supabaseAdmin
    .from('tontines')
    .insert({
      name: input.name,
      description: input.description ?? null,
      creator_id: creatorId,
      amount_per_cycle: input.amount_per_cycle,
      total_members: input.total_members,
      cycle_duration_days: input.cycle_duration_days ?? 30,
      late_fee_percent: input.late_fee_percent ?? 5.0,
      mutual_fund_percent: input.mutual_fund_percent ?? 2.0,
      is_sharia_compliant: input.is_sharia_compliant ?? true,
      status: 'recruiting' as TontineStatus,
    })
    .select()
    .single();

  if (error) throw new HttpError(500, 'Erreur création tontine', error.message);
  return data as Tontine;
}

// ============================================================
// JOIN
// ============================================================

export async function join(
  userId: string,
  tontineId: string,
  desiredPassMonth?: number | null,
  urgencyLevel?: number | null,
): Promise<TontineMember> {
  const tontine = await getTontineOrThrow(tontineId);

  if (tontine.status !== 'recruiting') {
    throw new HttpError(400, 'Cette tontine ne recrute plus de membres');
  }
  if (tontine.current_members >= tontine.total_members) {
    throw new HttpError(400, 'Cette tontine est complète');
  }

  // Check not already a member
  const { data: existing } = await supabaseAdmin
    .from('tontine_members')
    .select('id')
    .eq('tontine_id', tontineId)
    .eq('user_id', userId)
    .maybeSingle();

  if (existing) {
    throw new HttpError(409, 'Vous êtes déjà membre de cette tontine');
  }

  // Max 3 active tontines simultaneously
  const { count: activeTontinesCount, error: countError } = await supabaseAdmin
    .from('tontine_members')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('status', 'active')
    .in('tontine_id', (
      await supabaseAdmin
        .from('tontines')
        .select('id')
        .in('status', ['recruiting', 'active'])
    ).data?.map((t: { id: string }) => t.id) ?? []);

  if (countError) throw new HttpError(500, 'Erreur vérification tontines actives', countError.message);
  if ((activeTontinesCount ?? 0) >= 3) {
    throw new HttpError(400, 'Vous ne pouvez pas rejoindre plus de 3 tontines simultanément');
  }

  // Validate desiredPassMonth range
  if (desiredPassMonth != null && (desiredPassMonth < 1 || desiredPassMonth > tontine.total_members)) {
    throw new HttpError(400, `Le mois souhaité doit être entre 1 et ${tontine.total_members}`);
  }
  if (urgencyLevel != null && (urgencyLevel < 1 || urgencyLevel > 5)) {
    throw new HttpError(400, 'urgency_level doit être entre 1 et 5');
  }

  const { data: member, error: memberError } = await supabaseAdmin
    .from('tontine_members')
    .insert({
      tontine_id: tontineId,
      user_id: userId,
      desired_pass_month: desiredPassMonth ?? null,
      urgency_level: urgencyLevel ?? 3,
    })
    .select()
    .single();

  if (memberError) throw new HttpError(500, 'Erreur ajout membre', memberError.message);

  // Increment current_members atomically using raw SQL to prevent race conditions
  const { error: updateError } = await supabaseAdmin.rpc('increment_current_members', {
    p_tontine_id: tontineId,
  });

  // Fallback if RPC function doesn't exist yet — use optimistic update
  if (updateError && updateError.message?.includes('function')) {
    const { error: fallbackErr } = await supabaseAdmin
      .from('tontines')
      .update({ current_members: tontine.current_members + 1 })
      .eq('id', tontineId)
      .eq('current_members', tontine.current_members); // Optimistic concurrency: only update if unchanged
    if (fallbackErr) throw new HttpError(500, 'Erreur mise à jour compteur membres', fallbackErr.message);
  } else if (updateError) {
    throw new HttpError(500, 'Erreur mise à jour compteur membres', updateError.message);
  }

  return member as TontineMember;
}

// ============================================================
// ASSIGN PASS ORDER
// ============================================================

export async function assignPassOrder(
  tontineId: string,
  userId: string,
  order: number,
): Promise<TontineMember> {
  const tontine = await getTontineOrThrow(tontineId);
  const member = await getMemberOrThrow(tontineId, userId);

  if (order < 1 || order > tontine.total_members) {
    throw new HttpError(400, `L'ordre doit être entre 1 et ${tontine.total_members}`);
  }

  // Check order not already taken — no SQL unique constraint in production
  // (constraint exists in schema but we give a meaningful error)
  const { data: taken } = await supabaseAdmin
    .from('tontine_members')
    .select('id, user_id')
    .eq('tontine_id', tontineId)
    .eq('pass_order', order)
    .maybeSingle();

  if (taken && taken.id !== member.id) {
    throw new HttpError(409, `L'ordre de passage ${order} est déjà pris`);
  }

  const { data: updated, error } = await supabaseAdmin
    .from('tontine_members')
    .update({ pass_order: order })
    .eq('id', member.id)
    .select()
    .single();

  if (error) throw new HttpError(500, 'Erreur assignation ordre de passage', error.message);
  return updated as TontineMember;
}

// ============================================================
// START
// ============================================================

export async function start(tontineId: string, creatorId: string): Promise<Tontine> {
  const tontine = await getTontineOrThrow(tontineId);

  if (tontine.creator_id !== creatorId) {
    throw new HttpError(403, 'Seul le créateur peut démarrer la tontine');
  }
  if (tontine.status !== 'recruiting') {
    throw new HttpError(400, `Impossible de démarrer une tontine en statut "${tontine.status}"`);
  }
  if (tontine.current_members < 2) {
    throw new HttpError(400, 'Il faut au moins 2 membres pour démarrer');
  }

  // All members must have signed their contract
  const { data: members, error: membersError } = await supabaseAdmin
    .from('tontine_members')
    .select('*')
    .eq('tontine_id', tontineId)
    .eq('status', 'active');

  if (membersError) throw new HttpError(500, 'Erreur lecture membres', membersError.message);

  const unsigned = (members as TontineMember[]).filter((m) => !m.contract_signed);
  if (unsigned.length > 0) {
    throw new HttpError(400, `${unsigned.length} membre(s) n'ont pas encore signé leur contrat`);
  }

  // All members with pass_order assigned
  const unordered = (members as TontineMember[]).filter((m) => m.pass_order == null);
  if (unordered.length > 0) {
    throw new HttpError(400, `${unordered.length} membre(s) n'ont pas d'ordre de passage assigné`);
  }

  const startDate = new Date();
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + tontine.cycle_duration_days * tontine.current_members);

  // Create tontine_cycles (one per member, sorted by pass_order)
  const sortedMembers = [...(members as TontineMember[])].sort(
    (a, b) => (a.pass_order ?? 0) - (b.pass_order ?? 0),
  );

  const cycleRows = sortedMembers.map((m, idx) => {
    const cycleDate = new Date(startDate);
    cycleDate.setDate(cycleDate.getDate() + tontine.cycle_duration_days * idx);
    return {
      tontine_id: tontineId,
      cycle_number: idx + 1,
      recipient_user_id: m.user_id,
      scheduled_date: cycleDate.toISOString().split('T')[0],
      status: idx === 0 ? 'in_progress' : 'pending',
    };
  });

  const { error: cyclesError } = await supabaseAdmin.from('tontine_cycles').insert(cycleRows);
  if (cyclesError) throw new HttpError(500, 'Erreur création cycles', cyclesError.message);

  // Create payment_schedule for cycle 1 (one row per member)
  const cycleOneDueDate = new Date(startDate);
  cycleOneDueDate.setDate(cycleOneDueDate.getDate() + tontine.cycle_duration_days);

  const scheduleRows = (members as TontineMember[]).map((m) => ({
    tontine_id: tontineId,
    tontine_member_id: m.id,
    cycle_number: 1,
    due_date: cycleOneDueDate.toISOString().split('T')[0],
    amount_due: Number(tontine.amount_per_cycle),
    status: 'pending',
  }));

  const { error: scheduleError } = await supabaseAdmin
    .from('payment_schedule')
    .insert(scheduleRows);
  if (scheduleError) throw new HttpError(500, 'Erreur création planning paiements', scheduleError.message);

  // Activate tontine
  const { data: updated, error: updateError } = await supabaseAdmin
    .from('tontines')
    .update({
      status: 'active' as TontineStatus,
      start_date: startDate.toISOString().split('T')[0],
      end_date: endDate.toISOString().split('T')[0],
      current_cycle: 1,
    })
    .eq('id', tontineId)
    .select()
    .single();

  if (updateError) throw new HttpError(500, 'Erreur activation tontine', updateError.message);
  return updated as Tontine;
}

// ============================================================
// PROCESS CURRENT CYCLE
// Debit all members, credit payout recipient, advance cycle.
// ============================================================

export async function processCurrentCycle(tontineId: string): Promise<{ cycle: number; paidOut: number }> {
  const tontine = await getTontineOrThrow(tontineId);

  if (tontine.status !== 'active') {
    throw new HttpError(400, `Tontine non active (statut: ${tontine.status})`);
  }

  const cycleNumber = tontine.current_cycle;

  // Fetch cycle info
  const { data: cycle, error: cycleError } = await supabaseAdmin
    .from('tontine_cycles')
    .select('*')
    .eq('tontine_id', tontineId)
    .eq('cycle_number', cycleNumber)
    .single();

  if (cycleError || !cycle) {
    throw new HttpError(404, `Cycle ${cycleNumber} introuvable`);
  }

  const cycleData = cycle as TontineCycle;

  // ── Guard: prevent double-processing ──
  if (cycleData.status === 'completed') {
    throw new HttpError(409, `Cycle ${cycleNumber} déjà traité (statut: completed)`);
  }

  if (!cycleData.recipient_user_id) {
    throw new HttpError(400, 'Aucun bénéficiaire assigné pour ce cycle');
  }

  // Fetch all active members with their payment schedule
  const { data: members, error: membersError } = await supabaseAdmin
    .from('tontine_members')
    .select('*')
    .eq('tontine_id', tontineId)
    .eq('status', 'active');

  if (membersError) throw new HttpError(500, 'Erreur lecture membres', membersError.message);

  const { data: schedules, error: schedulesError } = await supabaseAdmin
    .from('payment_schedule')
    .select('*')
    .eq('tontine_id', tontineId)
    .eq('cycle_number', cycleNumber);

  if (schedulesError) throw new HttpError(500, 'Erreur lecture planning', schedulesError.message);

  const scheduleMap = new Map<string, PaymentSchedule>(
    (schedules as PaymentSchedule[]).map((s) => [s.tontine_member_id, s]),
  );

  const mutualFundRate = Number(tontine.mutual_fund_percent) / 100;
  const amountPerMember = Number(tontine.amount_per_cycle);
  let totalCollected = 0;

  // Debit all members except the recipient
  const now = new Date();
  for (const m of members as TontineMember[]) {
    if (m.user_id === cycleData.recipient_user_id) continue;

    const schedule = scheduleMap.get(m.id);
    const dueDate = schedule ? new Date(schedule.due_date) : now;
    const isLate = now > dueDate;

    let lateFee = 0;
    let paymentStatus: 'paid' | 'late' | 'defaulted' = 'paid';

    if (isLate) {
      lateFee = amountPerMember * (Number(tontine.late_fee_percent) / 100);
      paymentStatus = 'late';
    }

    try {
      await walletService.debit({
        userId: m.user_id,
        amount: amountPerMember,
        type: 'tontine_contribution',
        reference: `TONTINE-${tontineId}-C${cycleNumber}-${m.user_id.slice(0, 8)}`,
        description: `Cotisation cycle ${cycleNumber} — ${tontine.name}`,
        tontineId,
        activityEventType: 'tontine_contribution',
        metadata: { cycle: cycleNumber, tontine_name: tontine.name },
      });

      // Debit late fee if applicable
      if (lateFee > 0) {
        await walletService.debit({
          userId: m.user_id,
          amount: lateFee,
          type: 'late_fee',
          reference: `LATEFEE-${tontineId}-C${cycleNumber}-${m.user_id.slice(0, 8)}`,
          description: `Pénalité retard cycle ${cycleNumber} — ${tontine.name}`,
          tontineId,
          activityEventType: 'late_fee',
        });
      }

      totalCollected += amountPerMember;

      // Update payment schedule status
      if (schedule) {
        await supabaseAdmin
          .from('payment_schedule')
          .update({
            status: paymentStatus,
            amount_paid: amountPerMember,
            paid_at: now.toISOString(),
            late_fee_applied: lateFee,
          })
          .eq('id', schedule.id);
      }
    } catch {
      // Member could not pay — mark as defaulted, update member status
      await supabaseAdmin
        .from('tontine_members')
        .update({ status: 'at_risk' })
        .eq('id', m.id);

      if (schedule) {
        await supabaseAdmin
          .from('payment_schedule')
          .update({ status: 'defaulted' })
          .eq('id', schedule.id);
      }
    }
  }

  // Credit payout to recipient
  // Payout = total collected minus mutual fund contribution
  const mutualFundDeduction = totalCollected * mutualFundRate;
  const payoutAmount = totalCollected - mutualFundDeduction;

  if (payoutAmount > 0) {
    await walletService.credit({
      userId: cycleData.recipient_user_id,
      amount: payoutAmount,
      type: 'tontine_payout',
      reference: `PAYOUT-${tontineId}-C${cycleNumber}`,
      description: `Cagnotte cycle ${cycleNumber} — ${tontine.name}`,
      tontineId,
      activityEventType: 'tontine_payout',
      metadata: {
        cycle: cycleNumber,
        tontine_name: tontine.name,
        gross_collected: totalCollected,
        mutual_fund_deduction: mutualFundDeduction,
      },
    });
  }

  // Mark cycle completed
  await supabaseAdmin
    .from('tontine_cycles')
    .update({
      status: 'completed',
      completed_at: now.toISOString(),
      total_collected: totalCollected,
      total_paid_out: payoutAmount,
    })
    .eq('tontine_id', tontineId)
    .eq('cycle_number', cycleNumber);

  const nextCycle = cycleNumber + 1;
  const totalCycles = tontine.current_members;

  if (nextCycle > totalCycles) {
    // Last cycle done → tontine completed
    await supabaseAdmin
      .from('tontines')
      .update({ status: 'completed' as TontineStatus })
      .eq('id', tontineId);

    // Mark all members completed
    await supabaseAdmin
      .from('tontine_members')
      .update({ status: 'completed' })
      .eq('tontine_id', tontineId)
      .eq('status', 'active');
  } else {
    // Advance to next cycle
    await supabaseAdmin
      .from('tontines')
      .update({ current_cycle: nextCycle })
      .eq('id', tontineId);

    // Mark next cycle in_progress
    await supabaseAdmin
      .from('tontine_cycles')
      .update({ status: 'in_progress' })
      .eq('tontine_id', tontineId)
      .eq('cycle_number', nextCycle);

    // Create payment schedule for next cycle
    const nextCycleDate = new Date();
    nextCycleDate.setDate(nextCycleDate.getDate() + Number(tontine.cycle_duration_days));

    const nextScheduleRows = (members as TontineMember[]).map((m) => ({
      tontine_id: tontineId,
      tontine_member_id: m.id,
      cycle_number: nextCycle,
      due_date: nextCycleDate.toISOString().split('T')[0],
      amount_due: amountPerMember,
      status: 'pending',
    }));

    await supabaseAdmin.from('payment_schedule').insert(nextScheduleRows);
  }

  return { cycle: cycleNumber, paidOut: payoutAmount };
}

// ============================================================
// READ HELPERS (used by routes)
// ============================================================

export async function listTontines(filter: {
  status?: string;
  page?: number;
  limit?: number;
  memberUserId?: string;
}): Promise<{ items: Tontine[]; total: number; page: number; limit: number }> {
  const page = Math.max(1, filter.page ?? 1);
  const limit = Math.max(1, Math.min(50, filter.limit ?? 20));
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  // If filtering by membership, first resolve tontine IDs the user belongs to
  let memberTontineIds: string[] | null = null;
  if (filter.memberUserId) {
    const { data: memberships, error: membershipErr } = await supabaseAdmin
      .from('tontine_members')
      .select('tontine_id')
      .eq('user_id', filter.memberUserId);
    if (membershipErr) throw new HttpError(500, 'Erreur lecture memberships', membershipErr.message);
    memberTontineIds = (memberships ?? []).map((m: { tontine_id: string }) => m.tontine_id);
    if (memberTontineIds.length === 0) {
      return { items: [], total: 0, page, limit };
    }
  }

  let query = supabaseAdmin
    .from('tontines')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (memberTontineIds) {
    query = query.in('id', memberTontineIds);
  }

  if (filter.status) {
    query = query.eq('status', filter.status);
  } else if (!memberTontineIds) {
    query = query.in('status', ['recruiting', 'active']);
  }

  const { data, error, count } = await query;
  if (error) throw new HttpError(500, 'Erreur liste tontines', error.message);

  return { items: (data ?? []) as Tontine[], total: count ?? 0, page, limit };
}

export async function getById(tontineId: string): Promise<Tontine> {
  return getTontineOrThrow(tontineId);
}

export async function getMembers(tontineId: string): Promise<TontineMember[]> {
  const { data, error } = await supabaseAdmin
    .from('tontine_members')
    .select('*')
    .eq('tontine_id', tontineId)
    .order('pass_order', { ascending: true, nullsFirst: false });

  if (error) throw new HttpError(500, 'Erreur lecture membres', error.message);
  return (data ?? []) as TontineMember[];
}

export async function getCycles(tontineId: string): Promise<TontineCycle[]> {
  const { data, error } = await supabaseAdmin
    .from('tontine_cycles')
    .select('*')
    .eq('tontine_id', tontineId)
    .order('cycle_number', { ascending: true });

  if (error) throw new HttpError(500, 'Erreur lecture cycles', error.message);
  return (data ?? []) as TontineCycle[];
}

export async function updateTontine(
  tontineId: string,
  creatorId: string,
  updates: Partial<Pick<Tontine, 'name' | 'description' | 'cycle_duration_days' | 'late_fee_percent' | 'mutual_fund_percent' | 'is_sharia_compliant'>>,
): Promise<Tontine> {
  const tontine = await getTontineOrThrow(tontineId);
  if (tontine.creator_id !== creatorId) {
    throw new HttpError(403, 'Seul le créateur peut modifier la tontine');
  }
  if (tontine.status !== 'recruiting') {
    throw new HttpError(400, 'Impossible de modifier une tontine déjà démarrée');
  }

  const { data, error } = await supabaseAdmin
    .from('tontines')
    .update(updates)
    .eq('id', tontineId)
    .select()
    .single();

  if (error) throw new HttpError(500, 'Erreur modification tontine', error.message);
  return data as Tontine;
}

export async function cancelTontine(tontineId: string, creatorId: string): Promise<Tontine> {
  const tontine = await getTontineOrThrow(tontineId);
  if (tontine.creator_id !== creatorId) {
    throw new HttpError(403, 'Seul le créateur peut annuler la tontine');
  }
  if (tontine.status !== 'recruiting') {
    throw new HttpError(400, 'Impossible d\'annuler une tontine déjà démarrée ou terminée');
  }

  const { data, error } = await supabaseAdmin
    .from('tontines')
    .update({ status: 'cancelled' as TontineStatus })
    .eq('id', tontineId)
    .select()
    .single();

  if (error) throw new HttpError(500, 'Erreur annulation tontine', error.message);
  return data as Tontine;
}

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { v4 as uuidv4 } from 'uuid';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const db = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// ─── helpers ────────────────────────────────────────────────────────────────

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString();
}

function dateOnly(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().split('T')[0];
}

async function must<T>(
  label: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: PromiseLike<{ data: T | null; error: any }>,
): Promise<T> {
  const { data, error } = await query;
  if (error) {
    console.error(`  ✗ ${label}:`, error);
    throw error;
  }
  return data as T;
}

// ─── reset ──────────────────────────────────────────────────────────────────

async function reset(): Promise<void> {
  console.log('\n🗑  Resetting seed data...');
  const seedPhones = [
    '+21620000001', '+21620000002', '+21620000003', '+21620000004',
    '+21620000005', '+21620000006', '+21620000007', '+21620000008',
    '+21698765432',
  ];

  const { data: users } = await db
    .from('users')
    .select('id')
    .in('phone', seedPhones);

  if (users && users.length > 0) {
    const ids = users.map((u: { id: string }) => u.id);

    // Delete in FK-safe order
    await db.from('notifications').delete().in('user_id', ids);
    await db.from('ai_scores').delete().in('user_id', ids);

    const { data: tontineMembers } = await db
      .from('tontine_members')
      .select('id, tontine_id')
      .in('user_id', ids);

    if (tontineMembers && tontineMembers.length > 0) {
      const tmIds = tontineMembers.map((tm: { id: string }) => tm.id);
      const tontineIds = [...new Set(tontineMembers.map((tm: { tontine_id: string }) => tm.tontine_id))];

      await db.from('payment_schedule').delete().in('tontine_member_id', tmIds);
      await db.from('contracts').delete().in('tontine_member_id', tmIds);
      await db.from('tontine_cycles').delete().in('tontine_id', tontineIds);
      await db.from('transactions').delete().in('tontine_id', tontineIds);
      await db.from('tontine_members').delete().in('id', tmIds);
      await db.from('tontines').delete().in('id', tontineIds);
    }

    await db.from('user_wallet_activity').delete().in('user_id', ids);
    await db.from('transactions').delete().in('wallet_id',
      (await db.from('wallets').select('id').in('user_id', ids)).data?.map((w: { id: string }) => w.id) ?? [],
    );
    await db.from('wallets').delete().in('user_id', ids);
    await db.from('users').delete().in('id', ids);
  }

  console.log('  ✓ Reset complete');
}

// ─── seed ───────────────────────────────────────────────────────────────────

async function seed(): Promise<void> {
  console.log('\n🌱 Seeding Tontine Digitale demo data...\n');

  // ── 1. USERS ──────────────────────────────────────────────────────────────
  console.log('👤 Creating users...');

  type UserSeed = {
    id: string;
    phone: string;
    full_name: string;
    cin: string;
    role: string;
    reliability_score: number;
    ehouwiya_verified: boolean;
    ehouwiya_id: string | null;
    total_cycles_completed: number;
    total_cycles_defaulted: number;
    is_active: boolean;
    created_at: string;
  };

  const now = new Date();

  const userSeeds: UserSeed[] = [
    {
      id: uuidv4(), phone: '+21620000001', full_name: 'Fatma Ben Ali',
      cin: '12345678', role: 'member', reliability_score: 92,
      ehouwiya_verified: true, ehouwiya_id: 'EH-1700000001-abc123def',
      total_cycles_completed: 5, total_cycles_defaulted: 0,
      is_active: true, created_at: daysAgo(120),
    },
    {
      id: uuidv4(), phone: '+21620000002', full_name: 'Mohamed Trabelsi',
      cin: '23456789', role: 'member', reliability_score: 87,
      ehouwiya_verified: true, ehouwiya_id: 'EH-1700000002-bcd234efg',
      total_cycles_completed: 4, total_cycles_defaulted: 0,
      is_active: true, created_at: daysAgo(110),
    },
    {
      id: uuidv4(), phone: '+21620000003', full_name: 'Sarra Chaouachi',
      cin: '34567890', role: 'member', reliability_score: 75,
      ehouwiya_verified: true, ehouwiya_id: 'EH-1700000003-cde345fgh',
      total_cycles_completed: 3, total_cycles_defaulted: 0,
      is_active: true, created_at: daysAgo(100),
    },
    {
      id: uuidv4(), phone: '+21620000004', full_name: 'Ahmed Tlili',
      cin: '45678901', role: 'member', reliability_score: 71,
      ehouwiya_verified: true, ehouwiya_id: 'EH-1700000004-def456ghi',
      total_cycles_completed: 2, total_cycles_defaulted: 0,
      is_active: true, created_at: daysAgo(95),
    },
    {
      id: uuidv4(), phone: '+21620000005', full_name: 'Leila Mansouri',
      cin: '56789012', role: 'member', reliability_score: 65,
      ehouwiya_verified: true, ehouwiya_id: 'EH-1700000005-efg567hij',
      total_cycles_completed: 1, total_cycles_defaulted: 0,
      is_active: true, created_at: daysAgo(90),
    },
    {
      id: uuidv4(), phone: '+21620000006', full_name: 'Karim Bouazizi',
      cin: '67890123', role: 'member', reliability_score: 58,
      ehouwiya_verified: false, ehouwiya_id: null,
      total_cycles_completed: 1, total_cycles_defaulted: 1,
      is_active: true, created_at: daysAgo(75),
    },
    {
      id: uuidv4(), phone: '+21620000007', full_name: 'Nadia Hamdi',
      cin: '78901234', role: 'member', reliability_score: 45,
      ehouwiya_verified: false, ehouwiya_id: null,
      total_cycles_completed: 0, total_cycles_defaulted: 1,
      is_active: true, created_at: daysAgo(60),
    },
    {
      id: uuidv4(), phone: '+21620000008', full_name: 'Youssef Ghanmi',
      cin: '89012345', role: 'member', reliability_score: 38,
      ehouwiya_verified: false, ehouwiya_id: null,
      total_cycles_completed: 0, total_cycles_defaulted: 0,
      is_active: true, created_at: daysAgo(45),
    },
  ];

  const adminSeed: UserSeed = {
    id: uuidv4(), phone: '+21698765432', full_name: 'Admin Finnovo',
    cin: '99999999', role: 'admin', reliability_score: 100,
    ehouwiya_verified: true, ehouwiya_id: 'EH-ADMIN-finnovo2025',
    total_cycles_completed: 0, total_cycles_defaulted: 0,
    is_active: true, created_at: daysAgo(150),
  };

  const allUserSeeds = [...userSeeds, adminSeed];

  const insertedUsers = await must<UserSeed[]>(
    'insert users',
    db.from('users').insert(allUserSeeds).select(),
  );
  console.log(`  ✓ ${insertedUsers.length} users created`);

  // Map phone → user object for easy lookup
  const byPhone: Record<string, UserSeed> = {};
  for (const u of insertedUsers) byPhone[u.phone] = u;

  const fatma   = byPhone['+21620000001'];
  const mohamed = byPhone['+21620000002'];
  const sarra   = byPhone['+21620000003'];
  const ahmed   = byPhone['+21620000004'];
  const leila   = byPhone['+21620000005'];
  const karim   = byPhone['+21620000006'];
  const nadia   = byPhone['+21620000007'];
  const youssef = byPhone['+21620000008'];

  // ── 2. WALLETS ────────────────────────────────────────────────────────────
  console.log('💰 Setting up wallets...');

  // Wallet is auto-created by DB trigger on user insert.
  // We update them to the desired balances.
  const walletUpdates: Array<{ userId: string; balance: number; totalDeposited: number }> = [
    { userId: fatma.id,   balance: 1500, totalDeposited: 3200 },
    { userId: mohamed.id, balance: 800,  totalDeposited: 2100 },
    { userId: sarra.id,   balance: 2200, totalDeposited: 4500 },
    { userId: ahmed.id,   balance: 450,  totalDeposited: 1100 },
    { userId: leila.id,   balance: 300,  totalDeposited: 800  },
    { userId: karim.id,   balance: 150,  totalDeposited: 500  },
    { userId: nadia.id,   balance: 80,   totalDeposited: 280  },
    { userId: youssef.id, balance: 620,  totalDeposited: 1200 },
  ];

  for (const w of walletUpdates) {
    await must(
      `update wallet for ${w.userId}`,
      db.from('wallets')
        .update({
          balance: w.balance,
          total_deposited: w.totalDeposited,
          total_withdrawn: +(w.totalDeposited - w.balance).toFixed(3),
        })
        .eq('user_id', w.userId),
    );
  }
  console.log('  ✓ Wallets updated');

  // Fetch wallet IDs
  const { data: walletRows } = await db
    .from('wallets')
    .select('id, user_id')
    .in('user_id', allUserSeeds.map(u => u.id));

  const walletByUser: Record<string, string> = {};
  for (const w of (walletRows ?? [])) walletByUser[w.user_id] = w.id;

  // ── 3. AI SCORES ──────────────────────────────────────────────────────────
  console.log('🤖 Inserting AI scores...');

  type ScoreEntry = {
    user_id: string;
    score: number;
    payment_history: number;
    network_trust: number;
    account_maturity: number;
    community_engagement: number;
    credit_tier: string;
    model_version: string;
  };

  const scoreEntries: ScoreEntry[] = [
    { user_id: fatma.id,   score: 92, payment_history: 95, network_trust: 90, account_maturity: 88, community_engagement: 92, credit_tier: 'A', model_version: 'v1.2' },
    { user_id: mohamed.id, score: 87, payment_history: 90, network_trust: 85, account_maturity: 82, community_engagement: 88, credit_tier: 'A-', model_version: 'v1.2' },
    { user_id: sarra.id,   score: 75, payment_history: 80, network_trust: 72, account_maturity: 70, community_engagement: 76, credit_tier: 'B+', model_version: 'v1.2' },
    { user_id: ahmed.id,   score: 71, payment_history: 75, network_trust: 68, account_maturity: 65, community_engagement: 72, credit_tier: 'B', model_version: 'v1.2' },
    { user_id: leila.id,   score: 65, payment_history: 70, network_trust: 60, account_maturity: 60, community_engagement: 68, credit_tier: 'B-', model_version: 'v1.2' },
    { user_id: karim.id,   score: 58, payment_history: 55, network_trust: 50, account_maturity: 62, community_engagement: 58, credit_tier: 'C+', model_version: 'v1.2' },
    { user_id: nadia.id,   score: 45, payment_history: 40, network_trust: 42, account_maturity: 48, community_engagement: 50, credit_tier: 'C', model_version: 'v1.2' },
    { user_id: youssef.id, score: 38, payment_history: 35, network_trust: 38, account_maturity: 40, community_engagement: 38, credit_tier: 'C-', model_version: 'v1.2' },
  ];

  const aiScoreRows = scoreEntries.map(e => ({
    user_id: e.user_id,
    score: e.score,
    score_components: {
      payment_history: e.payment_history,
      network_trust: e.network_trust,
      account_maturity: e.account_maturity,
      community_engagement: e.community_engagement,
      credit_tier: e.credit_tier,
      micro_credit_eligible: e.score >= 60,
      recommended_credit_limit: e.score >= 80 ? 1000 : e.score >= 60 ? 500 : 0,
    },
    model_version: e.model_version,
    calculated_at: daysAgo(1),
  }));

  await must('insert ai_scores', db.from('ai_scores').insert(aiScoreRows));
  console.log(`  ✓ ${aiScoreRows.length} AI scores inserted`);

  // ── 4. TONTINES ───────────────────────────────────────────────────────────
  console.log('🔄 Creating tontines...');

  // --- Tontine 1: Tunis Centre — 8 membres, active cycle 3/8 ---------------
  const tc1StartDate = dateOnly(-60); // started 60 days ago
  const tc1EndDate   = dateOnly(180); // 8 cycles × 30 days from start

  const [tontine1] = await must<Array<{ id: string }>>(
    'insert tontine 1',
    db.from('tontines').insert({
      name: 'Tontine Tunis Centre',
      description: 'Cercle d\'épargne mensuel pour les résidents du centre de Tunis. Géré par IA pour un ordre de passage optimal.',
      creator_id: fatma.id,
      amount_per_cycle: 200,
      total_members: 8,
      current_members: 8,
      cycle_duration_days: 30,
      start_date: tc1StartDate,
      end_date: tc1EndDate,
      current_cycle: 3,
      status: 'active',
      ai_optimized: true,
      late_fee_percent: 5.0,
      mutual_fund_percent: 2.0,
      is_sharia_compliant: true,
    }).select('id'),
  );

  // --- Tontine 2: Sfax Artisans — 6 membres, recruiting (3/6) ---------------
  const [tontine2] = await must<Array<{ id: string }>>(
    'insert tontine 2',
    db.from('tontines').insert({
      name: 'Tontine Sfax Artisans',
      description: 'Tontine pour artisans et commerçants de Sfax. Contributions de 500 TND/mois. Rejoignez-nous !',
      creator_id: sarra.id,
      amount_per_cycle: 500,
      total_members: 6,
      current_members: 3,
      cycle_duration_days: 30,
      start_date: null,
      end_date: null,
      current_cycle: 0,
      status: 'recruiting',
      ai_optimized: false,
      late_fee_percent: 5.0,
      mutual_fund_percent: 2.0,
      is_sharia_compliant: true,
    }).select('id'),
  );

  // --- Tontine 3: Diaspora Paris — 10 membres, active cycle 1/10 ------------
  const tc3StartDate = dateOnly(-15);
  const tc3EndDate   = dateOnly(285); // 10 cycles × 30 days

  const [tontine3] = await must<Array<{ id: string }>>(
    'insert tontine 3',
    db.from('tontines').insert({
      name: 'Tontine Diaspora Paris',
      description: 'Réseau d\'épargne pour la diaspora tunisienne à Paris. Envoi mensuel en TND.',
      creator_id: ahmed.id,
      amount_per_cycle: 100,
      total_members: 10,
      current_members: 8,
      cycle_duration_days: 30,
      start_date: tc3StartDate,
      end_date: tc3EndDate,
      current_cycle: 1,
      status: 'active',
      ai_optimized: true,
      late_fee_percent: 3.0,
      mutual_fund_percent: 1.5,
      is_sharia_compliant: false,
    }).select('id'),
  );

  console.log('  ✓ 3 tontines created');

  // ── 5. TONTINE MEMBERS ────────────────────────────────────────────────────
  console.log('👥 Adding tontine members...');

  // Tontine 1 — all 8 verified members, pass orders 1–8
  const t1Members = [
    { user_id: fatma.id,   pass_order: 1, ai_suggested_order: 1, desired_pass_month: 1, urgency_level: 1, contract_signed: true },
    { user_id: mohamed.id, pass_order: 2, ai_suggested_order: 2, desired_pass_month: 2, urgency_level: 2, contract_signed: true },
    { user_id: sarra.id,   pass_order: 3, ai_suggested_order: 4, desired_pass_month: 3, urgency_level: 2, contract_signed: true },
    { user_id: ahmed.id,   pass_order: 4, ai_suggested_order: 3, desired_pass_month: 5, urgency_level: 3, contract_signed: true },
    { user_id: leila.id,   pass_order: 5, ai_suggested_order: 5, desired_pass_month: 5, urgency_level: 3, contract_signed: true },
    { user_id: karim.id,   pass_order: 6, ai_suggested_order: 6, desired_pass_month: 6, urgency_level: 4, contract_signed: true },
    { user_id: nadia.id,   pass_order: 7, ai_suggested_order: 7, desired_pass_month: 7, urgency_level: 4, contract_signed: true },
    { user_id: youssef.id, pass_order: 8, ai_suggested_order: 8, desired_pass_month: 8, urgency_level: 5, contract_signed: true },
  ];

  const t1MemberRows = t1Members.map(m => ({
    ...m,
    tontine_id: tontine1.id,
    status: 'active',
    joined_at: daysAgo(65),
    contract_signed_at: daysAgo(62),
  }));

  const insertedT1Members = await must<Array<{ id: string; user_id: string; pass_order: number }>>(
    'insert tontine1 members',
    db.from('tontine_members').insert(t1MemberRows).select('id, user_id, pass_order'),
  );
  const t1MemberById: Record<string, string> = {};
  for (const m of insertedT1Members) t1MemberById[m.user_id] = m.id;

  // Tontine 2 — 3 recruiting members (no pass_order yet, no contracts)
  const t2MemberRows = [
    { tontine_id: tontine2.id, user_id: sarra.id,   pass_order: null, status: 'active', urgency_level: 2, contract_signed: false, joined_at: daysAgo(10) },
    { tontine_id: tontine2.id, user_id: ahmed.id,   pass_order: null, status: 'active', urgency_level: 3, contract_signed: false, joined_at: daysAgo(8)  },
    { tontine_id: tontine2.id, user_id: leila.id,   pass_order: null, status: 'active', urgency_level: 4, contract_signed: false, joined_at: daysAgo(5)  },
  ];

  await must('insert tontine2 members', db.from('tontine_members').insert(t2MemberRows));

  // Tontine 3 — 8 members, cycle 1 active
  const t3Members = [
    { user_id: ahmed.id,   pass_order: 1, urgency_level: 1, desired_pass_month: 1 },
    { user_id: fatma.id,   pass_order: 2, urgency_level: 2, desired_pass_month: 2 },
    { user_id: leila.id,   pass_order: 3, urgency_level: 3, desired_pass_month: 3 },
    { user_id: karim.id,   pass_order: 4, urgency_level: 3, desired_pass_month: 4 },
    { user_id: nadia.id,   pass_order: 5, urgency_level: 4, desired_pass_month: 5 },
    { user_id: youssef.id, pass_order: 6, urgency_level: 4, desired_pass_month: 6 },
    { user_id: sarra.id,   pass_order: 7, urgency_level: 5, desired_pass_month: 7 },
    { user_id: mohamed.id, pass_order: 8, urgency_level: 5, desired_pass_month: 8 },
  ];

  const t3MemberRows = t3Members.map(m => ({
    ...m,
    tontine_id: tontine3.id,
    status: 'active',
    contract_signed: true,
    joined_at: daysAgo(20),
    contract_signed_at: daysAgo(18),
  }));

  const insertedT3Members = await must<Array<{ id: string; user_id: string; pass_order: number }>>(
    'insert tontine3 members',
    db.from('tontine_members').insert(t3MemberRows).select('id, user_id, pass_order'),
  );
  const t3MemberById: Record<string, string> = {};
  for (const m of insertedT3Members) t3MemberById[m.user_id] = m.id;

  console.log('  ✓ Tontine members added');

  // ── 6. TONTINE CYCLES — Tontine 1 (8 cycles, cycles 1+2 completed, 3 active)
  console.log('📅 Creating tontine cycles...');

  const tc1Cycles = [
    {
      tontine_id: tontine1.id,
      cycle_number: 1,
      recipient_user_id: fatma.id,
      scheduled_date: dateOnly(-60),
      completed_at: daysAgo(31),
      total_collected: 1568, // 8 × 200 × (1 - 0.02)
      total_paid_out: 1568,
      status: 'completed',
    },
    {
      tontine_id: tontine1.id,
      cycle_number: 2,
      recipient_user_id: mohamed.id,
      scheduled_date: dateOnly(-30),
      completed_at: daysAgo(2),
      total_collected: 1568,
      total_paid_out: 1568,
      status: 'completed',
    },
    {
      tontine_id: tontine1.id,
      cycle_number: 3,
      recipient_user_id: sarra.id,
      scheduled_date: dateOnly(0),
      completed_at: null,
      total_collected: 800, // partial — some members paid
      total_paid_out: 0,
      status: 'in_progress',
    },
    // future cycles 4-8 — pending
    ...([4, 5, 6, 7, 8].map(n => ({
      tontine_id: tontine1.id,
      cycle_number: n,
      recipient_user_id: [ahmed.id, leila.id, karim.id, nadia.id, youssef.id][n - 4],
      scheduled_date: dateOnly(n * 30 - 60),
      completed_at: null,
      total_collected: 0,
      total_paid_out: 0,
      status: 'pending',
    }))),
  ];

  await must('insert tontine1 cycles', db.from('tontine_cycles').insert(tc1Cycles));

  // Tontine 3 — 10 cycles, cycle 1 in_progress
  const tc3Cycles = [
    {
      tontine_id: tontine3.id,
      cycle_number: 1,
      recipient_user_id: ahmed.id,
      scheduled_date: dateOnly(-15),
      completed_at: null,
      total_collected: 600,
      total_paid_out: 0,
      status: 'in_progress',
    },
    ...([2, 3, 4, 5, 6, 7, 8, 9, 10].map((n, i) => ({
      tontine_id: tontine3.id,
      cycle_number: n,
      recipient_user_id: [fatma.id, leila.id, karim.id, nadia.id, youssef.id, sarra.id, mohamed.id, null, null][i],
      scheduled_date: dateOnly(n * 30 - 15),
      completed_at: null,
      total_collected: 0,
      total_paid_out: 0,
      status: 'pending',
    }))),
  ];

  await must('insert tontine3 cycles', db.from('tontine_cycles').insert(tc3Cycles));
  console.log('  ✓ Tontine cycles created');

  // ── 7. PAYMENT SCHEDULE — Tontine 1 cycles 1, 2, 3 ───────────────────────
  console.log('📋 Creating payment schedules...');

  const t1Users = [fatma, mohamed, sarra, ahmed, leila, karim, nadia, youssef];

  const paymentRows: Array<{
    tontine_id: string;
    tontine_member_id: string;
    cycle_number: number;
    due_date: string;
    amount_due: number;
    amount_paid: number;
    paid_at: string | null;
    status: string;
    late_fee_applied: number;
  }> = [];

  // Cycles 1 & 2 — all paid
  for (const cycleNum of [1, 2]) {
    const dueOffset = cycleNum === 1 ? -60 : -30;
    for (const u of t1Users) {
      paymentRows.push({
        tontine_id: tontine1.id,
        tontine_member_id: t1MemberById[u.id],
        cycle_number: cycleNum,
        due_date: dateOnly(dueOffset + 5),
        amount_due: 200,
        amount_paid: 200,
        paid_at: daysAgo(cycleNum === 1 ? 55 : 25),
        status: 'paid',
        late_fee_applied: 0,
      });
    }
  }

  // Cycle 3 — mix of paid/pending/late
  const cycle3Statuses: Array<{ user: typeof fatma; status: string; paid: number; lateFee: number }> = [
    { user: fatma,   status: 'paid',    paid: 200, lateFee: 0  },
    { user: mohamed, status: 'paid',    paid: 200, lateFee: 0  },
    { user: sarra,   status: 'paid',    paid: 200, lateFee: 0  },
    { user: ahmed,   status: 'paid',    paid: 200, lateFee: 0  },
    { user: leila,   status: 'pending', paid: 0,   lateFee: 0  },
    { user: karim,   status: 'late',    paid: 0,   lateFee: 10 },
    { user: nadia,   status: 'pending', paid: 0,   lateFee: 0  },
    { user: youssef, status: 'pending', paid: 0,   lateFee: 0  },
  ];

  for (const { user, status, paid, lateFee } of cycle3Statuses) {
    paymentRows.push({
      tontine_id: tontine1.id,
      tontine_member_id: t1MemberById[user.id],
      cycle_number: 3,
      due_date: dateOnly(5),
      amount_due: 200,
      amount_paid: paid,
      paid_at: status === 'paid' ? daysAgo(3) : null,
      status,
      late_fee_applied: lateFee,
    });
  }

  // Tontine 3 cycle 1 — partial payments
  const t3Cycle1Statuses = [
    { user: ahmed,   status: 'paid',    paid: 100, lateFee: 0 },
    { user: fatma,   status: 'paid',    paid: 100, lateFee: 0 },
    { user: leila,   status: 'paid',    paid: 100, lateFee: 0 },
    { user: karim,   status: 'paid',    paid: 100, lateFee: 0 },
    { user: nadia,   status: 'paid',    paid: 100, lateFee: 0 },
    { user: youssef, status: 'paid',    paid: 100, lateFee: 0 },
    { user: sarra,   status: 'pending', paid: 0,   lateFee: 0 },
    { user: mohamed, status: 'pending', paid: 0,   lateFee: 0 },
  ];

  for (const { user, status, paid, lateFee } of t3Cycle1Statuses) {
    paymentRows.push({
      tontine_id: tontine3.id,
      tontine_member_id: t3MemberById[user.id],
      cycle_number: 1,
      due_date: dateOnly(-10),
      amount_due: 100,
      amount_paid: paid,
      paid_at: status === 'paid' ? daysAgo(12) : null,
      status,
      late_fee_applied: lateFee,
    });
  }

  await must('insert payment_schedule', db.from('payment_schedule').insert(paymentRows));
  console.log(`  ✓ ${paymentRows.length} payment schedule rows inserted`);

  // ── 8. TRANSACTIONS — 90 days history ────────────────────────────────────
  console.log('💳 Creating transaction history...');

  type TxRow = {
    wallet_id: string;
    tontine_id: string | null;
    type: string;
    amount: number;
    direction: string;
    balance_before: number;
    balance_after: number;
    reference: string | null;
    description: string;
    status: string;
    metadata: Record<string, unknown> | null;
    created_at: string;
  };

  const transactions: TxRow[] = [];

  // D17 top-ups per user (2-4 each, over 90 days)
  const topupData = [
    { user: fatma,   amounts: [500, 1000, 800, 400] },
    { user: mohamed, amounts: [300, 500, 700]        },
    { user: sarra,   amounts: [1000, 800, 600, 1200] },
    { user: ahmed,   amounts: [200, 400, 600]        },
    { user: leila,   amounts: [200, 300, 400]        },
    { user: karim,   amounts: [150, 200, 150]        },
    { user: nadia,   amounts: [100, 120, 80]         },
    { user: youssef, amounts: [400, 300, 500]        },
  ];

  for (const { user, amounts } of topupData) {
    let runningBalance = 0;
    const wid = walletByUser[user.id];
    for (let i = 0; i < amounts.length; i++) {
      const amt = amounts[i];
      const balBefore = runningBalance;
      runningBalance += amt;
      transactions.push({
        wallet_id: wid,
        tontine_id: null,
        type: 'topup_d17',
        amount: amt,
        direction: 'credit',
        balance_before: balBefore,
        balance_after: runningBalance,
        reference: `D17-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
        description: `Recharge via D17 — ${amt} TND`,
        status: 'completed',
        metadata: { source: 'D17', simulated: true },
        created_at: daysAgo(90 - i * 22),
      });
    }
  }

  // Tontine 1 cycle 1 contributions (all 8 members paid)
  for (const u of t1Users) {
    transactions.push({
      wallet_id: walletByUser[u.id],
      tontine_id: tontine1.id,
      type: 'tontine_contribution',
      amount: 200,
      direction: 'debit',
      balance_before: 800,
      balance_after: 600,
      reference: `TC1-CY1-${u.id.substr(0, 8)}`,
      description: 'Contribution Tontine Tunis Centre — Cycle 1',
      status: 'completed',
      metadata: { cycle: 1, tontine_name: 'Tontine Tunis Centre' },
      created_at: daysAgo(55),
    });
  }

  // Tontine 1 cycle 1 payout to Fatma
  transactions.push({
    wallet_id: walletByUser[fatma.id],
    tontine_id: tontine1.id,
    type: 'tontine_payout',
    amount: 1568,
    direction: 'credit',
    balance_before: 600,
    balance_after: 2168,
    reference: `PAYOUT-TC1-CY1-${fatma.id.substr(0, 8)}`,
    description: 'Cagnotte Tontine Tunis Centre — Cycle 1 (7 × 200 TND, déd. fonds mutuel)',
    status: 'completed',
    metadata: { cycle: 1, recipients: 1, mutual_fund_deducted: 32 },
    created_at: daysAgo(54),
  });

  // Tontine 1 cycle 2 contributions
  for (const u of t1Users) {
    transactions.push({
      wallet_id: walletByUser[u.id],
      tontine_id: tontine1.id,
      type: 'tontine_contribution',
      amount: 200,
      direction: 'debit',
      balance_before: 900,
      balance_after: 700,
      reference: `TC1-CY2-${u.id.substr(0, 8)}`,
      description: 'Contribution Tontine Tunis Centre — Cycle 2',
      status: 'completed',
      metadata: { cycle: 2, tontine_name: 'Tontine Tunis Centre' },
      created_at: daysAgo(25),
    });
  }

  // Cycle 2 payout to Mohamed
  transactions.push({
    wallet_id: walletByUser[mohamed.id],
    tontine_id: tontine1.id,
    type: 'tontine_payout',
    amount: 1568,
    direction: 'credit',
    balance_before: 500,
    balance_after: 2068,
    reference: `PAYOUT-TC1-CY2-${mohamed.id.substr(0, 8)}`,
    description: 'Cagnotte Tontine Tunis Centre — Cycle 2',
    status: 'completed',
    metadata: { cycle: 2, recipients: 1, mutual_fund_deducted: 32 },
    created_at: daysAgo(24),
  });

  // Cycle 3 partial contributions (4 members paid so far)
  for (const u of [fatma, mohamed, sarra, ahmed]) {
    transactions.push({
      wallet_id: walletByUser[u.id],
      tontine_id: tontine1.id,
      type: 'tontine_contribution',
      amount: 200,
      direction: 'debit',
      balance_before: 1000,
      balance_after: 800,
      reference: `TC1-CY3-${u.id.substr(0, 8)}`,
      description: 'Contribution Tontine Tunis Centre — Cycle 3',
      status: 'completed',
      metadata: { cycle: 3, tontine_name: 'Tontine Tunis Centre' },
      created_at: daysAgo(3),
    });
  }

  // Late fee for Karim
  transactions.push({
    wallet_id: walletByUser[karim.id],
    tontine_id: tontine1.id,
    type: 'late_fee',
    amount: 10,
    direction: 'debit',
    balance_before: 160,
    balance_after: 150,
    reference: `LATE-TC1-CY3-${karim.id.substr(0, 8)}`,
    description: 'Pénalité retard — Tontine Tunis Centre Cycle 3',
    status: 'completed',
    metadata: { cycle: 3, late_fee_percent: 5 },
    created_at: daysAgo(1),
  });

  // Tontine 3 cycle 1 contributions (6 members paid)
  for (const u of [ahmed, fatma, leila, karim, nadia, youssef]) {
    transactions.push({
      wallet_id: walletByUser[u.id],
      tontine_id: tontine3.id,
      type: 'tontine_contribution',
      amount: 100,
      direction: 'debit',
      balance_before: 700,
      balance_after: 600,
      reference: `TC3-CY1-${u.id.substr(0, 8)}`,
      description: 'Contribution Tontine Diaspora Paris — Cycle 1',
      status: 'completed',
      metadata: { cycle: 1, tontine_name: 'Tontine Diaspora Paris' },
      created_at: daysAgo(12),
    });
  }

  await must('insert transactions', db.from('transactions').insert(transactions));
  console.log(`  ✓ ${transactions.length} transactions inserted`);

  // ── 9. CONTRACTS — Tontine 1 all signed, Tontine 3 all signed ─────────────
  console.log('📝 Creating contracts...');

  const contractRows: Array<{
    tontine_id: string;
    member_id: string;
    tontine_member_id: string;
    contract_version: string;
    pdf_url: string | null;
    ehouwiya_signature_token: string | null;
    signed_at: string | null;
    expires_at: string;
    is_valid: boolean;
    contract_hash: string | null;
  }> = [];

  for (const u of t1Users) {
    const token = `TUNTRUST-${u.id.substr(0, 8)}-TC1-${Date.now()}`;
    contractRows.push({
      tontine_id: tontine1.id,
      member_id: u.id,
      tontine_member_id: t1MemberById[u.id],
      contract_version: 'v1.0',
      pdf_url: `https://storage.supabase.co/contracts/${tontine1.id}/${u.id}.pdf`,
      ehouwiya_signature_token: token,
      signed_at: daysAgo(62),
      expires_at: dateOnly(365),
      is_valid: true,
      contract_hash: Buffer.from(`${tontine1.id}-${u.id}-v1.0`).toString('hex').substr(0, 64),
    });
  }

  for (const u of [ahmed, fatma, leila, karim, nadia, youssef, sarra, mohamed]) {
    const token = `TUNTRUST-${u.id.substr(0, 8)}-TC3-${Date.now()}`;
    contractRows.push({
      tontine_id: tontine3.id,
      member_id: u.id,
      tontine_member_id: t3MemberById[u.id],
      contract_version: 'v1.0',
      pdf_url: `https://storage.supabase.co/contracts/${tontine3.id}/${u.id}.pdf`,
      ehouwiya_signature_token: token,
      signed_at: daysAgo(18),
      expires_at: dateOnly(365),
      is_valid: true,
      contract_hash: Buffer.from(`${tontine3.id}-${u.id}-v1.0`).toString('hex').substr(0, 64),
    });
  }

  await must('insert contracts', db.from('contracts').insert(contractRows));
  console.log(`  ✓ ${contractRows.length} contracts inserted`);

  // ── 10. NOTIFICATIONS ─────────────────────────────────────────────────────
  console.log('🔔 Creating notifications...');

  type NotifRow = {
    user_id: string;
    type: string;
    title: string;
    body: string;
    data: Record<string, unknown>;
    is_read: boolean;
    created_at: string;
  };

  const notifications: NotifRow[] = [
    // Fatma — 2 unread
    {
      user_id: fatma.id, type: 'payout_received', title: 'Cagnotte reçue !',
      body: 'Vous avez reçu 1 568 TND de la Tontine Tunis Centre (Cycle 1).',
      data: { tontine_id: tontine1.id, amount: 1568, cycle: 1 },
      is_read: false, created_at: daysAgo(54),
    },
    {
      user_id: fatma.id, type: 'payment_due', title: 'Paiement dû — Cycle 3',
      body: 'Votre contribution de 200 TND pour la Tontine Tunis Centre est due dans 2 jours.',
      data: { tontine_id: tontine1.id, amount: 200, cycle: 3 },
      is_read: false, created_at: daysAgo(2),
    },
    {
      user_id: fatma.id, type: 'tontine_started', title: 'Tontine Diaspora Paris démarrée',
      body: 'La Tontine Diaspora Paris est maintenant active. Cycle 1 en cours.',
      data: { tontine_id: tontine3.id },
      is_read: true, created_at: daysAgo(15),
    },
    // Mohamed — 2 unread
    {
      user_id: mohamed.id, type: 'payout_received', title: 'Cagnotte reçue !',
      body: 'Vous avez reçu 1 568 TND de la Tontine Tunis Centre (Cycle 2).',
      data: { tontine_id: tontine1.id, amount: 1568, cycle: 2 },
      is_read: false, created_at: daysAgo(24),
    },
    {
      user_id: mohamed.id, type: 'payment_due', title: 'Paiement dû — Cycle 3',
      body: 'Votre contribution de 200 TND est due dans 5 jours.',
      data: { tontine_id: tontine1.id, amount: 200, cycle: 3 },
      is_read: false, created_at: daysAgo(1),
    },
    // Sarra — 3 unread (her cycle 3 payout coming up!)
    {
      user_id: sarra.id, type: 'contract_ready', title: 'Contrat prêt à signer',
      body: 'Votre contrat pour la Tontine Tunis Centre est prêt. Signez via e-Houwiya.',
      data: { tontine_id: tontine1.id },
      is_read: true, created_at: daysAgo(62),
    },
    {
      user_id: sarra.id, type: 'payment_due', title: 'Votre tour approche !',
      body: 'Vous recevrez la cagnotte du Cycle 3 (1 568 TND) dès que tous les membres auront payé.',
      data: { tontine_id: tontine1.id, cycle: 3, expected_payout: 1568 },
      is_read: false, created_at: daysAgo(1),
    },
    {
      user_id: sarra.id, type: 'tontine_started', title: 'Nouvelle tontine créée',
      body: 'Vous avez créé la Tontine Sfax Artisans. 3 membres ont rejoint sur 6.',
      data: { tontine_id: tontine2.id, current_members: 3, total_members: 6 },
      is_read: false, created_at: daysAgo(10),
    },
    // Ahmed — 2 unread
    {
      user_id: ahmed.id, type: 'tontine_started', title: 'Tontine Diaspora Paris démarrée',
      body: 'Félicitations ! La tontine a démarré. Vous recevrez la cagnotte du Cycle 1.',
      data: { tontine_id: tontine3.id, cycle: 1 },
      is_read: false, created_at: daysAgo(15),
    },
    {
      user_id: ahmed.id, type: 'payment_due', title: 'Paiement dû',
      body: 'Contribution de 100 TND due pour la Tontine Diaspora Paris.',
      data: { tontine_id: tontine3.id, amount: 100, cycle: 1 },
      is_read: false, created_at: daysAgo(13),
    },
    // Karim — 3 notifications (1 late fee alert)
    {
      user_id: karim.id, type: 'payment_due', title: 'Paiement en retard !',
      body: 'Votre contribution de 200 TND est en retard. Pénalité de 10 TND appliquée.',
      data: { tontine_id: tontine1.id, amount: 200, late_fee: 10 },
      is_read: false, created_at: daysAgo(1),
    },
    {
      user_id: karim.id, type: 'contract_ready', title: 'Contrat signé avec succès',
      body: 'Votre contrat pour la Tontine Tunis Centre a été signé via e-Houwiya.',
      data: { tontine_id: tontine1.id },
      is_read: true, created_at: daysAgo(62),
    },
    // Leila — 2 unread
    {
      user_id: leila.id, type: 'payment_due', title: 'Paiement dû — Cycle 3',
      body: 'Votre contribution de 200 TND est due. Pensez à recharger votre wallet.',
      data: { tontine_id: tontine1.id, amount: 200, cycle: 3 },
      is_read: false, created_at: daysAgo(2),
    },
    {
      user_id: leila.id, type: 'tontine_started', title: 'Tontine Diaspora Paris active',
      body: 'La tontine a démarré. Votre contribution de 100 TND est confirmée.',
      data: { tontine_id: tontine3.id },
      is_read: false, created_at: daysAgo(12),
    },
    // Nadia — 2 unread
    {
      user_id: nadia.id, type: 'payment_due', title: 'Paiement dû',
      body: 'Contribution de 200 TND due pour Tontine Tunis Centre. Solde wallet : 80 TND — pensez à recharger.',
      data: { tontine_id: tontine1.id, amount: 200, wallet_balance: 80 },
      is_read: false, created_at: daysAgo(2),
    },
    {
      user_id: nadia.id, type: 'contract_ready', title: 'Bienvenue dans la Tontine Tunis Centre',
      body: 'Votre adhésion est confirmée. Contrat signé avec succès.',
      data: { tontine_id: tontine1.id },
      is_read: true, created_at: daysAgo(62),
    },
    // Youssef — 2 unread
    {
      user_id: youssef.id, type: 'payment_due', title: 'Paiement dû — Cycle 3',
      body: 'Contribution de 200 TND due pour Tontine Tunis Centre.',
      data: { tontine_id: tontine1.id, amount: 200, cycle: 3 },
      is_read: false, created_at: daysAgo(2),
    },
    {
      user_id: youssef.id, type: 'tontine_started', title: 'Tontine Diaspora Paris — paiement reçu',
      body: 'Votre contribution de 100 TND pour le Cycle 1 a été enregistrée.',
      data: { tontine_id: tontine3.id, amount: 100 },
      is_read: false, created_at: daysAgo(12),
    },
  ];

  await must('insert notifications', db.from('notifications').insert(notifications));
  console.log(`  ✓ ${notifications.length} notifications inserted`);

  // ── Done ──────────────────────────────────────────────────────────────────
  console.log('\n✅ Seed complete!\n');
  console.log('📊 Summary:');
  console.log(`   Users           : ${allUserSeeds.length} (8 members + 1 admin)`);
  console.log('   Tontines        : 3 (1 active cycle 3, 1 recruiting, 1 active cycle 1)');
  console.log(`   Transactions    : ${transactions.length}`);
  console.log(`   Contracts       : ${contractRows.length}`);
  console.log(`   Notifications   : ${notifications.length}`);
  console.log('\n🎯 Demo accounts:');
  console.log('   Fatma Ben Ali    +21620000001  score 92  wallet 1 500 TND  ✅ e-Houwiya');
  console.log('   Mohamed Trabelsi +21620000002  score 87  wallet   800 TND  ✅ e-Houwiya');
  console.log('   Sarra Chaouachi  +21620000003  score 75  wallet 2 200 TND  ✅ e-Houwiya');
  console.log('   Karim Bouazizi   +21620000006  score 58  wallet   150 TND  ❌ non vérifié');
  console.log('   Admin Finnovo    +21698765432  role=admin');
}

// ─── entrypoint ─────────────────────────────────────────────────────────────

const mode = process.argv[2];

async function main(): Promise<void> {
  if (mode === '--reset') {
    await reset();
    console.log('\nReset only — run without --reset to seed.');
  } else {
    if (mode === '--fresh') {
      await reset();
    }
    await seed();
  }
  process.exit(0);
}

main().catch(err => {
  console.error('\n❌ Seed failed:', err);
  process.exit(1);
});

-- ============================================================
-- WE — Tontine Digitale
-- Database schema for Supabase (PostgreSQL)
-- Run this entire file in the Supabase SQL Editor (in order)
-- ============================================================

-- ============================================================
-- EXTENSIONS
-- ============================================================
create extension if not exists "uuid-ossp";

-- ============================================================
-- TABLE : users (membres)
-- ============================================================
create table public.users (
  id uuid primary key default uuid_generate_v4(),
  phone varchar(20) unique not null,
  full_name varchar(100),
  cin varchar(20) unique,                    -- Carte Identité Nationale
  ehouwiya_id varchar(100) unique,           -- ID e-Houwiya vérifié
  ehouwiya_verified boolean default false,
  role varchar(20) default 'member',         -- 'member' | 'admin' | 'bank_agent'
  reliability_score integer default 50       -- 0-100, calculé par IA
    check (reliability_score >= 0 and reliability_score <= 100),
  total_cycles_completed integer default 0
    check (total_cycles_completed >= 0),
  total_cycles_defaulted integer default 0
    check (total_cycles_defaulted >= 0),
  profile_picture_url text,
  is_active boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  constraint users_role_check check (role in ('member', 'admin', 'bank_agent'))
);

create index idx_users_phone on public.users(phone);
create index idx_users_role on public.users(role);
create index idx_users_ehouwiya_verified on public.users(ehouwiya_verified);
create index idx_users_is_active on public.users(is_active);

-- ============================================================
-- TABLE : wallets
-- ============================================================
create table public.wallets (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.users(id) on delete cascade,
  balance decimal(12,3) default 0.000       -- en TND
    check (balance >= 0),
  frozen_balance decimal(12,3) default 0.000 -- fonds bloqués en tontine active
    check (frozen_balance >= 0),
  total_deposited decimal(12,3) default 0.000
    check (total_deposited >= 0),
  total_withdrawn decimal(12,3) default 0.000
    check (total_withdrawn >= 0),
  is_active boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique(user_id)
);

create index idx_wallets_user_id on public.wallets(user_id);
create index idx_wallets_is_active on public.wallets(is_active);

-- ============================================================
-- TABLE : tontines
-- ============================================================
create table public.tontines (
  id uuid primary key default uuid_generate_v4(),
  name varchar(100) not null,
  description text,
  creator_id uuid references public.users(id),
  amount_per_cycle decimal(10,3) not null    -- contribution mensuelle en TND
    check (amount_per_cycle > 0),
  total_members integer not null
    check (total_members >= 2 and total_members <= 50),
  current_members integer default 0
    check (current_members >= 0),
  cycle_duration_days integer default 30
    check (cycle_duration_days > 0),
  start_date date,
  end_date date,
  current_cycle integer default 0
    check (current_cycle >= 0),
  status varchar(20) default 'recruiting',   -- recruiting | active | completed | cancelled | suspended
  ai_optimized boolean default false,        -- ordre optimisé par IA
  late_fee_percent decimal(5,2) default 5.0
    check (late_fee_percent >= 0 and late_fee_percent <= 100),
  mutual_fund_percent decimal(5,2) default 2.0
    check (mutual_fund_percent >= 0 and mutual_fund_percent <= 100),
  is_sharia_compliant boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  constraint tontines_status_check check (
    status in ('recruiting', 'active', 'completed', 'cancelled', 'suspended')
  ),
  constraint tontines_members_check check (current_members <= total_members),
  constraint tontines_dates_check check (end_date is null or end_date > start_date)
);

create index idx_tontines_status on public.tontines(status);
create index idx_tontines_creator_id on public.tontines(creator_id);
create index idx_tontines_start_date on public.tontines(start_date);

-- ============================================================
-- TABLE : tontine_members
-- ============================================================
create table public.tontine_members (
  id uuid primary key default uuid_generate_v4(),
  tontine_id uuid references public.tontines(id) on delete cascade,
  user_id uuid references public.users(id) on delete cascade,
  pass_order integer                         -- ordre de passage (1 = premier à recevoir)
    check (pass_order > 0),
  ai_suggested_order integer                 -- ordre suggéré par l'IA
    check (ai_suggested_order > 0),
  desired_pass_month integer                 -- mois souhaité par le membre (1..n)
    check (desired_pass_month > 0),
  urgency_level integer default 3            -- 1=urgent, 5=flexible
    check (urgency_level >= 1 and urgency_level <= 5),
  status varchar(20) default 'active',       -- active | defaulted | completed
  joined_at timestamptz default now(),
  contract_signed boolean default false,
  contract_url text,                         -- URL PDF Supabase Storage
  contract_signed_at timestamptz,
  unique(tontine_id, user_id),
  unique(tontine_id, pass_order),
  constraint tontine_members_status_check check (
    status in ('active', 'defaulted', 'completed', 'at_risk')
  )
);

create index idx_tontine_members_tontine_id on public.tontine_members(tontine_id);
create index idx_tontine_members_user_id on public.tontine_members(user_id);
create index idx_tontine_members_status on public.tontine_members(status);
create index idx_tontine_members_pass_order on public.tontine_members(tontine_id, pass_order);

-- ============================================================
-- TABLE : transactions
-- ============================================================
create table public.transactions (
  id uuid primary key default uuid_generate_v4(),
  wallet_id uuid references public.wallets(id),
  tontine_id uuid references public.tontines(id),
  type varchar(30) not null,
  -- types: 'topup_d17' | 'topup_bank' | 'topup_cash' | 'tontine_contribution'
  --        | 'tontine_payout' | 'late_fee' | 'mutual_fund' | 'withdrawal'
  amount decimal(10,3) not null
    check (amount > 0),
  direction varchar(10) not null,            -- 'credit' | 'debit'
  balance_before decimal(12,3),
  balance_after decimal(12,3),
  reference varchar(100),                    -- référence externe (D17, etc.)
  description text,
  status varchar(20) default 'completed',    -- pending | completed | failed
  metadata jsonb,
  created_at timestamptz default now(),
  constraint transactions_type_check check (
    type in (
      'topup_d17', 'topup_bank', 'topup_cash',
      'tontine_contribution', 'tontine_payout',
      'late_fee', 'mutual_fund', 'withdrawal'
    )
  ),
  constraint transactions_direction_check check (direction in ('credit', 'debit')),
  constraint transactions_status_check check (status in ('pending', 'completed', 'failed'))
);

create index idx_transactions_wallet_id on public.transactions(wallet_id);
create index idx_transactions_tontine_id on public.transactions(tontine_id);
create index idx_transactions_type on public.transactions(type);
create index idx_transactions_status on public.transactions(status);
create index idx_transactions_created_at on public.transactions(created_at desc);

-- ============================================================
-- TABLE : contracts
-- ============================================================
create table public.contracts (
  id uuid primary key default uuid_generate_v4(),
  tontine_id uuid references public.tontines(id),
  member_id uuid references public.users(id),
  tontine_member_id uuid references public.tontine_members(id),
  contract_version varchar(10) default 'v1.0',
  pdf_url text,
  ehouwiya_signature_token text,             -- token retourné par e-Houwiya
  signed_at timestamptz,
  expires_at timestamptz,
  is_valid boolean default true,
  contract_hash varchar(64),                 -- SHA256 du contenu pour intégrité
  created_at timestamptz default now(),
  constraint contracts_version_check check (contract_version ~ '^v\d+\.\d+$')
);

create index idx_contracts_tontine_id on public.contracts(tontine_id);
create index idx_contracts_member_id on public.contracts(member_id);
create index idx_contracts_is_valid on public.contracts(is_valid);
create index idx_contracts_signed_at on public.contracts(signed_at);

-- ============================================================
-- TABLE : ai_scores (historique des scores IA)
-- ============================================================
create table public.ai_scores (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.users(id),
  score integer not null
    check (score >= 0 and score <= 100),
  score_components jsonb,
  -- ex: {"payment_regularity": 80, "network_trust": 70, "cycles_completed": 3}
  model_version varchar(20),
  calculated_at timestamptz default now()
);

create index idx_ai_scores_user_id on public.ai_scores(user_id);
create index idx_ai_scores_calculated_at on public.ai_scores(calculated_at desc);

-- ============================================================
-- TABLE : notifications
-- ============================================================
create table public.notifications (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.users(id),
  type varchar(50),
  -- types: 'payment_due' | 'payout_received' | 'contract_ready' | 'tontine_started'
  title varchar(200),
  body text,
  data jsonb,
  is_read boolean default false,
  created_at timestamptz default now(),
  constraint notifications_type_check check (
    type in ('payment_due', 'payout_received', 'contract_ready', 'tontine_started', 'at_risk', 'tontine_cancelled')
  )
);

create index idx_notifications_user_id on public.notifications(user_id);
create index idx_notifications_is_read on public.notifications(user_id, is_read);
create index idx_notifications_created_at on public.notifications(created_at desc);

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================
alter table public.users enable row level security;
alter table public.wallets enable row level security;
alter table public.tontines enable row level security;
alter table public.tontine_members enable row level security;
alter table public.transactions enable row level security;
alter table public.contracts enable row level security;
alter table public.ai_scores enable row level security;
alter table public.notifications enable row level security;

-- Users : chaque user voit son propre profil + les profils publics (membres)
create policy "users_own_select" on public.users
  for select using (auth.uid() = id or role = 'member');

create policy "users_own_update" on public.users
  for update using (auth.uid() = id);

-- Wallets : seulement son propre wallet
create policy "wallet_own" on public.wallets
  for all using (auth.uid() = user_id);

-- Tontines : tout le monde peut lire les tontines actives/en recrutement
create policy "tontines_public_read" on public.tontines
  for select using (status in ('recruiting', 'active'));

create policy "tontines_creator_all" on public.tontines
  for all using (auth.uid() = creator_id);

-- Tontine members : membres d'une même tontine se voient entre eux
create policy "tontine_members_read" on public.tontine_members
  for select using (
    user_id = auth.uid() or
    tontine_id in (
      select tontine_id from public.tontine_members where user_id = auth.uid()
    )
  );

create policy "tontine_members_own_update" on public.tontine_members
  for update using (user_id = auth.uid());

-- Transactions : seulement ses propres transactions
create policy "transactions_own" on public.transactions
  for select using (
    wallet_id in (select id from public.wallets where user_id = auth.uid())
  );

-- Contracts : seulement ses propres contrats
create policy "contracts_own" on public.contracts
  for select using (member_id = auth.uid());

-- AI Scores : seulement son propre score
create policy "ai_scores_own" on public.ai_scores
  for select using (user_id = auth.uid());

-- Notifications : seulement les siennes
create policy "notifications_own" on public.notifications
  for all using (user_id = auth.uid());

-- ============================================================
-- TRIGGERS : auto-update updated_at
-- ============================================================
create or replace function update_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger users_updated_at
  before update on public.users
  for each row execute function update_updated_at();

create trigger wallets_updated_at
  before update on public.wallets
  for each row execute function update_updated_at();

create trigger tontines_updated_at
  before update on public.tontines
  for each row execute function update_updated_at();

-- ============================================================
-- TRIGGER : créer un wallet automatiquement à l'inscription
-- ============================================================
create or replace function create_wallet_on_signup()
returns trigger as $$
begin
  insert into public.wallets (user_id) values (new.id);
  return new;
end;
$$ language plpgsql;

create trigger on_user_created
  after insert on public.users
  for each row execute function create_wallet_on_signup();

-- ============================================================
-- FUNCTION : atomic wallet credit (prevents race conditions)
-- Called by backend serviceRole client only — never from RLS-restricted anon
-- ============================================================
create or replace function wallet_credit(
  p_wallet_id uuid,
  p_amount decimal,
  p_type varchar,
  p_reference varchar,
  p_description text,
  p_tontine_id uuid default null,
  p_metadata jsonb default null
)
returns decimal as $$
declare
  v_balance_before decimal;
  v_balance_after decimal;
begin
  select balance into v_balance_before from public.wallets where id = p_wallet_id for update;

  if not found then
    raise exception 'Wallet not found: %', p_wallet_id;
  end if;

  v_balance_after := v_balance_before + p_amount;

  update public.wallets
    set balance = v_balance_after,
        total_deposited = total_deposited + p_amount,
        updated_at = now()
    where id = p_wallet_id;

  insert into public.transactions (
    wallet_id, tontine_id, type, amount, direction,
    balance_before, balance_after, reference, description, status, metadata
  ) values (
    p_wallet_id, p_tontine_id, p_type, p_amount, 'credit',
    v_balance_before, v_balance_after, p_reference, p_description, 'completed', p_metadata
  );

  return v_balance_after;
end;
$$ language plpgsql;

-- ============================================================
-- FUNCTION : atomic wallet debit (prevents overdraft race conditions)
-- ============================================================
create or replace function wallet_debit(
  p_wallet_id uuid,
  p_amount decimal,
  p_type varchar,
  p_reference varchar,
  p_description text,
  p_tontine_id uuid default null,
  p_metadata jsonb default null
)
returns decimal as $$
declare
  v_balance_before decimal;
  v_balance_after decimal;
begin
  select balance into v_balance_before from public.wallets where id = p_wallet_id for update;

  if not found then
    raise exception 'Wallet not found: %', p_wallet_id;
  end if;

  if v_balance_before < p_amount then
    raise exception 'Insufficient funds: balance=%, requested=%', v_balance_before, p_amount;
  end if;

  v_balance_after := v_balance_before - p_amount;

  update public.wallets
    set balance = v_balance_after,
        total_withdrawn = total_withdrawn + p_amount,
        updated_at = now()
    where id = p_wallet_id;

  insert into public.transactions (
    wallet_id, tontine_id, type, amount, direction,
    balance_before, balance_after, reference, description, status, metadata
  ) values (
    p_wallet_id, p_tontine_id, p_type, p_amount, 'debit',
    v_balance_before, v_balance_after, p_reference, p_description, 'completed', p_metadata
  );

  return v_balance_after;
end;
$$ language plpgsql;

-- ============================================================
-- FUNCTION : atomic wallet freeze (move funds to frozen_balance)
-- Called when a member joins an active tontine.
-- ============================================================
create or replace function wallet_freeze(
  p_wallet_id uuid,
  p_amount decimal
)
returns decimal as $$
declare
  v_balance decimal;
  v_frozen decimal;
begin
  select balance, frozen_balance into v_balance, v_frozen
    from public.wallets where id = p_wallet_id for update;

  if not found then
    raise exception 'Wallet not found: %', p_wallet_id;
  end if;

  if (v_balance - v_frozen) < p_amount then
    raise exception 'Insufficient available funds: available=%, requested=%',
      (v_balance - v_frozen), p_amount;
  end if;

  update public.wallets
    set frozen_balance = v_frozen + p_amount,
        updated_at = now()
    where id = p_wallet_id;

  return v_frozen + p_amount;
end;
$$ language plpgsql;

-- ============================================================
-- FUNCTION : atomic wallet unfreeze (release frozen funds)
-- ============================================================
create or replace function wallet_unfreeze(
  p_wallet_id uuid,
  p_amount decimal
)
returns decimal as $$
declare
  v_frozen decimal;
begin
  select frozen_balance into v_frozen
    from public.wallets where id = p_wallet_id for update;

  if not found then
    raise exception 'Wallet not found: %', p_wallet_id;
  end if;

  if v_frozen < p_amount then
    raise exception 'Cannot unfreeze more than frozen: frozen=%, requested=%',
      v_frozen, p_amount;
  end if;

  update public.wallets
    set frozen_balance = v_frozen - p_amount,
        updated_at = now()
    where id = p_wallet_id;

  return v_frozen - p_amount;
end;
$$ language plpgsql;

-- ============================================================
-- TABLE : user_wallet_activity (audit log of every wallet operation)
-- Mandatory per CLAUDE.md — every credit/debit/freeze/unfreeze logs here.
-- ============================================================
create table if not exists public.user_wallet_activity (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.users(id) on delete cascade,
  wallet_id uuid references public.wallets(id) on delete cascade,
  event_type varchar(40) not null,
  -- event_type: 'credit' | 'debit' | 'freeze' | 'unfreeze'
  --           | 'topup_d17' | 'topup_bank' | 'topup_mock' | 'withdrawal'
  --           | 'tontine_contribution' | 'tontine_payout' | 'late_fee'
  amount decimal(12,3) not null check (amount >= 0),
  balance_after decimal(12,3),
  frozen_after decimal(12,3),
  reference varchar(100),
  metadata jsonb,
  created_at timestamptz default now()
);

create index if not exists idx_user_wallet_activity_user
  on public.user_wallet_activity(user_id);
create index if not exists idx_user_wallet_activity_wallet
  on public.user_wallet_activity(wallet_id);
create index if not exists idx_user_wallet_activity_created
  on public.user_wallet_activity(created_at desc);
create index if not exists idx_user_wallet_activity_event_type
  on public.user_wallet_activity(event_type);

alter table public.user_wallet_activity enable row level security;

create policy "wallet_activity_own_read" on public.user_wallet_activity
  for select using (user_id = auth.uid());

-- ============================================================
-- TABLE : otps (OTP hashés pour auth SMS)
-- ============================================================
create table if not exists public.otps (
  id uuid primary key default uuid_generate_v4(),
  phone varchar(20) not null,
  code_hash text not null,                   -- bcrypt hash du code 6 chiffres
  expires_at timestamptz not null,
  attempts integer default 0 check (attempts >= 0),
  consumed_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists idx_otps_phone on public.otps(phone);
create index if not exists idx_otps_expires on public.otps(expires_at);

alter table public.otps enable row level security;

-- ============================================================
-- TABLE : auth_sessions (refresh tokens hashés)
-- ============================================================
create table if not exists public.auth_sessions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.users(id) on delete cascade,
  jti uuid unique not null,                  -- JWT ID du refresh token
  refresh_token_hash text not null,          -- bcrypt hash
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists idx_auth_sessions_user on public.auth_sessions(user_id);
create index if not exists idx_auth_sessions_jti on public.auth_sessions(jti);
create index if not exists idx_auth_sessions_active
  on public.auth_sessions(user_id) where revoked_at is null;

alter table public.auth_sessions enable row level security;

-- ============================================================
-- TABLE : tontine_cycles (one row per cycle per tontine)
-- Created at tontine start; one row per member (= total_members cycles).
-- ============================================================
create table if not exists public.tontine_cycles (
  id uuid primary key default uuid_generate_v4(),
  tontine_id uuid references public.tontines(id) on delete cascade,
  cycle_number integer not null check (cycle_number > 0),
  recipient_user_id uuid references public.users(id),
  scheduled_date date not null,
  completed_at timestamptz,
  total_collected decimal(12,3) default 0.000 check (total_collected >= 0),
  total_paid_out decimal(12,3) default 0.000 check (total_paid_out >= 0),
  status varchar(20) default 'pending'
    check (status in ('pending', 'in_progress', 'completed', 'defaulted')),
  created_at timestamptz default now(),
  unique(tontine_id, cycle_number)
);

create index if not exists idx_tontine_cycles_tontine_id on public.tontine_cycles(tontine_id);
create index if not exists idx_tontine_cycles_recipient on public.tontine_cycles(recipient_user_id);
create index if not exists idx_tontine_cycles_status on public.tontine_cycles(status);

alter table public.tontine_cycles enable row level security;

create policy "tontine_cycles_member_read" on public.tontine_cycles
  for select using (
    tontine_id in (
      select tontine_id from public.tontine_members where user_id = auth.uid()
    )
  );

-- ============================================================
-- TABLE : payment_schedule (one row per member per cycle)
-- Tracks each member's due payment for each cycle.
-- ============================================================
create table if not exists public.payment_schedule (
  id uuid primary key default uuid_generate_v4(),
  tontine_id uuid references public.tontines(id) on delete cascade,
  tontine_member_id uuid references public.tontine_members(id) on delete cascade,
  cycle_number integer not null check (cycle_number > 0),
  due_date date not null,
  amount_due decimal(10,3) not null check (amount_due > 0),
  amount_paid decimal(10,3) default 0.000 check (amount_paid >= 0),
  paid_at timestamptz,
  status varchar(20) default 'pending'
    check (status in ('pending', 'paid', 'late', 'defaulted')),
  late_fee_applied decimal(10,3) default 0.000 check (late_fee_applied >= 0),
  created_at timestamptz default now(),
  unique(tontine_member_id, cycle_number)
);

create index if not exists idx_payment_schedule_tontine_id on public.payment_schedule(tontine_id);
create index if not exists idx_payment_schedule_member_id on public.payment_schedule(tontine_member_id);
create index if not exists idx_payment_schedule_cycle on public.payment_schedule(cycle_number);
create index if not exists idx_payment_schedule_status on public.payment_schedule(status);
create index if not exists idx_payment_schedule_due_date on public.payment_schedule(due_date);

alter table public.payment_schedule enable row level security;

create policy "payment_schedule_member_read" on public.payment_schedule
  for select using (
    tontine_member_id in (
      select id from public.tontine_members where user_id = auth.uid()
    )
  );

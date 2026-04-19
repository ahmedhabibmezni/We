-- ============================================================
-- TONTINE DIGITALE — Full Database Schema
-- Run this in Supabase SQL Editor (Project: fcwlpodpksbrmfljczbm)
-- ============================================================

-- ============================================================
-- EXTENSIONS
-- ============================================================
create extension if not exists "uuid-ossp";

-- ============================================================
-- TABLE : users (membres)
-- ============================================================
create table if not exists public.users (
  id uuid primary key default uuid_generate_v4(),
  phone varchar(20) unique not null,
  full_name varchar(100),
  cin varchar(20) unique,
  ehouwiya_id varchar(100) unique,
  ehouwiya_verified boolean default false,
  role varchar(20) default 'member' check (role in ('member', 'admin', 'bank_agent')),
  reliability_score integer default 50 check (reliability_score >= 0 and reliability_score <= 100),
  total_cycles_completed integer default 0 check (total_cycles_completed >= 0),
  total_cycles_defaulted integer default 0 check (total_cycles_defaulted >= 0),
  profile_picture_url text,
  password_hash text,
  is_active boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ============================================================
-- TABLE : wallets
-- ============================================================
create table if not exists public.wallets (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid unique references public.users(id) on delete cascade,
  balance numeric default 0.000 check (balance >= 0),
  frozen_balance numeric default 0.000 check (frozen_balance >= 0),
  total_deposited numeric default 0.000 check (total_deposited >= 0),
  total_withdrawn numeric default 0.000 check (total_withdrawn >= 0),
  is_active boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ============================================================
-- TABLE : tontines
-- ============================================================
create table if not exists public.tontines (
  id uuid primary key default uuid_generate_v4(),
  name varchar(100) not null,
  description text,
  creator_id uuid references public.users(id),
  amount_per_cycle numeric not null check (amount_per_cycle > 0),
  total_members integer not null check (total_members >= 2 and total_members <= 50),
  current_members integer default 0 check (current_members >= 0),
  cycle_duration_days integer default 30 check (cycle_duration_days > 0),
  start_date date,
  end_date date,
  current_cycle integer default 0 check (current_cycle >= 0),
  status varchar(20) default 'recruiting' check (status in ('recruiting', 'active', 'completed', 'cancelled', 'suspended')),
  ai_optimized boolean default false,
  late_fee_percent numeric default 5.0 check (late_fee_percent >= 0 and late_fee_percent <= 100),
  mutual_fund_percent numeric default 2.0 check (mutual_fund_percent >= 0 and mutual_fund_percent <= 100),
  is_sharia_compliant boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ============================================================
-- TABLE : tontine_members
-- ============================================================
create table if not exists public.tontine_members (
  id uuid primary key default uuid_generate_v4(),
  tontine_id uuid references public.tontines(id) on delete cascade,
  user_id uuid references public.users(id) on delete cascade,
  pass_order integer check (pass_order > 0),
  ai_suggested_order integer check (ai_suggested_order > 0),
  desired_pass_month integer check (desired_pass_month > 0),
  urgency_level integer default 3 check (urgency_level >= 1 and urgency_level <= 5),
  status varchar(20) default 'active' check (status in ('active', 'defaulted', 'completed', 'at_risk')),
  joined_at timestamptz default now(),
  contract_signed boolean default false,
  contract_url text,
  contract_signed_at timestamptz,
  unique(tontine_id, user_id),
  unique(tontine_id, pass_order)
);

-- ============================================================
-- TABLE : transactions
-- ============================================================
create table if not exists public.transactions (
  id uuid primary key default uuid_generate_v4(),
  wallet_id uuid references public.wallets(id),
  tontine_id uuid references public.tontines(id),
  type varchar(30) not null check (type in ('topup_d17', 'topup_bank', 'topup_cash', 'tontine_contribution', 'tontine_payout', 'late_fee', 'mutual_fund', 'withdrawal')),
  amount numeric not null check (amount > 0),
  direction varchar(10) not null check (direction in ('credit', 'debit')),
  balance_before numeric,
  balance_after numeric,
  reference varchar(100),
  description text,
  status varchar(20) default 'completed' check (status in ('pending', 'completed', 'failed')),
  metadata jsonb,
  created_at timestamptz default now()
);

-- ============================================================
-- TABLE : contracts
-- ============================================================
create table if not exists public.contracts (
  id uuid primary key default uuid_generate_v4(),
  tontine_id uuid references public.tontines(id),
  member_id uuid references public.users(id),
  tontine_member_id uuid references public.tontine_members(id),
  contract_version varchar(10) default 'v1.0',
  pdf_url text,
  ehouwiya_signature_token text,
  signed_at timestamptz,
  expires_at timestamptz,
  is_valid boolean default true,
  contract_hash varchar(64),
  created_at timestamptz default now()
);

-- ============================================================
-- TABLE : ai_scores
-- ============================================================
create table if not exists public.ai_scores (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.users(id),
  score integer not null,
  score_components jsonb,
  -- ex: {"payment_regularity": 80, "network_trust": 70, "cycles_completed": 3}
  model_version varchar(20),
  calculated_at timestamptz default now()
);

-- ============================================================
-- TABLE : notifications
-- ============================================================
create table if not exists public.notifications (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.users(id),
  type varchar(50),
  -- types: 'payment_due' | 'payout_received' | 'contract_ready' | 'tontine_started'
  title varchar(200),
  body text,
  data jsonb,
  is_read boolean default false,
  created_at timestamptz default now()
);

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

-- ============================================================
-- RLS POLICIES — users
-- ============================================================
drop policy if exists "users_own_select" on public.users;
drop policy if exists "users_own_update" on public.users;

create policy "users_own_select" on public.users
  for select using (auth.uid() = id or role = 'member');

create policy "users_own_update" on public.users
  for update using (auth.uid() = id);

-- Admin bypass (service role bypasses RLS automatically)

-- ============================================================
-- RLS POLICIES — wallets
-- ============================================================
drop policy if exists "wallet_own" on public.wallets;

create policy "wallet_own" on public.wallets
  for all using (auth.uid() = user_id);

-- ============================================================
-- RLS POLICIES — tontines
-- ============================================================
drop policy if exists "tontines_public_read" on public.tontines;
drop policy if exists "tontines_creator_all" on public.tontines;

create policy "tontines_public_read" on public.tontines
  for select using (status in ('recruiting', 'active'));

create policy "tontines_creator_all" on public.tontines
  for all using (auth.uid() = creator_id);

-- ============================================================
-- RLS POLICIES — tontine_members
-- ============================================================
drop policy if exists "tontine_members_own" on public.tontine_members;
drop policy if exists "tontine_members_read_group" on public.tontine_members;

create policy "tontine_members_own" on public.tontine_members
  for all using (auth.uid() = user_id);

create policy "tontine_members_read_group" on public.tontine_members
  for select using (
    tontine_id in (
      select tontine_id from public.tontine_members where user_id = auth.uid()
    )
  );

-- ============================================================
-- RLS POLICIES — transactions
-- ============================================================
drop policy if exists "transactions_own" on public.transactions;

create policy "transactions_own" on public.transactions
  for select using (
    wallet_id in (select id from public.wallets where user_id = auth.uid())
  );

-- ============================================================
-- RLS POLICIES — contracts
-- ============================================================
drop policy if exists "contracts_own" on public.contracts;
drop policy if exists "contracts_public_verify" on public.contracts;

create policy "contracts_own" on public.contracts
  for all using (auth.uid() = member_id);

create policy "contracts_public_verify" on public.contracts
  for select using (true);  -- public verify endpoint

-- ============================================================
-- RLS POLICIES — ai_scores
-- ============================================================
drop policy if exists "ai_scores_own" on public.ai_scores;

create policy "ai_scores_own" on public.ai_scores
  for select using (auth.uid() = user_id);

-- ============================================================
-- RLS POLICIES — notifications
-- ============================================================
drop policy if exists "notifications_own" on public.notifications;

create policy "notifications_own" on public.notifications
  for all using (auth.uid() = user_id);

-- ============================================================
-- FUNCTION + TRIGGER : auto-update updated_at
-- ============================================================
create or replace function update_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists users_updated_at on public.users;
drop trigger if exists wallets_updated_at on public.wallets;
drop trigger if exists tontines_updated_at on public.tontines;

create trigger users_updated_at before update on public.users
  for each row execute function update_updated_at();

create trigger wallets_updated_at before update on public.wallets
  for each row execute function update_updated_at();

create trigger tontines_updated_at before update on public.tontines
  for each row execute function update_updated_at();

-- ============================================================
-- FUNCTION + TRIGGER : auto-create wallet on user signup
-- ============================================================
create or replace function create_wallet_on_signup()
returns trigger as $$
begin
  insert into public.wallets (user_id) values (new.id);
  return new;
end;
$$ language plpgsql;

drop trigger if exists on_user_created on public.users;

create trigger on_user_created
  after insert on public.users
  for each row execute function create_wallet_on_signup();

-- ============================================================
-- INDEXES (performance)
-- ============================================================
create index if not exists idx_users_phone on public.users(phone);
create index if not exists idx_users_role on public.users(role);
create index if not exists idx_wallets_user_id on public.wallets(user_id);
create index if not exists idx_tontines_status on public.tontines(status);
create index if not exists idx_tontines_creator on public.tontines(creator_id);
create index if not exists idx_tontine_members_tontine on public.tontine_members(tontine_id);
create index if not exists idx_tontine_members_user on public.tontine_members(user_id);
create index if not exists idx_transactions_wallet on public.transactions(wallet_id);
create index if not exists idx_transactions_tontine on public.transactions(tontine_id);
create index if not exists idx_transactions_created on public.transactions(created_at desc);
create index if not exists idx_contracts_member on public.contracts(member_id);
create index if not exists idx_contracts_tontine on public.contracts(tontine_id);
create index if not exists idx_ai_scores_user on public.ai_scores(user_id);
create index if not exists idx_notifications_user on public.notifications(user_id);
create index if not exists idx_notifications_read on public.notifications(user_id, is_read);

-- ============================================================
-- SUPABASE STORAGE — bucket for contracts PDF
-- ============================================================
insert into storage.buckets (id, name, public)
values ('contracts', 'contracts', false)
on conflict (id) do nothing;

-- Storage RLS: only owner can upload/read their contract
drop policy if exists "contracts_storage_own_upload" on storage.objects;
drop policy if exists "contracts_storage_own_read" on storage.objects;

create policy "contracts_storage_own_upload" on storage.objects
  for insert with check (
    bucket_id = 'contracts' and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "contracts_storage_own_read" on storage.objects
  for select using (
    bucket_id = 'contracts' and auth.uid()::text = (storage.foldername(name))[1]
  );

-- ============================================================
-- SEED DATA — Demo users, tontines, transactions
-- ============================================================

-- Insert 8 demo users
-- password_hash below = bcrypt of 'Demo1234!' (for hackathon demo only)
insert into public.users (id, phone, full_name, cin, ehouwiya_verified, role, reliability_score, total_cycles_completed, total_cycles_defaulted, password_hash)
values
  ('a1000000-0000-0000-0000-000000000001', '+21698765432', 'Fatma Ben Salah',   '12345678', true,  'member',      88, 3, 0, '$2b$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW'),
  ('a1000000-0000-0000-0000-000000000002', '+21622334455', 'Mohamed Trabelsi',  '23456789', true,  'member',      75, 2, 0, '$2b$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW'),
  ('a1000000-0000-0000-0000-000000000003', '+21655667788', 'Amira Chaouachi',   '34567890', false, 'member',      60, 1, 0, '$2b$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW'),
  ('a1000000-0000-0000-0000-000000000004', '+21699887766', 'Karim Bouzid',      '45678901', true,  'member',      92, 5, 0, '$2b$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW'),
  ('a1000000-0000-0000-0000-000000000005', '+21677554433', 'Sonia Hammami',     '56789012', true,  'member',      70, 2, 1, '$2b$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW'),
  ('a1000000-0000-0000-0000-000000000006', '+21644332211', 'Youssef Mansouri',  '67890123', false, 'member',      45, 0, 0, '$2b$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW'),
  ('a1000000-0000-0000-0000-000000000007', '+21611223344', 'Leila Dridi',       '78901234', true,  'member',      83, 4, 0, '$2b$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW'),
  ('a1000000-0000-0000-0000-000000000008', '+21633445566', 'Riadh Gharbi',      '89012345', true,  'bank_agent',  95, 6, 0, '$2b$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW')
on conflict (id) do nothing;

-- Wallets are auto-created by trigger; update balances manually
update public.wallets set balance = 850.000,  total_deposited = 1200.000, total_withdrawn = 350.000 where user_id = 'a1000000-0000-0000-0000-000000000001';
update public.wallets set balance = 320.000,  total_deposited = 800.000,  total_withdrawn = 480.000 where user_id = 'a1000000-0000-0000-0000-000000000002';
update public.wallets set balance = 150.000,  total_deposited = 300.000,  total_withdrawn = 150.000 where user_id = 'a1000000-0000-0000-0000-000000000003';
update public.wallets set balance = 1500.000, total_deposited = 3000.000, total_withdrawn = 1500.000 where user_id = 'a1000000-0000-0000-0000-000000000004';
update public.wallets set balance = 200.000,  total_deposited = 600.000,  total_withdrawn = 400.000 where user_id = 'a1000000-0000-0000-0000-000000000005';
update public.wallets set balance = 75.000,   total_deposited = 200.000,  total_withdrawn = 125.000 where user_id = 'a1000000-0000-0000-0000-000000000006';
update public.wallets set balance = 950.000,  total_deposited = 2000.000, total_withdrawn = 1050.000 where user_id = 'a1000000-0000-0000-0000-000000000007';
update public.wallets set balance = 2000.000, total_deposited = 5000.000, total_withdrawn = 3000.000 where user_id = 'a1000000-0000-0000-0000-000000000008';

-- Insert 3 demo tontines
insert into public.tontines (id, name, description, creator_id, amount_per_cycle, total_members, current_members, cycle_duration_days, start_date, current_cycle, status, ai_optimized)
values
  (
    'b2000000-0000-0000-0000-000000000001',
    'Tontine Tunis Centre',
    'Tontine pour habitants du centre de Tunis. 200 TND/mois, 8 membres.',
    'a1000000-0000-0000-0000-000000000001',
    200.000, 8, 8, 30,
    current_date - interval '60 days',
    3, 'active', true
  ),
  (
    'b2000000-0000-0000-0000-000000000002',
    'Tontine Sfax Artisans',
    'Groupement d''artisans de Sfax. 500 TND/mois, 6 membres.',
    'a1000000-0000-0000-0000-000000000004',
    500.000, 6, 3, 30,
    null,
    0, 'recruiting', false
  ),
  (
    'b2000000-0000-0000-0000-000000000003',
    'Tontine Diaspora Paris',
    'Tunisiens résidant à Paris. 100 TND équivalent/mois, 10 membres.',
    'a1000000-0000-0000-0000-000000000007',
    100.000, 10, 10, 30,
    current_date - interval '30 days',
    1, 'active', true
  )
on conflict (id) do nothing;

-- Insert tontine members for Tontine Tunis Centre (all 8 slots filled)
insert into public.tontine_members (tontine_id, user_id, pass_order, ai_suggested_order, desired_pass_month, urgency_level, status, contract_signed)
values
  ('b2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 1, 1, 1, 1, 'completed', true),
  ('b2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 2, 2, 2, 2, 'completed', true),
  ('b2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000007', 3, 3, 3, 3, 'active',    true),
  ('b2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000004', 4, 4, 4, 3, 'active',    true),
  ('b2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000005', 5, 5, 5, 4, 'active',    true),
  ('b2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 6, 6, 6, 5, 'active',    true),
  ('b2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000006', 7, 8, 7, 5, 'active',    true),
  ('b2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000008', 8, 7, 8, 5, 'active',    true)
on conflict (tontine_id, user_id) do nothing;

-- Insert tontine members for Tontine Sfax (partial — recruiting)
insert into public.tontine_members (tontine_id, user_id, pass_order, desired_pass_month, urgency_level, status, contract_signed)
values
  ('b2000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000004', 1, 1, 1, 'active', false),
  ('b2000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000002', 2, 2, 3, 'active', false),
  ('b2000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000008', 3, 3, 5, 'active', false)
on conflict (tontine_id, user_id) do nothing;

-- Insert tontine members for Tontine Diaspora (10 members)
insert into public.tontine_members (tontine_id, user_id, pass_order, desired_pass_month, urgency_level, status, contract_signed)
values
  ('b2000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000007', 1, 1, 1, 'completed', true),
  ('b2000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000001', 2, 2, 2, 'active',    true),
  ('b2000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000005', 3, 3, 3, 'active',    true),
  ('b2000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000002', 4, 4, 4, 'active',    true),
  ('b2000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000003', 5, 5, 4, 'active',    true),
  ('b2000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000004', 6, 6, 3, 'active',    true),
  ('b2000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000006', 7, 7, 5, 'active',    false),
  ('b2000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000008', 8, 8, 5, 'active',    true)
on conflict (tontine_id, user_id) do nothing;

-- Insert sample transactions (last 3 months) for realistic admin charts
insert into public.transactions (wallet_id, type, amount, direction, balance_before, balance_after, reference, description, created_at)
select w.id, 'topup_d17', 300.000, 'credit', 0.000, 300.000, 'D17-001', 'Recharge via D17', now() - interval '85 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000001';

insert into public.transactions (wallet_id, type, amount, direction, balance_before, balance_after, reference, description, created_at)
select w.id, 'topup_bank', 500.000, 'credit', 300.000, 800.000, 'BK-001', 'Virement bancaire', now() - interval '55 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000001';

insert into public.transactions (wallet_id, type, amount, direction, balance_before, balance_after, reference, description, created_at)
select w.id, 'topup_d17', 200.000, 'credit', 0.000, 200.000, 'D17-002', 'Recharge via D17', now() - interval '80 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000002';

insert into public.transactions (wallet_id, type, amount, direction, balance_before, balance_after, reference, description, created_at)
select w.id, 'topup_bank', 1000.000, 'credit', 0.000, 1000.000, 'BK-002', 'Virement bancaire', now() - interval '75 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000004';

insert into public.transactions (wallet_id, type, amount, direction, balance_before, balance_after, reference, description, created_at)
select w.id, 'topup_d17', 200.000, 'credit', 0.000, 200.000, 'D17-003', 'Recharge via D17', now() - interval '70 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000005';

insert into public.transactions (wallet_id, type, amount, direction, balance_before, balance_after, reference, description, created_at)
select w.id, 'topup_bank', 800.000, 'credit', 0.000, 800.000, 'BK-003', 'Virement bancaire', now() - interval '65 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000007';

-- Tontine contributions — cycle 1
insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000001', 'tontine_contribution', 200.000, 'debit', 800.000, 600.000, 'Cotisation Tontine Tunis Centre - Cycle 1', now() - interval '60 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000001';

insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000001', 'tontine_contribution', 200.000, 'debit', 200.000, 1.000, 'Cotisation Tontine Tunis Centre - Cycle 1', now() - interval '60 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000002';

insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000001', 'tontine_contribution', 200.000, 'debit', 1000.000, 800.000, 'Cotisation Tontine Tunis Centre - Cycle 1', now() - interval '60 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000004';

insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000001', 'tontine_contribution', 200.000, 'debit', 200.000, 1.000, 'Cotisation Tontine Tunis Centre - Cycle 1', now() - interval '60 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000005';

insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000001', 'tontine_contribution', 200.000, 'debit', 800.000, 600.000, 'Cotisation Tontine Tunis Centre - Cycle 1', now() - interval '60 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000007';

-- Payout cycle 1 — Fatma received
insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000001', 'tontine_payout', 1568.000, 'credit', 600.000, 2168.000, 'Cagnotte Tontine Tunis Centre - Cycle 1 (net fonds mutuel)', now() - interval '59 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000001';

-- Tontine contributions — cycle 2
insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000001', 'tontine_contribution', 200.000, 'debit', 2168.000, 1968.000, 'Cotisation Tontine Tunis Centre - Cycle 2', now() - interval '30 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000001';

insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000001', 'tontine_contribution', 200.000, 'debit', 400.000, 200.000, 'Cotisation Tontine Tunis Centre - Cycle 2', now() - interval '30 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000002';

insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000001', 'tontine_contribution', 200.000, 'debit', 800.000, 600.000, 'Cotisation Tontine Tunis Centre - Cycle 2', now() - interval '30 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000004';

insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000001', 'tontine_contribution', 200.000, 'debit', 600.000, 400.000, 'Cotisation Tontine Tunis Centre - Cycle 2', now() - interval '30 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000007';

-- Payout cycle 2 — Mohamed received
insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000001', 'tontine_payout', 1568.000, 'credit', 200.000, 1768.000, 'Cagnotte Tontine Tunis Centre - Cycle 2 (net fonds mutuel)', now() - interval '29 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000002';

-- Diaspora tontine contributions — cycle 1
insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000003', 'tontine_contribution', 100.000, 'debit', 400.000, 300.000, 'Cotisation Tontine Diaspora Paris - Cycle 1', now() - interval '28 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000007';

insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000003', 'tontine_contribution', 100.000, 'debit', 1968.000, 1868.000, 'Cotisation Tontine Diaspora Paris - Cycle 1', now() - interval '28 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000001';

-- Payout diaspora cycle 1 — Leila received
insert into public.transactions (wallet_id, tontine_id, type, amount, direction, balance_before, balance_after, description, created_at)
select w.id, 'b2000000-0000-0000-0000-000000000003', 'tontine_payout', 882.000, 'credit', 300.000, 1182.000, 'Cagnotte Tontine Diaspora - Cycle 1', now() - interval '27 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000007';

-- Recent withdrawals
insert into public.transactions (wallet_id, type, amount, direction, balance_before, balance_after, reference, description, created_at)
select w.id, 'withdrawal', 1000.000, 'debit', 1868.000, 868.000, 'WD-001', 'Retrait vers compte STB', now() - interval '10 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000001';

insert into public.transactions (wallet_id, type, amount, direction, balance_before, balance_after, reference, description, created_at)
select w.id, 'withdrawal', 500.000, 'debit', 600.000, 100.000, 'WD-002', 'Retrait vers compte Zitouna', now() - interval '5 days'
  from public.wallets w where w.user_id = 'a1000000-0000-0000-0000-000000000004';

-- Insert AI scores for demo users
insert into public.ai_scores (user_id, score, score_components, model_version)
values
  ('a1000000-0000-0000-0000-000000000001', 88, '{"payment_history": 95, "network_trust": 85, "account_maturity": 80, "community_engagement": 90}', 'v1.0'),
  ('a1000000-0000-0000-0000-000000000002', 75, '{"payment_history": 80, "network_trust": 70, "account_maturity": 65, "community_engagement": 75}', 'v1.0'),
  ('a1000000-0000-0000-0000-000000000003', 60, '{"payment_history": 65, "network_trust": 55, "account_maturity": 50, "community_engagement": 60}', 'v1.0'),
  ('a1000000-0000-0000-0000-000000000004', 92, '{"payment_history": 98, "network_trust": 90, "account_maturity": 88, "community_engagement": 92}', 'v1.0'),
  ('a1000000-0000-0000-0000-000000000005', 70, '{"payment_history": 65, "network_trust": 72, "account_maturity": 68, "community_engagement": 75}', 'v1.0'),
  ('a1000000-0000-0000-0000-000000000006', 45, '{"payment_history": 40, "network_trust": 45, "account_maturity": 40, "community_engagement": 50}', 'v1.0'),
  ('a1000000-0000-0000-0000-000000000007', 83, '{"payment_history": 88, "network_trust": 82, "account_maturity": 78, "community_engagement": 84}', 'v1.0'),
  ('a1000000-0000-0000-0000-000000000008', 95, '{"payment_history": 99, "network_trust": 95, "account_maturity": 92, "community_engagement": 94}', 'v1.0')
on conflict do nothing;

-- Insert demo notifications
insert into public.notifications (user_id, type, title, body, is_read)
values
  ('a1000000-0000-0000-0000-000000000001', 'tontine_started',  'Tontine Tunis Centre démarrée !', 'Votre tontine a démarré. Prochain paiement dans 3 jours.', true),
  ('a1000000-0000-0000-0000-000000000001', 'payout_received',  'Vous avez reçu 1568 TND !',       'Votre tour de passage a été crédité sur votre wallet.',   true),
  ('a1000000-0000-0000-0000-000000000001', 'payment_due',      'Paiement dû dans 3 jours',        'N''oubliez pas votre cotisation de 200 TND.',             false),
  ('a1000000-0000-0000-0000-000000000002', 'payout_received',  'Vous avez reçu 1568 TND !',       'Votre tour de passage a été crédité sur votre wallet.',   false),
  ('a1000000-0000-0000-0000-000000000003', 'contract_ready',   'Votre contrat est prêt',          'Veuillez signer votre contrat pour activer votre place.', false),
  ('a1000000-0000-0000-0000-000000000007', 'payout_received',  'Vous avez reçu 882 TND !',        'Cagnotte Tontine Diaspora créditée sur votre wallet.',    true)
on conflict do nothing;

-- ============================================================
-- ADMIN USER (for back-office login)
-- NOTE: Create this user manually in Supabase Auth dashboard
-- then run this INSERT to set role = 'admin':
--
-- UPDATE public.users SET role = 'admin' WHERE phone = '+21600000000';
--
-- Or insert directly if using custom auth (not Supabase Auth):
-- ============================================================
insert into public.users (phone, full_name, cin, role, reliability_score, is_active, password_hash)
values ('+21600000000', 'Admin Tontine', '00000000', 'admin', 100, true, '$2b$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW')
on conflict (phone) do update set role = 'admin';

-- ============================================================
-- VERIFY: quick row counts
-- ============================================================
select 'users' as tbl, count(*) from public.users
union all select 'wallets',       count(*) from public.wallets
union all select 'tontines',      count(*) from public.tontines
union all select 'tontine_members', count(*) from public.tontine_members
union all select 'transactions',  count(*) from public.transactions
union all select 'ai_scores',     count(*) from public.ai_scores
union all select 'notifications', count(*) from public.notifications;

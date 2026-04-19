import postgres from 'postgres';
import dotenv from 'dotenv';
dotenv.config();

const sql = postgres(process.env.DATABASE_URL!);

async function run() {
  console.log('Creating missing tables...');

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS public.otps (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
      phone varchar(20) NOT NULL,
      code_hash text NOT NULL,
      expires_at timestamptz NOT NULL,
      attempts integer DEFAULT 0 CHECK (attempts >= 0),
      consumed_at timestamptz,
      created_at timestamptz DEFAULT now()
    )
  `);
  console.log('  ✓ otps');

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS public.auth_sessions (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
      jti uuid UNIQUE NOT NULL,
      refresh_token_hash text NOT NULL,
      expires_at timestamptz NOT NULL,
      revoked_at timestamptz,
      created_at timestamptz DEFAULT now()
    )
  `);
  console.log('  ✓ auth_sessions');

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS public.user_wallet_activity (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
      wallet_id uuid REFERENCES public.wallets(id) ON DELETE CASCADE,
      event_type varchar(40) NOT NULL,
      amount decimal(12,3) NOT NULL CHECK (amount >= 0),
      balance_after decimal(12,3),
      frozen_after decimal(12,3),
      reference varchar(100),
      metadata jsonb,
      created_at timestamptz DEFAULT now()
    )
  `);
  console.log('  ✓ user_wallet_activity');

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS public.tontine_cycles (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
      tontine_id uuid REFERENCES public.tontines(id) ON DELETE CASCADE,
      cycle_number integer NOT NULL CHECK (cycle_number > 0),
      recipient_user_id uuid REFERENCES public.users(id),
      scheduled_date date NOT NULL,
      completed_at timestamptz,
      total_collected decimal(12,3) DEFAULT 0.000 CHECK (total_collected >= 0),
      total_paid_out decimal(12,3) DEFAULT 0.000 CHECK (total_paid_out >= 0),
      status varchar(20) DEFAULT 'pending'
        CHECK (status IN ('pending', 'in_progress', 'completed', 'defaulted')),
      created_at timestamptz DEFAULT now(),
      UNIQUE(tontine_id, cycle_number)
    )
  `);
  console.log('  ✓ tontine_cycles');

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS public.payment_schedule (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
      tontine_id uuid REFERENCES public.tontines(id) ON DELETE CASCADE,
      tontine_member_id uuid REFERENCES public.tontine_members(id) ON DELETE CASCADE,
      cycle_number integer NOT NULL CHECK (cycle_number > 0),
      due_date date NOT NULL,
      amount_due decimal(10,3) NOT NULL CHECK (amount_due > 0),
      amount_paid decimal(10,3) DEFAULT 0.000 CHECK (amount_paid >= 0),
      paid_at timestamptz,
      status varchar(20) DEFAULT 'pending'
        CHECK (status IN ('pending', 'paid', 'late', 'defaulted')),
      late_fee_applied decimal(10,3) DEFAULT 0.000 CHECK (late_fee_applied >= 0),
      created_at timestamptz DEFAULT now(),
      UNIQUE(tontine_member_id, cycle_number)
    )
  `);
  console.log('  ✓ payment_schedule');

  // Notify PostgREST to reload schema cache
  await sql.unsafe(`NOTIFY pgrst, 'reload schema'`);
  console.log('  ✓ PostgREST schema cache reloaded');

  await sql.end();
  console.log('\n✅ All missing tables created!');
  process.exit(0);
}

run().catch(e => { console.error(e); process.exit(1); });

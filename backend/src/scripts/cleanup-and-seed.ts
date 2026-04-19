import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const cins = ['12345678','23456789','34567890','45678901','56789012','67890123','78901234','89012345','99999999'];

async function run() {
  console.log('Looking for users with conflicting CINs...');
  const { data: users, error } = await db.from('users').select('id, phone, cin, role').in('cin', cins);
  if (error) { console.error('Query error:', error.message); process.exit(1); }
  console.log(`Found ${users?.length ?? 0} users`);
  if (!users || users.length === 0) { console.log('No conflicts. Ready to seed.'); process.exit(0); }

  console.log(users.map(u => `  ${u.phone} cin=${u.cin} role=${u.role}`).join('\n'));

  const ids = users.map(u => u.id);

  // Delete all dependent data
  console.log('Deleting dependent data...');
  await db.from('notifications').delete().in('user_id', ids);
  await db.from('ai_scores').delete().in('user_id', ids);

  const { data: tm } = await db.from('tontine_members').select('id, tontine_id').in('user_id', ids);
  if (tm && tm.length > 0) {
    const tmIds = tm.map(m => m.id);
    const tIds = [...new Set(tm.map(m => m.tontine_id))];
    await db.from('payment_schedule').delete().in('tontine_member_id', tmIds);
    await db.from('contracts').delete().in('tontine_member_id', tmIds);
    await db.from('tontine_cycles').delete().in('tontine_id', tIds);
    const { data: wallets2 } = await db.from('wallets').select('id').in('user_id', ids);
    if (wallets2) await db.from('transactions').delete().in('wallet_id', wallets2.map(w => w.id));
    await db.from('transactions').delete().in('tontine_id', tIds);
    await db.from('tontine_members').delete().in('user_id', ids);
    await db.from('tontines').delete().in('creator_id', ids);
  }

  await db.from('user_wallet_activity').delete().in('user_id', ids);
  await db.from('otps').delete().in('phone', users.map(u => u.phone));
  await db.from('auth_sessions').delete().in('user_id', ids);
  
  const { data: wallets } = await db.from('wallets').select('id').in('user_id', ids);
  if (wallets && wallets.length > 0) {
    await db.from('transactions').delete().in('wallet_id', wallets.map(w => w.id));
  }
  await db.from('wallets').delete().in('user_id', ids);
  
  const { error: delErr } = await db.from('users').delete().in('id', ids);
  if (delErr) {
    console.error('Delete error:', delErr.message);
    process.exit(1);
  }
  console.log(`✓ Deleted ${ids.length} conflicting users`);
  process.exit(0);
}

run();
